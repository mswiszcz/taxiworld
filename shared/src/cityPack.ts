import type { LevelId } from "./school.ts";

export const CITY_PACK_MAGIC = 0x54574354;
export const CITY_PACK_VERSION = 13;
export const CITY_PACK_QUALITIES = ["desktop", "phone", "low"] as const;

export type CityPackQuality = (typeof CITY_PACK_QUALITIES)[number];

export function isCityPackQuality(value: string): value is CityPackQuality {
  return (CITY_PACK_QUALITIES as readonly string[]).includes(value);
}

export function cityPackFilename(id: LevelId, hash: string, quality: CityPackQuality): string {
  return `${id}-${hash}-v${CITY_PACK_VERSION}-${quality}.twcity`;
}
