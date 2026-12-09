import {
  Color,
  DoubleSide,
  MeshBasicMaterial,
  type DataTexture,
  type WebGLProgramParametersWithUniforms,
} from "three";
import { SUN_DIRECTION } from "./shadowSnap.ts";

const COMMON = "#include <common>";
const BEGIN_VERTEX = "#include <begin_vertex>";
const PROJECT_VERTEX = "#include <project_vertex>";
const MAP_FRAGMENT = "#include <map_fragment>";

const FOUNTAIN_LOOK = {
  body: "#2894B8",
  streak: "#6BCDE6",
  foam: "#F0FAFF",
  sun: "#FFF5DC",
  speedA: 1.65,
  speedB: 2.55,
};

const VERTEX_DISPLACE = `${BEGIN_VERTEX}
  transformed += normal * (sin(uv.y * 6.0 + fountainTime * 7.0 + uv.x * 6.28318) * 0.012);
`;

const FRAGMENT = `
  // glTF exports v_gltf = 1 - v_blender (decreasing along each jet), so +time*speed flows outward/downward.
  vec2 flowUvA = vec2(vFountainUv.x * 3.0, vFountainUv.y * 0.42 + fountainTime * ${FOUNTAIN_LOOK.speedA.toFixed(2)});
  vec2 flowUvB = vec2(vFountainUv.x * 5.0 + 0.41, vFountainUv.y * 0.85 + fountainTime * ${FOUNTAIN_LOOK.speedB.toFixed(2)});

  vec4 flowA = texture2D(fountainNoise, flowUvA);
  vec4 flowB = texture2D(fountainNoise, flowUvB);

  float streaks = smoothstep(0.32, 0.78, flowA.r * 0.62 + flowB.r * 0.38);
  float foamFilaments = smoothstep(0.58, 0.88, flowA.g * 0.55 + flowB.b * 0.45);

  vec3 N = normalize(gl_FrontFacing ? vFountainNormal : -vFountainNormal);
  vec3 V = normalize(cameraPosition - vFountainWorld);
  vec3 L = normalize(fountainSunDir);
  vec3 H = normalize(L + V);

  float sunDiffuse = 0.68 + 0.32 * max(dot(N, L), 0.0);
  float fresnel = pow(1.0 - clamp(abs(dot(N, V)), 0.0, 1.0), 2.4);
  float glint = pow(max(dot(N, H), 0.0), 64.0) * 0.75;

  vec3 water = mix(fountainBodyColor, fountainStreakColor, clamp(streaks * 0.75 + fresnel * 0.45, 0.0, 1.0));
  vec3 col = mix(water * sunDiffuse, fountainFoamColor, clamp(foamFilaments * 0.72 + fresnel * 0.25, 0.0, 1.0));
  col += fountainSunColor * glint;

  diffuseColor.rgb = col;
  diffuseColor.a = mix(0.28, 0.80, clamp(streaks * 0.45 + foamFilaments * 0.45 + fresnel * 0.35 + glint * 0.35, 0.0, 1.0));
`;

export interface FountainWater {
  material: MeshBasicMaterial;
  update(time: number): void;
}

/**
 * Animated translucent flowing water shader for UV-mapped fountain jets, plumes, and bowls.
 */
export function fountainWaterMaterial(noise: DataTexture): FountainWater {
  const material = new MeshBasicMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
  });
  const time = { value: 0 };
  material.customProgramCacheKey = () => "fountain-water-v2";
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    const anchors = [
      shader.vertexShader,
      shader.vertexShader,
      shader.vertexShader,
      shader.fragmentShader,
    ];
    if (
      ![COMMON, BEGIN_VERTEX, PROJECT_VERTEX, MAP_FRAGMENT].every((anchor, i) =>
        anchors[i]!.includes(anchor),
      )
    ) {
      throw new Error(
        "MeshBasicMaterial no longer matches the anchors the fountain water patch uses",
      );
    }
    Object.assign(shader.uniforms, {
      fountainTime: time,
      fountainNoise: { value: noise },
      fountainSunDir: { value: SUN_DIRECTION.clone() },
      fountainBodyColor: { value: new Color(FOUNTAIN_LOOK.body) },
      fountainStreakColor: { value: new Color(FOUNTAIN_LOOK.streak) },
      fountainFoamColor: { value: new Color(FOUNTAIN_LOOK.foam) },
      fountainSunColor: { value: new Color(FOUNTAIN_LOOK.sun) },
    });
    shader.vertexShader = shader.vertexShader
      .replace(
        COMMON,
        `${COMMON}\nuniform float fountainTime;\nvarying vec2 vFountainUv;\nvarying vec3 vFountainWorld;\nvarying vec3 vFountainNormal;`,
      )
      .replace(BEGIN_VERTEX, VERTEX_DISPLACE)
      .replace(
        PROJECT_VERTEX,
        `${PROJECT_VERTEX}\nvFountainWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvFountainNormal = normalize(mat3(modelMatrix) * normal);\nvFountainUv = uv;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        COMMON,
        `${COMMON}\nvarying vec2 vFountainUv;\nvarying vec3 vFountainWorld;\nvarying vec3 vFountainNormal;\nuniform float fountainTime;\nuniform sampler2D fountainNoise;\nuniform vec3 fountainSunDir;\nuniform vec3 fountainBodyColor;\nuniform vec3 fountainStreakColor;\nuniform vec3 fountainFoamColor;\nuniform vec3 fountainSunColor;`,
      )
      .replace(MAP_FRAGMENT, FRAGMENT);
  };
  return {
    material,
    update: (seconds) => {
      time.value = seconds;
    },
  };
}
