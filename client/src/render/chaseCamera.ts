import { MathUtils, Vector3, type PerspectiveCamera } from "three";
import { wrapAngle } from "@taxiworld/shared";
import { CHASE_FRAMINGS, type ChaseFraming } from "../game/framings.ts";
import { STOCK_HEIGHTS, stockScale } from "./cabSize.ts";
import { BOOM_RAISE, CameraBoom, type GroundAt } from "./cameraBoom.ts";
import type { CameraObstacles, Point3 } from "./cameraObstacles.ts";
import { toScene } from "./coords.ts";
import { Spring, type SpringSettings } from "./suspension.ts";

const AIR_LOOK_LIFT = 1.4;
export const BASE_FOV = 56;
const MAX_FOV = 64;
const KICK_FOV = 11;
const KICK_DECAY = 3.5;
const SHAKE_DECAY = 6;
const SHAKE_METRES = 0.18;
const JOLT_DECAY = 9;
const TOP_SPEED = 45;
const SMOOTH_RATE = 6;
const FIT_RATE = 6;
const AIR_RATE = 3;
const YAW_RATE = 4;
const PIVOT_HEIGHT = 1.5;
const LIFT_POWER = 1.5;
const ROLL_PER_ACCEL = 0.005;
export const MAX_ROLL = MathUtils.degToRad(4);
const ROLL_FADE_IN = 4;
const ROLL_FULL = 10;
const ROLL_SPRING: SpringSettings = { stiffness: 40, damping: 10 };

export interface ChasePose {
  x: number;
  y: number;
  z: number;
  heading: number;
}

export interface CameraDrive {
  speed: number;
  forward: number;
  lateral: number;
}

export interface RollInput {
  forward: number;
  lateral: number;
  airborne: boolean;
  calm: boolean;
}

export interface ChaseFit {
  framing: ChaseFraming;
  pivotHeight: number;
  raise: number;
}

export function fitFraming(framing: ChaseFraming, cabHeight: number): ChaseFit {
  const scale = stockScale(cabHeight, STOCK_HEIGHTS);
  const lift = scale ** LIFT_POWER;
  return {
    framing: {
      distance: framing.distance * scale,
      lag: framing.lag * scale,
      height: framing.height * lift,
      airHeight: framing.airHeight * lift,
      lookAhead: framing.lookAhead * scale,
      lookHeight: framing.lookHeight * scale,
    },
    pivotHeight: PIVOT_HEIGHT * scale,
    raise: BOOM_RAISE * lift,
  };
}

export function chaseRollTarget({ forward, lateral, airborne, calm }: RollInput): number {
  if (calm || airborne || forward <= 0) return 0;
  const fade = MathUtils.smoothstep(forward, ROLL_FADE_IN, ROLL_FULL);
  return MathUtils.clamp(lateral * ROLL_PER_ACCEL, -MAX_ROLL, MAX_ROLL) * fade;
}

export class ChaseCamera {
  private yaw: number | undefined;
  private readonly roll = new Spring(ROLL_SPRING);
  private speedRatio = 0;
  private air = 0;
  private fovKick = 0;
  private shake = 0;
  private joltX = 0;
  private joltY = 0;
  private readonly target = new Vector3();
  private readonly pivot: Point3 = { x: 0, y: 0, z: 0 };
  private readonly desired: Point3 = { x: 0, y: 0, z: 0 };
  private readonly placed: Point3 = { x: 0, y: 0, z: 0 };
  private readonly boom: CameraBoom;
  private readonly calm = window.matchMedia("(prefers-reduced-motion: reduce)");
  private framing: ChaseFraming = CHASE_FRAMINGS.close;
  private cabHeight = STOCK_HEIGHTS.low;
  private fitted = fitFraming(this.framing, this.cabHeight);

  constructor(
    private readonly camera: PerspectiveCamera,
    ground: GroundAt = () => -Infinity,
    obstacles?: CameraObstacles,
  ) {
    this.boom = new CameraBoom(obstacles, ground);
  }

  frame(framing: ChaseFraming): void {
    this.framing = framing;
    this.fitted = fitFraming(framing, this.cabHeight);
    this.reset();
  }

  fit(cabHeight: number): void {
    this.cabHeight = cabHeight;
    this.fitted = fitFraming(this.framing, cabHeight);
  }

  fitTo(cabHeight: number, dt: number): void {
    if (Math.abs(cabHeight - this.cabHeight) < 1e-4) {
      if (this.cabHeight !== cabHeight) this.fit(cabHeight);
      return;
    }
    if (this.calm.matches) {
      this.fit(cabHeight);
      return;
    }
    this.fit(MathUtils.lerp(this.cabHeight, cabHeight, 1 - Math.exp(-FIT_RATE * dt)));
  }

  kick(fov: number, shake: number): void {
    if (this.calm.matches) return;
    this.fovKick = Math.max(this.fovKick, MathUtils.clamp(fov, 0, 1));
    this.shake = Math.max(this.shake, MathUtils.clamp(shake, 0, 1));
  }

  jolt(x: number, y: number): void {
    if (this.calm.matches) return;
    this.joltX = x;
    this.joltY = y;
  }

  update(pose: ChasePose, drive: CameraDrive, dt: number, airborne = false): void {
    const blend = 1 - Math.exp(-SMOOTH_RATE * dt);
    this.yaw =
      this.yaw === undefined ? pose.heading : approachAngle(this.yaw, pose.heading, YAW_RATE, dt);
    this.roll.step(
      chaseRollTarget({
        forward: drive.forward,
        lateral: drive.lateral,
        airborne,
        calm: this.calm.matches,
      }),
      dt,
    );
    this.speedRatio = MathUtils.lerp(this.speedRatio, Math.min(drive.speed / TOP_SPEED, 1), blend);
    this.air = MathUtils.lerp(this.air, airborne ? 1 : 0, 1 - Math.exp(-AIR_RATE * dt));
    this.fovKick *= Math.exp(-KICK_DECAY * dt);
    this.shake *= Math.exp(-SHAKE_DECAY * dt);
    const joltLeft = Math.exp(-JOLT_DECAY * dt);
    this.joltX *= joltLeft;
    this.joltY *= joltLeft;

    const { framing, pivotHeight, raise } = this.fitted;
    const { distance, lag, height, airHeight, lookAhead, lookHeight } = framing;
    const back = distance + lag * this.speedRatio;
    const cos = Math.cos(this.yaw);
    const sin = Math.sin(this.yaw);
    Object.assign(this.pivot, { x: pose.x, y: pose.y, z: pose.z + pivotHeight });
    Object.assign(this.desired, {
      x: pose.x - cos * back,
      y: pose.y - sin * back,
      z: pose.z + MathUtils.lerp(height, airHeight, this.air),
    });
    const { x, y, z } = this.boom.place(this.pivot, this.desired, dt, this.placed, raise);
    toScene(x + this.joltX, y + this.joltY, z, this.camera.position);
    toScene(
      pose.x + cos * lookAhead + this.joltX,
      pose.y + sin * lookAhead + this.joltY,
      pose.z + lookHeight + AIR_LOOK_LIFT * this.air,
      this.target,
    );
    if (this.shake > 0.01) {
      const jitter = this.shake * SHAKE_METRES;
      this.camera.position.x += (Math.random() - 0.5) * jitter;
      this.camera.position.y += (Math.random() - 0.5) * jitter;
    }
    this.camera.lookAt(this.target);
    this.camera.rotateZ(-MathUtils.clamp(this.roll.value, -MAX_ROLL, MAX_ROLL));
    this.camera.fov = MathUtils.lerp(BASE_FOV, MAX_FOV, this.speedRatio) + KICK_FOV * this.fovKick;
    this.camera.updateProjectionMatrix();
  }

  reset(): void {
    this.yaw = undefined;
    this.roll.reset();
    this.boom.reset();
    this.fovKick = 0;
    this.shake = 0;
    this.joltX = 0;
    this.joltY = 0;
  }
}

function approachAngle(current: number, target: number, rate: number, dt: number): number {
  return current + wrapAngle(target - current) * (1 - Math.exp(-rate * dt));
}
