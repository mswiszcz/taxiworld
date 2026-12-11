import type { CityData } from "@taxiworld/shared";
import { Vector3, type PerspectiveCamera } from "three";
import { podiumWorldCameraPose } from "../../game/podiumFlight.ts";
import { podiumCameraFrame, resolvePodiumAnchor } from "../../game/podiumLayout.ts";
import { CAMERA_DEFAULTS, fly, steer, type CameraParams } from "../cameraParams.ts";
import { isTyping } from "../devPanel.ts";
import type { CameraMode } from "./types.ts";

const FLY_SPEED = 30;
const BOOST = 4;
const DRAG_DEGREES_PER_PIXEL = 0.2;
const SHADOW_FOCUS_AHEAD = 40;
const DRAG_THRESHOLD_PX = 3;
const TOPDOWN_MIN_HEIGHT = 28;
const TOPDOWN_MAX_HEIGHT = 1200;

export type SurfaceHeightFn = (x: number, y: number) => number;

export interface CameraCanvasLike {
  addEventListener(type: string, listener: EventListenerOrEventListenerObject): void;
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject): void;
  setPointerCapture?(pointerId: number): void;
  releasePointerCapture?(pointerId: number): void;
  hasPointerCapture?(pointerId: number): boolean;
}

export class EditorCameraController {
  mode: CameraMode = "fly";
  params: CameraParams = { ...CAMERA_DEFAULTS };

  private topdownHeight = 90;
  private savedFlyParams: CameraParams = { ...CAMERA_DEFAULTS };
  private readonly held = new Set<string>();
  private readonly dir = new Vector3();
  private readonly focusVec = new Vector3();
  private pendingDrag: {
    mode: "rotate" | "pan";
    startX: number;
    startY: number;
    pointerId: number;
  } | null = null;
  private draggingMode: "rotate" | "pan" | null = null;
  private isGizmoDragging: () => boolean = () => false;
  private readonly cleanup: (() => void)[] = [];

  constructor(
    private readonly canvas: CameraCanvasLike,
    private readonly camera: PerspectiveCamera,
    private readonly keyTarget: EventTarget | undefined = typeof window !== "undefined"
      ? window
      : undefined,
  ) {
    this.bindEvents();
  }

  setGizmoDraggingGuard(guard: () => boolean): void {
    this.isGizmoDragging = guard;
  }

  init(params: CameraParams): void {
    this.params = { ...params };
    this.savedFlyParams = { ...params };
  }

  setMode(
    next: CameraMode,
    city?: Pick<CityData, "origin" | "landmarks" | "spawnPoints" | "podium">,
    surfaceHeightAt?: SurfaceHeightFn,
    viewport?: { width: number; height: number },
  ): void {
    const prevMode = this.mode;
    if (prevMode === "fly" && next !== "fly") {
      this.savedFlyParams = { ...this.params };
    }
    this.mode = next;

    if (next === "fly") {
      if (prevMode === "topdown") {
        // Keep the XZ spot panned to in top-down view while restoring fly altitude/angles.
        this.params = {
          ...this.savedFlyParams,
          x: this.params.x,
          y: this.params.y,
        };
      } else {
        this.params = { ...this.savedFlyParams };
      }
      return;
    }

    if (next === "topdown") {
      this.topdownHeight = Math.max(
        TOPDOWN_MIN_HEIGHT,
        Math.min(TOPDOWN_MAX_HEIGHT, Math.max(90, this.params.h)),
      );
      this.params = {
        ...this.params,
        yaw: 90,
        pitch: -89,
      };
      return;
    }

    if (next === "podium" && city && surfaceHeightAt && viewport) {
      const anchor = resolvePodiumAnchor(city, surfaceHeightAt);
      const frame = podiumWorldCameraPose(
        anchor,
        podiumCameraFrame(viewport.width, viewport.height),
      );
      this.camera.fov = frame.fov;
      this.camera.updateProjectionMatrix();
      this.camera.position.set(...frame.position);
      this.camera.lookAt(...frame.target);
      const ground = surfaceHeightAt(frame.position[0], -frame.position[2]);
      this.params = {
        ...this.params,
        x: frame.position[0],
        y: -frame.position[2],
        h: Math.max(0.5, Math.min(600, frame.position[1] - ground)),
        fov: frame.fov,
      };
    }
  }

  focusOn(x: number, y: number, z: number, surfaceHeightAt: SurfaceHeightFn, distance = 28): void {
    if (this.mode === "podium") {
      this.mode = "fly";
    }
    if (this.mode === "topdown") {
      this.params = { ...this.params, x, y };
      this.topdownHeight = Math.max(
        TOPDOWN_MIN_HEIGHT,
        Math.min(TOPDOWN_MAX_HEIGHT, Math.max(z - surfaceHeightAt(x, y) + 65, this.topdownHeight)),
      );
      return;
    }
    this.lookDirection(this.params.yaw, this.params.pitch, this.dir);
    const nextX = x - this.dir.x * distance;
    const nextY = y + this.dir.z * distance;
    const eyeZ = z - this.dir.y * distance;
    const nextH = Math.max(0.5, Math.min(600, eyeZ - surfaceHeightAt(nextX, nextY)));
    this.params = {
      ...this.params,
      x: nextX,
      y: nextY,
      h: nextH,
    };
  }

  teleportTo(x: number, y: number): void {
    if (this.mode === "podium") {
      this.mode = "fly";
      this.params = {
        ...this.savedFlyParams,
        x,
        y,
      };
      return;
    }
    this.params = {
      ...this.params,
      x,
      y,
    };
  }

  step(dt: number, surfaceHeightAt: SurfaceHeightFn): Vector3 {
    if (this.mode === "podium") {
      this.camera.getWorldDirection(this.dir);
      return this.focusVec.copy(this.camera.position).addScaledVector(this.dir, 30);
    }

    const boost = this.held.has("ShiftLeft") || this.held.has("ShiftRight") ? BOOST : 1;
    const fwd =
      (this.held.has("KeyW") || this.held.has("ArrowUp") ? 1 : 0) -
      (this.held.has("KeyS") || this.held.has("ArrowDown") ? 1 : 0);
    const strafe =
      (this.held.has("KeyD") || this.held.has("ArrowRight") ? 1 : 0) -
      (this.held.has("KeyA") || this.held.has("ArrowLeft") ? 1 : 0);
    const rise =
      (this.held.has("KeyE") || this.held.has("Space") ? 1 : 0) -
      (this.held.has("KeyQ") || this.held.has("KeyC") ? 1 : 0);

    if (this.mode === "topdown") {
      const alt = Math.max(20, this.topdownHeight);
      const panSpeed = Math.max(30, alt * 0.85) * boost * dt;
      this.params = {
        ...this.params,
        x: this.params.x + strafe * panSpeed,
        y: this.params.y + fwd * panSpeed,
        yaw: 90,
        pitch: -89,
      };
      this.topdownHeight = Math.max(
        TOPDOWN_MIN_HEIGHT,
        Math.min(TOPDOWN_MAX_HEIGHT, this.topdownHeight + rise * alt * 0.8 * dt),
      );
    } else if (fwd || strafe || rise) {
      const speed = FLY_SPEED * boost * dt;
      this.params = fly(this.params, fwd * speed, strafe * speed, rise * speed);
    }

    return this.applyToCamera(surfaceHeightAt);
  }

  applyToCamera(surfaceHeightAt: SurfaceHeightFn): Vector3 {
    const ground = surfaceHeightAt(this.params.x, this.params.y);
    const yaw = this.mode === "topdown" ? 90 : this.params.yaw;
    const pitch = this.mode === "topdown" ? -89 : this.params.pitch;
    const h = this.mode === "topdown" ? this.topdownHeight : this.params.h;

    this.camera.fov = this.params.fov;
    this.camera.updateProjectionMatrix();
    this.camera.position.set(this.params.x, ground + h, -this.params.y);
    this.lookDirection(yaw, pitch, this.dir);
    this.focusVec.copy(this.camera.position).add(this.dir);
    this.camera.lookAt(this.focusVec);

    const yawRad = (yaw * Math.PI) / 180;
    return this.focusVec.set(
      this.params.x + Math.cos(yawRad) * SHADOW_FOCUS_AHEAD,
      ground,
      -(this.params.y + Math.sin(yawRad) * SHADOW_FOCUS_AHEAD),
    );
  }

  dispose(): void {
    for (const off of this.cleanup) off();
    this.cleanup.length = 0;
  }

  private lookDirection(yawDeg: number, pitchDeg: number, out: Vector3): Vector3 {
    const yaw = (yawDeg * Math.PI) / 180;
    const pitch = (pitchDeg * Math.PI) / 180;
    return out.set(
      Math.cos(pitch) * Math.cos(yaw),
      Math.sin(pitch),
      -Math.cos(pitch) * Math.sin(yaw),
    );
  }

  private bindEvents(): void {
    const on = (
      target: Pick<EventTarget, "addEventListener" | "removeEventListener">,
      type: string,
      handler: EventListener,
      options?: AddEventListenerOptions,
    ): void => {
      target.addEventListener(type, handler, options);
      this.cleanup.push(() => target.removeEventListener(type, handler, options));
    };

    if (this.keyTarget) {
      on(this.keyTarget, "keydown", (raw) => {
        const event = raw as KeyboardEvent;
        if (isTyping(event.target) || event.metaKey || event.ctrlKey || event.altKey) return;
        this.held.add(event.code);
      });
      on(this.keyTarget, "keyup", (raw) => {
        const event = raw as KeyboardEvent;
        this.held.delete(event.code);
      });
      on(this.keyTarget, "blur", () => {
        this.held.clear();
        this.pendingDrag = null;
        this.draggingMode = null;
      });
    }

    on(this.canvas, "contextmenu", (event) => event.preventDefault());
    on(this.canvas, "pointerdown", (raw) => {
      const event = raw as PointerEvent;
      if (this.isGizmoDragging()) return;

      if (event.button === 1) {
        this.pendingDrag = null;
        this.draggingMode = "pan";
        this.canvas.setPointerCapture?.(event.pointerId);
      } else if (event.button === 2 || (event.button === 0 && event.altKey)) {
        this.pendingDrag = null;
        this.draggingMode = this.mode === "topdown" ? "pan" : "rotate";
        this.canvas.setPointerCapture?.(event.pointerId);
      } else if (event.button === 0) {
        this.draggingMode = null;
        this.pendingDrag = {
          mode: this.mode === "topdown" ? "pan" : "rotate",
          startX: event.clientX,
          startY: event.clientY,
          pointerId: event.pointerId,
        };
      }
    });

    const clearDrag = (raw?: Event): void => {
      const event = raw as PointerEvent | undefined;
      if (event && this.canvas.hasPointerCapture?.(event.pointerId)) {
        this.canvas.releasePointerCapture?.(event.pointerId);
      }
      this.pendingDrag = null;
      this.draggingMode = null;
    };
    on(this.canvas, "pointerup", clearDrag);
    on(this.canvas, "pointercancel", clearDrag);

    on(this.canvas, "pointermove", (raw) => {
      const event = raw as PointerEvent;
      if (this.isGizmoDragging()) {
        this.pendingDrag = null;
        this.draggingMode = null;
        return;
      }

      if (!this.draggingMode && this.pendingDrag) {
        const dist = Math.hypot(
          event.clientX - this.pendingDrag.startX,
          event.clientY - this.pendingDrag.startY,
        );
        if (dist < DRAG_THRESHOLD_PX) return;
        this.draggingMode = this.pendingDrag.mode;
        this.canvas.setPointerCapture?.(this.pendingDrag.pointerId);
        this.pendingDrag = null;
      }

      if (!this.draggingMode) return;
      if (this.draggingMode === "rotate" && this.mode === "fly") {
        this.params = steer(
          this.params,
          -event.movementX * DRAG_DEGREES_PER_PIXEL,
          -event.movementY * DRAG_DEGREES_PER_PIXEL,
        );
      } else if (this.draggingMode === "pan") {
        if (this.mode === "topdown") {
          const scale = Math.max(0.08, this.topdownHeight * 0.0018);
          this.params = {
            ...this.params,
            x: this.params.x - event.movementX * scale,
            y: this.params.y + event.movementY * scale,
          };
        } else {
          const yawRad = (this.params.yaw * Math.PI) / 180;
          const rx = Math.sin(yawRad);
          const ry = -Math.cos(yawRad);
          const fx = Math.cos(yawRad);
          const fy = Math.sin(yawRad);
          this.params = {
            ...this.params,
            x: this.params.x - (rx * event.movementX - fx * event.movementY) * 0.15,
            y: this.params.y - (ry * event.movementX - fy * event.movementY) * 0.15,
          };
        }
      }
    });

    on(
      this.canvas,
      "wheel",
      (raw) => {
        const event = raw as WheelEvent;
        if (this.isGizmoDragging()) return;
        event.preventDefault();
        if (this.mode === "topdown") {
          const factor = 1 + event.deltaY * 0.001;
          this.topdownHeight = Math.max(
            TOPDOWN_MIN_HEIGHT,
            Math.min(TOPDOWN_MAX_HEIGHT, this.topdownHeight * factor),
          );
          return;
        }
        if (this.mode === "fly") {
          this.lookDirection(this.params.yaw, this.params.pitch, this.dir);
          const step = -event.deltaY * 0.06;
          this.params = {
            ...this.params,
            x: this.params.x + this.dir.x * step,
            y: this.params.y - this.dir.z * step,
            h: Math.max(0.5, Math.min(600, this.params.h + this.dir.y * step)),
          };
        }
      },
      { passive: false },
    );
  }
}
