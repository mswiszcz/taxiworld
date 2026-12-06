import { Color, DoubleSide, MeshStandardMaterial, SRGBColorSpace } from "three";
import type { TextureLoad } from "../adView.ts";
import { loadKtx2 } from "../ktx2.ts";
import type { PropAtlasSize } from "../quality.ts";
import { REFLECTION, reflectSky } from "./parts.ts";

const SMALLEST_ATLAS = 512;
const ZONE_NEUTRAL = new Color().setRGB(0.8, 0.8, 0.8, SRGBColorSpace).r;

const ZONE_PARS = `
attribute float zone;
attribute vec4 zones;
varying vec3 vZoneTint;
vec3 zoneColour(float packed) {
  vec3 srgb = vec3(floor(packed / 65536.0), mod(floor(packed / 256.0), 256.0), mod(packed, 256.0)) / 255.0;
  return mix(pow(srgb * 0.9478672986 + 0.0521327014, vec3(2.4)), srgb * 0.0773993808, vec3(lessThanEqual(srgb, vec3(0.04045))));
}`;

const ZONE_VERTEX = `
float packedZone = zone < 0.5 ? zones.x : zone < 1.5 ? zones.y : zone < 2.5 ? zones.z : zones.w;
vZoneTint = zone > 3.5 ? vec3(1.0) : zoneColour(packedZone) / ${ZONE_NEUTRAL.toFixed(4)};`;

export const crowdMaterial = reflectSky(
  new MeshStandardMaterial({ roughness: 0.8, flatShading: true, side: DoubleSide }),
  REFLECTION.baked,
);
crowdMaterial.onBeforeCompile = (shader) => {
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", `#include <common>${ZONE_PARS}`)
    .replace("#include <begin_vertex>", `#include <begin_vertex>${ZONE_VERTEX}`);
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", "#include <common>\nvarying vec3 vZoneTint;")
    .replace("#include <map_fragment>", "#include <map_fragment>\ndiffuseColor.rgb *= vZoneTint;");
};

export async function loadCrowdAtlas(
  size: PropAtlasSize,
  load: TextureLoad = loadKtx2,
): Promise<void> {
  try {
    const texture = await load(
      `${import.meta.env.BASE_URL}textures/crowd-${Math.max(size, SMALLEST_ATLAS)}.ktx2`,
    );
    texture.colorSpace = SRGBColorSpace;
    texture.flipY = false;
    crowdMaterial.map = texture;
    crowdMaterial.needsUpdate = true;
  } catch (error) {
    console.warn("Crowd atlas failed to load; figures are drawn in flat colours", error);
  }
}
