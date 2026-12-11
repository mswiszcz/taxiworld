import { RepeatWrapping, Vector2, Vector4, type MeshStandardMaterial, type Texture } from "three";
import type { TextureLoad } from "./adView.ts";
import { loadKtx2 } from "./ktx2.ts";
import type { QualityProfile } from "./quality.ts";
import type { RoadMaskTexture } from "./roadSink.ts";

const GROUND_TILE_METRES = 4;
const PATCH_METRES = 37;
const SURFACE_PACK_MAX = 512;
const STRENGTH = { asphalt: 0.22, slab: 0.44, plaza: 0.42, grass: 0.32, patch: 0.34, paving: 0.26 };
const PAVING_WARMTH = 0.055;
const RELIEF_STRENGTH = 0.14;
const RELIEF_NEAR = 12;
const RELIEF_FAR = 45;
const SUNK_GROUND = 0.3;
const MAX_SINK_PUSH = 20;
const WET_PUDDLE_FROM = 0.06;
const WET_PUDDLE_TO = 0.3;
const WET_PUDDLE_DARKEN = 0.18;
const WET_PUDDLE_ROUGHNESS = 0.34;
const WET_ROUGHNESS_FLOOR = 0.3;
const UNDER_ROAD = {
  footways: "if (onRoad && vSurface.z > 0.5) discard;",
  hide: "if (onRoad) discard;",
  sink: `gl_FragDepth = gl_FragCoord.z;
        vec3 slope = cross(dFdx(vGroundPos), dFdy(vGroundPos));
        if (onRoad) {
          vec3 sight = normalize(vGroundPos - cameraPosition);
          vec3 facing = dot(slope, slope) > 1e-12 ? normalize(slope) : vec3(0.0, 1.0, 0.0);
          float gap = ${SUNK_GROUND.toFixed(2)} * abs(facing.y);
          float push = min(gap / max(abs(dot(sight, facing)), 1e-3), ${MAX_SINK_PUSH.toFixed(1)});
          vec3 sunk = vGroundPos + sight * push;
          vec4 clip = projectionMatrix * viewMatrix * vec4(sunk, 1.0);
          gl_FragDepth = clamp(0.5 + 0.5 * clip.z / clip.w, 0.0, 1.0);
        }`,
} as const;

export interface GroundDetailOptions {
  triplanar?: boolean;
  riverMask?: { texture: Texture; origin: number[]; size: number[] };
  roadMask?: RoadMaskTexture;
  underRoad?: "footways" | "hide" | "sink";
  stoneCourses?: boolean;
  wetRoads?: boolean;
  soap?: { value: Vector2 };
  wetness?: { value: number };
  wetSheen?: { value: Vector4 };
}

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
  {
    groundTexture,
    anisotropy,
    groundAnisotropy,
  }: Pick<QualityProfile, "groundTexture" | "anisotropy" | "groundAnisotropy">,
  load: TextureLoad = loadKtx2,
): Promise<Texture> {
  const size = Math.min(groundTexture, SURFACE_PACK_MAX);
  const texture = await load(`${import.meta.env.BASE_URL}textures/surface/${pack}-${size}.ktx2`);
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.anisotropy = pack === "ground" ? groundAnisotropy : anisotropy;
  return texture;
}

export function applyGroundDetail(
  material: MeshStandardMaterial,
  detail: Texture,
  options: GroundDetailOptions = {},
): void {
  const {
    triplanar,
    riverMask,
    roadMask,
    underRoad = "hide",
    stoneCourses,
    wetRoads,
    soap,
    wetness,
    wetSheen,
  } = options;
  material.customProgramCacheKey = () =>
    `ground-detail-${Boolean(triplanar)}-${Boolean(riverMask)}-${Boolean(roadMask)}-${underRoad}-${Boolean(stoneCourses)}-${Boolean(wetRoads)}`;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.groundDetail = { value: detail };
    if (wetRoads) {
      shader.uniforms.uSoap = soap ?? { value: new Vector2(0, 0) };
      shader.uniforms.uWetness = wetness ?? { value: 0 };
      shader.uniforms.uWetSheen = wetSheen ?? { value: new Vector4(0.92, 0.91, 0.88, 0) };
    }
    if (riverMask) {
      shader.uniforms.riverMask = { value: riverMask.texture };
      shader.uniforms.riverOrigin = { value: riverMask.origin };
      shader.uniforms.riverSize = { value: riverMask.size };
    }
    if (roadMask) {
      shader.uniforms.roadMask = { value: roadMask.texture };
      shader.uniforms.roadOrigin = { value: roadMask.origin };
      shader.uniforms.roadSize = { value: roadMask.size };
      shader.uniforms.roadCut = { value: roadMask.threshold };
    }
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        attribute vec4 surface;
        varying vec4 vSurface;
        varying vec3 vGroundPos;
        ${triplanar ? "varying vec3 vGroundNormal;" : ""}`,
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vSurface = surface;
        vGroundPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        ${triplanar ? "vGroundNormal = normalize(mat3(modelMatrix) * objectNormal);" : ""}`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform sampler2D groundDetail;
        ${wetRoads ? "uniform vec2 uSoap; uniform float uWetness; uniform vec4 uWetSheen;" : ""}
        ${riverMask ? "uniform sampler2D riverMask; uniform vec2 riverOrigin; uniform vec2 riverSize;" : ""}
        ${roadMask ? "uniform mat4 projectionMatrix; uniform sampler2D roadMask; uniform vec2 roadOrigin; uniform vec2 roadSize; uniform float roadCut;" : ""}
        varying vec4 vSurface;
        varying vec3 vGroundPos;
        ${triplanar ? "varying vec3 vGroundNormal;" : ""}
        vec3 groundPerturbNormal(vec3 surf_pos, vec3 surf_norm, vec2 dHdxy, float faceDir) {
          vec3 sx = dFdx(surf_pos);
          vec3 sy = dFdy(surf_pos);
          float lx = dot(sx, sx);
          float ly = dot(sy, sy);
          if (lx < 1e-10 || ly < 1e-10) return surf_norm;
          vec3 vSigmaX = sx * inversesqrt(lx);
          vec3 vSigmaY = sy * inversesqrt(ly);
          vec3 R1 = cross(vSigmaY, surf_norm);
          vec3 R2 = cross(surf_norm, vSigmaX);
          float fDet = dot(vSigmaX, R1) * faceDir;
          if (abs(fDet) < 1e-10) return surf_norm;
          vec3 vGrad = sign(fDet) * (dHdxy.x * R1 + dHdxy.y * R2);
          return normalize(abs(fDet) * surf_norm - vGrad);
        }`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        ${
          riverMask
            ? `vec2 riverUv = (vec2(vGroundPos.x, -vGroundPos.z) - riverOrigin) / riverSize;
        if (all(greaterThan(riverUv, vec2(0.0))) && all(lessThan(riverUv, vec2(1.0))) &&
            texture2D(riverMask, riverUv).r > 0.001) discard;`
            : ""
        }
        ${
          roadMask
            ? `vec2 roadUv = (vec2(vGroundPos.x, -vGroundPos.z) - roadOrigin) / roadSize;
        bool onRoad = all(greaterThan(roadUv, vec2(0.0))) && all(lessThan(roadUv, vec2(1.0))) &&
            texture2D(roadMask, roadUv).r > ${underRoad === "footways" ? "0.5" : "roadCut"};
        ${UNDER_ROAD[underRoad]}`
            : ""
        }
        vec2 groundUv = vGroundPos.xz;
        ${
          triplanar
            ? `vec3 gn = abs(vGroundNormal);
        if (gn.y < 0.5) {
          groundUv = gn.x > gn.z ? vec2(vGroundPos.z, vGroundPos.y) : vec2(vGroundPos.x, vGroundPos.y);
        }`
            : ""
        }
        vec4 fine = texture2D(groundDetail, groundUv / ${GROUND_TILE_METRES.toFixed(1)}) - 0.5;
        float broad = texture2D(groundDetail, groundUv / ${PATCH_METRES.toFixed(1)}, 4.0).a - 0.5;
        vec4 strength = vec4(${STRENGTH.asphalt}, ${STRENGTH.slab}, ${STRENGTH.plaza}, ${STRENGTH.grass});
        float paving = (vSurface.y + vSurface.z) * broad;
        float detail = dot(fine * strength, vSurface) * 2.0 + broad * ${STRENGTH.patch} * vSurface.x + paving * ${STRENGTH.paving};
        vec3 warmth = vec3(1.0 + paving * ${PAVING_WARMTH}, 1.0, 1.0 - paving * ${PAVING_WARMTH});
        ${
          stoneCourses
            ? `float courseY = vGroundPos.y / 0.55;
        float bedJoint = 1.0 - smoothstep(0.0, 0.07, abs(fract(courseY) - 0.5));
        float blockX = groundUv.x / 1.4 + 0.5 * mod(floor(courseY + 0.5), 2.0);
        float headJoint = 1.0 - smoothstep(0.0, 0.04, abs(fract(blockX) - 0.5));
        detail -= max(bedJoint, headJoint) * vSurface.y * 0.18;`
            : ""
        }
        diffuseColor.rgb *= (1.0 + detail) * warmth;
        if (vSurface.w > 0.01) {
          float mowStripe = sin((groundUv.x * 0.85 + groundUv.y * 0.52) * 1.15);
          float mowMix = smoothstep(-0.25, 0.25, mowStripe) - 0.5;
          vec3 grassPatch = mix(vec3(0.92, 1.0, 0.9), vec3(1.07, 1.04, 0.9), clamp(broad + 0.5, 0.0, 1.0));
          diffuseColor.rgb *= mix(vec3(1.0), grassPatch * (1.0 + mowMix * 0.095), vSurface.w);
        }
        ${
          wetRoads
            ? `float puddle = smoothstep(mix(${WET_PUDDLE_FROM.toFixed(2)}, -0.28, uWetness), mix(${WET_PUDDLE_TO.toFixed(2)}, 0.04, uWetness), broad) * vSurface.x;
        ${triplanar ? "puddle *= step(0.5, gn.y);" : ""}
        diffuseColor.rgb *= 1.0 - puddle * (${WET_PUDDLE_DARKEN.toFixed(2)} + 0.12 * uWetness);
        float soapAmount = uSoap.x * vSurface.x;
        float soapFoam = 0.0;
        if (soapAmount > 0.001) {
          float sudsWave = sin(vGroundPos.x * 0.42 + uSoap.y * 1.4 + fine.r * 5.5) * cos(vGroundPos.z * 0.37 - uSoap.y * 1.1 + fine.g * 5.0);
          soapFoam = smoothstep(0.05, 0.55, broad * 1.6 + sudsWave * 0.38 + fine.a * 0.4) * soapAmount;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.84, 0.96, 1.0), soapFoam * 0.72);
        }`
            : ""
        }`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        wetRoads
          ? `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor - detail * 0.24 * vSurface.x - detail * 0.10 * (vSurface.y + vSurface.z) - 0.10 * vSurface.x - puddle * (${WET_PUDDLE_ROUGHNESS.toFixed(2)} + 0.20 * uWetness), mix(${WET_ROUGHNESS_FLOOR.toFixed(2)}, 0.14, uWetness), 1.0);
        if (uSoap.x > 0.001) {
          roughnessFactor = mix(roughnessFactor, 0.10, uSoap.x * vSurface.x * 0.85);
        }`
          : `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor - detail * 0.24 * vSurface.x - detail * 0.10 * (vSurface.y + vSurface.z) - 0.10 * vSurface.x, 0.45, 1.0);`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
        float reliefWeight = dot(vSurface.xyz, vec3(0.45, 0.9, 1.0));
        if (reliefWeight > 0.01) {
          float reliefFade = 1.0 - smoothstep(${RELIEF_NEAR.toFixed(1)}, ${RELIEF_FAR.toFixed(1)}, length(vViewPosition));
          float reliefH = dot(fine.xyz, vSurface.xyz) * reliefFade * ${RELIEF_STRENGTH.toFixed(3)};
          normal = groundPerturbNormal(-vViewPosition, normal, vec2(dFdx(reliefH), dFdy(reliefH)), faceDirection);
        }`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        wetRoads
          ? `#include <emissivemap_fragment>
        if (vSurface.x > 0.01) {
          float roadNdotV = saturate(dot(normalize(normal), normalize(vViewPosition)));
          float roadFresnel = pow(1.0 - roadNdotV, 3.6);
          vec3 roadSheen = uWetSheen.rgb;
          if (uWetSheen.w > 0.01) {
            float neonWave = sin(vGroundPos.x * 0.16 + vGroundPos.z * 0.11) * 0.5 + 0.5;
            vec3 neonRefl = mix(vec3(0.18, 0.88, 1.0), vec3(1.0, 0.24, 0.74), neonWave);
            roadSheen = mix(roadSheen, neonRefl, uWetSheen.w * (0.45 + 0.45 * puddle));
          }
          totalEmissiveRadiance += roadSheen * roadFresnel * (0.015 + puddle * (0.05 + 0.18 * uWetness) + 0.04 * uWetness) * vSurface.x;
          if (uSoap.x > 0.001) {
            vec3 irid = 0.5 + 0.5 * cos(vec3(0.0, 2.1, 4.2) + vGroundPos.x * 0.35 + vGroundPos.z * 0.35 + uSoap.y * 2.4);
            totalEmissiveRadiance += mix(vec3(0.65, 0.92, 1.0), irid, 0.55) * roadFresnel * (0.14 + soapFoam * 0.22) * uSoap.x * vSurface.x;
          }
        }`
          : "#include <emissivemap_fragment>",
      );
  };
}
