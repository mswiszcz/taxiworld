import { FARE_COMBO, createCarState, type CarState } from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import {
  COMBO_WINDOW_SECONDS,
  TipTracker,
  fareComboMultiplier,
  type TipObservation,
  type TipObservations,
} from "./tips.ts";

function observation(overrides: Partial<TipObservation> = {}): TipObservation {
  return {
    now: 0,
    dt: 1,
    car: createCarState([0, 0]),
    speed: 0,
    launched: false,
    landed: false,
    airTime: 0,
    carryingFare: false,
    nearObstacles: new Set(),
    collidedObstacles: new Set(),
    ...overrides,
  };
}

const drifting: CarState = { ...createCarState([0, 0]), drifting: true };

function driftJumpPass(tracker: TipTracker, carryingFare: boolean, now = 0): TipObservations {
  tracker.observe(
    observation({
      now,
      car: drifting,
      launched: true,
      speed: 20,
      nearObstacles: new Set(["cab:2"]),
      carryingFare,
    }),
  );
  return tracker.observe(
    observation({ now: now + 1, landed: true, airTime: 1, speed: 20, carryingFare }),
  );
}

describe("TipTracker", () => {
  describe("when no fare is aboard", () => {
    it("reports drift, jump and pass as style", () => {
      const { style } = driftJumpPass(new TipTracker(), false);
      expect(style).toEqual(["drift", "air", "nearMiss"]);
    });

    it("pays no awards", () => {
      const { awards } = driftJumpPass(new TipTracker(), false);
      expect(awards).toEqual([]);
    });

    it("builds no combo", () => {
      const tracker = new TipTracker();
      driftJumpPass(tracker, false);
      tracker.observe(observation({ now: 2, car: drifting, carryingFare: true }));
      const { awards } = tracker.observe(observation({ now: 3, carryingFare: true }));
      expect(awards.map((award) => award.combo)).toEqual([1]);
    });
  });

  describe("when a fare is aboard", () => {
    it("pays the reported style kinds in order", () => {
      const { style, awards } = driftJumpPass(new TipTracker(), true);
      expect(style).toEqual(["drift", "air", "nearMiss"]);
      expect(awards.map((award) => award.tip)).toEqual(style);
    });

    it("tracks currentCombo within the window and expires outside it", () => {
      const tracker = new TipTracker();
      tracker.pay("drift", 10);
      tracker.pay("air", 12);
      expect(tracker.currentCombo(12 + COMBO_WINDOW_SECONDS)).toBe(2);
      expect(tracker.currentCombo(12 + COMBO_WINDOW_SECONDS + 0.1)).toBe(0);
    });

    it("supports custom combo windows and direct advanceCombo calls", () => {
      const tracker = new TipTracker(COMBO_WINDOW_SECONDS + 1.5);
      expect(tracker.advanceCombo(10)).toBe(1);
      expect(tracker.advanceCombo(16)).toBe(2);
      expect(tracker.currentCombo(16 + COMBO_WINDOW_SECONDS + 1.5)).toBe(2);
      expect(tracker.currentCombo(16 + COMBO_WINDOW_SECONDS + 1.6)).toBe(0);
    });

    it("emits and pays a stunt tip when landing clean mid-air stunts", () => {
      const tracker = new TipTracker();
      tracker.observe(observation({ now: 0, launched: true, carryingFare: true }));
      const landed = tracker.observe(
        observation({ now: 1, landed: true, airTime: 0.9, stuntsLanded: 2, carryingFare: true }),
      );
      expect(landed.style).toEqual(["air", "stunt"]);
      expect(landed.awards.map((award) => award.tip)).toEqual(["air", "stunt"]);
    });
  });
});

describe("fareComboMultiplier", () => {
  it("returns 1 at combo 0 or 1 and scales up to the cap", () => {
    expect(fareComboMultiplier(0)).toBe(1);
    expect(fareComboMultiplier(1)).toBe(1);
    expect(fareComboMultiplier(3)).toBeCloseTo(1 + FARE_COMBO.step * 2);
    expect(fareComboMultiplier(20)).toBe(FARE_COMBO.maxMultiplier);
  });
});
