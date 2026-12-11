import {
  applyEffects,
  applyMoodPhysics,
  forwardSpeedOf,
  speedOf,
  stepCar,
  wrapAngle,
  type CabTier,
  type CarId,
  type CarSpec,
  type CarState,
  type CityMood,
  type CollisionWorld,
  type CustomerView,
  type DriveInput,
  type EffectKind,
  type ParcelView,
  type TrapView,
} from "@taxiworld/shared";
import type { CabLook } from "../game/cabLook.ts";
import type { Pose } from "../net/interpolation.ts";
import type { CabMotion } from "../play/ownCab.ts";
import type { MorphPose } from "../render/juggernautMorph.ts";
import type { Seating } from "../render/passengers.ts";
import type { TrafficPose } from "../render/trafficPoses.ts";
import type { CabPose } from "../render/worldView.ts";

export const DEFAULT_FRAME_HISTORY_LIMIT = 240;
const MAX_TRAFFIC_EXTRAPOLATE_MPS = 35;

export interface DevOwnFrame {
  pose: Pose;
  motion: CabMotion;
  spin: number;
  scaleXZ: number;
  scaleY: number;
  cabVisible: boolean;
  seated: Seating;
  net: number;
  vx: number;
  vy: number;
  tier: CabTier;
  effects: EffectKind[];
  car: CarId;
  persona: string;
  look: CabLook;
  immune: boolean;
  morph?: MorphPose;
  speedMps: number;
  carState?: CarState;
}

export interface DevVisualFrame {
  time: number;
  skyTime: number;
  own?: DevOwnFrame;
  remotes: CabPose[];
  traffic: Map<number, TrafficPose>;
  customers: CustomerView[];
  parcels: ParcelView[];
  traps: TrapView[];
  carrying: boolean;
  extrapolated?: boolean;
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

export class FrameHistory<T> {
  private readonly frames: T[] = [];
  private cursor = -1;

  constructor(readonly limit = DEFAULT_FRAME_HISTORY_LIMIT) {}

  get count(): number {
    return this.frames.length;
  }

  get index(): number {
    return this.cursor;
  }

  get atLatest(): boolean {
    return this.frames.length === 0 || this.cursor === this.frames.length - 1;
  }

  push(frame: T): void {
    this.frames.push(frame);
    while (this.frames.length > this.limit) {
      this.frames.shift();
    }
    this.cursor = this.frames.length - 1;
  }

  current(): T | undefined {
    return this.cursor >= 0 ? this.frames[this.cursor] : undefined;
  }

  previous(): T | undefined {
    return this.cursor > 0 ? this.frames[this.cursor - 1] : undefined;
  }

  at(index: number): T | undefined {
    return index >= 0 && index < this.frames.length ? this.frames[index] : undefined;
  }

  latest(): T | undefined {
    return this.frames.at(-1);
  }

  step(delta: number): T | undefined {
    if (this.frames.length === 0) return undefined;
    if (delta > 0 && this.cursor >= this.frames.length - 1) return undefined;
    this.cursor = clamp(this.cursor + delta, 0, this.frames.length - 1);
    return this.frames[this.cursor];
  }

  seek(index: number): T | undefined {
    if (this.frames.length === 0) return undefined;
    this.cursor = clamp(Math.round(index), 0, this.frames.length - 1);
    return this.frames[this.cursor];
  }

  trimWhere(predicate: (frame: T) => boolean): void {
    while (this.frames.length > 0 && predicate(this.frames.at(-1)!)) {
      this.frames.pop();
    }
    this.cursor = this.frames.length - 1;
  }

  clear(): void {
    this.frames.length = 0;
    this.cursor = -1;
  }
}

export function cloneTrafficMap(src: ReadonlyMap<number, TrafficPose>): Map<number, TrafficPose> {
  const out = new Map<number, TrafficPose>();
  for (const [id, pose] of src) {
    out.set(id, { ...pose });
  }
  return out;
}

export function cloneCabPoses(src: readonly CabPose[]): CabPose[] {
  return src.map((cab) => ({
    ...cab,
    effects: [...cab.effects],
    frame: undefined,
    morph: cab.morph ? { ...cab.morph } : undefined,
  }));
}

export function extrapolateVisualFrame(
  frame: DevVisualFrame,
  prevFrame: DevVisualFrame | undefined,
  dt: number,
  world: CollisionWorld,
  spec: CarSpec,
  mood: CityMood,
  lastInput: DriveInput,
): DevVisualFrame {
  const safeDt = clamp(dt, 1 / 240, 0.1);
  let nextOwn: DevOwnFrame | undefined;
  if (frame.own) {
    const own = frame.own;
    if (own.carState) {
      const nextState: CarState = { ...own.carState };
      const activeEffects = own.effects.map((kind) => ({ kind, remaining: 5 }));
      const effected = applyEffects(spec, lastInput, activeEffects);
      const applied = applyMoodPhysics(effected.spec, effected.input, mood);
      stepCar(nextState, applied.input, applied.spec, world, safeDt);
      const forward = forwardSpeedOf({
        vx: nextState.vx,
        vy: nextState.vy,
        heading: nextState.heading,
      });
      nextOwn = {
        ...own,
        pose: {
          x: nextState.x,
          y: nextState.y,
          z: nextState.z,
          heading: nextState.heading,
        },
        motion: {
          ...own.motion,
          forward,
          steer: lastInput.steer,
          braking: lastInput.handbrake || (lastInput.throttle < 0 && forward > 0.5),
          reversing: lastInput.throttle < 0 && forward < -0.5,
          airborne: nextState.airborne,
          drifting: nextState.drifting,
        },
        vx: nextState.vx,
        vy: nextState.vy,
        seated: [...own.seated],
        speedMps: speedOf(nextState),
        effects: [...own.effects],
        morph: own.morph ? { ...own.morph } : undefined,
        carState: nextState,
      };
    } else {
      const nx = own.pose.x + own.vx * safeDt;
      const ny = own.pose.y + own.vy * safeDt;
      nextOwn = {
        ...own,
        pose: { ...own.pose, x: nx, y: ny, z: world.groundHeight(nx, ny) },
        seated: [...own.seated],
        effects: [...own.effects],
        morph: own.morph ? { ...own.morph } : undefined,
      };
    }
  }

  const nextRemotes = frame.remotes.map((cab) => {
    const nx = cab.x + cab.vx * safeDt;
    const ny = cab.y + cab.vy * safeDt;
    return {
      ...cab,
      x: nx,
      y: ny,
      z: world.groundHeight(nx, ny),
      effects: [...cab.effects],
      frame: undefined,
      morph: cab.morph ? { ...cab.morph } : undefined,
    };
  });

  const elapsed = prevFrame ? Math.max(1e-4, frame.time - prevFrame.time) : 0;
  const nextTraffic = new Map<number, TrafficPose>();
  for (const [id, pose] of frame.traffic) {
    const prev = prevFrame?.traffic.get(id);
    if (prev && elapsed > 0) {
      let vx = (pose.x - prev.x) / elapsed;
      let vy = (pose.y - prev.y) / elapsed;
      const spd = Math.hypot(vx, vy);
      if (spd > MAX_TRAFFIC_EXTRAPOLATE_MPS) {
        const scale = MAX_TRAFFIC_EXTRAPOLATE_MPS / spd;
        vx *= scale;
        vy *= scale;
      }
      const dHeading = wrapAngle(pose.heading - prev.heading) / elapsed;
      nextTraffic.set(id, {
        ...pose,
        x: pose.x + vx * safeDt,
        y: pose.y + vy * safeDt,
        heading: wrapAngle(pose.heading + dHeading * safeDt),
      });
    } else {
      nextTraffic.set(id, { ...pose });
    }
  }

  return {
    time: frame.time + safeDt,
    skyTime: frame.skyTime + safeDt,
    own: nextOwn,
    remotes: nextRemotes,
    traffic: nextTraffic,
    customers: frame.customers.map((c) => ({ ...c })),
    parcels: frame.parcels.map((p) => ({ ...p })),
    traps: frame.traps.map((t) => ({ ...t })),
    carrying: frame.carrying,
    extrapolated: true,
  };
}
