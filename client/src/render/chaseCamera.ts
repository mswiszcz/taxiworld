import { MathUtils, Vector3, type PerspectiveCamera } from "three";
import { wrapAngle } from "../game/angles.ts";
import { CameraBoom, type GroundAt } from "./cameraBoom.ts";
import type { CameraObstacles, Point3 } from "./cameraObstacles.ts";
import { toScene } from "./coords.ts";

const DISTANCE = 9;
const MAX_LAG = 1;
const HEIGHT = 3.2;
const AIR_HEIGHT = 2.1;
const AIR_LOOK_LIFT = 1.4;
const LOOK_AHEAD = 10;
const LOOK_HEIGHT = 1;
const BASE_FOV = 50;
const MAX_FOV = 56;
const KICK_FOV = 9;
const KICK_DECAY = 3.5;
const SHAKE_DECAY = 6;
const SHAKE_METRES = 0.18;
const TOP_SPEED = 45;
const SMOOTH_RATE = 6;
const AIR_RATE = 3;
const YAW_RATE = 4;
const PIVOT_HEIGHT = 1.5;

export interface ChasePose {
  x: number;
  y: number;
  z: number;
  heading: number;
}

export class ChaseCamera {
  private yaw: number | undefined;
  private speedRatio = 0;
  private air = 0;
  private fovKick = 0;
  private shake = 0;
  private readonly target = new Vector3();
  private readonly pivot: Point3 = { x: 0, y: 0, z: 0 };
  private readonly desired: Point3 = { x: 0, y: 0, z: 0 };
  private readonly placed: Point3 = { x: 0, y: 0, z: 0 };
  private readonly boom: CameraBoom;
  private readonly calm = window.matchMedia("(prefers-reduced-motion: reduce)");

  constructor(
    private readonly camera: PerspectiveCamera,
    ground: GroundAt = () => -Infinity,
    obstacles?: CameraObstacles,
  ) {
    this.boom = new CameraBoom(obstacles, ground);
  }

  kick(fov: number, shake: number): void {
    this.fovKick = Math.max(this.fovKick, fov);
    if (!this.calm.matches) this.shake = Math.max(this.shake, shake);
  }

  update(pose: ChasePose, speed: number, dt: number, airborne = false): void {
    const blend = 1 - Math.exp(-SMOOTH_RATE * dt);
    this.yaw =
      this.yaw === undefined ? pose.heading : approachAngle(this.yaw, pose.heading, YAW_RATE, dt);
    this.speedRatio = MathUtils.lerp(
      this.speedRatio,
      Math.min(Math.abs(speed) / TOP_SPEED, 1),
      blend,
    );
    this.air = MathUtils.lerp(this.air, airborne ? 1 : 0, 1 - Math.exp(-AIR_RATE * dt));
    this.fovKick *= Math.exp(-KICK_DECAY * dt);
    this.shake *= Math.exp(-SHAKE_DECAY * dt);

    const back = DISTANCE + MAX_LAG * this.speedRatio;
    const cos = Math.cos(this.yaw);
    const sin = Math.sin(this.yaw);
    Object.assign(this.pivot, { x: pose.x, y: pose.y, z: pose.z + PIVOT_HEIGHT });
    Object.assign(this.desired, {
      x: pose.x - cos * back,
      y: pose.y - sin * back,
      z: pose.z + MathUtils.lerp(HEIGHT, AIR_HEIGHT, this.air),
    });
    const { x, y, z } = this.boom.place(this.pivot, this.desired, dt, this.placed);
    toScene(x, y, z, this.camera.position);
    toScene(
      pose.x + cos * LOOK_AHEAD,
      pose.y + sin * LOOK_AHEAD,
      pose.z + LOOK_HEIGHT + AIR_LOOK_LIFT * this.air,
      this.target,
    );
    if (this.shake > 0.01) {
      const jitter = this.shake * SHAKE_METRES;
      this.camera.position.x += (Math.random() - 0.5) * jitter;
      this.camera.position.y += (Math.random() - 0.5) * jitter;
    }
    this.camera.lookAt(this.target);
    this.camera.fov = MathUtils.lerp(BASE_FOV, MAX_FOV, this.speedRatio) + KICK_FOV * this.fovKick;
    this.camera.updateProjectionMatrix();
  }

  reset(): void {
    this.yaw = undefined;
    this.boom.reset();
    this.fovKick = 0;
    this.shake = 0;
  }
}

function approachAngle(current: number, target: number, rate: number, dt: number): number {
  return current + wrapAngle(target - current) * (1 - Math.exp(-rate * dt));
}
