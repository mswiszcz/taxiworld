import {
  Color,
  DoubleSide,
  MeshDepthMaterial,
  MeshStandardMaterial,
  SRGBColorSpace,
  type DataTexture,
  type WebGLProgramParametersWithUniforms,
} from "three";
import type { TextureLoad } from "../adView.ts";
import { loadKtx2 } from "../ktx2.ts";
import { loadPackAtlas } from "../packAtlas.ts";
import type { QualityProfile } from "../quality.ts";
import { applySharedStaticShadowMaterial } from "../staticShadow.ts";
import { withHeroRim, withStylizedWrap } from "../stylizedLighting.ts";
import { withVertexAo } from "../vertexAo.ts";
import { REFLECTION, reflectSky } from "./parts.ts";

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

const SKIN_ANCHOR = "#include <begin_vertex>";

const SKIN_PARS = `
uniform highp sampler2D crowdBones;
attribute vec4 skin;
attribute vec3 motion;
attribute vec4 motionOther;
mat4 crowdBone(float bone, float row) {
  int x = int(bone) * 3;
  int y = int(row);
  vec4 a = texelFetch(crowdBones, ivec2(x, y), 0);
  vec4 b = texelFetch(crowdBones, ivec2(x + 1, y), 0);
  vec4 c = texelFetch(crowdBones, ivec2(x + 2, y), 0);
  return mat4(a.x, b.x, c.x, 0.0, a.y, b.y, c.y, 0.0, a.z, b.z, c.z, 0.0, a.w, b.w, c.w, 1.0);
}
vec3 crowdPosed(vec3 rest, float row) {
  vec4 point = vec4(rest, 1.0);
  vec3 posed = (crowdBone(skin.x, row) * point).xyz * skin.z;
  if (skin.w > 0.0) posed += (crowdBone(skin.y, row) * point).xyz * skin.w;
  return posed;
}
vec3 crowdKeyed(vec3 rest, vec3 keys) {
  return mix(crowdPosed(rest, keys.x), crowdPosed(rest, keys.y), keys.z);
}`;

const SKIN_VERTEX = `
vec3 crowdRest = transformed;
transformed = crowdKeyed(crowdRest, motion);
if (motionOther.x > 0.0) transformed = mix(transformed, crowdKeyed(crowdRest, motionOther.yzw), motionOther.x);`;

export const crowdBones: { value: DataTexture | null } = { value: null };

function skinned(shader: WebGLProgramParametersWithUniforms): void {
  if (!shader.vertexShader.includes(SKIN_ANCHOR)) {
    throw new Error("Vertex shader no longer has the begin_vertex chunk crowd skinning expects");
  }
  shader.uniforms.crowdBones = crowdBones;
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", `#include <common>${SKIN_PARS}`)
    .replace(SKIN_ANCHOR, `${SKIN_ANCHOR}${SKIN_VERTEX}`);
}

export const crowdDepthMaterial = new MeshDepthMaterial();
crowdDepthMaterial.onBeforeCompile = skinned;
crowdDepthMaterial.customProgramCacheKey = () => "crowd-depth";

function zoned(shader: WebGLProgramParametersWithUniforms): void {
  skinned(shader);
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", `#include <common>${ZONE_PARS}`)
    .replace("#include <begin_vertex>", `#include <begin_vertex>${ZONE_VERTEX}`);
  shader.fragmentShader = shader.fragmentShader.replace(
    "#include <common>",
    "#include <common>\nvarying vec3 vZoneTint;",
  );
}

export const crowdMaterial = withHeroRim(
  withStylizedWrap(
    withVertexAo(
      reflectSky(
        new MeshStandardMaterial({ roughness: 0.8, flatShading: true, side: DoubleSide }),
        REFLECTION.baked,
      ),
    ),
  ),
);
crowdMaterial.onBeforeCompile = (shader) => {
  zoned(shader);
  shader.fragmentShader = shader.fragmentShader.replace(
    "#include <map_fragment>",
    "#include <map_fragment>\ndiffuseColor.rgb *= vZoneTint;",
  );
};
crowdMaterial.customProgramCacheKey = () => "crowd-skinned";
applySharedStaticShadowMaterial(crowdMaterial);

export async function loadFigureAtlas(
  quality: Pick<QualityProfile, "packAtlas" | "anisotropy">,
  load: TextureLoad = loadKtx2,
): Promise<void> {
  try {
    crowdMaterial.map = await loadPackAtlas("characters", quality, load);
    crowdMaterial.needsUpdate = true;
  } catch (error) {
    console.warn("Character atlas failed to load; figures are drawn in flat colours", error);
  }
}
