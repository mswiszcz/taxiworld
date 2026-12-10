import type { CityData, EffectKind, ItemId } from "@taxiworld/shared";
import { Vector2, type PerspectiveCamera, type Scene, type WebGLRenderer } from "three";
import type { PassTimes } from "../render/passTimer.ts";
import type { ProfileName } from "./cameraParams.ts";
import { gpuReport, type GpuReport } from "./crowdGpu.ts";
import { FrameStats } from "./crowdStats.ts";
import { totalGpuMs, type RenderTelemetry, type WorldCounts } from "./perfStats.ts";
import { buildPositionReport, type DevCabPose, type PositionReport } from "./positionInfo.ts";
import { WireframeController } from "./wireframe.ts";

const HISTORY_LIMIT = 90;
const CAPTURE_TIMEOUT_MS = 500;
const MAX_FRAME_GAP_MS = 1000;
const BYTES_PER_MB = 1024 * 1024;

export interface DevPowerState {
  item: ItemId | null;
  effects: readonly { kind: EffectKind; remaining: number }[];
  hasFare: boolean;
}

export interface DevPowerController {
  grant(item: ItemId): void;
  trigger(item: ItemId): void;
  clear(): void;
  fillNitro(): void;
  state(): DevPowerState | undefined;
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

export class DevBridge {
  readonly wireframe = new WireframeController();
  private readonly handles: DevSceneHandle[] = [];
  private readonly frameStats = new FrameStats();
  private readonly frameHistory: number[] = [];
  private readonly gpuCache = new WeakMap<WebGLRenderer, GpuReport>();
  private readonly listeners = new Set<() => void>();
  private readonly pendingCaptures: PendingCapture[] = [];
  private readonly scratchSize = new Vector2();
  private lastFrameAt: number | undefined;
  private lastFrameMs = 0;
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
    worldCounts: undefined as WorldCounts | undefined,
  };

  active(): DevSceneHandle | undefined {
    return this.handles.at(-1);
  }

  powers(): DevPowerController | undefined {
    return this.active()?.powers?.();
  }

  register(handle: DevSceneHandle): () => void {
    this.handles.push(handle);
    this.lastFrameAt = undefined;
    this.notify();
    let removed = false;
    return () => {
      if (removed) return;
      removed = true;
      const index = this.handles.indexOf(handle);
      if (index >= 0) this.handles.splice(index, 1);
      if (this.handles.length === 0) {
        this.wireframe.restore();
        this.rejectPendingCaptures(new Error("Active 3D scene closed"));
      }
      this.lastFrameAt = undefined;
      this.notify();
    };
  }

  beforeRender(handle: DevSceneHandle): void {
    if (handle !== this.active()) return;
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

    const { info } = handle.renderer;
    handle.renderer.getDrawingBufferSize(this.scratchSize);
    this.latestCounters = {
      calls: info.render.calls,
      triangles: info.render.triangles,
      lines: info.render.lines,
      points: info.render.points,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
      programs: info.programs?.length ?? 0,
      dpr: handle.renderer.getPixelRatio(),
      drawWidth: this.scratchSize.x,
      drawHeight: this.scratchSize.y,
      gpu: handle.passTimer?.(),
      worldCounts: handle.worldCounts?.(),
    };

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
