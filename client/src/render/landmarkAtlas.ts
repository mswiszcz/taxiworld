import { SRGBColorSpace, type Texture } from "three";
import type { TextureLoad } from "./adView.ts";
import { loadKtx2 } from "./ktx2.ts";
import type { QualityProfile } from "./quality.ts";

export async function loadLandmarkAtlas(
  { propAtlas, anisotropy }: Pick<QualityProfile, "propAtlas" | "anisotropy">,
  load: TextureLoad = loadKtx2,
): Promise<Texture> {
  const size = Math.min(2048, propAtlas * 2);
  const texture = await load(`${import.meta.env.BASE_URL}textures/landmarks_atlas-${size}.ktx2`);
  texture.colorSpace = SRGBColorSpace;
  texture.flipY = false;
  texture.anisotropy = anisotropy;
  return texture;
}
