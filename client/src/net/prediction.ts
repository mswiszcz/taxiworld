import {
  BASH,
  DECK_STEP,
  DEFAULT_CITY_MOOD,
  STOP_ZONE,
  TICK_DT,
  TICK_RATE,
  VERTICAL_CLEARANCE,
  applyBashImpulse,
  applyEffects,
  applyMoodPhysics,
  applyPassengerPhysics,
  applyVaultImpulse,
  createCarState,
  firstCarContact,
  flungVelocity,
  hasEffect,
  resolveCarPair,
  stepCar,
  tickEffects,
  trafficBodies,
  type ActiveEffect,
  type CarSpec,
  type CarState,
  type CarView,
  type CityMood,
  type CollisionWorld,
  type ContactBody,
  type DriveInput,
  type PassengerKind,
  type StepResult,
  TRAFFIC_CONTACT_BODY,
  type TrafficView,
  wrapAngle,
} from "@taxiworld/shared";
import { TELEPORT_DISTANCE } from "./interpolation.ts";

export const SNAP_DISTANCE = 12;
const CORRECTION_RATE = 10;
const HEADING_SNAP = Math.PI / 2;
export const TRAFFIC_CONTACT = {
  airborne: TRAFFIC_CONTACT_BODY.airborne,
  minKick: TRAFFIC_CONTACT_BODY.minKick,
  lead: 0.5,
  memory: 1,
} as const;

export interface TrafficBody {
  id: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  turn: number;
  vx: number;
  vy: number;
  slowing: number;
  lift: number;
  knocked: boolean;
}

export interface TrafficContact {
  id: number;
  x: number;
  y: number;
  z: number;
  closing: number;
  knocked: boolean;
  after: { x: number; y: number; vx: number; vy: number };
}

interface Tracked {
  x: number;
  y: number;
  z: number;
  heading: number;
  speed: number | undefined;
  knocked: boolean;
  tick: number;
}

interface PendingInput {
  seq: number;
  input: DriveInput;
  after: CarState;
  knocked: ReadonlyMap<number, number>;
}

export interface CorrectionOffset {
  x: number;
  y: number;
  z: number;
  heading: number;
}

export type ServerCarState = Pick<
  CarView,
  "x" | "y" | "z" | "heading" | "vx" | "vy" | "drifting" | "airborne"
> &
  Pick<CarState, "nitro" | "boosting">;

export class CarPredictor {
  private car: CarState;
  private effects: ActiveEffect[];
  private mood: CityMood;
  private pending: PendingInput[] = [];
  private traffic: readonly TrafficBody[] = [];
  private knocked = new Map<number, number>();
  private ackedKnocks: ReadonlyMap<number, number> = new Map();
  private touched: TrafficContact[] = [];
  private stopZone: ((x: number, y: number) => boolean) | undefined;
  private passenger: PassengerKind | null = null;
  private bashTicks = 0;
  private drafting = false;
  private draftCharge = 0;
  readonly offset: CorrectionOffset = { x: 0, y: 0, z: 0, heading: 0 };

  constructor(
    private readonly spec: CarSpec,
    private readonly world: CollisionWorld,
    start: ServerCarState,
    effects: readonly ActiveEffect[] = [],
    mood: CityMood = DEFAULT_CITY_MOOD,
  ) {
    this.car = this.fromServer(start, createCarState([start.x, start.y], start.heading, world));
    this.effects = copyEffects(effects);
    this.mood = mood;
  }

  setMood(mood: CityMood): void {
    this.mood = mood;
  }

  get state(): Readonly<CarState> {
    return this.car;
  }

  get activeEffects(): readonly ActiveEffect[] {
    return this.effects;
  }

  get pendingCount(): number {
    return this.pending.length;
  }

  get contacts(): readonly TrafficContact[] {
    return this.touched;
  }

  get knockedCars(): ReadonlyMap<number, number> {
    return this.knocked;
  }

  get trafficBodies(): readonly TrafficBody[] {
    return this.traffic;
  }

  setTraffic(traffic: readonly TrafficBody[]): void {
    this.traffic = traffic;
  }

  setStopZone(zone: ((x: number, y: number) => boolean) | undefined): void {
    this.stopZone = zone;
  }

  setPassenger(passenger: PassengerKind | null): void {
    this.passenger = passenger;
  }

  setDraft(drafting: boolean, charge: number): void {
    this.drafting = drafting;
    this.draftCharge = charge;
  }

  holdBrake(): void {
    this.car.brakeHold = STOP_ZONE.antiReverseHoldSeconds;
  }

  applyInput(seq: number, input: DriveInput): StepResult {
    this.touched = [];
    const result = this.step(input, this.pending.length + 1, this.touched);
    this.pending.push({ seq, input, after: { ...this.car }, knocked: new Map(this.knocked) });
    return result;
  }

  applyVault(): void {
    applyVaultImpulse(this.car, this.spec);
    this.offset.z = 0;
  }

  applyBash(dirX: number, dirY: number, slingshot = false): void {
    applyBashImpulse(this.car, this.spec, dirX, dirY, slingshot);
    this.bashTicks = Math.max(1, Math.round(BASH.durationSeconds * TICK_RATE));
  }

  reconcile(server: ServerCarState, lastInputSeq: number, effects: readonly ActiveEffect[]): void {
    const acked = this.pending.filter((entry) => entry.seq <= lastInputSeq);
    this.pending = this.pending.filter((entry) => entry.seq > lastInputSeq);
    const hidden = acked.at(-1)?.after ?? this.car;
    const before = { ...this.car };

    this.car = this.fromServer(server, hidden);
    this.ackedKnocks = this.unreported(acked.at(-1)?.knocked ?? this.ackedKnocks);
    this.knocked = new Map(this.ackedKnocks);
    this.effects = copyEffects(effects);
    this.pending.forEach((entry, index) => {
      this.step(entry.input, index + 1);
      entry.after = { ...this.car };
      entry.knocked = new Map(this.knocked);
    });

    const dx = before.x - this.car.x;
    const dy = before.y - this.car.y;
    const dHeading = wrapAngle(before.heading - this.car.heading);
    if (Math.hypot(dx, dy) > SNAP_DISTANCE || Math.abs(dHeading) > HEADING_SNAP) {
      this.clearOffset();
      return;
    }
    this.offset.x += dx;
    this.offset.y += dy;
    this.offset.z += before.z - this.car.z;
    this.offset.heading = wrapAngle(this.offset.heading + dHeading);
  }

  decayOffset(dt: number): void {
    const keep = Math.exp(-CORRECTION_RATE * dt);
    this.offset.x *= keep;
    this.offset.y *= keep;
    this.offset.z *= keep;
    this.offset.heading *= keep;
  }

  private step(input: DriveInput, ticksAhead: number, touched?: TrafficContact[]): StepResult {
    const effected = applyEffects(this.spec, input, this.effects);
    const mooded = applyMoodPhysics(effected.spec, effected.input, this.mood);
    const driven = applyPassengerPhysics(mooded.spec, mooded.input, this.passenger);
    const inStopZone = driven.input.inStopZone ?? this.stopZone?.(this.car.x, this.car.y) ?? false;
    const bashing = this.bashTicks > 0;
    if (this.bashTicks > 0) this.bashTicks--;
    const stepInput =
      inStopZone || bashing || this.drafting
        ? {
            ...driven.input,
            ...(inStopZone && { inStopZone }),
            ...(bashing && { bashing }),
            ...(this.drafting && { drafting: true, draftCharge: this.draftCharge }),
          }
        : driven.input;
    const result = stepCar(this.car, stepInput, driven.spec, this.world, TICK_DT);
    this.effects = tickEffects(this.effects, TICK_DT);
    this.forgetKnocks();
    const body = applyEffects(this.spec, input, this.effects).spec;
    const { x, y } = this.car;
    this.meetTraffic(body, Math.min(ticksAhead * TICK_DT, TRAFFIC_CONTACT.lead), touched);
    this.world.resolveShore(this.car, x, y, body.radius);
    return result;
  }

  private unreported(knocks: ReadonlyMap<number, number>): Map<number, number> {
    const reported = new Set(this.traffic.map((car) => car.id));
    return new Map([...knocks].filter(([id]) => !reported.has(id)));
  }

  private forgetKnocks(): void {
    for (const [id, left] of this.knocked) {
      if (left <= TICK_DT) this.knocked.delete(id);
      else this.knocked.set(id, left - TICK_DT);
    }
  }

  private meetTraffic(body: ContactBody, ahead: number, touched?: TrafficContact[]): void {
    if (hasEffect(this.effects, "overdrive") || hasEffect(this.effects, "hyperGrip")) return;
    const plow =
      hasEffect(this.effects, "juggernaut") ||
      hasEffect(this.effects, "kaiju") ||
      hasEffect(this.effects, "sirenPlow") ||
      hasEffect(this.effects, "tubeExpress");
    for (const car of this.traffic) {
      if (car.lift > TRAFFIC_CONTACT.airborne || this.knocked.has(car.id)) continue;
      if (Math.abs(this.car.z - car.z) > VERTICAL_CLEARANCE) continue;
      const bodies = trafficBodies(car.id);
      const reach = body.radius + bodies.heavy.radius;
      const { x, y } = trafficAhead(car, ahead);
      if (Math.abs(x - this.car.x) >= reach || Math.abs(y - this.car.y) >= reach) continue;
      const heading = car.heading + car.turn * ahead;
      const other = { ...this.car, x, y, z: car.z, heading, vx: car.vx, vy: car.vy };
      const touch = firstCarContact(this.car, body, other, bodies.knocked);
      const trial = { ...other };
      const pushed = { ...this.car };
      if (!touch || !resolveCarPair(pushed, body, trial, bodies.knocked)) continue;
      const contact: TrafficContact = {
        id: car.id,
        x: touch.x,
        y: touch.y,
        z: this.car.z,
        closing: (this.car.vx - car.vx) * touch.nx + (this.car.vy - car.vy) * touch.ny,
        knocked: false,
        after: { x, y, vx: car.vx, vy: car.vy },
      };
      touched?.push(contact);
      if (car.knocked) {
        if (!plow) this.car = pushed;
        continue;
      }
      const kick = Math.hypot(trial.vx - other.vx, trial.vy - other.vy);
      if (!plow && kick < TRAFFIC_CONTACT.minKick) {
        resolveCarPair(this.car, body, other, bodies.heavy);
        continue;
      }
      if (!plow) this.car = pushed;
      this.knocked.set(car.id, TRAFFIC_CONTACT.memory);
      contact.knocked = true;
      contact.after = { x: trial.x, y: trial.y, ...flungVelocity(other, trial) };
    }
  }

  private fromServer(server: ServerCarState, hidden: CarState): CarState {
    const ground = this.world.groundAt(server.x, server.y, server.z);
    const airborne = server.airborne;
    let driftDir: -1 | 0 | 1 = 0;
    if (server.drifting) {
      if (hidden.driftDir) {
        driftDir = hidden.driftDir;
      } else {
        const lat = -server.vx * Math.sin(server.heading) + server.vy * Math.cos(server.heading);
        driftDir = Math.abs(lat) > 0.5 ? (lat < 0 ? 1 : -1) : 0;
      }
    }
    return {
      ...hidden,
      x: server.x,
      y: server.y,
      z: server.z,
      heading: server.heading,
      vx: server.vx,
      vy: server.vy,
      vz: airborne ? hidden.vz : ground.gx * server.vx + ground.gy * server.vy,
      airborne,
      airTime: airborne ? hidden.airTime : 0,
      drifting: server.drifting,
      driftCharge: server.drifting ? hidden.driftCharge : 0,
      driftDir,
      driftCounter: server.drifting ? (hidden.driftCounter ?? 0) : 0,
      driftNeutral: server.drifting ? (hidden.driftNeutral ?? 0) : 0,
      nitro: server.nitro,
      boosting: server.boosting,
      brakeHold: hidden.brakeHold ?? 0,
      stunt: airborne ? hidden.stunt : undefined,
      stuntProgress: airborne ? (hidden.stuntProgress ?? 0) : 0,
      stuntCount: airborne ? (hidden.stuntCount ?? 0) : 0,
      prevHandbrake: hidden.prevHandbrake ?? false,
    };
  }

  private clearOffset(): void {
    this.offset.x = 0;
    this.offset.y = 0;
    this.offset.z = 0;
    this.offset.heading = 0;
  }
}

export function trafficAhead(
  car: Pick<TrafficBody, "x" | "y" | "vx" | "vy" | "slowing">,
  ahead: number,
): { x: number; y: number } {
  const speed = Math.hypot(car.vx, car.vy);
  if (speed === 0) return { x: car.x, y: car.y };
  const time = car.slowing > 0 ? Math.min(ahead, speed / car.slowing) : ahead;
  const share = time - (car.slowing * time * time) / (2 * speed);
  return { x: car.x + car.vx * share, y: car.y + car.vy * share };
}

function copyEffects(effects: readonly ActiveEffect[]): ActiveEffect[] {
  return effects.map((effect) => ({ kind: effect.kind, remaining: effect.remaining }));
}

export class TrafficTrack {
  private seen = new Map<number, Tracked>();

  constructor(private readonly world: CollisionWorld) {}

  observe(tick: number, cars: readonly TrafficView[]): TrafficBody[] {
    const seen = new Map<number, Tracked>();
    const bodies = cars.map(({ id, x, y, heading, lift, knocked, deck }) => {
      const before = this.seen.get(id);
      const from = before ? before.z + DECK_STEP : Infinity;
      const z =
        before || deck ? this.world.groundHeight(x, y, from) : this.world.terrainHeight(x, y);
      const seconds = before ? (tick - before.tick) * TICK_DT : 0;
      const moving =
        before && seconds > 0 && Math.hypot(x - before.x, y - before.y) <= TELEPORT_DISTANCE;
      const vx = moving ? (x - before.x) / seconds : 0;
      const vy = moving ? (y - before.y) / seconds : 0;
      const steady = moving && before.knocked === knocked;
      const speed = steady ? Math.hypot(vx, vy) : undefined;
      const previous = steady ? before.speed : undefined;
      seen.set(id, { x, y, z, heading, speed, knocked, tick });
      return {
        id,
        x,
        y,
        z,
        heading,
        turn: moving ? wrapAngle(heading - before.heading) / seconds : 0,
        vx,
        vy,
        slowing:
          previous === undefined || speed === undefined
            ? 0
            : Math.max(0, (previous - speed) / seconds),
        lift,
        knocked,
      };
    });
    this.seen = seen;
    return bodies;
  }
}
