import { Matrix4 } from "three";
import type { Pose } from "../net/interpolation.ts";
import { TiltFollower, applyTilt, wheelGround, type Axles } from "./groundTilt.ts";

export type SurfaceAt = (x: number, y: number, fromZ: number) => number;

export interface TrafficPose extends Pose {
  deck?: boolean;
}

const LANDING_WOBBLE = {
  roll: 0.14,
  pitch: 0.07,
  frequency: 18,
  decay: 4,
  duration: 1.5,
} as const;

interface Follower {
  tilt: TiltFollower;
  z: number;
  lift: number;
  landed: number;
}

function landingWobble(since: number): { roll: number; pitch: number } {
  const { roll, pitch, frequency, decay } = LANDING_WOBBLE;
  const fade = Math.exp(-decay * since);
  return {
    roll: roll * fade * Math.sin(frequency * since),
    pitch: pitch * fade * Math.sin(frequency * since * 0.7),
  };
}

export class TrafficPoses {
  private readonly followers = new Map<number, Follower>();
  private readonly step = new Matrix4();
  private above = 0;
  private readonly below = (x: number, y: number) => this.surfaceAt(x, y, this.above);

  constructor(private readonly surfaceAt: SurfaceAt) {}

  place(id: number, pose: TrafficPose, axles: Axles, dt: number, into: Matrix4): number {
    const { x, y, z: lift, heading } = pose;
    let follower = this.followers.get(id);
    if (!follower) {
      const z = pose.deck ? Infinity : -Infinity;
      follower = { tilt: new TiltFollower(), z, lift: 0, landed: Infinity };
      this.followers.set(id, follower);
    }
    const z = this.surfaceAt(x, y, follower.z);
    follower.z = z;
    this.above = z;
    const airborne = lift > 0;
    follower.landed = follower.lift > 0 && !airborne ? 0 : follower.landed + dt;
    follower.lift = lift;
    const ground = wheelGround(this.below, x, y, z, heading, axles, follower.tilt.ground);
    into.makeTranslation(x, z + lift, -y).multiply(this.step.makeRotationY(heading));
    applyTilt(into, follower.tilt.step(ground, airborne, dt), this.step);
    if (follower.landed < LANDING_WOBBLE.duration) {
      const wobble = landingWobble(follower.landed);
      into.multiply(this.step.makeRotationX(wobble.roll));
      into.multiply(this.step.makeRotationZ(wobble.pitch));
    }
    return z;
  }

  keep(ids: ReadonlyMap<number, unknown>): void {
    for (const id of this.followers.keys()) if (!ids.has(id)) this.followers.delete(id);
  }
}
