import { Color, RepeatWrapping, SRGBColorSpace, type Texture } from "three";
import type { TextureLoad } from "./adView.ts";
import { loadKtx2 } from "./ktx2.ts";
import { gradedToneMapped } from "./toneCurve.ts";
import type { PostLevel, QualityProfile } from "./quality.ts";

export const FOG_NEAR = 300;
export const FAR_BEYOND_FOG = 150;
const PANORAMA_HORIZON = "#8CD6FE";

export async function loadSky(
  { skyTexture }: Pick<QualityProfile, "skyTexture">,
  load: TextureLoad = loadKtx2,
): Promise<Texture> {
  const texture = await load(`${import.meta.env.BASE_URL}textures/sky-${skyTexture}.ktx2`);
  texture.colorSpace = SRGBColorSpace;
  texture.flipY = false;
  texture.wrapS = RepeatWrapping;
  return texture;
}

export function horizonFog(post: PostLevel): Color {
  const horizon = new Color(PANORAMA_HORIZON);
  return post === "off" ? gradedToneMapped(horizon) : horizon;
}
