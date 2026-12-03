import {
  EquirectangularReflectionMapping,
  LinearFilter,
  SRGBColorSpace,
  type Texture,
} from "three";
import type { TextureLoad } from "./adView.ts";
import { loadKtx2 } from "./ktx2.ts";
import type { QualityProfile } from "./quality.ts";

export async function loadSky(
  { skyTexture }: Pick<QualityProfile, "skyTexture">,
  load: TextureLoad = loadKtx2,
): Promise<Texture> {
  const texture = await load(`${import.meta.env.BASE_URL}textures/sky-${skyTexture}.ktx2`);
  texture.colorSpace = SRGBColorSpace;
  texture.mapping = EquirectangularReflectionMapping;
  texture.flipY = false;
  texture.minFilter = LinearFilter;
  return texture;
}
