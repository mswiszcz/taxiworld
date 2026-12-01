import {
  TICK_RATE,
  type GameEvent,
  type InputMessage,
  type Prop,
  type Vec2,
} from "@taxiworld/shared";
import type { Cab, CabProfile } from "../game/cab.ts";
import type { Customer } from "../game/customers.ts";
import type { ShiftOutcome } from "../game/progress.ts";
import { Simulation, type SimulationOptions } from "../game/simulation.ts";
import { buildTestRuntime, profileFor, seededRandom } from "./fixtures.ts";

const testDropoffs = buildTestRuntime().dropoffs;

export function dropoffOf(cab: Cab, dropoffs = testDropoffs): Vec2 {
  return dropoffs[cab.fare!.destinationIndex]!;
}

export function deliver(sim: Simulation, cab: Cab): GameEvent[] {
  park(cab, dropoffOf(cab));
  return sim.step();
}

export function setup(options: Partial<SimulationOptions> = {}, props: Prop[] = []) {
  const recorded: ShiftOutcome[] = [];
  const sim = new Simulation({
    city: buildTestRuntime([], props),
    shifts: { record: (outcome) => recorded.push(outcome) },
    random: seededRandom(),
    botTarget: 0,
    ...options,
  });
  return { sim, recorded };
}

export function join(sim: Simulation, id: string, overrides: Partial<CabProfile> = {}): Cab {
  return sim.join(profileFor(id, overrides));
}

export function park(cab: Cab, [x, y]: Vec2, heading = 0): void {
  Object.assign(cab.car, { x, y, z: 0, vx: 0, vy: 0, vz: 0, heading });
}

export function run(sim: Simulation, seconds: number): GameEvent[] {
  const events: GameEvent[] = [];
  for (let i = 0; i < Math.round(seconds * TICK_RATE); i++) events.push(...sim.step());
  return events;
}

export function ofKind<K extends GameEvent["kind"]>(events: GameEvent[], kind: K) {
  return events.filter((event): event is Extract<GameEvent, { kind: K }> => event.kind === kind);
}

let seq = 0;
export function send(sim: Simulation, id: string, input: Partial<InputMessage>): void {
  sim.applyInput(id, {
    t: "input",
    seq: ++seq,
    throttle: 0,
    steer: 0,
    handbrake: false,
    hop: false,
    dash: false,
    ...input,
  });
}

export function waitingCustomer(sim: Simulation, net: number | null = null): Customer {
  return sim.customers.all.find(
    (customer) =>
      !customer.carried && (customer.reservedFor === null || customer.reservedFor === net),
  )!;
}

export function pickUp(sim: Simulation, cab: Cab): NonNullable<Cab["fare"]> {
  const customer = waitingCustomer(sim, cab.net);
  park(cab, [customer.position[0] + 3, customer.position[1]]);
  sim.step();
  return cab.fare!;
}

export function carrying(sim: Simulation, cab: Cab, aboardSeconds = 5): NonNullable<Cab["fare"]> {
  const fare = pickUp(sim, cab);
  fare.aboardSeconds = aboardSeconds;
  return fare;
}
