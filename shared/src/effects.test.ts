import { describe, expect, it } from "vitest";
import {
  DOUBLE_DECKER_MASS_FACTOR,
  SLICK_GRIP_FACTOR,
  TURBO_ACCELERATION_FACTOR,
  TURBO_MAX_SPEED_FACTOR,
  addEffect,
  applyEffects,
  tickEffects,
  type ActiveEffect,
} from "./effects.ts";
import { IDLE_INPUT, type DriveInput } from "./physics.ts";
import { CARS } from "./roster.ts";

const spec = CARS.cabbie;
const flooring: DriveInput = { ...IDLE_INPUT, throttle: 1, steer: 0.2 };

function under(...effects: ActiveEffect[]) {
  return applyEffects(spec, flooring, effects);
}

describe("applyEffects", () => {
  describe("without effects", () => {
    it("returns spec and input untouched", () => {
      const result = under();
      expect(result.spec).toBe(spec);
      expect(result.input).toBe(flooring);
    });
  });

  describe("with turbo", () => {
    it("raises top speed and acceleration", () => {
      const { spec: boosted } = under({ kind: "turbo", remaining: 1 });
      expect(boosted.maxSpeed).toBeCloseTo(spec.maxSpeed * TURBO_MAX_SPEED_FACTOR);
      expect(boosted.acceleration).toBe(spec.acceleration * TURBO_ACCELERATION_FACTOR);
    });
  });

  describe("with a double-decker", () => {
    it("multiplies mass", () => {
      expect(under({ kind: "doubleDecker", remaining: 1 }).spec.mass).toBe(
        spec.mass * DOUBLE_DECKER_MASS_FACTOR,
      );
    });
  });

  describe("with a slick", () => {
    it("drops grip below drift grip", () => {
      const { spec: slick } = under({ kind: "slick", remaining: 1 });
      expect(slick.grip).toBeCloseTo(spec.driftGrip * SLICK_GRIP_FACTOR);
      expect(slick.driftGrip).toBeCloseTo(spec.driftGrip * SLICK_GRIP_FACTOR);
    });
  });

  describe("with a spin-out", () => {
    it("cuts throttle and forces handbrake", () => {
      const { input } = under({ kind: "spin", remaining: 1 });
      expect(input).toMatchObject({ throttle: 0, handbrake: true });
      expect(Math.abs(input.steer)).toBe(1);
    });

    it("suppresses nitro", () => {
      const { input } = applyEffects(spec, { ...flooring, nitro: true }, [
        { kind: "spin", remaining: 1 },
      ]);
      expect(input.nitro).toBe(false);
    });

    it("oscillates the steering over time", () => {
      const steers = [1.1, 0.9, 0.7, 0.5, 0.3].map(
        (remaining) => under({ kind: "spin", remaining }).input.steer,
      );
      expect(new Set(steers)).toEqual(new Set([1, -1]));
    });
  });

  it("leaves the caller's spec intact", () => {
    under({ kind: "turbo", remaining: 1 }, { kind: "doubleDecker", remaining: 1 });
    expect(spec.maxSpeed).toBe(38);
  });
});

describe("tickEffects", () => {
  it("drops expired effects", () => {
    expect(
      tickEffects(
        [
          { kind: "turbo", remaining: 0.02 },
          { kind: "fog", remaining: 1 },
        ],
        0.05,
      ),
    ).toEqual([{ kind: "fog", remaining: 0.95 }]);
  });
});

describe("addEffect", () => {
  it("extends rather than stacks", () => {
    const effects: ActiveEffect[] = [{ kind: "shield", remaining: 2 }];
    addEffect(effects, "shield", 6);
    expect(effects).toEqual([{ kind: "shield", remaining: 6 }]);
  });
});
