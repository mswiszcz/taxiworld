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
  body: "#4BBEDB",
  streak: "#F2FBFF",
  sun: "#FFF5DC",
  speedA: 2.6,
  speedB: 4.2,
};

const VERTEX_DISPLACE = `${BEGIN_VERTEX}
  transformed += normal * (sin(uv.y * 5.0 - fountainTime * 9.5 + uv.x * 6.28318) * 0.018);
`;

const FRAGMENT = `
  vec2 flowUvA = vec2(vFountainUv.x * 1.4, vFountainUv.y * 0.65 - fountainTime * ${FOUNTAIN_LOOK.speedA.toFixed(2)});
  vec2 flowUvB = vec2(vFountainUv.x * 2.2 + 0.37, vFountainUv.y * 1.15 - fountainTime * ${FOUNTAIN_LOOK.speedB.toFixed(2)});

  vec4 flowA = texture2D(fountainNoise, flowUvA);
  vec4 flowB = texture2D(fountainNoise, flowUvB);

  float rib = smoothstep(0.28, 0.78, flowA.r * 0.6 + flowB.r * 0.4);
  float rush = pow(clamp(flowA.g * 0.55 + flowB.b * 0.45, 0.0, 1.0), 1.6);
  float streaks = clamp(rib * 0.65 + rush * 0.7, 0.0, 1.0);

  vec3 N = normalize(gl_FrontFacing ? vFountainNormal : -vFountainNormal);
  vec3 V = normalize(cameraPosition - vFountainWorld);
  vec3 L = normalize(fountainSunDir);
  vec3 H = normalize(L + V);

  float fresnel = pow(1.0 - clamp(abs(dot(N, V)), 0.0, 1.0), 2.2);
  float glint = pow(max(dot(N, H), 0.0), 72.0) * 0.85;

  vec3 col = mix(fountainBodyColor, fountainStreakColor, clamp(streaks * 0.8 + fresnel * 0.55, 0.0, 1.0));
  col += fountainSunColor * glint;

  diffuseColor.rgb = col;
  diffuseColor.a = mix(0.50, 0.94, clamp(streaks * 0.75 + fresnel * 0.5 + glint * 0.4, 0.0, 1.0));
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
  material.customProgramCacheKey = () => "fountain-water-v1";
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    const anchors = [shader.vertexShader, shader.vertexShader, shader.vertexShader, shader.fragmentShader];
    if (
      ![COMMON, BEGIN_VERTEX, PROJECT_VERTEX, MAP_FRAGMENT].every((anchor, i) =>
        anchors[i]!.includes(anchor),
      )
    ) {
      throw new Error("MeshBasicMaterial no longer matches the anchors the fountain water patch uses");
    }
    Object.assign(shader.uniforms, {
      fountainTime: time,
      fountainNoise: { value: noise },
      fountainSunDir: { value: SUN_DIRECTION.clone() },
      fountainBodyColor: { value: new Color(FOUNTAIN_LOOK.body) },
      fountainStreakColor: { value: new Color(FOUNTAIN_LOOK.streak) },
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
        `${COMMON}\nvarying vec2 vFountainUv;\nvarying vec3 vFountainWorld;\nvarying vec3 vFountainNormal;\nuniform float fountainTime;\nuniform sampler2D fountainNoise;\nuniform vec3 fountainSunDir;\nuniform vec3 fountainBodyColor;\nuniform vec3 fountainStreakColor;\nuniform vec3 fountainSunColor;`,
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
