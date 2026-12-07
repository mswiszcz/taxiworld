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
import type { PropAtlasSize } from "../quality.ts";
import { CROWD_FACES } from "./crowdFaces.ts";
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

const SKIN_ANCHOR = "#include <begin_vertex>";

const SKIN_PARS = `
uniform highp sampler2D crowdBones;
attribute vec4 skin;
attribute vec3 motion;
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
}`;

const SKIN_VERTEX = `
transformed = mix(crowdPosed(transformed, motion.x), crowdPosed(transformed, motion.y), motion.z);`;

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

const LIGHT_DEADZONE = 0.08;
const FACE_PIXELS = { fine: 36, bold: 18, sharpen: 0.5 } as const;
const span = (pixels: number) => (pixels / CROWD_FACES.atlas).toFixed(6);

const FACE_PARS = `
attribute vec3 faceMap;
attribute float faceLook;
varying vec2 vFaceUv;
varying float vFaceMask;
varying vec2 vFaceCell;
varying vec2 vHairCell;`;

const FACE_VERTEX = `
float faced = faceLook < 0.0 ? 0.0 : faceMap.z;
float facialHair = floor(max(faceLook, 0.0) / ${CROWD_FACES.faces.toFixed(1)}) - 1.0;
vFaceUv = faceMap.xy;
vFaceMask = faced;
vFaceCell = vec2(mod(max(faceLook, 0.0), ${CROWD_FACES.faces.toFixed(1)}) * ${span(CROWD_FACES.cell)}, ${span(CROWD_FACES.faceRow)});
vHairCell = vec2(facialHair * ${span(CROWD_FACES.cell)}, facialHair < 0.0 ? -1.0 : ${span(CROWD_FACES.hairRow)});
if (faced > 0.25) vZoneTint = zoneColour(zones.x) / ${ZONE_NEUTRAL.toFixed(4)};`;

const FACE_FRAGMENT = `
#ifdef USE_MAP
vec4 sampledDiffuseColor = texture2D(map, vMapUv);
vec2 faceUvDx = dFdx(vFaceUv);
vec2 faceUvDy = dFdy(vFaceUv);
vec2 faceDx = faceUvDx * ${span(CROWD_FACES.cell)};
vec2 faceDy = faceUvDy * ${span(CROWD_FACES.cell)};
float facePixels = 1.0 / max(max(length(faceUvDx), length(faceUvDy)), 1e-6);
if (vFaceMask > 0.25) {
  float bold = 1.0 - smoothstep(${FACE_PIXELS.bold.toFixed(1)}, ${FACE_PIXELS.fine.toFixed(1)}, facePixels);
  vec2 faceAt = clamp(vFaceUv, 0.02, 0.98) * ${span(CROWD_FACES.cell)};
  vec2 boldCell = vec2(vFaceCell.x, ${span(CROWD_FACES.boldRow)});
  vec4 fine = textureGrad(map, vFaceCell + faceAt, faceDx, faceDy);
  vec4 sharp = textureGrad(map, boldCell + faceAt, faceDx * ${FACE_PIXELS.sharpen}, faceDy * ${FACE_PIXELS.sharpen});
  sampledDiffuseColor = vFaceMask > 0.75 ? mix(fine, sharp, bold) : vec4(${ZONE_NEUTRAL.toFixed(4)});
  if (vFaceMask > 0.75 && vHairCell.y >= 0.0) sampledDiffuseColor = min(sampledDiffuseColor, textureGrad(map, vHairCell + faceAt, faceDx * ${FACE_PIXELS.sharpen}, faceDy * ${FACE_PIXELS.sharpen}));
  vec3 neutral = vec3(${ZONE_NEUTRAL.toFixed(4)});
  vec3 skin = neutral * vZoneTint;
  vec3 light = mix(skin, vec3(1.0), clamp((sampledDiffuseColor.rgb - neutral - ${LIGHT_DEADZONE}) / (1.0 - neutral - ${LIGHT_DEADZONE}), 0.0, 1.0));
  diffuseColor.rgb *= mix(sampledDiffuseColor.rgb * vZoneTint, light, step(neutral, sampledDiffuseColor.rgb));
} else {
  diffuseColor *= sampledDiffuseColor;
  diffuseColor.rgb *= vZoneTint;
}
#else
diffuseColor.rgb *= vZoneTint;
#endif`;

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

function crowdSurface(): MeshStandardMaterial {
  return reflectSky(
    new MeshStandardMaterial({ roughness: 0.8, flatShading: true, side: DoubleSide }),
    REFLECTION.baked,
  );
}

export const crowdMaterial = crowdSurface();
crowdMaterial.onBeforeCompile = (shader) => {
  zoned(shader);
  shader.fragmentShader = shader.fragmentShader.replace(
    "#include <map_fragment>",
    "#include <map_fragment>\ndiffuseColor.rgb *= vZoneTint;",
  );
};
crowdMaterial.customProgramCacheKey = () => "crowd-skinned";

export const crowdFaceMaterial = crowdSurface();
crowdFaceMaterial.onBeforeCompile = (shader) => {
  zoned(shader);
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", `#include <common>${FACE_PARS}`)
    .replace(ZONE_VERTEX, `${ZONE_VERTEX}${FACE_VERTEX}`);
  shader.fragmentShader = shader.fragmentShader
    .replace(
      "#include <common>",
      "#include <common>\nvarying vec2 vFaceUv;\nvarying float vFaceMask;\nvarying vec2 vFaceCell;\nvarying vec2 vHairCell;",
    )
    .replace("#include <map_fragment>", FACE_FRAGMENT);
};
crowdFaceMaterial.customProgramCacheKey = () => "crowd-face";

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
    for (const material of [crowdMaterial, crowdFaceMaterial]) {
      material.map = texture;
      material.needsUpdate = true;
    }
  } catch (error) {
    console.warn("Crowd atlas failed to load; figures are drawn in flat colours", error);
  }
}
