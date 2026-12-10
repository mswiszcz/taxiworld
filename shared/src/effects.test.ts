import { describe, expect, it } from "vitest";
import {
  DOUBLE_DECKER_MASS_FACTOR,
  OVERDRIVE_ACCELERATION_FACTOR,
  OVERDRIVE_MAX_SPEED_FACTOR,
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

  describe("with overdrive", () => {
    it("raises top speed and acceleration", () => {
      const { spec: boosted } = under({ kind: "overdrive", remaining: 1 });
      expect(boosted.maxSpeed).toBeCloseTo(spec.maxSpeed * OVERDRIVE_MAX_SPEED_FACTOR);
      expect(boosted.acceleration).toBe(spec.acceleration * OVERDRIVE_ACCELERATION_FACTOR);
    });
  });

  describe("with juggernaut", () => {
    it("multiplies mass", () => {
      expect(under({ kind: "juggernaut", remaining: 1 }).spec.mass).toBe(
        spec.mass * DOUBLE_DECKER_MASS_FACTOR,
      );
    });
  });

  describe("with magnet or freeze clock", () => {
    it("leaves the spec untouched", () => {
      expect(under({ kind: "magnet", remaining: 1 }).spec.maxSpeed).toBe(spec.maxSpeed);
      expect(under({ kind: "freezeClock", remaining: 1 }).spec.maxSpeed).toBe(spec.maxSpeed);
    });
  });

  describe("with hover", () => {
    it("enables hover input while leaving spec untouched", () => {
      const result = under({ kind: "hover", remaining: 1 });
      expect(result.input.hover).toBe(true);
      expect(result.spec.maxSpeed).toBe(spec.maxSpeed);
    });
  });

  describe("with pinball", () => {
    it("enables pinball input while leaving spec untouched", () => {
      const result = under({ kind: "pinball", remaining: 1 });
      expect(result.input.pinball).toBe(true);
      expect(result.spec.maxSpeed).toBe(spec.maxSpeed);
    });
  });

  describe("with escort", () => {
    it("leaves spec and input untouched", () => {
      const result = under({ kind: "escort", remaining: 1 });
      expect(result.spec.maxSpeed).toBe(spec.maxSpeed);
      expect(result.input).toEqual(flooring);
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
    under({ kind: "overdrive", remaining: 1 }, { kind: "juggernaut", remaining: 1 });
    expect(spec.maxSpeed).toBe(38);
  });
});

describe("tickEffects", () => {
  it("drops expired effects", () => {
    expect(
      tickEffects(
        [
          { kind: "overdrive", remaining: 0.02 },
          { kind: "magnet", remaining: 1 },
        ],
        0.05,
      ),
    ).toEqual([{ kind: "magnet", remaining: 0.95 }]);
  });
});

describe("addEffect", () => {
  it("extends rather than stacks", () => {
    const effects: ActiveEffect[] = [{ kind: "juggernaut", remaining: 2 }];
    addEffect(effects, "juggernaut", 6);
    expect(effects).toEqual([{ kind: "juggernaut", remaining: 6 }]);
  });
});
