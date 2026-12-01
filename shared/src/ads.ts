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

export type AdAssignment = [slotId: number, creativeId: string];

export const AD_ROTATION_MS = 3 * 60_000;

export const AD_CREATIVE_ID = /^[a-z0-9][a-z0-9-]{0,63}$/;

export function adCreativeUrl(creativeId: string): string {
  return `/api/ads/creatives/${creativeId}.png`;
}
