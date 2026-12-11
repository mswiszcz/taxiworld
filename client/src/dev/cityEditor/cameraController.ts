import type { CityData, Vec2 } from "@taxiworld/shared";
import { Vector3, type PerspectiveCamera } from "three";
import { podiumWorldCameraPose } from "../../game/podiumFlight.ts";
import { podiumCameraFrame, resolvePodiumAnchor } from "../../game/podiumLayout.ts";
import { isTyping } from "../devPanel.ts";
import type { CameraMode } from "./types.ts";

const FLY_SPEED = 45;
const FLY_BOOST = 4;
const DRAG_DEGREES_PER_PIXEL = 0.22;
const TOPDOWN_MIN_HEIGHT = 28;
const TOPDOWN_MAX_HEIGHT = 1200;

export interface CameraPose {
  x: number;
  y: number;
  height: number;
  yaw: number;
  pitch: number;
  fov: number;
}

export class EditorCameraController {
  mode: CameraMode = "fly";
  pose: CameraPose = {
    x: 0,
    y: 0,
    height: 45,
    yaw: 90,
    pitch: -32,
    fov: 55,
  };

  private readonly held = new Set<string>();
  private readonly dir = new Vector3();
  private readonly focusVec = new Vector3();
  private readonly savedFlyPose: CameraPose = { ...this.pose };
  private draggingMode: "rotate" | "pan" | null = null;
  private isGizmoDragging: () => boolean = () => false;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly camera: PerspectiveCamera,
  ) {
    this.bindEvents();
  }

  setGizmoDraggingGuard(guard: () => boolean): void {
    this.isGizmoDragging = guard;
  }

  initFromSearch(
    search: string,
    defaultSpawn: Vec2,
    groundAt: (x: number, y: number) => number,
  ): void {
    const q = new URLSearchParams(search);
    const x = Number(q.get("x"));
    const y = Number(q.get("y"));
    const yaw = Number(q.get("yaw"));
    const pitch = Number(q.get("pitch"));
    const h = Number(q.get("h"));

    this.pose.x = Number.isFinite(x) ? x : defaultSpawn[0];
    this.pose.y = Number.isFinite(y) ? y : defaultSpawn[1];
    const ground = groundAt(this.pose.x, this.pose.y);
    this.pose.height = ground + (Number.isFinite(h) ? Math.max(4, h) : 35);
    this.pose.yaw = Number.isFinite(yaw) ? yaw : 90;
    this.pose.pitch = Number.isFinite(pitch) ? Math.max(-89, Math.min(89, pitch)) : -28;
    Object.assign(this.savedFlyPose, this.pose);
  }

  setMode(
    next: CameraMode,
    city?: Pick<CityData, "origin" | "landmarks" | "spawnPoints" | "podium">,
    groundAt?: (x: number, y: number) => number,
    viewport?: { width: number; height: number },
  ): void {
    if (this.mode === "fly" && next !== "fly") {
      Object.assign(this.savedFlyPose, this.pose);
    }
    this.mode = next;
    if (next === "fly") {
      Object.assign(this.pose, this.savedFlyPose);
    } else if (next === "topdown") {
      this.pose.yaw = 90;
      this.pose.pitch = -89;
      const g = groundAt ? groundAt(this.pose.x, this.pose.y) : 0;
      this.pose.height = Math.max(g + 90, Math.min(TOPDOWN_MAX_HEIGHT, this.pose.height));
    } else if (next === "podium" && city && groundAt && viewport) {
      const anchor = resolvePodiumAnchor(city, groundAt);
      const frame = podiumWorldCameraPose(
        anchor,
        podiumCameraFrame(viewport.width, viewport.height),
      );
      this.camera.fov = frame.fov;
      this.camera.updateProjectionMatrix();
      this.camera.position.set(...frame.position);
      this.camera.lookAt(...frame.target);
      this.pose.x = frame.position[0];
      this.pose.y = -frame.position[2];
      this.pose.height = frame.position[1];
      this.pose.fov = frame.fov;
    }
  }

  focusOn(x: number, y: number, z: number, distance = 28): void {
    if (this.mode === "podium") {
      this.mode = "fly";
    }
    if (this.mode === "topdown") {
      this.pose.x = x;
      this.pose.y = y;
      this.pose.height = Math.max(z + 65, this.pose.height);
      return;
    }
    this.lookDirection(this.dir);
    this.pose.x = x - this.dir.x * distance;
    this.pose.y = y + this.dir.z * distance;
    this.pose.height = z - this.dir.y * distance;
  }

  step(dt: number, groundAt: (x: number, y: number) => number): Vector3 {
    if (this.mode === "podium") {
      this.camera.getWorldDirection(this.dir);
      return this.focusVec.copy(this.camera.position).addScaledVector(this.dir, 30);
    }

    const boost = this.held.has("ShiftLeft") || this.held.has("ShiftRight") ? FLY_BOOST : 1;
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
      const ground = groundAt(this.pose.x, this.pose.y);
      const alt = Math.max(20, this.pose.height - ground);
      const panSpeed = Math.max(30, alt * 0.85) * boost * dt;
      this.pose.y += fwd * panSpeed;
      this.pose.x += strafe * panSpeed;
      this.pose.height = Math.max(
        ground + TOPDOWN_MIN_HEIGHT,
        Math.min(TOPDOWN_MAX_HEIGHT, this.pose.height + rise * alt * 0.8 * dt),
      );
      this.pose.yaw = 90;
      this.pose.pitch = -89;
    } else {
      const yawRad = (this.pose.yaw * Math.PI) / 180;
      const fx = Math.cos(yawRad);
      const fy = Math.sin(yawRad);
      const rx = Math.sin(yawRad);
      const ry = -Math.cos(yawRad);
      const move = FLY_SPEED * boost * dt;
      this.pose.x += (fx * fwd + rx * strafe) * move;
      this.pose.y += (fy * fwd + ry * strafe) * move;
      this.pose.height = Math.max(
        groundAt(this.pose.x, this.pose.y) + 1.2,
        this.pose.height + rise * move,
      );
    }

    this.applyToCamera();
    const yawRad = (this.pose.yaw * Math.PI) / 180;
    return this.focusVec.set(
      this.pose.x + Math.cos(yawRad) * 40,
      groundAt(this.pose.x, this.pose.y),
      -(this.pose.y + Math.sin(yawRad) * 40),
    );
  }

  applyToCamera(): void {
    this.camera.fov = this.pose.fov;
    this.camera.updateProjectionMatrix();
    this.camera.position.set(this.pose.x, this.pose.height, -this.pose.y);
    this.lookDirection(this.dir);
    this.focusVec.copy(this.camera.position).add(this.dir);
    this.camera.lookAt(this.focusVec);
  }

  private lookDirection(out: Vector3): Vector3 {
    const yaw = (this.pose.yaw * Math.PI) / 180;
    const pitch = (this.pose.pitch * Math.PI) / 180;
    return out.set(
      Math.cos(pitch) * Math.cos(yaw),
      Math.sin(pitch),
      -Math.cos(pitch) * Math.sin(yaw),
    );
  }

  private bindEvents(): void {
    window.addEventListener("keydown", (event) => {
      if (isTyping(event.target)) return;
      this.held.add(event.code);
    });
    window.addEventListener("keyup", (event) => {
      this.held.delete(event.code);
    });
    window.addEventListener("blur", () => {
      this.held.clear();
      this.draggingMode = null;
    });

    this.canvas.addEventListener("contextmenu", (event) => event.preventDefault());
    this.canvas.addEventListener("pointerdown", (event) => {
      if (this.isGizmoDragging()) return;
      if (event.button === 2 || event.button === 1 || (event.button === 0 && event.altKey)) {
        this.draggingMode = this.mode === "topdown" || event.button === 1 ? "pan" : "rotate";
        this.canvas.setPointerCapture(event.pointerId);
      }
    });
    this.canvas.addEventListener("pointerup", () => {
      this.draggingMode = null;
    });
    this.canvas.addEventListener("pointermove", (event) => {
      if (!this.draggingMode || this.isGizmoDragging()) return;
      if (this.draggingMode === "rotate" && this.mode === "fly") {
        this.pose.yaw -= event.movementX * DRAG_DEGREES_PER_PIXEL;
        this.pose.pitch = Math.max(
          -89,
          Math.min(89, this.pose.pitch - event.movementY * DRAG_DEGREES_PER_PIXEL),
        );
      } else if (this.draggingMode === "pan") {
        if (this.mode === "topdown") {
          const scale = Math.max(0.08, this.pose.height * 0.0018);
          this.pose.x -= event.movementX * scale;
          this.pose.y += event.movementY * scale;
        } else {
          const yawRad = (this.pose.yaw * Math.PI) / 180;
          const rx = Math.sin(yawRad);
          const ry = -Math.cos(yawRad);
          const fx = Math.cos(yawRad);
          const fy = Math.sin(yawRad);
          this.pose.x -= (rx * event.movementX - fx * event.movementY) * 0.15;
          this.pose.y -= (ry * event.movementX - fy * event.movementY) * 0.15;
        }
      }
    });
    this.canvas.addEventListener(
      "wheel",
      (event) => {
        if (this.isGizmoDragging()) return;
        event.preventDefault();
        if (this.mode === "topdown") {
          const factor = 1 + event.deltaY * 0.001;
          this.pose.height = Math.max(
            TOPDOWN_MIN_HEIGHT,
            Math.min(TOPDOWN_MAX_HEIGHT, this.pose.height * factor),
          );
          return;
        }
        if (this.mode === "fly") {
          this.lookDirection(this.dir);
          const step = -event.deltaY * 0.06;
          this.pose.x += this.dir.x * step;
          this.pose.y -= this.dir.z * step;
          this.pose.height += this.dir.y * step;
        }
      },
      { passive: false },
    );
  }
}
