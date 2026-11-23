import {
  TICK_DT,
  applyEffects,
  createCarState,
  stepCar,
  tickEffects,
  type ActiveEffect,
  type CarSpec,
  type CarState,
  type CarView,
  type CollisionWorld,
  type DriveInput,
  type StepResult,
} from "@taxiworld/shared";
import { wrapAngle } from "../game/angles.ts";

export const SNAP_DISTANCE = 12;
const CORRECTION_RATE = 10;
const HEADING_SNAP = Math.PI / 2;

interface PendingInput {
  seq: number;
  input: DriveInput;
  after: CarState;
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
  Pick<CarState, "nitro">;

export class CarPredictor {
  private car: CarState;
  private effects: ActiveEffect[];
  private pending: PendingInput[] = [];
  readonly offset: CorrectionOffset = { x: 0, y: 0, z: 0, heading: 0 };

  constructor(
    private readonly spec: CarSpec,
    private readonly world: CollisionWorld,
    start: ServerCarState,
    effects: readonly ActiveEffect[] = [],
  ) {
    this.car = this.fromServer(start, createCarState([start.x, start.y], start.heading, world));
    this.effects = copyEffects(effects);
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

  applyInput(seq: number, input: DriveInput): StepResult {
    const result = this.step(input);
    this.pending.push({ seq, input, after: { ...this.car } });
    return result;
  }

  reconcile(server: ServerCarState, lastInputSeq: number, effects: readonly ActiveEffect[]): void {
    const acked = this.pending.filter((entry) => entry.seq <= lastInputSeq);
    this.pending = this.pending.filter((entry) => entry.seq > lastInputSeq);
    const hidden = acked.at(-1)?.after ?? this.car;
    const before = { ...this.car };

    this.car = this.fromServer(server, hidden);
    this.effects = copyEffects(effects);
    for (const entry of this.pending) {
      this.step(entry.input);
      entry.after = { ...this.car };
    }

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

  private step(input: DriveInput): StepResult {
    const driven = applyEffects(this.spec, input, this.effects);
    const result = stepCar(this.car, driven.input, driven.spec, this.world, TICK_DT);
    this.effects = tickEffects(this.effects, TICK_DT);
    return result;
  }

  private fromServer(server: ServerCarState, hidden: CarState): CarState {
    const ground = this.world.groundAt(server.x, server.y, server.z);
    const airborne = server.airborne;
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
      nitro: server.nitro,
    };
  }

  private clearOffset(): void {
    this.offset.x = 0;
    this.offset.y = 0;
    this.offset.z = 0;
    this.offset.heading = 0;
  }
}

function copyEffects(effects: readonly ActiveEffect[]): ActiveEffect[] {
  return effects.map((effect) => ({ kind: effect.kind, remaining: effect.remaining }));
}
