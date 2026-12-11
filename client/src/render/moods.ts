import type { CityMood } from "@taxiworld/shared";
import { Color } from "three";

export interface MoodVisual {
  sunColor: string;
  sunIntensity: number;
  fillSky: string;
  fillGround: string;
  fillIntensity: number;
  envIntensity: number;
  fogColor: string;
  fogFarScale: number;
  skyTint: readonly [number, number, number];
  skyWarm: readonly [number, number, number];
  skyHaloStrength: number;
  skyZenith: readonly [number, number, number];
  skyZenithDeepen: number;
  windowLitBoost: number;
  windowGlowScale: number;
  glassSkyScale: number;
  wetness: number;
  lampScale: number;
}

export const MOOD_VISUALS: Record<CityMood, MoodVisual> = {
  sunny: {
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
  },
  sunset: {
    sunColor: "#FFB36B",
    sunIntensity: 4.25,
    fillSky: "#C8A8E8",
    fillGround: "#A47E78",
    fillIntensity: 1.95,
    envIntensity: 0.2,
    fogColor: "#F2B58D",
    fogFarScale: 0.94,
    skyTint: [1.06, 0.82, 0.78],
    skyWarm: [1, 0.42, 0.12],
    skyHaloStrength: 1.05,
    skyZenith: [0.42, 0.44, 0.88],
    skyZenithDeepen: 0.48,
    windowLitBoost: 0.22,
    windowGlowScale: 1.75,
    glassSkyScale: 0.85,
    wetness: 0.25,
    lampScale: 1.55,
  },
  dusk: {
    sunColor: "#C6B8FF",
    sunIntensity: 1.65,
    fillSky: "#6488D4",
    fillGround: "#3B4666",
    fillIntensity: 1.85,
    envIntensity: 0.22,
    fogColor: "#4A669E",
    fogFarScale: 0.88,
    skyTint: [0.42, 0.52, 0.82],
    skyWarm: [0.95, 0.45, 0.65],
    skyHaloStrength: 0.55,
    skyZenith: [0.22, 0.3, 0.68],
    skyZenithDeepen: 0.62,
    windowLitBoost: 0.38,
    windowGlowScale: 2.85,
    glassSkyScale: 0.55,
    wetness: 0.75,
    lampScale: 2.4,
  },
  wet: {
    sunColor: "#FFF2D6",
    sunIntensity: 3.45,
    fillSky: "#C6D8EC",
    fillGround: "#9AA6B4",
    fillIntensity: 2.45,
    envIntensity: 0.24,
    fogColor: "#A6C4DC",
    fogFarScale: 0.85,
    skyTint: [0.88, 0.94, 1.02],
    skyWarm: [0.95, 0.85, 0.72],
    skyHaloStrength: 0.45,
    skyZenith: [0.64, 0.76, 0.96],
    skyZenithDeepen: 0.22,
    windowLitBoost: 0.14,
    windowGlowScale: 1.35,
    glassSkyScale: 0.95,
    wetness: 1,
    lampScale: 1.65,
  },
};

const lerpColorA = new Color();
const lerpColorB = new Color();

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpTriplet(
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  t: number,
): readonly [number, number, number] {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

function lerpHex(a: string, b: string, t: number): string {
  lerpColorA.set(a);
  lerpColorB.set(b);
  return `#${lerpColorA.lerp(lerpColorB, t).getHexString()}`;
}

export function blendMoodVisual(mood: CityMood, rushAmount: number): MoodVisual {
  const base = MOOD_VISUALS[mood];
  const rush = Math.min(1, Math.max(0, rushAmount));
  if (rush <= 0) return base;
  if (mood === "sunset" || mood === "dusk") {
    return {
      ...base,
      skyHaloStrength: base.skyHaloStrength + 0.12 * rush,
      windowGlowScale: base.windowGlowScale + 0.25 * rush,
      lampScale: base.lampScale + 0.25 * rush,
    };
  }
  const target = MOOD_VISUALS.sunset;
  const t = 0.22 * rush;
  return {
    sunColor: lerpHex(base.sunColor, target.sunColor, t),
    sunIntensity: lerp(base.sunIntensity, target.sunIntensity, t),
    fillSky: lerpHex(base.fillSky, target.fillSky, t),
    fillGround: lerpHex(base.fillGround, target.fillGround, t),
    fillIntensity: lerp(base.fillIntensity, target.fillIntensity, t),
    envIntensity: lerp(base.envIntensity, target.envIntensity, t),
    fogColor: lerpHex(base.fogColor, target.fogColor, t),
    fogFarScale: lerp(base.fogFarScale, target.fogFarScale, t),
    skyTint: lerpTriplet(base.skyTint, target.skyTint, t),
    skyWarm: lerpTriplet(base.skyWarm, target.skyWarm, t),
    skyHaloStrength: lerp(base.skyHaloStrength, target.skyHaloStrength, t),
    skyZenith: lerpTriplet(base.skyZenith, target.skyZenith, t),
    skyZenithDeepen: lerp(base.skyZenithDeepen, target.skyZenithDeepen, t),
    windowLitBoost: lerp(base.windowLitBoost, target.windowLitBoost, t),
    windowGlowScale: lerp(base.windowGlowScale, target.windowGlowScale, t),
    glassSkyScale: lerp(base.glassSkyScale, target.glassSkyScale, t),
    wetness: lerp(base.wetness, target.wetness, t),
    lampScale: lerp(base.lampScale, target.lampScale, t),
  };
}
