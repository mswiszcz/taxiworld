import { SRGBColorSpace, type Texture } from "three";
import type { TextureLoad } from "./adView.ts";
import { loadKtx2 } from "./ktx2.ts";
import type { QualityProfile } from "./quality.ts";

export const PACK_ATLAS_SETS = ["vehicles", "characters", "props", "animals"] as const;
export type PackAtlasSet = (typeof PACK_ATLAS_SETS)[number];

type AtlasQuality = Pick<QualityProfile, "packAtlas" | "anisotropy">;

const cache = new Map<string, Promise<Texture>>();

export function packAtlasUrl(
  set: PackAtlasSet,
  { packAtlas }: Pick<QualityProfile, "packAtlas">,
): string {
  return `${import.meta.env.BASE_URL}textures/pack_${set}-${packAtlas}.ktx2`;
}

export function loadPackAtlas(
  set: PackAtlasSet,
  quality: AtlasQuality,
  load: TextureLoad = loadKtx2,
): Promise<Texture> {
  const key = `${set}:${quality.packAtlas}:${quality.anisotropy}`;
  let pending = cache.get(key);
  if (!pending) {
    pending = load(packAtlasUrl(set, quality)).then((texture) => {
      texture.colorSpace = SRGBColorSpace;
      texture.flipY = false;
      texture.anisotropy = quality.anisotropy;
      return texture;
    });
    pending.catch(() => {
      if (cache.get(key) === pending) cache.delete(key);
    });
    cache.set(key, pending);
  }
  return pending;
}
