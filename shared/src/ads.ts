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

export type AdAssignment = [slotId: number, creativeId: string];

export const AD_ROTATION_MS = 3 * 60_000;

export const AD_CREATIVE_ID = /^[a-z0-9][a-z0-9-]{0,63}$/;

export function adCreativeUrl(creativeId: string): string {
  return `/api/ads/creatives/${creativeId}.png`;
}
