import { describe, expect, it } from "vitest";
import { CAR_IDS, CARS } from "./roster.ts";
import {
  MAX_PART_COST,
  TUNING_PARTS,
  TUNING_PART_IDS,
  TUNING_SLOTS,
  performanceIndex,
  tunedSpec,
  type TuningLoadout,
  type TuningPartId,
  type TuningSlot,
} from "./tuning.ts";

const BASE = CARS.cabbie;

function withPart(loadout: TuningLoadout, slot: TuningSlot, id: TuningPartId): TuningLoadout {
  return { ...loadout, [slot]: id };
}

function everyLoadout(): TuningLoadout[] {
  return TUNING_SLOTS.reduce<TuningLoadout[]>(
    (loadouts, slot) =>
      loadouts.flatMap((loadout) => [
        loadout,
        ...TUNING_PART_IDS.filter((id) => TUNING_PARTS[id].slot === slot).map((id) =>
          withPart(loadout, slot, id),
        ),
      ]),
    [{}],
  );
}

describe("tunedSpec", () => {
  it("when the loadout is empty returns stock values in a new object", () => {
    const tuned = tunedSpec(BASE, {});
    expect(tuned).toEqual(BASE);
    expect(tuned).not.toBe(BASE);
  });

  it("applies each equipped part's multipliers", () => {
    for (const id of TUNING_PART_IDS) {
      const { slot, modifiers } = TUNING_PARTS[id];
      const tuned = tunedSpec(BASE, { [slot]: id });
      for (const [stat, multiplier] of Object.entries(modifiers)) {
        const key = stat as keyof typeof modifiers;
        expect(tuned[key]).toBeCloseTo(BASE[key] * multiplier!, 2);
      }
    }
  });

  it("keeps identity and non-tunable fields", () => {
    const tuned = tunedSpec(BASE, { engine: "torqueCam", body: "bullBar" });
    expect({
      id: tuned.id,
      name: tuned.name,
      tagline: tuned.tagline,
      color: tuned.color,
      reverseSpeed: tuned.reverseSpeed,
      radius: tuned.radius,
    }).toEqual({
      id: BASE.id,
      name: BASE.name,
      tagline: BASE.tagline,
      color: BASE.color,
      reverseSpeed: BASE.reverseSpeed,
      radius: BASE.radius,
    });
  });

  it("does not mutate the base spec", () => {
    const snapshot = { ...BASE };
    tunedSpec(BASE, { engine: "torqueCam", tyres: "streetSlicks" });
    expect(BASE).toEqual(snapshot);
  });

  it("ignores a part placed in the wrong slot", () => {
    expect(tunedSpec(BASE, { body: "torqueCam" })).toEqual(BASE);
  });
});

describe("performanceIndex", () => {
  it("when mass doubles scales the index by 2 to the 0.05", () => {
    const ratio = performanceIndex({ ...BASE, mass: BASE.mass * 2 }) / performanceIndex(BASE);
    expect(ratio).toBeCloseTo(2 ** 0.05, 10);
  });
});

describe("tuning balance", () => {
  it("when every part is a sidegrade keeps each part trading a stat up and down", () => {
    for (const id of TUNING_PART_IDS) {
      const multipliers = Object.values(TUNING_PARTS[id].modifiers);
      expect(multipliers.some((value) => value! > 1)).toBe(true);
      expect(multipliers.some((value) => value! < 1)).toBe(true);
    }
  });

  it("when every car has every single part keeps its cost within the part cap", () => {
    for (const carId of CAR_IDS) {
      const base = CARS[carId];
      const stock = performanceIndex(base);
      for (const id of TUNING_PART_IDS) {
        const { slot } = TUNING_PARTS[id];
        const ratio = performanceIndex(tunedSpec(base, { [slot]: id })) / stock;
        expect(ratio).toBeGreaterThanOrEqual(1 - MAX_PART_COST);
        expect(ratio).toBeLessThanOrEqual(1 + 1e-9);
      }
    }
  });

  it("when every car has every loadout never raises performance above stock", () => {
    for (const carId of CAR_IDS) {
      const base = CARS[carId];
      const stock = performanceIndex(base);
      for (const loadout of everyLoadout()) {
        const ratio = performanceIndex(tunedSpec(base, loadout)) / stock;
        expect(ratio).toBeLessThanOrEqual(1 + 1e-9);
      }
    }
  });
});
