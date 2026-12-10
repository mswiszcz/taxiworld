import { Vector3, type MeshBasicMaterial } from "three";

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

export function updateSkyTime(seconds: number): void {
  skyTime.value = seconds;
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
      varying vec3 vSkyDir;`,
    )
    .replace(
      "#include <color_fragment>",
      `#include <color_fragment>
      {
        vec3 skyDir = normalize(vSkyDir);
        float sunDot = dot(skyDir, normalize(${sun}));
        float horizonBand = 1.0 - smoothstep(0.0, ${HORIZON_BAND_TOP.toFixed(2)}, abs(skyDir.y));
        vec3 warm = vec3(1.0, 0.55, 0.22);
        diffuseColor.rgb += warm * pow(max(sunDot, 0.0), ${SUN_HALO_REACH.toFixed(1)}) * horizonBand * ${SUN_HALO_STRENGTH.toFixed(2)};
        diffuseColor.rgb += vec3(1.0, 0.72, 0.42) * pow(max(sunDot, 0.0), ${SUN_CORONA_POWER.toFixed(1)}) * ${SUN_CORONA_STRENGTH.toFixed(2)};
        float sunDisc = smoothstep(${SUN_DISC_INNER.toFixed(4)}, ${SUN_DISC_OUTER.toFixed(4)}, sunDot);
        diffuseColor.rgb += vec3(1.0, 0.85, 0.6) * sunDisc * ${SUN_DISC_STRENGTH.toFixed(1)};
        vec3 zenith = diffuseColor.rgb * vec3(0.58, 0.80, 1.24);
        diffuseColor.rgb = mix(diffuseColor.rgb, zenith, smoothstep(0.08, 0.65, skyDir.y) * ${ZENITH_DEEPEN.toFixed(2)});
      }`,
    );
}

export function applySkyShader(material: MeshBasicMaterial, sunDirection: Vector3): void {
  material.customProgramCacheKey = () => "sky-sphere";
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSkyTime = skyTime;
    shader.vertexShader = patchSkyVertexShader(shader.vertexShader);
    shader.fragmentShader = patchSkyFragmentShader(shader.fragmentShader, sunDirection);
  };
}
