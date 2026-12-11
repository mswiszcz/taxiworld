import { describe, expect, it } from "vitest";
import {
  DOUBLE_DECKER_MASS_FACTOR,
  HYPER_ACCEL_FACTOR,
  HYPER_GRIP_FACTOR,
  HYPER_MAX_SPEED_FACTOR,
  HYPER_NITRO_REGEN_FACTOR,
  KAIJU_MASS_FACTOR,
  KAIJU_RADIUS_FACTOR,
  LOW_GRAV_FACTOR,
  OILY_BRAKING_FACTOR,
  OILY_DRIFT_GRIP_FACTOR,
  OILY_GRIP_FACTOR,
  OILY_TURN_RATE_FACTOR,
  OVERDRIVE_ACCELERATION_FACTOR,
  OVERDRIVE_MAX_SPEED_FACTOR,
  RC_GRIP_FACTOR,
  RC_RADIUS_FACTOR,
  RC_TURN_RATE_FACTOR,
  SIREN_PLOW_MASS_FACTOR,
  SIREN_PLOW_SPEED_FACTOR,
  SOAPY_BRAKING_FACTOR,
  SOAPY_DRIFT_GRIP_FACTOR,
  SOAPY_GRIP_FACTOR,
  SOAPY_TURN_RATE_FACTOR,
  SUPER_BUMPER_MASS_FACTOR,
  addEffect,
  applyEffects,
  inFrontArc,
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

  describe("with magnet or royalEscort", () => {
    it("leaves the spec and driving input untouched", () => {
      expect(under({ kind: "magnet", remaining: 1 }).spec.maxSpeed).toBe(spec.maxSpeed);
      const escort = under({ kind: "royalEscort", remaining: 1 });
      expect(escort.spec.maxSpeed).toBe(spec.maxSpeed);
      expect(escort.input).toEqual(flooring);
    });
  });

  describe("with pinball", () => {
    it("enables pinball input while leaving spec untouched", () => {
      const result = under({ kind: "pinball", remaining: 1 });
      expect(result.input.pinball).toBe(true);
      expect(result.spec.maxSpeed).toBe(spec.maxSpeed);
    });
  });

  describe("with tubeExpress", () => {
    it("marks tubeExpress input while leaving spec untouched", () => {
      const result = under({ kind: "tubeExpress", remaining: 1 });
      expect(result.input.tubeExpress).toBe(true);
      expect(result.spec.maxSpeed).toBe(spec.maxSpeed);
    });
  });

  describe("with special effects", () => {
    it("scales mass and radius for kaiju", () => {
      const { spec: kaiju } = under({ kind: "kaiju", remaining: 1 });
      expect(kaiju.mass).toBe(spec.mass * KAIJU_MASS_FACTOR);
      expect(kaiju.radius).toBeCloseTo(spec.radius * KAIJU_RADIUS_FACTOR);
    });

    it("shrinks radius and sharpens turn rate and grip for rc", () => {
      const { spec: rc } = under({ kind: "rc", remaining: 1 });
      expect(rc.radius).toBeCloseTo(spec.radius * RC_RADIUS_FACTOR);
      expect(rc.turnRate).toBeCloseTo(spec.turnRate * RC_TURN_RATE_FACTOR);
      expect(rc.grip).toBeCloseTo(spec.grip * RC_GRIP_FACTOR);
      expect(rc.driftGrip).toBeCloseTo(spec.driftGrip * RC_GRIP_FACTOR);
    });

    it("cuts grip deeper than soapy and overrides soapy when oily is active", () => {
      const { spec: oily, input } = under(
        { kind: "oily", remaining: 2 },
        { kind: "soapy", remaining: 2 },
      );
      expect(oily.grip).toBeCloseTo(spec.grip * OILY_GRIP_FACTOR);
      expect(oily.driftGrip).toBeCloseTo(spec.driftGrip * OILY_DRIFT_GRIP_FACTOR);
      expect(oily.turnRate).toBeCloseTo(spec.turnRate * OILY_TURN_RATE_FACTOR);
      expect(oily.braking).toBeCloseTo(spec.braking * OILY_BRAKING_FACTOR);
      expect(oily.grip).toBeLessThan(spec.grip * SOAPY_GRIP_FACTOR);
      expect(input.soapy).toBe(true);
    });

    it("boosts mass for superBumper and tests the front 180-degree arc", () => {
      const { spec: bumper } = under({ kind: "superBumper", remaining: 3 });
      expect(bumper.mass).toBe(spec.mass * SUPER_BUMPER_MASS_FACTOR);
      expect(inFrontArc(0, 0, 0, 5, 0)).toBe(true);
      expect(inFrontArc(0, 0, 0, 0, 5)).toBe(true);
      expect(inFrontArc(0, 0, 0, -1, 0)).toBe(false);
    });

    it("cuts grip deeply and enables soapy glide for soapy", () => {
      const { spec: soapy, input } = under({ kind: "soapy", remaining: 1 });
      expect(soapy.grip).toBeCloseTo(spec.grip * SOAPY_GRIP_FACTOR);
      expect(soapy.driftGrip).toBeCloseTo(spec.driftGrip * SOAPY_DRIFT_GRIP_FACTOR);
      expect(soapy.turnRate).toBeCloseTo(spec.turnRate * SOAPY_TURN_RATE_FACTOR);
      expect(soapy.braking).toBeCloseTo(spec.braking * SOAPY_BRAKING_FACTOR);
      expect(input.soapy).toBe(true);
    });

    it("boosts speed, accel, nitro regen for hyper and adds grip for hyperGrip", () => {
      const { spec: hyper, input: hyperIn } = under({ kind: "hyper", remaining: 1 });
      expect(hyper.maxSpeed).toBeCloseTo(spec.maxSpeed * HYPER_MAX_SPEED_FACTOR);
      expect(hyper.acceleration).toBeCloseTo(spec.acceleration * HYPER_ACCEL_FACTOR);
      expect(hyper.grip).toBe(spec.grip);
      expect(hyperIn.nitroRegenFactor).toBe(HYPER_NITRO_REGEN_FACTOR);

      const { spec: grip, input: gripIn } = under({ kind: "hyperGrip", remaining: 1 });
      expect(grip.maxSpeed).toBeCloseTo(spec.maxSpeed * HYPER_MAX_SPEED_FACTOR);
      expect(grip.grip).toBeCloseTo(spec.grip * HYPER_GRIP_FACTOR);
      expect(gripIn.nitroRegenFactor).toBe(HYPER_NITRO_REGEN_FACTOR);
    });

    it("reduces gravityFactor for lowGrav", () => {
      const { input } = under({ kind: "lowGrav", remaining: 1 });
      expect(input.gravityFactor).toBe(LOW_GRAV_FACTOR);
    });

    it("boosts mass and speed for sirenPlow", () => {
      const { spec: plow } = under({ kind: "sirenPlow", remaining: 1 });
      expect(plow.mass).toBe(spec.mass * SIREN_PLOW_MASS_FACTOR);
      expect(plow.maxSpeed).toBeCloseTo(spec.maxSpeed * SIREN_PLOW_SPEED_FACTOR);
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
    const originalMaxSpeed = spec.maxSpeed;
    under({ kind: "overdrive", remaining: 1 }, { kind: "juggernaut", remaining: 1 });
    expect(spec.maxSpeed).toBe(originalMaxSpeed);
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
