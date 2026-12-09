import { MAX_MESSAGE_BYTES, type CityId, type PublicCityId } from "./constants.ts";
import { PARTY_MAPS } from "./party.ts";
import type { AdSlotKind } from "./city.ts";

export interface AdFace {
  width: number;
  height: number;
  elevation: number;
  pixels: readonly [width: number, height: number];
}

export const AD_FACES: Readonly<Record<AdSlotKind, AdFace>> = {
  billboard: { width: 12, height: 3, elevation: 5, pixels: [2048, 512] },
  post: { width: 1.2, height: 1.8, elevation: 0.6, pixels: [512, 768] },
  wall: { width: 6, height: 8, elevation: 4, pixels: [768, 1024] },
};

export interface AdFrame {
  legs: readonly number[];
  legRadius: number;
  setback: number;
}

export const AD_FRAMES: Readonly<Record<"billboard" | "post", AdFrame>> = {
  billboard: { legs: [-4.5, 4.5], legRadius: 0.25, setback: 0.4 },
  post: { legs: [0], legRadius: 0.08, setback: 0 },
};

export function adSlotProp(slotId: number): number {
  return -1 - slotId;
}

export function propAdSlot(prop: number): number | undefined {
  return prop < 0 ? -1 - prop : undefined;
}

export type AdAssignment = [slotId: number, creativeId: string];

export type CreativeCatalog = Readonly<Record<AdSlotKind, readonly string[]>>;

export const PARODY_CREATIVES: CreativeCatalog = {
  billboard: [
    "parody-corgi-royale-wide",
    "parody-jurassic-fare-wide",
    "parody-iron-cabbie-wide",
    "parody-thames-heist-wide",
    "parody-night-shift-wide",
    "parody-baker-st-crackers-wide",
    "parody-britbites-wide",
    "parody-crack-on-wide",
    "parody-airport-taxi-wide",
    "parody-queens-leaf-wide",
    "parody-royal-brew-corgi-wide",
    "parody-royal-brew-city-wide",
    "parody-london-loops-wide",
    "parody-royal-pigeon-post-wide",
    "parody-brick-and-better-wide",
    "parody-remote-island-wide",
    "parody-taxi-repair-shop-wide",
  ],
  post: [
    "parody-corgi-royale-tall",
    "parody-jurassic-fare-tall",
    "parody-iron-cabbie-tall",
    "parody-thames-heist-tall",
    "parody-night-shift-tall",
    "parody-pigeon-post-tube-tall",
    "parody-space-taxi-tall",
  ],
  wall: [
    "parody-corgi-royale-mural",
    "parody-jurassic-fare-mural",
    "parody-iron-cabbie-mural",
    "parody-thames-heist-mural",
    "parody-night-shift-mural",
    "parody-taxi-man-mural",
    "parody-taxi-odyssey-mural",
    "parody-brick-and-better-mural",
    "parody-baker-st-crackers-mural",
    "parody-london-loops-mural",
    "parody-queens-leaf-mural",
    "parody-taxi-repair-shop-mural",
    "parody-airport-taxi-mural",
  ],
};

export function parodyCreativeFor(
  kind: AdSlotKind,
  slotId: number,
  catalog: CreativeCatalog = PARODY_CREATIVES,
): string | undefined {
  const creatives = catalog[kind];
  return creatives[slotId % creatives.length];
}

export const AD_ROTATION_MS = 3 * 60_000;

export const AD_CREATIVE_ID_MAX_LENGTH = 64;
export const AD_CREATIVE_ID = new RegExp(`^[a-z0-9][a-z0-9-]{0,${AD_CREATIVE_ID_MAX_LENGTH - 1}}$`);

export const UPLOADED_CREATIVE_PREFIX = "ad-";

export function adCreativeUrl(creativeId: string): string {
  const extension = creativeId.startsWith(UPLOADED_CREATIVE_PREFIX) ? "png" : "webp";
  return `/api/ads/creatives/${creativeId}.${extension}`;
}

export const AD_VIEW_DISTANCE: Readonly<Record<AdSlotKind, number>> = {
  billboard: 120,
  post: 30,
  wall: 80,
};
export const AD_FACE_ANGLE = (70 * Math.PI) / 180;
export const AD_HEADING_ANGLE = (60 * Math.PI) / 180;
export const AD_DWELL_MS = 1000;
export const AD_SAMPLE_MS = 1000;
export const AD_DEDUPE_SECONDS = 5 * 60;

export const ADS_LOADED_ENVELOPE_BYTES = JSON.stringify({ t: "adsLoaded", ads: [] }).length;
const AD_LOADED_ENTRY_MIN_BYTES = JSON.stringify([0, "a"]).length + 1;
export const AD_LOADED_MAX = Math.floor(
  (MAX_MESSAGE_BYTES - ADS_LOADED_ENVELOPE_BYTES + 1) / AD_LOADED_ENTRY_MIN_BYTES,
);

export function marketOf(map: CityId): PublicCityId {
  return PARTY_MAPS[map].parent ?? (map as PublicCityId);
}
