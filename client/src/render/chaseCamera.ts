import { MathUtils, Vector3, type PerspectiveCamera } from "three";
import { wrapAngle } from "../game/angles.ts";
import { CameraBoom, type GroundAt } from "./cameraBoom.ts";
import type { CameraObstacles, Point3 } from "./cameraObstacles.ts";
import { toScene } from "./coords.ts";
import { Spring, type SpringSettings } from "./suspension.ts";

const AIR_LOOK_LIFT = 1.4;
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
const ROLL_PER_ACCEL = 0.004;
const MAX_ROLL = MathUtils.degToRad(3);
const ROLL_FADE_IN = 4;
const ROLL_FULL = 10;
const ROLL_SPRING: SpringSettings = { stiffness: 40, damping: 10 };

export interface ChaseFraming {
  distance: number;
  lag: number;
  height: number;
  airHeight: number;
  lookAhead: number;
  lookHeight: number;
}

export const CHASE_FRAMINGS = {
  close: { distance: 9, lag: 1, height: 3.2, airHeight: 2.1, lookAhead: 10, lookHeight: 1 },
  far: { distance: 14, lag: 1.5, height: 5, airHeight: 3.6, lookAhead: 14, lookHeight: 1 },
  further: { distance: 22, lag: 2, height: 10.5, airHeight: 8, lookAhead: 18, lookHeight: 0 },
} as const satisfies Record<string, ChaseFraming>;

export interface ChasePose {
  x: number;
  y: number;
  z: number;
  heading: number;
}

export interface RollInput {
  forward: number;
  yawRate: number;
  airborne: boolean;
  calm: boolean;
}

export function chaseRollTarget({ forward, yawRate, airborne, calm }: RollInput): number {
  if (calm || airborne || forward <= 0) return 0;
  const lateral = forward * yawRate;
  const fade = MathUtils.smoothstep(forward, ROLL_FADE_IN, ROLL_FULL);
  return MathUtils.clamp(lateral * ROLL_PER_ACCEL, -MAX_ROLL, MAX_ROLL) * fade;
}

export class ChaseCamera {
  private yaw: number | undefined;
  private lastHeading: number | undefined;
  private readonly roll = new Spring(ROLL_SPRING);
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
  private framing: ChaseFraming = CHASE_FRAMINGS.close;

  constructor(
    private readonly camera: PerspectiveCamera,
    ground: GroundAt = () => -Infinity,
    obstacles?: CameraObstacles,
  ) {
    this.boom = new CameraBoom(obstacles, ground);
  }

  frame(framing: ChaseFraming): void {
    this.framing = framing;
    this.reset();
  }

  kick(fov: number, shake: number): void {
    this.fovKick = Math.max(this.fovKick, fov);
    if (!this.calm.matches) this.shake = Math.max(this.shake, shake);
  }

  update(pose: ChasePose, forward: number, dt: number, airborne = false): void {
    const blend = 1 - Math.exp(-SMOOTH_RATE * dt);
    this.yaw =
      this.yaw === undefined ? pose.heading : approachAngle(this.yaw, pose.heading, YAW_RATE, dt);
    const yawRate =
      this.lastHeading === undefined || !(dt > 0)
        ? 0
        : wrapAngle(pose.heading - this.lastHeading) / dt;
    this.lastHeading = pose.heading;
    this.roll.step(chaseRollTarget({ forward, yawRate, airborne, calm: this.calm.matches }), dt);
    this.speedRatio = MathUtils.lerp(
      this.speedRatio,
      Math.min(Math.abs(forward) / TOP_SPEED, 1),
      blend,
    );
    this.air = MathUtils.lerp(this.air, airborne ? 1 : 0, 1 - Math.exp(-AIR_RATE * dt));
    this.fovKick *= Math.exp(-KICK_DECAY * dt);
    this.shake *= Math.exp(-SHAKE_DECAY * dt);

    const { distance, lag, height, airHeight, lookAhead, lookHeight } = this.framing;
    const back = distance + lag * this.speedRatio;
    const cos = Math.cos(this.yaw);
    const sin = Math.sin(this.yaw);
    Object.assign(this.pivot, { x: pose.x, y: pose.y, z: pose.z + PIVOT_HEIGHT });
    Object.assign(this.desired, {
      x: pose.x - cos * back,
      y: pose.y - sin * back,
      z: pose.z + MathUtils.lerp(height, airHeight, this.air),
    });
    const { x, y, z } = this.boom.place(this.pivot, this.desired, dt, this.placed);
    toScene(x, y, z, this.camera.position);
    toScene(
      pose.x + cos * lookAhead,
      pose.y + sin * lookAhead,
      pose.z + lookHeight + AIR_LOOK_LIFT * this.air,
      this.target,
    );
    if (this.shake > 0.01) {
      const jitter = this.shake * SHAKE_METRES;
      this.camera.position.x += (Math.random() - 0.5) * jitter;
      this.camera.position.y += (Math.random() - 0.5) * jitter;
    }
    this.camera.lookAt(this.target);
    this.camera.rotateZ(-this.roll.value);
    this.camera.fov = MathUtils.lerp(BASE_FOV, MAX_FOV, this.speedRatio) + KICK_FOV * this.fovKick;
    this.camera.updateProjectionMatrix();
  }

  reset(): void {
    this.yaw = undefined;
    this.lastHeading = undefined;
    this.roll.reset();
    this.boom.reset();
    this.fovKick = 0;
    this.shake = 0;
  }
}

function approachAngle(current: number, target: number, rate: number, dt: number): number {
  return current + wrapAngle(target - current) * (1 - Math.exp(-rate * dt));
}
