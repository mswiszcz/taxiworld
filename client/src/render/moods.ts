import type { CityMood } from "@taxiworld/shared";
import { Color } from "three";
import { SUN_DIRECTION } from "./shadowSnap.ts";

export interface MoodVisual {
  sunColor: string;
  sunIntensity: number;
  fillSky: string;
  fillGround: string;
  fillIntensity: number;
  envIntensity: number;
  fogColor: string;
  fogNearScale: number;
  fogFarScale: number;
  skyTint: readonly [number, number, number];
  skyWarm: readonly [number, number, number];
  skyHaloStrength: number;
  skyZenith: readonly [number, number, number];
  skyZenithDeepen: number;
  skySunDir: readonly [number, number, number];
  sunDiscScale: number;
  starStrength: number;
  skyDesat: number;
  windowLitBoost: number;
  windowGlowScale: number;
  glassSkyScale: number;
  windowNeonAccent: number;
  signGlow: number;
  adGlow: number;
  streetGlow: number;
  wetness: number;
  wetSheenColor: readonly [number, number, number];
  wetNeonMix: number;
  lampScale: number;
  underglowScale: number;
  bloomStrength: number;
  bloomThreshold: number;
  rainIntensity: number;
  lightning: number;
}

const DAY_SUN_DIR: readonly [number, number, number] = [
  SUN_DIRECTION.x,
  SUN_DIRECTION.y,
  SUN_DIRECTION.z,
];
const GOLDEN_SUN_DIR: readonly [number, number, number] = [-0.74, 0.22, 0.64];

export const MOOD_VISUALS: Record<CityMood, MoodVisual> = {
  sunny: {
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
    skySunDir: DAY_SUN_DIR,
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
  },
  sunset: {
    sunColor: "#FFA966",
    sunIntensity: 3.6,
    fillSky: "#B896D2",
    fillGround: "#6E5866",
    fillIntensity: 1.75,
    envIntensity: 0.19,
    fogColor: "#D98E7C",
    fogNearScale: 0.9,
    fogFarScale: 0.92,
    skyTint: [1.08, 0.74, 0.7],
    skyWarm: [1, 0.4, 0.16],
    skyHaloStrength: 0.95,
    skyZenith: [0.28, 0.24, 0.78],
    skyZenithDeepen: 0.68,
    skySunDir: GOLDEN_SUN_DIR,
    sunDiscScale: 0.35,
    starStrength: 0.08,
    skyDesat: 0,
    windowLitBoost: 0.3,
    windowGlowScale: 1.8,
    glassSkyScale: 0.75,
    windowNeonAccent: 0,
    signGlow: 0.35,
    adGlow: 0.4,
    streetGlow: 1.3,
    wetness: 0.38,
    wetSheenColor: [1, 0.68, 0.46],
    wetNeonMix: 0,
    lampScale: 2.15,
    underglowScale: 1.35,
    bloomStrength: 0.44,
    bloomThreshold: 1.26,
    rainIntensity: 0,
    lightning: 0,
  },
  wet: {
    sunColor: "#D6E6F6",
    sunIntensity: 1.55,
    fillSky: "#74869A",
    fillGround: "#3E4A5A",
    fillIntensity: 1.78,
    envIntensity: 0.2,
    fogColor: "#6B7E92",
    fogNearScale: 0.22,
    fogFarScale: 0.42,
    skyTint: [0.5, 0.56, 0.64],
    skyWarm: [0.62, 0.74, 0.88],
    skyHaloStrength: 0.22,
    skyZenith: [0.46, 0.52, 0.64],
    skyZenithDeepen: 0.46,
    skySunDir: DAY_SUN_DIR,
    sunDiscScale: 0.08,
    starStrength: 0,
    skyDesat: 0.68,
    windowLitBoost: 0.3,
    windowGlowScale: 1.75,
    glassSkyScale: 0.65,
    windowNeonAccent: 0.35,
    signGlow: 0.45,
    adGlow: 0.55,
    streetGlow: 1.35,
    wetness: 1,
    wetSheenColor: [0.76, 0.9, 1],
    wetNeonMix: 0.42,
    lampScale: 2.35,
    underglowScale: 1.4,
    bloomStrength: 0.46,
    bloomThreshold: 1.18,
    rainIntensity: 1,
    lightning: 1,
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
  if (mood === "sunset") {
    return {
      ...base,
      fogColor: lerpHex(base.fogColor, "#F06055", 0.24 * rush),
      skyHaloStrength: base.skyHaloStrength + 0.35 * rush,
      windowGlowScale: base.windowGlowScale + 0.45 * rush,
      signGlow: base.signGlow + 0.25 * rush,
      adGlow: base.adGlow + 0.25 * rush,
      streetGlow: base.streetGlow + 0.2 * rush,
      lampScale: base.lampScale + 0.55 * rush,
      underglowScale: base.underglowScale + 0.25 * rush,
      bloomStrength: base.bloomStrength + 0.05 * rush,
      bloomThreshold: Math.max(1.12, base.bloomThreshold - 0.06 * rush),
    };
  }
  const target = MOOD_VISUALS.sunset;
  const t = 0.6 * rush;
  return {
    sunColor: lerpHex(base.sunColor, target.sunColor, t),
    sunIntensity: lerp(base.sunIntensity, target.sunIntensity, t),
    fillSky: lerpHex(base.fillSky, target.fillSky, t),
    fillGround: lerpHex(base.fillGround, target.fillGround, t),
    fillIntensity: lerp(base.fillIntensity, target.fillIntensity, t),
    envIntensity: lerp(base.envIntensity, target.envIntensity, t),
    fogColor: lerpHex(base.fogColor, target.fogColor, t),
    fogNearScale: lerp(base.fogNearScale, target.fogNearScale, t),
    fogFarScale: lerp(base.fogFarScale, target.fogFarScale, t),
    skyTint: lerpTriplet(base.skyTint, target.skyTint, t),
    skyWarm: lerpTriplet(base.skyWarm, target.skyWarm, t),
    skyHaloStrength: lerp(base.skyHaloStrength, target.skyHaloStrength, t),
    skyZenith: lerpTriplet(base.skyZenith, target.skyZenith, t),
    skyZenithDeepen: lerp(base.skyZenithDeepen, target.skyZenithDeepen, t),
    skySunDir: lerpTriplet(base.skySunDir, target.skySunDir, t),
    sunDiscScale: lerp(base.sunDiscScale, target.sunDiscScale, t),
    starStrength: lerp(base.starStrength, target.starStrength, t),
    skyDesat: lerp(base.skyDesat, target.skyDesat, t * 0.5),
    windowLitBoost: lerp(base.windowLitBoost, target.windowLitBoost, t),
    windowGlowScale: lerp(base.windowGlowScale, target.windowGlowScale, t) + 0.25 * rush,
    glassSkyScale: lerp(base.glassSkyScale, target.glassSkyScale, t),
    windowNeonAccent: Math.max(
      base.windowNeonAccent,
      lerp(base.windowNeonAccent, target.windowNeonAccent, t),
    ),
    signGlow: Math.max(base.signGlow, lerp(base.signGlow, target.signGlow, t)) + 0.15 * rush,
    adGlow: Math.max(base.adGlow, lerp(base.adGlow, target.adGlow, t)) + 0.15 * rush,
    streetGlow: Math.max(base.streetGlow, lerp(base.streetGlow, target.streetGlow, t)) + 0.1 * rush,
    wetness: Math.max(base.wetness, lerp(base.wetness, target.wetness, t)),
    wetSheenColor: lerpTriplet(base.wetSheenColor, target.wetSheenColor, t),
    wetNeonMix: Math.max(base.wetNeonMix, lerp(base.wetNeonMix, target.wetNeonMix, t)),
    lampScale: Math.max(base.lampScale, lerp(base.lampScale, target.lampScale, t)) + 0.3 * rush,
    underglowScale:
      Math.max(base.underglowScale, lerp(base.underglowScale, target.underglowScale, t)) +
      0.15 * rush,
    bloomStrength:
      Math.max(base.bloomStrength, lerp(base.bloomStrength, target.bloomStrength, t)) + 0.04 * rush,
    bloomThreshold: Math.min(
      base.bloomThreshold,
      lerp(base.bloomThreshold, target.bloomThreshold, t),
    ),
    rainIntensity: base.rainIntensity,
    lightning: base.lightning,
  };
}
