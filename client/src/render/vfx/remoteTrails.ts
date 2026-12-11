import {
  CARS,
  TICK_DT,
  type CarId,
  OVERDRIVE_MAX_SPEED_FACTOR,
  type EffectKind,
} from "@taxiworld/shared";
import type { Vector3 } from "three";
import { lodShare, type LodBand } from "./fxBudget.ts";
import { trailReach } from "./trailReach.ts";

const REMOTE_RANGE = 60;
export const REMOTE_RIBBONS = 6;
const REMOTE_BANDS: readonly LodBand[] = [
  { within: 30, share: 1 },
  { within: REMOTE_RANGE, share: 0.5 },
];
const AIR_GAP = 0.3;
const FREE = -1;

export interface RemoteSource {
  net: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  vx: number;
  vy: number;
  car: CarId;
  effects: readonly EffectKind[];
  look: { trail: string | undefined };
}

export interface RemoteState {
  net: number;
  car: CarId;
  bus: boolean;
  scale: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  boost: boolean;
  trail: string | undefined;
}

export interface RemoteSink {
  isLive(slot: number): boolean;
  feed(slot: number, cab: RemoteState, reach: number, airborne: boolean): void;
  drop(slot: number): void;
}

interface Candidate {
  cab: RemoteSource | undefined;
  distance: number;
  reach: number;
  airborne: boolean;
}

interface Airtime {
  seconds: number;
  frame: number;
}

function jumpLimit(topSpeed: number, dt: number): number {
  return topSpeed * OVERDRIVE_MAX_SPEED_FACTOR * Math.max(dt, TICK_DT);
}

export class RemoteTrails {
  private readonly states: RemoteState[] = Array.from({ length: REMOTE_RIBBONS }, () => ({
    net: FREE,
    car: "cabbie",
    bus: false,
    scale: 1,
    x: 0,
    y: 0,
    z: 0,
    heading: 0,
    boost: false,
    trail: undefined,
  }));
  private readonly pending: Candidate[] = Array.from({ length: REMOTE_RIBBONS }, () => ({
    cab: undefined,
    distance: 0,
    reach: 0,
    airborne: false,
  }));
  private readonly airtimes = new Map<number, Airtime>();
  private pendingCount = 0;
  private frame = 0;

  constructor(private readonly sink: RemoteSink) {}

  update(
    cabs: Iterable<RemoteSource>,
    eye: Vector3,
    dt: number,
    groundHeight: (x: number, y: number, z: number) => number,
  ): void {
    this.frame++;
    this.pendingCount = 0;
    for (const cab of cabs) this.consider(cab, eye, dt, groundHeight);
    this.pruneAirtimes();
    this.freeSpent();
    for (let i = 0; i < this.pendingCount; i++) this.assign(this.pending[i]!);
  }

  private consider(
    cab: RemoteSource,
    eye: Vector3,
    dt: number,
    groundHeight: (x: number, y: number, z: number) => number,
  ): void {
    let slot = this.slotOf(cab.net);
    const ex = cab.x - eye.x;
    const ey = cab.z - eye.y;
    const ez = -cab.y - eye.z;
    const distance = Math.sqrt(ex * ex + ey * ey + ez * ez);
    if (slot === FREE && distance > REMOTE_RANGE) return;
    const topSpeed = CARS[cab.car].maxSpeed;
    const airborne = cab.z - groundHeight(cab.x, cab.y, cab.z) > AIR_GAP;
    const boost = cab.effects.includes("overdrive") || cab.effects.includes("slingshot");
    const reach =
      trailReach(
        Math.sqrt(cab.vx * cab.vx + cab.vy * cab.vy) / topSpeed,
        boost,
        this.airSeconds(cab.net, airborne, dt),
      ) * lodShare(distance, REMOTE_BANDS);
    if (slot !== FREE) {
      const held = this.states[slot]!;
      const jx = cab.x - held.x;
      const jy = cab.y - held.y;
      if (Math.sqrt(jx * jx + jy * jy) > jumpLimit(topSpeed, dt)) {
        this.sink.drop(slot);
        held.net = FREE;
        slot = FREE;
      }
    }
    if (slot === FREE) {
      if (distance <= REMOTE_RANGE && reach > 0) this.enqueue(cab, distance, reach, airborne);
      return;
    }
    this.refresh(this.states[slot]!, cab, boost);
    this.sink.feed(slot, this.states[slot]!, reach, airborne);
  }

  private airSeconds(net: number, airborne: boolean, dt: number): number {
    const entry = this.airtimes.get(net);
    if (!airborne) {
      if (entry) this.airtimes.delete(net);
      return 0;
    }
    if (!entry) {
      const fresh = { seconds: dt, frame: this.frame };
      this.airtimes.set(net, fresh);
      return fresh.seconds;
    }
    entry.seconds += dt;
    entry.frame = this.frame;
    return entry.seconds;
  }

  private pruneAirtimes(): void {
    for (const [net, entry] of this.airtimes) {
      if (entry.frame !== this.frame) this.airtimes.delete(net);
    }
  }

  private enqueue(cab: RemoteSource, distance: number, reach: number, airborne: boolean): void {
    const full = this.pendingCount === REMOTE_RIBBONS;
    let at = full ? REMOTE_RIBBONS - 1 : this.pendingCount;
    if (full && this.pending[at]!.distance <= distance) return;
    const spare = this.pending[at]!;
    while (at > 0 && this.pending[at - 1]!.distance > distance) {
      this.pending[at] = this.pending[at - 1]!;
      at--;
    }
    this.pending[at] = spare;
    spare.cab = cab;
    spare.distance = distance;
    spare.reach = reach;
    spare.airborne = airborne;
    this.pendingCount = Math.min(REMOTE_RIBBONS, this.pendingCount + 1);
  }

  private freeSpent(): void {
    for (let slot = 0; slot < REMOTE_RIBBONS; slot++) {
      const state = this.states[slot]!;
      if (state.net !== FREE && !this.sink.isLive(slot)) state.net = FREE;
    }
  }

  private assign(candidate: Candidate): void {
    const slot = this.slotOf(FREE);
    const cab = candidate.cab;
    candidate.cab = undefined;
    if (slot === FREE || !cab) return;
    const state = this.states[slot]!;
    state.net = cab.net;
    this.refresh(
      state,
      cab,
      cab.effects.includes("overdrive") || cab.effects.includes("slingshot"),
    );
    this.sink.feed(slot, state, candidate.reach, candidate.airborne);
  }

  private refresh(state: RemoteState, cab: RemoteSource, boost: boolean): void {
    state.car = cab.car;
    state.bus = cab.effects.includes("juggernaut") || cab.effects.includes("tourBus");
    state.scale = 1;
    state.x = cab.x;
    state.y = cab.y;
    state.z = cab.z;
    state.heading = cab.heading;
    state.boost = boost;
    state.trail = cab.look.trail;
  }

  private slotOf(net: number): number {
    for (let slot = 0; slot < REMOTE_RIBBONS; slot++) {
      if (this.states[slot]!.net === net) return slot;
    }
    return FREE;
  }
}
