import { CARS } from "@taxiworld/shared";
import type { Vector3 } from "three";
import type { CabPose } from "../worldView.ts";
import { trailReach } from "./trailReach.ts";

export const REMOTE_RANGE = 60;
export const REMOTE_RIBBONS = 6;
const AIR_GAP = 0.3;

export interface RemoteTrailCab {
  net: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  speed: number;
  topSpeed: number;
  boost: boolean;
  height: number;
  trail: string | undefined;
}

export function remoteTrailCab(
  cab: Pick<
    CabPose,
    "net" | "x" | "y" | "z" | "heading" | "vx" | "vy" | "car" | "effects" | "look"
  >,
  groundHeight: (x: number, y: number, z: number) => number,
): RemoteTrailCab {
  return {
    net: cab.net,
    x: cab.x,
    y: cab.y,
    z: cab.z,
    heading: cab.heading,
    speed: Math.hypot(cab.vx, cab.vy),
    topSpeed: CARS[cab.car].maxSpeed,
    boost: cab.effects.includes("turbo"),
    height: cab.z - groundHeight(cab.x, cab.y, cab.z),
    trail: cab.look.trail,
  };
}

export interface RemoteRibbon {
  slot: number;
  cab: RemoteTrailCab;
  reach: number;
  airborne: boolean;
}

export interface RemoteFeed {
  ribbons: RemoteRibbon[];
  released: number[];
}

export class RemoteTrails {
  private readonly slots = new Map<number, number>();
  private readonly airTimes = new Map<number, number>();

  constructor(private readonly isLive: (slot: number) => boolean) {}

  update(cabs: readonly RemoteTrailCab[], eye: Vector3, dt: number): RemoteFeed {
    const wanted = cabs
      .map((cab) => ({ cab, ...this.measure(cab, eye, dt) }))
      .filter(({ distance }) => distance <= REMOTE_RANGE)
      .filter(({ cab, reach }) => reach > 0 || this.holdsLiveSlot(cab.net))
      .sort((a, b) => a.distance - b.distance);
    const present = new Set(wanted.map(({ cab }) => cab.net));
    const released: number[] = [];
    for (const [net, slot] of this.slots) {
      if (present.has(net)) continue;
      this.slots.delete(net);
      released.push(slot);
    }
    for (const net of this.airTimes.keys()) {
      if (!cabs.some((cab) => cab.net === net)) this.airTimes.delete(net);
    }
    const ribbons: RemoteRibbon[] = [];
    for (const { cab, reach, airborne } of wanted) {
      const slot = this.slotFor(cab.net);
      if (slot !== undefined) ribbons.push({ slot, cab, reach, airborne });
    }
    return { ribbons, released };
  }

  private measure(cab: RemoteTrailCab, eye: Vector3, dt: number) {
    const distance = Math.hypot(cab.x - eye.x, cab.z - eye.y, -cab.y - eye.z);
    const airborne = cab.height > AIR_GAP;
    const airTime = airborne ? (this.airTimes.get(cab.net) ?? 0) + dt : 0;
    this.airTimes.set(cab.net, airTime);
    const ratio = cab.topSpeed > 0 ? cab.speed / cab.topSpeed : 0;
    return { distance, airborne, reach: trailReach({ ratio, boost: cab.boost, airTime }) };
  }

  private holdsLiveSlot(net: number): boolean {
    const slot = this.slots.get(net);
    return slot !== undefined && this.isLive(slot);
  }

  private slotFor(net: number): number | undefined {
    const held = this.slots.get(net);
    if (held !== undefined) return held;
    const taken = new Set(this.slots.values());
    for (let slot = 0; slot < REMOTE_RIBBONS; slot++) {
      if (taken.has(slot)) continue;
      this.slots.set(net, slot);
      return slot;
    }
    return undefined;
  }
}
