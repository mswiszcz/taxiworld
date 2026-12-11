import { Vector3, type MeshBasicMaterial } from "three";
import type { MoodVisual } from "./moods.ts";

const CLOUD_DRIFT_PER_SECOND = 0.0012;
const HORIZON_BAND_TOP = 0.3;
const SUN_HALO_REACH = 6;
const SUN_HALO_STRENGTH = 0.65;
const SUN_CORONA_POWER = 90;
const SUN_CORONA_STRENGTH = 1.5;
const SUN_DISC_INNER = 0.9993;
const SUN_DISC_OUTER = 0.9997;
const SUN_DISC_STRENGTH = 4;
const ZENITH_DEEPEN = 0.28;

const skyTime = { value: 0 };
const skyTint = { value: new Vector3(1, 1, 1) };
const skyWarm = { value: new Vector3(1, 0.55, 0.22) };
const skyHalo = { value: SUN_HALO_STRENGTH };
const skyZenith = { value: new Vector3(0.58, 0.8, 1.24) };
const skyZenithDeepen = { value: ZENITH_DEEPEN };

export function updateSkyTime(seconds: number): void {
  skyTime.value = seconds;
}

export function setSkyMood(
  visual: Pick<
    MoodVisual,
    "skyTint" | "skyWarm" | "skyHaloStrength" | "skyZenith" | "skyZenithDeepen"
  >,
): void {
  skyTint.value.set(visual.skyTint[0], visual.skyTint[1], visual.skyTint[2]);
  skyWarm.value.set(visual.skyWarm[0], visual.skyWarm[1], visual.skyWarm[2]);
  skyHalo.value = visual.skyHaloStrength;
  skyZenith.value.set(visual.skyZenith[0], visual.skyZenith[1], visual.skyZenith[2]);
  skyZenithDeepen.value = visual.skyZenithDeepen;
}

export function patchSkyVertexShader(source: string): string {
  for (const anchor of ["#include <common>", "#include <uv_vertex>", "#include <project_vertex>"]) {
    if (!source.includes(anchor)) {
      throw new Error(
        `Sky vertex shader no longer matches the anchor ${anchor} this patch expects`,
      );
    }
  }
  return source
    .replace(
      "#include <common>",
      `#include <common>
      varying vec3 vSkyDir;
      uniform float uSkyTime;`,
    )
    .replace(
      "#include <uv_vertex>",
      `#include <uv_vertex>
      #ifdef USE_MAP
      vMapUv.x += uSkyTime * ${CLOUD_DRIFT_PER_SECOND.toFixed(4)};
      #endif`,
    )
    .replace(
      "#include <project_vertex>",
      `#include <project_vertex>
      gl_Position.z = gl_Position.w;
      vSkyDir = (modelMatrix * vec4(position, 0.0)).xyz;`,
    );
}

export function patchSkyFragmentShader(source: string, sunDirection: Vector3): string {
  for (const anchor of ["#include <common>", "#include <color_fragment>"]) {
    if (!source.includes(anchor)) {
      throw new Error(
        `Sky fragment shader no longer matches the anchor ${anchor} this patch expects`,
      );
    }
  }
  const sun = `vec3(${sunDirection.x.toFixed(6)}, ${sunDirection.y.toFixed(6)}, ${sunDirection.z.toFixed(6)})`;
  return source
    .replace(
      "#include <common>",
      `#include <common>
      varying vec3 vSkyDir;
      uniform vec3 uSkyTint;
      uniform vec3 uSkyWarm;
      uniform float uSkyHalo;
      uniform vec3 uSkyZenith;
      uniform float uSkyZenithDeepen;`,
    )
    .replace(
      "#include <color_fragment>",
      `#include <color_fragment>
      {
        diffuseColor.rgb *= uSkyTint;
        vec3 skyDir = normalize(vSkyDir);
        float sunDot = dot(skyDir, normalize(${sun}));
        float horizonBand = 1.0 - smoothstep(0.0, ${HORIZON_BAND_TOP.toFixed(2)}, abs(skyDir.y));
        diffuseColor.rgb += uSkyWarm * pow(max(sunDot, 0.0), ${SUN_HALO_REACH.toFixed(1)}) * horizonBand * uSkyHalo;
        diffuseColor.rgb += vec3(1.0, 0.72, 0.42) * pow(max(sunDot, 0.0), ${SUN_CORONA_POWER.toFixed(1)}) * ${SUN_CORONA_STRENGTH.toFixed(2)};
        float sunDisc = smoothstep(${SUN_DISC_INNER.toFixed(4)}, ${SUN_DISC_OUTER.toFixed(4)}, sunDot);
        diffuseColor.rgb += vec3(1.0, 0.85, 0.6) * sunDisc * ${SUN_DISC_STRENGTH.toFixed(1)};
        vec3 zenith = diffuseColor.rgb * uSkyZenith;
        diffuseColor.rgb = mix(diffuseColor.rgb, zenith, smoothstep(0.08, 0.65, skyDir.y) * uSkyZenithDeepen);
      }`,
    );
}

export function applySkyShader(material: MeshBasicMaterial, sunDirection: Vector3): void {
  material.customProgramCacheKey = () => "sky-sphere";
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSkyTime = skyTime;
    shader.uniforms.uSkyTint = skyTint;
    shader.uniforms.uSkyWarm = skyWarm;
    shader.uniforms.uSkyHalo = skyHalo;
    shader.uniforms.uSkyZenith = skyZenith;
    shader.uniforms.uSkyZenithDeepen = skyZenithDeepen;
    shader.vertexShader = patchSkyVertexShader(shader.vertexShader);
    shader.fragmentShader = patchSkyFragmentShader(shader.fragmentShader, sunDirection);
  };
}
