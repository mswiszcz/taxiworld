import { SRGBColorSpace, type Texture } from "three";
import type { TextureLoad } from "./adView.ts";
import { loadKtx2 } from "./ktx2.ts";
import type { QualityProfile } from "./quality.ts";

const PACK_TREES = ["tree_round", "tree_tall", "tree_small", "tree_autumn"];

export const PACK_PROP_MODELS: ReadonlySet<string> = new Set([
  "bench",
  "bin",
  "bollard",
  "lamp_post",
  "cafe_set",
  "parasol",
  "a_board",
  "barrel",
  "crate_stack",
  "bush",
  "hedge",
  "guard_rail",
  "road_barrier",
  "traffic_cone",
  ...PACK_TREES,
  ...PACK_TREES.map((tree) => `${tree}_far`),
]);

export async function loadPropAtlas(
  { propAtlas, anisotropy }: Pick<QualityProfile, "propAtlas" | "anisotropy">,
  load: TextureLoad = loadKtx2,
): Promise<Texture> {
  const texture = await load(`${import.meta.env.BASE_URL}textures/props_atlas-${propAtlas}.ktx2`);
  texture.colorSpace = SRGBColorSpace;
  texture.flipY = false;
  texture.anisotropy = anisotropy;
  return texture;
}
