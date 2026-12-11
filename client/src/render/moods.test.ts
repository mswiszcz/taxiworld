import { CITY_MOODS } from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import { MOOD_VISUALS, blendMoodVisual } from "./moods.ts";

describe("MOOD_VISUALS", () => {
  it("preserves the existing sunny London daylight constants exactly", () => {
    expect(MOOD_VISUALS.sunny).toEqual({
      sunColor: "#FFE4B5",
      sunIntensity: 4.1,
      fillSky: "#D4E4FA",
      fillGround: "#B8A494",
      fillIntensity: 2.25,
      envIntensity: 0.19,
      fogColor: "#8CD6FE",
      fogFarScale: 1,
      skyTint: [1, 1, 1],
      skyWarm: [1, 0.55, 0.22],
      skyHaloStrength: 0.65,
      skyZenith: [0.58, 0.8, 1.24],
      skyZenithDeepen: 0.28,
      windowLitBoost: 0,
      windowGlowScale: 1,
      glassSkyScale: 1,
      wetness: 0,
      lampScale: 1,
    });
  });

  it("defines distinct presets for every CityMood", () => {
    for (const mood of CITY_MOODS) {
      expect(MOOD_VISUALS[mood]).toBeDefined();
    }
    expect(MOOD_VISUALS.dusk.windowGlowScale).toBeGreaterThan(MOOD_VISUALS.sunny.windowGlowScale);
    expect(MOOD_VISUALS.wet.wetness).toBe(1);
  });
});

describe("blendMoodVisual", () => {
  it("returns exact parity when rushAmount is 0 or negative", () => {
    for (const mood of CITY_MOODS) {
      expect(blendMoodVisual(mood, 0)).toEqual(MOOD_VISUALS[mood]);
      expect(blendMoodVisual(mood, -0.5)).toEqual(MOOD_VISUALS[mood]);
    }
  });

  it("warms sunny/wet toward sunset and intensifies sunset/dusk glow during Rush Hour", () => {
    const sunnyHalf = blendMoodVisual("sunny", 0.5);
    const sunnyFull = blendMoodVisual("sunny", 1);
    expect(sunnyFull.skyHaloStrength).toBeGreaterThan(sunnyHalf.skyHaloStrength);
    expect(sunnyHalf.skyHaloStrength).toBeGreaterThan(MOOD_VISUALS.sunny.skyHaloStrength);
    expect(blendMoodVisual("sunny", 2)).toEqual(sunnyFull);

    const duskFull = blendMoodVisual("dusk", 1);
    expect(duskFull.windowGlowScale).toBeCloseTo(MOOD_VISUALS.dusk.windowGlowScale + 0.25, 6);
    expect(duskFull.lampScale).toBeCloseTo(MOOD_VISUALS.dusk.lampScale + 0.25, 6);
  });
});
