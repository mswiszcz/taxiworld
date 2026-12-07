import { createCarState, type CarState } from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import { TipTracker, type TipObservation, type TipObservations } from "./tips.ts";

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

    it("keeps the combo for the next fare", () => {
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
  });
});
