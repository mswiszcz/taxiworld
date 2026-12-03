import { RepeatWrapping, type MeshStandardMaterial, type Texture } from "three";
import type { TextureLoad } from "./adView.ts";
import { loadKtx2 } from "./ktx2.ts";
import type { QualityProfile } from "./quality.ts";

const GROUND_TILE_METRES = 4;
const PATCH_METRES = 37;
const SURFACE_PACK_MAX = 512;
const STRENGTH = { asphalt: 0.25, slab: 0.4, plaza: 0.36, grass: 0.35, patch: 0.3, paving: 0.28 };
const PAVING_WARMTH = 0.06;

export type Surface = "asphalt" | "slab" | "plaza" | "grass" | "none";
export type SurfacePack = "walls" | "roofs" | "ground" | "wallrelief" | "walldetail";

const WEIGHTS: Record<Surface, [number, number, number, number]> = {
  asphalt: [255, 0, 0, 0],
  slab: [0, 255, 0, 0],
  plaza: [0, 0, 255, 0],
  grass: [0, 0, 0, 255],
  none: [0, 0, 0, 0],
};

export function surfaceWeights(surface: Surface): readonly [number, number, number, number] {
  return WEIGHTS[surface];
}

export async function loadSurfacePack(
  pack: SurfacePack,
  { groundTexture, anisotropy }: Pick<QualityProfile, "groundTexture" | "anisotropy">,
  load: TextureLoad = loadKtx2,
): Promise<Texture> {
  const size = Math.min(groundTexture, SURFACE_PACK_MAX);
  const texture = await load(`${import.meta.env.BASE_URL}textures/surface/${pack}-${size}.ktx2`);
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.anisotropy = anisotropy;
  return texture;
}

export function applyGroundDetail(material: MeshStandardMaterial, detail: Texture): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.groundDetail = { value: detail };
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nattribute vec4 surface;\nvarying vec4 vSurface;\nvarying vec2 vGround;",
      )
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvSurface = surface;\nvGround = (modelMatrix * vec4(transformed, 1.0)).xz;",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nuniform sampler2D groundDetail;\nvarying vec4 vSurface;\nvarying vec2 vGround;",
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        vec4 fine = texture2D(groundDetail, vGround / ${GROUND_TILE_METRES.toFixed(1)}) - 0.5;
        float broad = texture2D(groundDetail, vGround / ${PATCH_METRES.toFixed(1)}, 4.0).a - 0.5;
        vec4 strength = vec4(${STRENGTH.asphalt}, ${STRENGTH.slab}, ${STRENGTH.plaza}, ${STRENGTH.grass});
        float paving = (vSurface.y + vSurface.z) * broad;
        float detail = dot(fine * strength, vSurface) * 2.0 + broad * ${STRENGTH.patch} * vSurface.x + paving * ${STRENGTH.paving};
        vec3 warmth = vec3(1.0 + paving * ${PAVING_WARMTH}, 1.0, 1.0 - paving * ${PAVING_WARMTH});
        diffuseColor.rgb *= (1.0 + detail) * warmth;`,
      );
  };
}
