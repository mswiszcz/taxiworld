import { Vector3, type PerspectiveCamera } from "three";
import { isTyping } from "./devPanel.ts";
import type { DevCabPose } from "./positionInfo.ts";

export type CameraRigMode = "free" | "track" | "orbit" | "dolly";
export type CameraInputMode = "camera" | "drive";
export type DollyEasing = "smooth" | "linear" | "easeIn" | "easeOut";

export interface CameraKeyframe {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  fov: number;
}

export interface OrbitConfig {
  distance: number;
  yaw: number;
  pitch: number;
  autoSpeedDeg: number;
}

export interface DollyConfig {
  a?: CameraKeyframe;
  b?: CameraKeyframe;
  duration: number;
  easing: DollyEasing;
  loop: boolean;
  trackCab: boolean;
  playing: boolean;
  progress: number;
}

const DEG = Math.PI / 180;
const MAX_PITCH = 88 * DEG;
const MAX_ROLL = 35 * DEG;
const MIN_FOV = 18;
const MAX_FOV = 105;
const MIN_SPEED = 2;
const MAX_SPEED = 120;
const MIN_ORBIT_DIST = 3.5;
const MAX_ORBIT_DIST = 70;
const DRAG_RAD_PER_PX = 0.0045;
const PAN_METRES_PER_PX = 0.03;
const ROLL_SPEED_RAD = 0.9;
const BOOST_MULT = 3.2;
const SLOW_MULT = 0.25;
const DETACHED_NEAR = 0.45;
const CAB_AIM_LIFT = 1.15;

const dirScratch = new Vector3();
const fromScratch = new Vector3();
const toScratch = new Vector3();

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

export function wrapAngle(rad: number): number {
  const twoPi = Math.PI * 2;
  return ((((rad + Math.PI) % twoPi) + twoPi) % twoPi) - Math.PI;
}

export function shortestAngleDelta(from: number, to: number): number {
  return wrapAngle(to - from);
}

export function evalEasing(t: number, mode: DollyEasing): number {
  const u = clamp(t, 0, 1);
  switch (mode) {
    case "linear":
      return u;
    case "easeIn":
      return u * u * u;
    case "easeOut": {
      const inv = 1 - u;
      return 1 - inv * inv * inv;
    }
    case "smooth":
      return u * u * (3 - 2 * u);
  }
}

export function interpolateKeyframe(
  a: CameraKeyframe,
  b: CameraKeyframe,
  t: number,
  easing: DollyEasing,
): CameraKeyframe {
  const k = evalEasing(t, easing);
  return {
    x: a.x + (b.x - a.x) * k,
    y: a.y + (b.y - a.y) * k,
    z: a.z + (b.z - a.z) * k,
    yaw: wrapAngle(a.yaw + shortestAngleDelta(a.yaw, b.yaw) * k),
    pitch: a.pitch + (b.pitch - a.pitch) * k,
    roll: a.roll + (b.roll - a.roll) * k,
    fov: a.fov + (b.fov - a.fov) * k,
  };
}

export function lookAtAngles(from: Vector3, to: Vector3): { yaw: number; pitch: number } {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-6) return { yaw: 0, pitch: 0 };
  return {
    yaw: Math.atan2(-dx / len, -dz / len),
    pitch: clamp(Math.asin(clamp(dy / len, -1, 1)), -MAX_PITCH, MAX_PITCH),
  };
}

export function poseFromCamera(camera: PerspectiveCamera): CameraKeyframe {
  camera.getWorldDirection(dirScratch);
  const yaw = Math.atan2(-dirScratch.x, -dirScratch.z);
  const pitch = clamp(Math.asin(clamp(dirScratch.y, -1, 1)), -MAX_PITCH, MAX_PITCH);
  const roll = camera.rotation.order === "YXZ" ? clamp(camera.rotation.z, -MAX_ROLL, MAX_ROLL) : 0;
  return {
    x: camera.position.x,
    y: camera.position.y,
    z: camera.position.z,
    yaw,
    pitch,
    roll,
    fov: clamp(camera.fov, MIN_FOV, MAX_FOV),
  };
}

export function applyPoseToCamera(camera: PerspectiveCamera, pose: CameraKeyframe): void {
  camera.position.set(pose.x, pose.y, pose.z);
  camera.rotation.order = "YXZ";
  camera.rotation.set(pose.pitch, pose.yaw, pose.roll, "YXZ");
  if (Math.abs(camera.fov - pose.fov) > 1e-4) {
    camera.fov = pose.fov;
    camera.updateProjectionMatrix();
  }
}

export function cabSceneTarget(cab: DevCabPose, out = toScratch): Vector3 {
  return out.set(cab.x, cab.z + CAB_AIM_LIFT, -cab.y);
}

function clonePose(pose: CameraKeyframe): CameraKeyframe {
  return { ...pose };
}

function dampFactor(smoothing: number, dt: number): number {
  if (smoothing <= 0.01) return 1;
  const rate = 38 * (1 - smoothing) + 3.2 * smoothing;
  return 1 - Math.exp(-rate * Math.max(0, dt));
}

export class FreeCameraRig {
  mode: CameraRigMode = "free";
  flySpeed = 24;
  smoothing = 0.35;
  readonly orbit: OrbitConfig = {
    distance: 11,
    yaw: 0,
    pitch: -14 * DEG,
    autoSpeedDeg: 18,
  };
  readonly dolly: DollyConfig = {
    duration: 5,
    easing: "smooth",
    loop: false,
    trackCab: false,
    playing: false,
    progress: 0,
  };

  private target: CameraKeyframe = {
    x: 0,
    y: 8,
    z: 0,
    yaw: 0,
    pitch: -0.2,
    roll: 0,
    fov: 60,
  };
  private current: CameraKeyframe = clonePose(this.target);
  private readonly held = new Set<string>();
  private boundCanvas: HTMLCanvasElement | undefined;
  private savedCamera:
    | {
        camera: PerspectiveCamera;
        near: number;
        fov: number;
        order: PerspectiveCamera["rotation"]["order"];
      }
    | undefined;
  private dragPointerId: number | undefined;
  private dragPan = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private keysInstalled = false;
  private allowKeysNow = false;
  onDollyComplete?: () => void;

  get pose(): Readonly<CameraKeyframe> {
    return this.current;
  }

  get fov(): number {
    return this.target.fov;
  }

  setFov(fov: number): void {
    this.target.fov = clamp(fov, MIN_FOV, MAX_FOV);
  }

  get rollDeg(): number {
    return this.target.roll / DEG;
  }

  setRollDeg(deg: number): void {
    this.target.roll = clamp(deg * DEG, -MAX_ROLL, MAX_ROLL);
  }

  setFlySpeed(speed: number): void {
    this.flySpeed = clamp(speed, MIN_SPEED, MAX_SPEED);
  }

  setSmoothing(smoothing: number): void {
    this.smoothing = clamp(smoothing, 0, 0.95);
  }

  setKeyboardEnabled(enabled: boolean): void {
    this.allowKeysNow = enabled;
    if (!enabled) this.held.clear();
  }

  setMode(mode: CameraRigMode, cab?: DevCabPose): void {
    this.mode = mode;
    if (mode === "orbit" && cab) {
      const focus = cabSceneTarget(cab, toScratch);
      fromScratch.set(this.current.x, this.current.y, this.current.z);
      const offset = fromScratch.sub(focus);
      const dist = offset.length();
      this.orbit.distance = clamp(dist > 1 ? dist : 11, MIN_ORBIT_DIST, MAX_ORBIT_DIST);
      const angles = lookAtAngles(
        fromScratch.set(this.current.x, this.current.y, this.current.z),
        focus,
      );
      this.orbit.yaw = angles.yaw;
      this.orbit.pitch = clamp(angles.pitch, -MAX_PITCH, 60 * DEG);
    }
    if (mode !== "dolly") {
      this.dolly.playing = false;
    }
  }

  captureKeyframe(slot: "a" | "b"): CameraKeyframe {
    const snap = clonePose(this.current);
    this.dolly[slot] = snap;
    return snap;
  }

  playDolly(): boolean {
    if (!this.dolly.a || !this.dolly.b) return false;
    this.mode = "dolly";
    this.dolly.progress = 0;
    this.dolly.playing = true;
    this.target = clonePose(this.dolly.a);
    this.current = clonePose(this.dolly.a);
    return true;
  }

  stopDolly(): void {
    this.dolly.playing = false;
  }

  snapBehindCab(cab: DevCabPose): void {
    const dist = 10;
    const height = 3.2;
    const backX = cab.x - Math.cos(cab.heading) * dist;
    const backY = cab.y - Math.sin(cab.heading) * dist;
    const camPos = fromScratch.set(backX, cab.z + height, -backY);
    const look = cabSceneTarget(cab, toScratch);
    const { yaw, pitch } = lookAtAngles(camPos, look);
    this.target = {
      x: camPos.x,
      y: camPos.y,
      z: camPos.z,
      yaw,
      pitch,
      roll: 0,
      fov: this.target.fov,
    };
    this.current = clonePose(this.target);
    if (this.mode === "orbit") {
      this.orbit.distance = dist;
      this.orbit.yaw = yaw;
      this.orbit.pitch = pitch;
    }
  }

  attach(camera: PerspectiveCamera, canvas: HTMLCanvasElement, cab?: DevCabPose): void {
    this.detach();
    this.savedCamera = {
      camera,
      near: camera.near,
      fov: camera.fov,
      order: camera.rotation.order,
    };
    camera.near = Math.min(camera.near, DETACHED_NEAR);
    camera.updateProjectionMatrix();
    this.target = poseFromCamera(camera);
    this.current = clonePose(this.target);
    if (cab) {
      const focus = cabSceneTarget(cab, toScratch);
      fromScratch.set(this.current.x, this.current.y, this.current.z);
      this.orbit.distance = clamp(fromScratch.distanceTo(focus), MIN_ORBIT_DIST, MAX_ORBIT_DIST);
      const angles = lookAtAngles(fromScratch, focus);
      this.orbit.yaw = angles.yaw;
      this.orbit.pitch = clamp(angles.pitch, -MAX_PITCH, 60 * DEG);
    }
    this.bindCanvas(canvas);
    this.allowKeysNow = true;
    this.installKeys();
  }

  detach(): void {
    this.dolly.playing = false;
    this.allowKeysNow = false;
    this.held.clear();
    this.dragPointerId = undefined;
    this.unbindCanvas();
    this.uninstallKeys();
    if (this.savedCamera) {
      const { camera, near, fov, order } = this.savedCamera;
      camera.near = near;
      camera.fov = fov;
      camera.rotation.order = order;
      camera.rotation.z = 0;
      camera.updateProjectionMatrix();
      this.savedCamera = undefined;
    }
  }

  update(
    camera: PerspectiveCamera,
    realDt: number,
    cab: DevCabPose | undefined,
    allowKeyboard: boolean,
  ): void {
    this.allowKeysNow = allowKeyboard;
    if (!allowKeyboard && this.held.size > 0) this.held.clear();

    const dt = clamp(realDt, 0, 0.1);
    if (this.mode === "dolly" && this.dolly.a && this.dolly.b) {
      this.stepDolly(dt, cab);
    } else if (this.mode === "orbit" && cab) {
      this.stepOrbit(dt, cab, allowKeyboard);
    } else {
      if (allowKeyboard) this.stepKeyboard(dt);
      if (this.mode === "track" && cab) {
        fromScratch.set(this.target.x, this.target.y, this.target.z);
        const angles = lookAtAngles(fromScratch, cabSceneTarget(cab, toScratch));
        this.target.yaw = angles.yaw;
        this.target.pitch = angles.pitch;
      }
    }

    const alpha = this.mode === "dolly" && this.dolly.playing ? 1 : dampFactor(this.smoothing, dt);
    this.current.x += (this.target.x - this.current.x) * alpha;
    this.current.y += (this.target.y - this.current.y) * alpha;
    this.current.z += (this.target.z - this.current.z) * alpha;
    this.current.yaw = wrapAngle(
      this.current.yaw + shortestAngleDelta(this.current.yaw, this.target.yaw) * alpha,
    );
    this.current.pitch += (this.target.pitch - this.current.pitch) * alpha;
    this.current.roll += (this.target.roll - this.current.roll) * alpha;
    this.current.fov += (this.target.fov - this.current.fov) * alpha;

    applyPoseToCamera(camera, this.current);
  }

  private stepDolly(dt: number, cab: DevCabPose | undefined): void {
    const { a, b } = this.dolly;
    if (!a || !b) return;
    if (this.dolly.playing) {
      const step = dt / Math.max(0.25, this.dolly.duration);
      this.dolly.progress += step;
      if (this.dolly.progress >= 1) {
        if (this.dolly.loop) {
          this.dolly.progress %= 1;
        } else {
          this.dolly.progress = 1;
          this.dolly.playing = false;
          this.onDollyComplete?.();
        }
      }
    }
    const pose = interpolateKeyframe(a, b, this.dolly.progress, this.dolly.easing);
    if (this.dolly.trackCab && cab) {
      fromScratch.set(pose.x, pose.y, pose.z);
      const angles = lookAtAngles(fromScratch, cabSceneTarget(cab, toScratch));
      pose.yaw = angles.yaw;
      pose.pitch = angles.pitch;
    }
    this.target = pose;
  }

  private stepOrbit(dt: number, cab: DevCabPose, allowKeyboard: boolean): void {
    if (Math.abs(this.orbit.autoSpeedDeg) > 0.01) {
      this.orbit.yaw = wrapAngle(this.orbit.yaw + this.orbit.autoSpeedDeg * DEG * dt);
    }
    if (allowKeyboard) {
      const zoomAxis = this.axis("KeyS", "KeyW") + this.axis("ArrowDown", "ArrowUp");
      const yawAxis = this.axis("KeyD", "KeyA") + this.axis("ArrowRight", "ArrowLeft");
      const pitchAxis = this.axis("KeyE", "KeyQ");
      const mult = this.speedMultiplier();
      if (zoomAxis) {
        this.orbit.distance = clamp(
          this.orbit.distance + zoomAxis * this.flySpeed * 0.5 * mult * dt,
          MIN_ORBIT_DIST,
          MAX_ORBIT_DIST,
        );
      }
      if (yawAxis) {
        this.orbit.yaw = wrapAngle(this.orbit.yaw - yawAxis * 1.4 * mult * dt);
      }
      if (pitchAxis) {
        this.orbit.pitch = clamp(this.orbit.pitch - pitchAxis * 1.0 * dt, -MAX_PITCH, 55 * DEG);
      }
      this.stepRollKeys(dt);
    }
    const focus = cabSceneTarget(cab, toScratch);
    const cosP = Math.cos(this.orbit.pitch);
    const fx = -Math.sin(this.orbit.yaw) * cosP;
    const fy = Math.sin(this.orbit.pitch);
    const fz = -Math.cos(this.orbit.yaw) * cosP;
    this.target.x = focus.x - fx * this.orbit.distance;
    this.target.y = Math.max(0.4, focus.y - fy * this.orbit.distance);
    this.target.z = focus.z - fz * this.orbit.distance;
    this.target.yaw = this.orbit.yaw;
    this.target.pitch = this.orbit.pitch;
  }

  private stepKeyboard(dt: number): void {
    const forward = this.axis("KeyW", "KeyS") + this.axis("ArrowUp", "ArrowDown");
    const right = this.axis("KeyD", "KeyA") + this.axis("ArrowRight", "ArrowLeft");
    const up = this.axis("KeyE", "KeyQ") + this.axis("Space", "KeyC");
    const speed = this.flySpeed * this.speedMultiplier() * dt;
    if (forward || right || up) {
      const cosP = Math.cos(this.target.pitch);
      const fx = -Math.sin(this.target.yaw) * cosP;
      const fy = Math.sin(this.target.pitch);
      const fz = -Math.cos(this.target.yaw) * cosP;
      const rx = Math.cos(this.target.yaw);
      const rz = -Math.sin(this.target.yaw);
      const moveX = fx * forward + rx * right;
      const moveY = fy * forward + up;
      const moveZ = fz * forward + rz * right;
      const len = Math.hypot(moveX, moveY, moveZ);
      const scale = len > 1 ? speed / len : speed;
      this.target.x += moveX * scale;
      this.target.y += moveY * scale;
      this.target.z += moveZ * scale;
    }
    this.stepRollKeys(dt);
  }

  private stepRollKeys(dt: number): void {
    const rollAxis = this.axis("KeyZ", "KeyX");
    if (rollAxis) {
      this.target.roll = clamp(
        this.target.roll + rollAxis * ROLL_SPEED_RAD * dt,
        -MAX_ROLL,
        MAX_ROLL,
      );
    }
  }

  private axis(positive: string, negative: string): number {
    return (this.held.has(positive) ? 1 : 0) - (this.held.has(negative) ? 1 : 0);
  }

  private speedMultiplier(): number {
    if (this.held.has("ShiftLeft") || this.held.has("ShiftRight")) return BOOST_MULT;
    if (this.held.has("ControlLeft") || this.held.has("ControlRight")) return SLOW_MULT;
    return 1;
  }

  private bindCanvas(canvas: HTMLCanvasElement): void {
    this.boundCanvas = canvas;
    canvas.addEventListener("pointerdown", this.onPointerDown);
    canvas.addEventListener("pointermove", this.onPointerMove);
    canvas.addEventListener("pointerup", this.onPointerUp);
    canvas.addEventListener("pointercancel", this.onPointerUp);
    canvas.addEventListener("wheel", this.onWheel, { passive: false });
    canvas.addEventListener("contextmenu", this.onContextMenu);
  }

  private unbindCanvas(): void {
    if (!this.boundCanvas) return;
    this.boundCanvas.removeEventListener("pointerdown", this.onPointerDown);
    this.boundCanvas.removeEventListener("pointermove", this.onPointerMove);
    this.boundCanvas.removeEventListener("pointerup", this.onPointerUp);
    this.boundCanvas.removeEventListener("pointercancel", this.onPointerUp);
    this.boundCanvas.removeEventListener("wheel", this.onWheel);
    this.boundCanvas.removeEventListener("contextmenu", this.onContextMenu);
    this.boundCanvas = undefined;
  }

  private installKeys(): void {
    if (this.keysInstalled || typeof window === "undefined") return;
    this.keysInstalled = true;
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("blur", this.onBlur);
  }

  private uninstallKeys(): void {
    if (!this.keysInstalled || typeof window === "undefined") return;
    this.keysInstalled = false;
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("blur", this.onBlur);
  }

  private readonly onContextMenu = (event: MouseEvent): void => {
    event.preventDefault();
  };

  private readonly onPointerDown = (event: PointerEvent): void => {
    if (this.dragPointerId !== undefined) return;
    this.dragPointerId = event.pointerId;
    this.dragPan = event.button === 1 || event.shiftKey;
    this.lastPointerX = event.clientX;
    this.lastPointerY = event.clientY;
    try {
      this.boundCanvas?.setPointerCapture(event.pointerId);
    } catch {
      // Synthetic pointer events in tests may not support capture.
    }
  };

  private readonly onPointerMove = (event: PointerEvent): void => {
    if (this.dragPointerId !== event.pointerId) return;
    const dx = event.clientX - this.lastPointerX;
    const dy = event.clientY - this.lastPointerY;
    this.lastPointerX = event.clientX;
    this.lastPointerY = event.clientY;
    if (this.mode === "dolly" && this.dolly.playing) return;
    if (this.mode === "orbit") {
      this.orbit.yaw = wrapAngle(this.orbit.yaw - dx * DRAG_RAD_PER_PX);
      this.orbit.pitch = clamp(this.orbit.pitch - dy * DRAG_RAD_PER_PX, -MAX_PITCH, 55 * DEG);
      return;
    }
    if (this.dragPan) {
      const rx = Math.cos(this.target.yaw);
      const rz = -Math.sin(this.target.yaw);
      const scale = PAN_METRES_PER_PX * (this.flySpeed / 20);
      this.target.x -= rx * dx * scale;
      this.target.z -= rz * dx * scale;
      this.target.y += dy * scale;
      return;
    }
    this.target.yaw = wrapAngle(this.target.yaw - dx * DRAG_RAD_PER_PX);
    this.target.pitch = clamp(this.target.pitch - dy * DRAG_RAD_PER_PX, -MAX_PITCH, MAX_PITCH);
  };

  private readonly onPointerUp = (event: PointerEvent): void => {
    if (this.dragPointerId !== event.pointerId) return;
    this.dragPointerId = undefined;
    try {
      this.boundCanvas?.releasePointerCapture(event.pointerId);
    } catch {
      // Ignore release errors when pointer wasn't captured.
    }
  };

  private readonly onWheel = (event: WheelEvent): void => {
    event.preventDefault();
    const delta = Math.sign(event.deltaY);
    if (!delta) return;
    if (event.shiftKey) {
      this.setFlySpeed(this.flySpeed * (delta < 0 ? 1.15 : 1 / 1.15));
    } else if (this.mode === "orbit") {
      this.orbit.distance = clamp(
        this.orbit.distance * (delta > 0 ? 1.1 : 1 / 1.1),
        MIN_ORBIT_DIST,
        MAX_ORBIT_DIST,
      );
    } else {
      this.setFov(this.target.fov + delta * 2.5);
    }
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (!this.allowKeysNow || event.altKey || event.metaKey || isTyping(event.target)) return;
    if (event.code === "KeyR" && !event.repeat) {
      this.target.roll = 0;
      event.preventDefault();
      return;
    }
    this.held.add(event.code);
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    this.held.delete(event.code);
  };

  private readonly onBlur = (): void => {
    this.held.clear();
  };
}
