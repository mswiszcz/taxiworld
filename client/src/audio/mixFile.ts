import { z } from "zod";

export const MIN_DB = -60;
export const MAX_DB = 12;
export const MIX_SAVE_PATH = "/__dev/mix";

export const BUS_IDS = ["master", "sfx", "music"] as const;
export const CLIP_IDS = ["trim"] as const;
export const SOUND_IDS = [
  "engine",
  "nitroBurn",
  "screech",
  "wind",
  "wetSpray",
  "thud",
  "wall",
  "bump",
  "splash",
  "spin",
  "glass",
  "wood",
  "metal",
  "foliage",
  "coin",
  "trailBonus",
  "whoosh",
  "closeShave",
  "turboBov",
  "nitroEmpty",
  "nitroReady",
  "driftTier",
  "comboTier",
  "comboBreak",
  "poach",
  "pinball",
  "electricZap",
  "trafficHonk",
  "emote",
  "horn",
  "kaching",
  "click",
  "beep",
  "go",
  "tick",
  "slam",
  "fail",
  "doorOpen",
  "doorClose",
  "blip",
  "bark",
  "cheer",
  "lastFare",
  "slipstream",
] as const;
export const MUSIC_IDS = [
  "theme-a",
  "theme-b",
  "garage",
  "timeUp",
  "goodResult",
  "badResult",
  "fareLost",
] as const;

export type SoundId = (typeof SOUND_IDS)[number];
export type MusicId = (typeof MUSIC_IDS)[number];

const decibels = z.number().min(MIN_DB).max(MAX_DB);

export const mixSchema = z.strictObject({
  buses: z.record(z.enum(BUS_IDS), decibels),
  clips: z.record(z.enum(CLIP_IDS), decibels),
  sfx: z.record(z.enum(SOUND_IDS), decibels),
  music: z.record(z.enum(MUSIC_IDS), decibels),
});

export type Mix = z.infer<typeof mixSchema>;
export type MixSection = keyof Mix;
export type MixKey<S extends MixSection> = keyof Mix[S];

export function formatMix(mix: Mix): string {
  return `${JSON.stringify(mix, null, 2)}\n`;
}
