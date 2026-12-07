import { SRGBColorSpace, type Texture } from "three";
import type { TextureLoad } from "./adView.ts";
import { DECAL_ATLAS_SIZE } from "./decalLayout.ts";
import { loadKtx2 } from "./ktx2.ts";
import type { QualityProfile } from "./quality.ts";

export async function loadDecalAtlas(
  { anisotropy }: Pick<QualityProfile, "anisotropy">,
  load: TextureLoad = loadKtx2,
): Promise<Texture> {
  const texture = await load(
    `${import.meta.env.BASE_URL}textures/decals_atlas-${DECAL_ATLAS_SIZE}.ktx2`,
  );
  texture.colorSpace = SRGBColorSpace;
  texture.flipY = false;
  texture.anisotropy = anisotropy;
  return texture;
}
