import { SRGBColorSpace, type Texture } from "three";
import type { TextureLoad } from "./adView.ts";
import { loadKtx2 } from "./ktx2.ts";
import type { QualityProfile } from "./quality.ts";

export async function loadVehicleAtlas(
  { vehicleAtlas, anisotropy }: Pick<QualityProfile, "vehicleAtlas" | "anisotropy">,
  load: TextureLoad = loadKtx2,
): Promise<Texture> {
  const texture = await load(`${import.meta.env.BASE_URL}textures/vehicles-${vehicleAtlas}.ktx2`);
  texture.colorSpace = SRGBColorSpace;
  texture.flipY = false;
  texture.anisotropy = anisotropy;
  return texture;
}
