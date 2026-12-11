import { CITY_MOODS } from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import { MOOD_VISUALS, blendMoodVisual } from "./moods.ts";
import { SUN_DIRECTION } from "./shadowSnap.ts";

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
      fogNearScale: 1,
      fogFarScale: 1,
      skyTint: [1, 1, 1],
      skyWarm: [1, 0.55, 0.22],
      skyHaloStrength: 0.65,
      skyZenith: [0.58, 0.8, 1.24],
      skyZenithDeepen: 0.28,
      skySunDir: [SUN_DIRECTION.x, SUN_DIRECTION.y, SUN_DIRECTION.z],
      sunDiscScale: 1,
      starStrength: 0,
      skyDesat: 0,
      windowLitBoost: 0,
      windowGlowScale: 1,
      glassSkyScale: 1,
      windowNeonAccent: 0,
      signGlow: 0,
      adGlow: 0,
      streetGlow: 1,
      wetness: 0,
      wetSheenColor: [0.92, 0.91, 0.88],
      wetNeonMix: 0,
      lampScale: 1,
      underglowScale: 1,
      bloomStrength: 0.42,
      bloomThreshold: 1.28,
      rainIntensity: 0,
      lightning: 0,
    });
  });

  it("defines high-visibility Golden Rush and foggy Storm Drift presets", () => {
    for (const mood of CITY_MOODS) {
      expect(MOOD_VISUALS[mood]).toBeDefined();
    }
    expect(MOOD_VISUALS.wet.wetness).toBe(1);
    expect(MOOD_VISUALS.wet.rainIntensity).toBe(1);
    expect(MOOD_VISUALS.wet.lightning).toBe(1);
    expect(MOOD_VISUALS.wet.skyDesat).toBeGreaterThan(0.5);
    expect(MOOD_VISUALS.wet.fogNearScale).toBeLessThan(0.3);
    expect(MOOD_VISUALS.wet.fogFarScale).toBeLessThan(0.5);
    expect(MOOD_VISUALS.wet.sunDiscScale).toBeLessThan(0.2);

    expect(MOOD_VISUALS.sunset.skySunDir[1]).toBeLessThan(MOOD_VISUALS.sunny.skySunDir[1]);
    expect(MOOD_VISUALS.sunset.sunDiscScale).toBeLessThan(0.5);
    expect(MOOD_VISUALS.sunset.skyHaloStrength).toBeGreaterThan(MOOD_VISUALS.sunny.skyHaloStrength);
  });
});

describe("blendMoodVisual", () => {
  it("returns exact parity when rushAmount is 0 or negative", () => {
    for (const mood of CITY_MOODS) {
      expect(blendMoodVisual(mood, 0)).toEqual(MOOD_VISUALS[mood]);
      expect(blendMoodVisual(mood, -0.5)).toEqual(MOOD_VISUALS[mood]);
    }
  });

  it("warms sunny/wet boldly toward sunset (keeping storm rain) and escalates sunset glow", () => {
    const sunnyHalf = blendMoodVisual("sunny", 0.5);
    const sunnyFull = blendMoodVisual("sunny", 1);
    expect(sunnyFull.skyHaloStrength).toBeGreaterThan(sunnyHalf.skyHaloStrength);
    expect(sunnyHalf.skyHaloStrength).toBeGreaterThan(MOOD_VISUALS.sunny.skyHaloStrength);
    expect(blendMoodVisual("sunny", 2)).toEqual(sunnyFull);

    const wetFull = blendMoodVisual("wet", 1);
    expect(wetFull.rainIntensity).toBe(1);
    expect(wetFull.lightning).toBe(1);

    const sunsetFull = blendMoodVisual("sunset", 1);
    expect(sunsetFull.windowGlowScale).toBeCloseTo(MOOD_VISUALS.sunset.windowGlowScale + 0.45, 6);
    expect(sunsetFull.lampScale).toBeCloseTo(MOOD_VISUALS.sunset.lampScale + 0.55, 6);
    expect(sunsetFull.signGlow).toBeCloseTo(MOOD_VISUALS.sunset.signGlow + 0.25, 6);
  });
});
