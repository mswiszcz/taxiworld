import { SRGBColorSpace, TextureLoader, type Texture } from "three";
import type { TextureLoad } from "./adView.ts";
import type { QualityProfile } from "./quality.ts";

const loadTexture: TextureLoad = (url) => new TextureLoader().loadAsync(url);

export async function loadPropAtlas(
  { propAtlas, anisotropy }: Pick<QualityProfile, "propAtlas" | "anisotropy">,
  load: TextureLoad = loadTexture,
): Promise<Texture> {
  const texture = await load(`${import.meta.env.BASE_URL}textures/props_atlas-${propAtlas}.webp`);
  texture.colorSpace = SRGBColorSpace;
  texture.flipY = false;
  texture.anisotropy = anisotropy;
  return texture;
}
