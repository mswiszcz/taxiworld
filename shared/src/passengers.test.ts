import { describe, expect, it } from "vitest";
import { CARS } from "./roster.ts";
import { IDLE_INPUT } from "./physics.ts";
import {
  DRIFTER,
  PASSENGER_KINDS,
  PASSENGERS,
  applyPassengerPhysics,
  pickPassenger,
  type PassengerKind,
} from "./passengers.ts";

describe("pickPassenger", () => {
  it.each<[number, PassengerKind]>([
    [0, "regular"],
    [0.3799, "regular"],
    [0.38, "impatient"],
    [0.5199, "impatient"],
    [0.52, "vip"],
    [0.6, "group"],
    [0.7, "menace"],
    [0.85, "drifter"],
    [0.9999, "drifter"],
  ])("when the roll is %s picks %s", (roll, kind) => {
    expect(pickPassenger(roll)).toBe(kind);
  });

  it.each([1, -0.1, Number.NaN])("when the roll is %s falls back to regular", (roll) => {
    expect(pickPassenger(roll)).toBe("regular");
  });

  it("keeps shares summing to 100 across the 6 passenger kinds", () => {
    const total = PASSENGER_KINDS.reduce((sum, kind) => sum + PASSENGERS[kind].share, 0);
    expect(PASSENGER_KINDS).toEqual(["regular", "impatient", "vip", "group", "menace", "drifter"]);
    expect(total).toBe(100);
  });

  it("when rolls are evenly spread picks each kind in proportion to its share", () => {
    const counts = new Map<PassengerKind, number>();
    for (let i = 0; i < 10_000; i++) {
      const kind = pickPassenger(i / 10_000);
      counts.set(kind, (counts.get(kind) ?? 0) + 1);
    }
    for (const kind of PASSENGER_KINDS) {
      expect(counts.get(kind)).toBe(PASSENGERS[kind].share * 100);
    }
  });
});

describe("applyPassengerPhysics", () => {
  it("leaves spec and input unchanged for non-drifter passengers", () => {
    const spec = CARS.cabbie;
    const input = { ...IDLE_INPUT, throttle: 1 };
    for (const kind of [
      "regular",
      "impatient",
      "vip",
      "group",
      "menace",
      null,
      undefined,
    ] as const) {
      expect(applyPassengerPhysics(spec, input, kind)).toEqual({ spec, input });
    }
  });

  it("juices drift charge and loosens drift grip for Drift Sensei", () => {
    const spec = CARS.cabbie;
    const input = { ...IDLE_INPUT, handbrake: true, driftChargeFactor: 2 };
    const out = applyPassengerPhysics(spec, input, "drifter");
    expect(out.spec.driftGrip).toBeCloseTo(spec.driftGrip * DRIFTER.driftGripMultiplier);
    expect(out.input.driftChargeFactor).toBeCloseTo(2 * DRIFTER.driftChargeMultiplier);
  });
});
