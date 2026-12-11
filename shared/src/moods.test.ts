import { describe, expect, it } from "vitest";
import {
  CITY_MOODS,
  CITY_MOOD_LABELS,
  CITY_MOOD_META,
  DEFAULT_CITY_MOOD,
  PUBLIC_MOOD_ROTATION,
  applyMoodPhysics,
  isCityMood,
  pickPublicMood,
} from "./moods.ts";
import { IDLE_INPUT } from "./physics.ts";
import { CARS } from "./roster.ts";

describe("isCityMood", () => {
  it("accepts valid city moods", () => {
    for (const mood of CITY_MOODS) expect(isCityMood(mood)).toBe(true);
  });

  it("rejects random, dusk, empty, or unknown values", () => {
    expect(isCityMood("random")).toBe(false);
    expect(isCityMood("dusk")).toBe(false);
    expect(isCityMood("")).toBe(false);
    expect(isCityMood("night")).toBe(false);
    expect(isCityMood(null)).toBe(false);
    expect(isCityMood(42)).toBe(false);
  });
});

describe("pickPublicMood", () => {
  it("starts with sunny and rotates sunset -> wet", () => {
    expect(PUBLIC_MOOD_ROTATION).toEqual(["sunny", "sunset", "wet"]);
    expect(pickPublicMood(0)).toBe(DEFAULT_CITY_MOOD);
    expect(pickPublicMood(1)).toBe("sunset");
    expect(pickPublicMood(2)).toBe("wet");
    expect(pickPublicMood(3)).toBe("sunny");
  });

  it("handles negative wave indices safely", () => {
    expect(pickPublicMood(-1)).toBe("wet");
    expect(pickPublicMood(-3)).toBe("sunny");
  });
});

describe("CITY_MOOD_LABELS & CITY_MOOD_META", () => {
  it("provides punchy labels and metadata for every city mood", () => {
    for (const mood of CITY_MOODS) {
      expect(CITY_MOOD_LABELS[mood]).toBe(CITY_MOOD_META[mood].label);
      expect(CITY_MOOD_META[mood].banner.trim().length).toBeGreaterThan(0);
    }
    expect(CITY_MOOD_META.sunny.label).toBe("Sunny London");
    expect(CITY_MOOD_META.sunset.label).toBe("Golden Rush");
    expect(CITY_MOOD_META.wet.label).toBe("Storm Drift");
  });
});

describe("applyMoodPhysics", () => {
  const baseSpec = CARS.cabbie;

  it("leaves sunny spec and input completely untouched", () => {
    const out = applyMoodPhysics(baseSpec, IDLE_INPUT, "sunny");
    expect(out.spec).toBe(baseSpec);
    expect(out.input).toBe(IDLE_INPUT);
  });

  it("gives Storm Drift slicker drifts and boosted drift nitro", () => {
    const out = applyMoodPhysics(baseSpec, { ...IDLE_INPUT, driftChargeFactor: 2 }, "wet");
    expect(out.spec.driftGrip).toBeCloseTo(baseSpec.driftGrip * CITY_MOOD_META.wet.driftGripFactor);
    expect(out.input.driftChargeFactor).toBeCloseTo(2 * CITY_MOOD_META.wet.driftChargeFactor);
    expect(out.input.driftNitroFactor).toBeCloseTo(CITY_MOOD_META.wet.driftNitroFactor);
  });

  it("gives Golden Rush faster nitro regen", () => {
    const sunset = applyMoodPhysics(baseSpec, IDLE_INPUT, "sunset");
    expect(sunset.spec).toBe(baseSpec);
    expect(sunset.input.nitroRegenFactor).toBeGreaterThan(1);
  });
});
