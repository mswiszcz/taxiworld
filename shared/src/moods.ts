import type { DriveInput } from "./physics.ts";
import type { CarSpec } from "./roster.ts";

export const CITY_MOODS = ["sunny", "sunset", "wet"] as const;
export type CityMood = (typeof CITY_MOODS)[number];

export const DEFAULT_CITY_MOOD: CityMood = "sunny";
export const PUBLIC_MOOD_ROTATION: readonly CityMood[] = ["sunny", "sunset", "wet"];

export const RANDOM_MOOD = "random";
export const PARTY_MOOD_CHOICES = [RANDOM_MOOD, ...CITY_MOODS] as const;
export type PartyMoodChoice = (typeof PARTY_MOOD_CHOICES)[number];

export interface CityMoodMeta {
  label: string;
  icon: string;
  banner: string;
  tag?: string;
  perk?: string;
  driftGripFactor: number;
  driftChargeFactor: number;
  driftNitroFactor: number;
  nitroRegenFactor: number;
}

export const CITY_MOOD_META: Record<CityMood, CityMoodMeta> = {
  sunny: {
    label: "Sunny London",
    icon: "☀️",
    banner: "SUNNY LONDON",
    driftGripFactor: 1,
    driftChargeFactor: 1,
    driftNitroFactor: 1,
    nitroRegenFactor: 1,
  },
  sunset: {
    label: "Golden Rush",
    icon: "🌇",
    banner: "GOLDEN RUSH",
    tag: "HIGH-SPEED SUNSET",
    perk: "+15% NITRO REGEN",
    driftGripFactor: 1,
    driftChargeFactor: 1,
    driftNitroFactor: 1,
    nitroRegenFactor: 1.15,
  },
  wet: {
    label: "Storm Drift",
    icon: "🌧️",
    banner: "STORM DRIFT",
    tag: "SLICK STREETS",
    perk: "EXTRA SLIDE · +35% DRIFT NITRO",
    driftGripFactor: 0.82,
    driftChargeFactor: 1.2,
    driftNitroFactor: 1.35,
    nitroRegenFactor: 1,
  },
};

export const CITY_MOOD_LABELS: Record<CityMood, string> = {
  sunny: CITY_MOOD_META.sunny.label,
  sunset: CITY_MOOD_META.sunset.label,
  wet: CITY_MOOD_META.wet.label,
};

export function isCityMood(value: unknown): value is CityMood {
  return typeof value === "string" && (CITY_MOODS as readonly string[]).includes(value);
}

export function pickPublicMood(waveIndex: number): CityMood {
  const len = PUBLIC_MOOD_ROTATION.length;
  const idx = ((Math.trunc(waveIndex) % len) + len) % len;
  return PUBLIC_MOOD_ROTATION[idx]!;
}

/** Applies the subtle arcade driving perk of the active city mood (server + client predictor). */
export function applyMoodPhysics(
  spec: CarSpec,
  input: DriveInput,
  mood: CityMood,
): { spec: CarSpec; input: DriveInput } {
  const meta = CITY_MOOD_META[mood];
  if (
    meta.driftGripFactor === 1 &&
    meta.driftChargeFactor === 1 &&
    meta.driftNitroFactor === 1 &&
    meta.nitroRegenFactor === 1
  ) {
    return { spec, input };
  }
  const nextSpec =
    meta.driftGripFactor === 1
      ? spec
      : { ...spec, driftGrip: spec.driftGrip * meta.driftGripFactor };
  const nextInput: DriveInput = {
    ...input,
    ...(meta.driftChargeFactor !== 1
      ? { driftChargeFactor: (input.driftChargeFactor ?? 1) * meta.driftChargeFactor }
      : {}),
    ...(meta.driftNitroFactor !== 1
      ? { driftNitroFactor: (input.driftNitroFactor ?? 1) * meta.driftNitroFactor }
      : {}),
    ...(meta.nitroRegenFactor !== 1
      ? { nitroRegenFactor: (input.nitroRegenFactor ?? 1) * meta.nitroRegenFactor }
      : {}),
  };
  return { spec: nextSpec, input: nextInput };
}
