import type {
  ChaosOrbKind,
  ChaosOrbView,
  CityData,
  CityMood,
  EffectKind,
  ItemId,
} from "@taxiworld/shared";
import { Vector2, type PerspectiveCamera, type Scene, type WebGLRenderer } from "three";
import type { PassTimes } from "../render/passTimer.ts";
import type { ProfileName } from "./cameraParams.ts";
import { gpuReport, type GpuReport } from "./crowdGpu.ts";
import { GpuFence } from "./gpuFence.ts";
import { FrameStats } from "./crowdStats.ts";
import { HitchLog, type HitchKind, type HitchNet, type TickPhases } from "./hitchLog.ts";
import { totalGpuMs, type RenderTelemetry, type WorldCounts } from "./perfStats.ts";
import { buildPositionReport, type DevCabPose, type PositionReport } from "./positionInfo.ts";
import { WireframeController } from "./wireframe.ts";

const HISTORY_LIMIT = 90;
const CAPTURE_TIMEOUT_MS = 500;
const MAX_FRAME_GAP_MS = 1000;
const HITCH_GAP_MS = 300;
const GPU_STALL_THRESHOLD_MS = 500;
const GPU_STALL_CLEAR_MS = 200;
const NET_STALL_THRESHOLD_MS = 1000;
const ONGOING_STALL_CHECKPOINT_MS = 5000;
const ERROR_DEDUPE_WINDOW_MS = 5000;
const HITCH_STORAGE_KEY = "taxiworld.dev.hitches.v1";
const BYTES_PER_MB = 1024 * 1024;

export interface DevPowerState {
  item: ItemId | null;
  effects: readonly { kind: EffectKind; remaining: number }[];
  hasFare: boolean;
  chaosOrb?: ChaosOrbView | null;
}

export interface DevPowerController {
  grant(item: ItemId): void;
  trigger(item: ItemId): void;
  spawnOrb(orb: ChaosOrbKind): void;
  triggerOrb(orb: ChaosOrbKind): void;
  clear(): void;
  fillNitro(): void;
  state(): DevPowerState | undefined;
}

export interface DevMoodState {
  mood: CityMood;
  rushBlend: number;
}

export interface DevMoodController {
  get(): DevMoodState;
  set(mood: CityMood, rushBlend?: number): void;
  next(): CityMood;
}

export interface DevFrameHistoryInfo {
  index: number;
  count: number;
  offsetSeconds: number;
}

export interface DevDirectorController {
  readonly frozen: boolean;
  readonly detached: boolean;
  readonly ownsInput: boolean;
  readonly navHidden: boolean;
  setFrozen(on: boolean): void;
  stepFrame(delta?: number): boolean;
  seekFrame(index: number): boolean;
  frameHistory(): DevFrameHistoryInfo | undefined;
  setDetached(on: boolean): void;
  setOwnsInput(on: boolean): void;
  setNavHidden(on: boolean): void;
  setQualityLock(on: boolean): void;
  setCameraUpdater(fn: ((realDt: number) => void) | undefined): void;
  startGame(): void;
  canStartShift(): boolean;
}

export interface DevSceneHandle {
  kind: "level" | "garage";
  canvas: HTMLCanvasElement;
  renderer: WebGLRenderer;
  scene: Scene;
  camera: PerspectiveCamera;
  profile: ProfileName;
  city?: CityData;
  surfaceHeight?: (x: number, y: number) => number;
  cab?: () => DevCabPose | undefined;
  powers?: () => DevPowerController | undefined;
  mood?: () => DevMoodController | undefined;
  director?: () => DevDirectorController | undefined;
  renderAtSize?: (
    width: number,
    height: number,
    onFrame: (canvas: HTMLCanvasElement) => void,
  ) => void;
  passTimer?: () => PassTimes | undefined;
  worldCounts?: () => WorldCounts;
}

export interface FrameCaptureResult {
  canvas: HTMLCanvasElement;
  handle: DevSceneHandle;
}

interface PendingCapture {
  resolve: (result: FrameCaptureResult) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

interface PerformanceMemoryInfo {
  usedJSHeapSize?: number;
  jsHeapSizeLimit?: number;
}

interface StallState {
  startAt: number;
  peakMs: number;
  checkpointLogged: boolean;
}

function readJsHeapMb(): { used: number; limit: number } | undefined {
  const perf =
    typeof performance !== "undefined"
      ? (performance as unknown as { memory?: PerformanceMemoryInfo })
      : undefined;
  const memory = perf?.memory;
  if (
    !memory ||
    typeof memory.usedJSHeapSize !== "number" ||
    typeof memory.jsHeapSizeLimit !== "number"
  ) {
    return undefined;
  }
  return {
    used: Math.round(memory.usedJSHeapSize / BYTES_PER_MB),
    limit: Math.round(memory.jsHeapSizeLimit / BYTES_PER_MB),
  };
}

function copyWebGlCanvas(source: HTMLCanvasElement): HTMLCanvasElement {
  const copy = document.createElement("canvas");
  copy.width = Math.max(1, source.width);
  copy.height = Math.max(1, source.height);
  const ctx = copy.getContext("2d");
  if (!ctx) throw new Error("Couldn't allocate 2D canvas for screenshot");
  ctx.drawImage(source, 0, 0);
  return copy;
}

function formatError(error: unknown): string {
  if (error instanceof Error) {
    const line = error.stack?.split("\n")[1]?.trim();
    return line ? `${error.name}: ${error.message} (${line})` : `${error.name}: ${error.message}`;
  }
  return String(error);
}

const GL_ERROR_NAMES = new Map<number, string>([
  [0x0500, "INVALID_ENUM"],
  [0x0501, "INVALID_VALUE"],
  [0x0502, "INVALID_OPERATION"],
  [0x0505, "OUT_OF_MEMORY"],
  [0x0506, "INVALID_FRAMEBUFFER_OPERATION"],
  [0x9242, "CONTEXT_LOST_WEBGL"],
]);

function sampleGlError(renderer: WebGLRenderer): string | undefined {
  try {
    const gl = renderer.getContext();
    if (!gl) return undefined;
    if (gl.isContextLost()) return "CONTEXT_LOST";
    const code = gl.getError();
    if (!code) return undefined;
    return GL_ERROR_NAMES.get(code) ?? `0x${code.toString(16)}`;
  } catch {
    return undefined;
  }
}

export class DevBridge {
  readonly wireframe = new WireframeController();
  readonly hitchLog = new HitchLog();

  private readonly handles: DevSceneHandle[] = [];
  private readonly fences = new Map<DevSceneHandle, GpuFence>();
  private readonly frameStats = new FrameStats();
  private readonly frameHistory: number[] = [];
  private readonly gpuCache = new WeakMap<WebGLRenderer, GpuReport>();
  private readonly listeners = new Set<() => void>();
  private readonly afterRenderListeners = new Set<(handle: DevSceneHandle) => void>();
  private readonly pendingCaptures: PendingCapture[] = [];
  private readonly scratchSize = new Vector2();
  private lastFrameAt: number | undefined;
  private frameStartAt: number | undefined;
  private lastFrameMs = 0;
  private lastPrograms: number | undefined;
  private latestPhases: TickPhases | undefined;
  private latestPhasesAt = -Infinity;
  private currentBakeMs: number | undefined;
  private currentCullMs: number | undefined;
  private latestNet: HitchNet | undefined;
  private lastNetStatus: string | undefined;
  private gpuStall: StallState | undefined;
  private netStall: StallState | undefined;
  private lastErrorKey: string | undefined;
  private lastErrorAt = -Infinity;
  private repeatedErrors = 0;
  private watchersInstalled = false;
  private latestCounters = {
    calls: 0,
    triangles: 0,
    lines: 0,
    points: 0,
    geometries: 0,
    textures: 0,
    programs: 0,
    dpr: 1,
    drawWidth: 0,
    drawHeight: 0,
    gpu: undefined as PassTimes | undefined,
    gpuQueueMs: undefined as number | undefined,
    worldCounts: undefined as WorldCounts | undefined,
  };

  constructor() {
    try {
      const stored = window.localStorage.getItem(HITCH_STORAGE_KEY);
      if (stored) this.hitchLog.restore(stored);
    } catch {
      // Ignore storage quota / privacy mode errors in dev.
    }
    this.installGlobalWatchers();
  }

  active(): DevSceneHandle | undefined {
    return this.handles.at(-1);
  }

  powers(): DevPowerController | undefined {
    return this.active()?.powers?.();
  }

  mood(): DevMoodController | undefined {
    return this.active()?.mood?.();
  }

  director(): DevDirectorController | undefined {
    return this.active()?.director?.();
  }

  addAfterRender(listener: (handle: DevSceneHandle) => void): () => void {
    this.afterRenderListeners.add(listener);
    return () => {
      this.afterRenderListeners.delete(listener);
    };
  }

  notifyStateChange(): void {
    this.notify();
  }

  setMood(mood: CityMood, rushBlend?: number): DevMoodState | undefined {
    const ctrl = this.mood();
    if (!ctrl) return undefined;
    ctrl.set(mood, rushBlend);
    this.notify();
    return ctrl.get();
  }

  nextMood(): CityMood | undefined {
    const ctrl = this.mood();
    if (!ctrl) return undefined;
    const next = ctrl.next();
    this.notify();
    return next;
  }

  register(handle: DevSceneHandle): () => void {
    this.handles.push(handle);
    this.lastFrameAt = undefined;
    this.lastPrograms = undefined;
    this.gpuStall = undefined;
    this.notify();
    let removed = false;
    return () => {
      if (removed) return;
      removed = true;
      this.fences.get(handle)?.dispose();
      this.fences.delete(handle);
      const index = this.handles.indexOf(handle);
      if (index >= 0) this.handles.splice(index, 1);
      if (this.handles.length === 0) {
        this.wireframe.restore();
        this.rejectPendingCaptures(new Error("Active 3D scene closed"));
      }
      this.lastFrameAt = undefined;
      this.lastPrograms = undefined;
      this.gpuStall = undefined;
      this.netStall = undefined;
      this.notify();
    };
  }

  beforeRender(handle: DevSceneHandle): void {
    if (handle !== this.active()) return;
    this.frameStartAt = performance.now();
    this.wireframe.apply(handle.scene);
  }

  afterRender(handle: DevSceneHandle, now = performance.now()): void {
    if (handle !== this.active()) return;
    const dtMs = this.lastFrameAt !== undefined ? now - this.lastFrameAt : 0;
    this.lastFrameAt = now;
    if (dtMs > 0 && dtMs < MAX_FRAME_GAP_MS) {
      this.lastFrameMs = dtMs;
      this.frameStats.record(now, dtMs);
      this.frameHistory.push(dtMs);
      if (this.frameHistory.length > HISTORY_LIMIT) this.frameHistory.shift();
    }

    let fence = this.fences.get(handle);
    if (!fence) {
      fence = GpuFence.create(handle.renderer.getContext());
      if (fence) this.fences.set(handle, fence);
    }
    const fenceSample = fence?.poll(now);
    fence?.mark(now);

    const { info } = handle.renderer;
    handle.renderer.getDrawingBufferSize(this.scratchSize);
    const programs = info.programs?.length ?? 0;
    if (this.lastPrograms !== undefined && programs > this.lastPrograms) {
      this.hitchLog.note(`programs+${programs - this.lastPrograms}`, now);
    }
    this.lastPrograms = programs;

    this.latestCounters = {
      calls: info.render.calls,
      triangles: info.render.triangles,
      lines: info.render.lines,
      points: info.render.points,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
      programs,
      dpr: handle.renderer.getPixelRatio(),
      drawWidth: this.scratchSize.x,
      drawHeight: this.scratchSize.y,
      gpu: handle.passTimer?.(),
      gpuQueueMs: fence?.latestMs,
      worldCounts: handle.worldCounts?.(),
    };

    const basePhases = now - this.latestPhasesAt <= 1000 ? this.latestPhases : undefined;
    const recentPhases =
      basePhases || this.currentBakeMs !== undefined || this.currentCullMs !== undefined
        ? {
            ...basePhases,
            ...(this.currentBakeMs !== undefined ? { bakeMs: this.currentBakeMs } : {}),
            ...(this.currentCullMs !== undefined ? { cullMs: this.currentCullMs } : {}),
          }
        : undefined;
    this.currentBakeMs = undefined;
    this.currentCullMs = undefined;
    const jsMs =
      recentPhases?.tickMs ??
      (this.frameStartAt !== undefined ? now - this.frameStartAt : undefined);
    this.frameStartAt = undefined;

    if (dtMs >= HITCH_GAP_MS) {
      this.recordHitch(handle, now, dtMs, { kind: "raf-gap", jsMs, phases: recentPhases });
    }

    if (fenceSample) {
      this.updateGpuStall(handle, now, fenceSample.oldestPendingMs, fenceSample.maxCompletedMs);
    }

    if (this.pendingCaptures.length > 0) {
      const batch = this.pendingCaptures.splice(0);
      for (const pending of batch) {
        clearTimeout(pending.timer);
        try {
          pending.resolve({ canvas: copyWebGlCanvas(handle.canvas), handle });
        } catch (error) {
          pending.reject(error instanceof Error ? error : new Error(String(error)));
        }
      }
    }

    for (const listener of this.afterRenderListeners) {
      listener(handle);
    }
  }

  recordNote(label: string, durationMs?: number, now = performance.now()): void {
    this.hitchLog.note(label, now, durationMs);
  }

  recordBake(ms: number): void {
    this.currentBakeMs = ms;
    this.hitchLog.note("shadow-bake", performance.now(), ms);
  }

  recordCull(ms: number): void {
    this.currentCullMs = ms;
    if (ms >= 8) this.hitchLog.note("cull", performance.now(), ms);
  }

  recordTickPhases(phases: TickPhases, now = performance.now()): void {
    this.latestPhases = { ...this.latestPhases, ...phases };
    this.latestPhasesAt = now;
  }

  recordNetSample(
    status: string,
    snapshotAgeMs: number | undefined,
    pendingInputs: number,
    now = performance.now(),
  ): void {
    this.latestNet = { status, snapshotAgeMs, pendingInputs };
    const handle = this.active();
    if (this.lastNetStatus !== status) {
      const prev = this.lastNetStatus;
      this.lastNetStatus = status;
      this.hitchLog.note(`ws:${status}`, now);
      if (handle && prev === "open" && (status === "reconnecting" || status === "closed")) {
        this.recordHitch(handle, now, snapshotAgeMs ?? 0, {
          kind: "net-stall",
          detail: `socket ${status}`,
          checkGlError: false,
        });
      }
    }

    if (snapshotAgeMs !== undefined && snapshotAgeMs >= NET_STALL_THRESHOLD_MS) {
      if (!this.netStall) {
        this.netStall = {
          startAt: now - snapshotAgeMs,
          peakMs: snapshotAgeMs,
          checkpointLogged: false,
        };
      } else {
        this.netStall.peakMs = Math.max(this.netStall.peakMs, snapshotAgeMs);
      }
      if (
        handle &&
        !this.netStall.checkpointLogged &&
        this.netStall.peakMs >= ONGOING_STALL_CHECKPOINT_MS
      ) {
        this.netStall.checkpointLogged = true;
        this.recordHitch(handle, now, this.netStall.peakMs, {
          kind: "net-stall",
          detail: "snapshot stall (ongoing)",
          checkGlError: false,
        });
      }
    } else if (this.netStall) {
      if (handle && this.netStall.peakMs >= NET_STALL_THRESHOLD_MS) {
        this.recordHitch(handle, now, this.netStall.peakMs, {
          kind: "net-stall",
          detail: "snapshot recovered",
          checkGlError: false,
        });
      }
      this.netStall = undefined;
    }
  }

  recordContextLost(now = performance.now()): void {
    this.hitchLog.note("webglcontextlost", now);
    const handle = this.active();
    if (handle) {
      this.recordHitch(handle, now, 0, {
        kind: "context-lost",
        detail: "webglcontextlost",
        checkGlError: false,
      });
    }
  }

  recordContextRestored(now = performance.now()): void {
    this.hitchLog.note("webglcontextrestored", now);
  }

  recordError(source: string, error: unknown, now = performance.now()): void {
    const message = formatError(error);
    const key = `${source}:${message}`;
    if (this.lastErrorKey === key && now - this.lastErrorAt < ERROR_DEDUPE_WINDOW_MS) {
      this.repeatedErrors += 1;
      return;
    }
    const suffix = this.repeatedErrors > 0 ? ` (+${this.repeatedErrors} repeats)` : "";
    this.repeatedErrors = 0;
    this.lastErrorKey = key;
    this.lastErrorAt = now;
    this.hitchLog.note(`err:${source}`, now);
    const handle = this.active();
    if (handle) {
      this.recordHitch(handle, now, 0, {
        kind: "error",
        detail: `${source}: ${message}${suffix}`,
      });
    }
  }

  markFreeze(detail = "manual", now = performance.now()): string {
    const handle = this.active();
    if (handle) {
      this.recordHitch(handle, now, this.lastFrameMs, {
        kind: "manual",
        detail,
        phases: now - this.latestPhasesAt <= 1000 ? this.latestPhases : undefined,
      });
    } else {
      this.hitchLog.note(`manual:${detail}`, now);
    }
    return this.hitchReport();
  }

  hitchReport(): string {
    return this.hitchLog.report();
  }

  clearHitches(): void {
    this.hitchLog.clear();
    try {
      window.localStorage.removeItem(HITCH_STORAGE_KEY);
    } catch {
      // Ignore storage quota / privacy mode errors in dev.
    }
  }

  private updateGpuStall(
    handle: DevSceneHandle,
    now: number,
    oldestPendingMs: number,
    maxCompletedMs?: number,
  ): void {
    const spikeMs = Math.max(oldestPendingMs, maxCompletedMs ?? 0);
    if (!this.gpuStall) {
      if (spikeMs < GPU_STALL_THRESHOLD_MS) return;
      if (oldestPendingMs < GPU_STALL_CLEAR_MS && maxCompletedMs !== undefined) {
        this.recordHitch(handle, now, maxCompletedMs, {
          kind: "gpu-stall",
          detail: "fence completed late",
        });
        return;
      }
      this.gpuStall = {
        startAt: now - oldestPendingMs,
        peakMs: spikeMs,
        checkpointLogged: false,
      };
    } else {
      this.gpuStall.peakMs = Math.max(this.gpuStall.peakMs, spikeMs);
    }

    if (!this.gpuStall.checkpointLogged && this.gpuStall.peakMs >= ONGOING_STALL_CHECKPOINT_MS) {
      this.gpuStall.checkpointLogged = true;
      this.recordHitch(handle, now, this.gpuStall.peakMs, {
        kind: "gpu-stall",
        detail: "gpu queue stalled (ongoing)",
      });
    }

    if (oldestPendingMs < GPU_STALL_CLEAR_MS) {
      this.recordHitch(handle, now, this.gpuStall.peakMs, {
        kind: "gpu-stall",
        detail: "gpu queue recovered",
      });
      this.gpuStall = undefined;
    }
  }

  private installGlobalWatchers(): void {
    if (this.watchersInstalled || typeof window === "undefined") return;
    this.watchersInstalled = true;
    window.addEventListener("error", (event) => {
      this.recordError("window", event.error ?? event.message);
    });
    window.addEventListener("unhandledrejection", (event) => {
      this.recordError("promise", event.reason);
    });
    if (typeof PerformanceObserver !== "undefined") {
      try {
        const observer = new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            this.hitchLog.note("longtask", performance.now(), entry.duration);
          }
        });
        observer.observe({ entryTypes: ["longtask"] });
      } catch {
        // Browser may not support longtask observer.
      }
    }
  }

  private recordHitch(
    handle: DevSceneHandle,
    now: number,
    gapMs: number,
    options: {
      kind: HitchKind;
      detail?: string;
      jsMs?: number;
      phases?: TickPhases;
      checkGlError?: boolean;
    },
  ): void {
    const cab = handle.cab?.();
    const heap = readJsHeapMb();
    const glError = options.checkGlError === false ? undefined : sampleGlError(handle.renderer);
    this.hitchLog.record({
      kind: options.kind,
      detail: options.detail,
      wallTime: new Date().toISOString(),
      atMs: now,
      gapMs,
      heapUsedMb: heap?.used,
      heapLimitMb: heap?.limit,
      calls: this.latestCounters.calls,
      triangles: this.latestCounters.triangles,
      programs: this.latestCounters.programs,
      geometries: this.latestCounters.geometries,
      textures: this.latestCounters.textures,
      dpr: this.latestCounters.dpr,
      gpuMs: totalGpuMs(this.latestCounters.gpu),
      gpuSceneMs: this.latestCounters.gpu?.scene,
      gpuBloomMs: this.latestCounters.gpu?.bloom,
      gpuOutputMs: this.latestCounters.gpu?.output,
      gpuQueueMs: this.latestCounters.gpuQueueMs,
      jsMs: options.jsMs,
      phases: options.phases,
      net: this.latestNet ? { ...this.latestNet } : undefined,
      glError,
      cab: cab
        ? {
            x: cab.x,
            y: cab.y,
            z: cab.z,
            heading: cab.heading,
            speedMps: cab.speedMps,
            car: cab.car,
          }
        : undefined,
    });
    this.persistHitches();
  }

  private persistHitches(): void {
    try {
      window.localStorage.setItem(HITCH_STORAGE_KEY, this.hitchLog.serialize());
    } catch {
      // Ignore storage quota / privacy mode errors in dev.
    }
  }

  setWireframe(on: boolean): boolean {
    const result = this.wireframe.setEnabled(on, this.active()?.scene);
    this.notify();
    return result;
  }

  toggleWireframe(): boolean {
    const result = this.wireframe.toggle(this.active()?.scene);
    this.notify();
    return result;
  }

  positionReport(originUrl?: string): PositionReport | undefined {
    const handle = this.active();
    if (!handle) return undefined;
    return buildPositionReport({
      kind: handle.kind,
      camera: handle.camera,
      profile: handle.profile,
      wireframe: this.wireframe.enabled,
      city: handle.city,
      surfaceHeight: handle.surfaceHeight,
      cab: handle.cab?.(),
      originUrl,
    });
  }

  telemetry(): RenderTelemetry {
    const handle = this.active();
    if (!handle) {
      return {
        active: false,
        fps1s: 0,
        fps10s: 0,
        frameMs: 0,
        p95Ms: 0,
        calls: 0,
        triangles: 0,
        lines: 0,
        points: 0,
        geometries: 0,
        textures: 0,
        programs: 0,
        dpr: 1,
        drawWidth: 0,
        drawHeight: 0,
        history: [],
      };
    }
    const c = this.latestCounters;
    return {
      active: true,
      kind: handle.kind,
      profile: handle.profile,
      fps1s: this.frameStats.fps1s,
      fps10s: this.frameStats.fps10s,
      frameMs: this.lastFrameMs,
      p95Ms: this.frameStats.p95Ms,
      calls: c.calls,
      triangles: c.triangles,
      lines: c.lines,
      points: c.points,
      geometries: c.geometries,
      textures: c.textures,
      programs: c.programs,
      dpr: c.dpr,
      drawWidth: c.drawWidth,
      drawHeight: c.drawHeight,
      gpu: c.gpu,
      gpuTotalMs: totalGpuMs(c.gpu),
      gpuQueueMs: c.gpuQueueMs,
      worldCounts: c.worldCounts,
      jsHeapMb: readJsHeapMb(),
      gpuInfo: this.readGpuInfo(handle.renderer),
      history: this.frameHistory,
    };
  }

  resetStats(): void {
    this.frameStats.reset();
    this.frameHistory.length = 0;
    this.lastFrameAt = undefined;
    this.lastFrameMs = 0;
    this.notify();
  }

  requestFrameCapture(): Promise<FrameCaptureResult> {
    if (!this.active()) {
      return Promise.reject(new Error("No active 3D scene"));
    }
    return new Promise((resolve, reject) => {
      const pending: PendingCapture = {
        resolve,
        reject,
        timer: setTimeout(() => {
          const index = this.pendingCaptures.indexOf(pending);
          if (index >= 0) this.pendingCaptures.splice(index, 1);
          reject(new Error("Timed out waiting for rendered frame"));
        }, CAPTURE_TIMEOUT_MS),
      };
      this.pendingCaptures.push(pending);
    });
  }

  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private readGpuInfo(renderer: WebGLRenderer): GpuReport | undefined {
    const cached = this.gpuCache.get(renderer);
    if (cached) return cached;
    try {
      const gl = renderer.getContext();
      if (!gl) return undefined;
      const report = gpuReport(gl as WebGL2RenderingContext);
      this.gpuCache.set(renderer, report);
      return report;
    } catch {
      return undefined;
    }
  }

  private rejectPendingCaptures(error: Error): void {
    for (const pending of this.pendingCaptures.splice(0)) {
      clearTimeout(pending.timer);
      pending.reject(error);
    }
  }

  private notify(): void {
    for (const listener of this.listeners) listener();
  }
}

export const devBridge = new DevBridge();
