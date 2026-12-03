import { Color, SRGBColorSpace, type Texture } from "three";
import type { TextureLoad } from "./adView.ts";
import { loadKtx2 } from "./ktx2.ts";
import type { PostLevel, QualityProfile } from "./quality.ts";

export const FOG_NEAR = 300;
export const FAR_BEYOND_FOG = 150;
const PANORAMA_HORIZON = "#8CD6FE";
const COMPRESSION_START = 0.76;
const DESATURATION = 0.15;

export async function loadSky(
  { skyTexture }: Pick<QualityProfile, "skyTexture">,
  load: TextureLoad = loadKtx2,
): Promise<Texture> {
  const texture = await load(`${import.meta.env.BASE_URL}textures/sky-${skyTexture}.ktx2`);
  texture.colorSpace = SRGBColorSpace;
  texture.flipY = false;
  return texture;
}

export function neutralToneMapped(color: Color): Color {
  const low = Math.min(color.r, color.g, color.b);
  const offset = low < 0.08 ? low - 6.25 * low * low : 0.04;
  const mapped = color.clone().addScalar(-offset);
  const peak = Math.max(mapped.r, mapped.g, mapped.b);
  if (peak < COMPRESSION_START) return mapped;
  const range = 1 - COMPRESSION_START;
  const newPeak = 1 - (range * range) / (peak + range - COMPRESSION_START);
  mapped.multiplyScalar(newPeak / peak);
  const grey = 1 - 1 / (DESATURATION * (peak - newPeak) + 1);
  return mapped.lerp(new Color(newPeak, newPeak, newPeak), grey);
}

export function horizonFog(post: PostLevel): Color {
  const horizon = new Color(PANORAMA_HORIZON);
  return post === "off" ? neutralToneMapped(horizon) : horizon;
}
