import { Vector3, type MeshBasicMaterial } from "three";
import type { MoodVisual } from "./moods.ts";
import { SUN_DIRECTION } from "./shadowSnap.ts";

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
const skySunDir = { value: SUN_DIRECTION.clone() };
const sunDiscScale = { value: 1 };
const starStrength = { value: 0 };
const skyDesat = { value: 0 };
const skyLightning = { value: 0 };

export function updateSkyTime(seconds: number): void {
  skyTime.value = seconds;
}

export function setSkyLightning(amount: number): void {
  skyLightning.value = Math.max(0, Math.min(1, amount));
}

export function setSkyMood(
  visual: Pick<
    MoodVisual,
    | "skyTint"
    | "skyWarm"
    | "skyHaloStrength"
    | "skyZenith"
    | "skyZenithDeepen"
    | "skySunDir"
    | "sunDiscScale"
    | "starStrength"
    | "skyDesat"
  >,
): void {
  skyTint.value.set(visual.skyTint[0], visual.skyTint[1], visual.skyTint[2]);
  skyWarm.value.set(visual.skyWarm[0], visual.skyWarm[1], visual.skyWarm[2]);
  skyHalo.value = visual.skyHaloStrength;
  skyZenith.value.set(visual.skyZenith[0], visual.skyZenith[1], visual.skyZenith[2]);
  skyZenithDeepen.value = visual.skyZenithDeepen;
  skySunDir.value.set(visual.skySunDir[0], visual.skySunDir[1], visual.skySunDir[2]).normalize();
  sunDiscScale.value = visual.sunDiscScale;
  starStrength.value = visual.starStrength;
  skyDesat.value = visual.skyDesat;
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

export function patchSkyFragmentShader(source: string, _sunDirection?: Vector3): string {
  for (const anchor of ["#include <common>", "#include <color_fragment>"]) {
    if (!source.includes(anchor)) {
      throw new Error(
        `Sky fragment shader no longer matches the anchor ${anchor} this patch expects`,
      );
    }
  }
  return source
    .replace(
      "#include <common>",
      `#include <common>
      varying vec3 vSkyDir;
      uniform float uSkyTime;
      uniform vec3 uSkyTint;
      uniform vec3 uSkyWarm;
      uniform float uSkyHalo;
      uniform vec3 uSkyZenith;
      uniform float uSkyZenithDeepen;
      uniform vec3 uSkySunDir;
      uniform float uSunDiscScale;
      uniform float uStarStrength;
      uniform float uSkyDesat;
      uniform float uLightning;`,
    )
    .replace(
      "#include <color_fragment>",
      `#include <color_fragment>
      {
        if (uSkyDesat > 0.001) {
          float luma = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(luma), uSkyDesat);
        }
        diffuseColor.rgb *= uSkyTint;
        vec3 skyDir = normalize(vSkyDir);
        float sunDot = dot(skyDir, normalize(uSkySunDir));
        float horizonBand = 1.0 - smoothstep(0.0, ${HORIZON_BAND_TOP.toFixed(2)}, abs(skyDir.y));
        diffuseColor.rgb += uSkyWarm * pow(max(sunDot, 0.0), ${SUN_HALO_REACH.toFixed(1)}) * horizonBand * uSkyHalo;
        diffuseColor.rgb += uSkyWarm * horizonBand * 0.24 * uStarStrength;
        diffuseColor.rgb += vec3(1.0, 0.72, 0.42) * pow(max(sunDot, 0.0), ${SUN_CORONA_POWER.toFixed(1)}) * ${SUN_CORONA_STRENGTH.toFixed(2)} * uSunDiscScale;
        float sunDisc = smoothstep(${SUN_DISC_INNER.toFixed(4)}, ${SUN_DISC_OUTER.toFixed(4)}, sunDot);
        diffuseColor.rgb += vec3(1.0, 0.85, 0.6) * sunDisc * ${SUN_DISC_STRENGTH.toFixed(1)} * uSunDiscScale;
        vec3 zenith = diffuseColor.rgb * uSkyZenith;
        diffuseColor.rgb = mix(diffuseColor.rgb, zenith, smoothstep(0.08, 0.65, skyDir.y) * uSkyZenithDeepen);
        if (uStarStrength > 0.01 && skyDir.y > 0.14) {
          vec2 starCoord = vec2(atan(skyDir.z, skyDir.x) * 92.0, asin(clamp(skyDir.y, -1.0, 1.0)) * 92.0);
          vec2 starCell = floor(starCoord);
          vec2 starUv = fract(starCoord) - 0.5;
          float starHash = fract(sin(dot(starCell, vec2(127.1, 311.7))) * 43758.5453);
          if (starHash > 0.965) {
            vec2 jitter = (vec2(fract(starHash * 17.3), fract(starHash * 31.7)) - 0.5) * 0.52;
            float starDot = smoothstep(0.11, 0.015, length(starUv - jitter));
            float twinkle = 0.6 + 0.4 * sin(uSkyTime * 3.0 + starHash * 62.8);
            float altitude = smoothstep(0.14, 0.42, skyDir.y);
            diffuseColor.rgb += vec3(0.86, 0.93, 1.0) * starDot * twinkle * altitude * uStarStrength * 1.15;
          }
        }
        if (uLightning > 0.001) {
          float cloudMask = smoothstep(-0.05, 0.55, skyDir.y);
          diffuseColor.rgb += vec3(0.75, 0.88, 1.0) * uLightning * (0.35 + 0.65 * cloudMask);
        }
      }`,
    );
}

export function applySkyShader(material: MeshBasicMaterial, sunDirection: Vector3): void {
  skySunDir.value.copy(sunDirection).normalize();
  material.customProgramCacheKey = () => "sky-sphere";
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSkyTime = skyTime;
    shader.uniforms.uSkyTint = skyTint;
    shader.uniforms.uSkyWarm = skyWarm;
    shader.uniforms.uSkyHalo = skyHalo;
    shader.uniforms.uSkyZenith = skyZenith;
    shader.uniforms.uSkyZenithDeepen = skyZenithDeepen;
    shader.uniforms.uSkySunDir = skySunDir;
    shader.uniforms.uSunDiscScale = sunDiscScale;
    shader.uniforms.uStarStrength = starStrength;
    shader.uniforms.uSkyDesat = skyDesat;
    shader.uniforms.uLightning = skyLightning;
    shader.vertexShader = patchSkyVertexShader(shader.vertexShader);
    shader.fragmentShader = patchSkyFragmentShader(shader.fragmentShader, sunDirection);
  };
}
