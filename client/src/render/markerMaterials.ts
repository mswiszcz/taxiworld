import {
  AdditiveBlending,
  Color,
  DoubleSide,
  FrontSide,
  MeshBasicMaterial,
  type Texture,
  type WebGLProgramParametersWithUniforms,
} from "three";
import { BREATH, SWAY } from "./markerGeometry.ts";

const COMMON = "#include <common>";
const BEGIN_VERTEX = "#include <begin_vertex>";
const PROJECT_VERTEX = "#include <project_vertex>";

const FLAT_GLOW = 0.55;

const FRAG_COMMON = "#include <common>";
const COLOR_FRAGMENT = "#include <color_fragment>";

export const glowStrength = (bloom: boolean): number => (bloom ? 1.15 : FLAT_GLOW);

export interface Clock {
  value: number;
}

function patchVertex(
  material: MeshBasicMaterial,
  key: string,
  declarations: string,
  displacement: string,
): Clock {
  const clock: Clock = { value: 0 };
  material.customProgramCacheKey = () => key;
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    if (!shader.vertexShader.includes(COMMON) || !shader.vertexShader.includes(BEGIN_VERTEX)) {
      throw new Error(`MeshBasicMaterial no longer matches the anchors the ${key} patch uses`);
    }
    shader.uniforms.markerTime = clock;
    shader.vertexShader = shader.vertexShader
      .replace(COMMON, `${COMMON}\nuniform float markerTime;\n${declarations}`)
      .replace(BEGIN_VERTEX, `${BEGIN_VERTEX}\n${displacement}`);
  };
  return clock;
}

export function swayingMaterial(map: Texture): { material: MeshBasicMaterial; clock: Clock } {
  const material = new MeshBasicMaterial({ map, side: DoubleSide });
  const clock = patchVertex(
    material,
    "marker-sway",
    "attribute float sway;",
    `transformed.z += sin(markerTime * ${SWAY.speed.toFixed(3)} - sway * ${SWAY.ripple.toFixed(3)}) * sway * ${SWAY.amplitude.toFixed(3)};`,
  );
  return { material, clock };
}

export function breathingMaterial(strength = 1): { material: MeshBasicMaterial; clock: Clock } {
  const material = new MeshBasicMaterial({
    color: new Color().setScalar(strength),
    vertexColors: true,
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    side: DoubleSide,
    fog: false,
  });
  material.forceSinglePass = true;
  const clock: Clock = { value: 0 };
  material.customProgramCacheKey = () => "marker-breath";
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    if (
      !shader.vertexShader.includes(COMMON) ||
      !shader.vertexShader.includes(BEGIN_VERTEX) ||
      !shader.fragmentShader.includes(FRAG_COMMON) ||
      !shader.fragmentShader.includes(COLOR_FRAGMENT)
    ) {
      throw new Error(
        "MeshBasicMaterial no longer matches the anchors the marker-breath patch uses",
      );
    }
    shader.uniforms.markerTime = clock;
    shader.vertexShader = shader.vertexShader
      .replace(
        COMMON,
        `${COMMON}\nuniform float markerTime;\nattribute float breath;\nvarying float vBreathPhase;`,
      )
      .replace(
        BEGIN_VERTEX,
        `${BEGIN_VERTEX}\ntransformed.xz *= 1.0 + breath * sin(markerTime * ${BREATH.speed.toFixed(3)}) * ${BREATH.amplitude.toFixed(3)};\nvBreathPhase = atan(position.z, position.x);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        FRAG_COMMON,
        `${FRAG_COMMON}\nuniform float markerTime;\nvarying float vBreathPhase;`,
      )
      .replace(
        COLOR_FRAGMENT,
        `${COLOR_FRAGMENT}\nfloat breathPulse = 0.88 + 0.24 * sin(markerTime * 4.5 + vBreathPhase * 2.0);\ndiffuseColor.rgb *= breathPulse;`,
      );
  };
  return { material, clock };
}

export function columnMaterial(): MeshBasicMaterial {
  const material = new MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    side: FrontSide,
    fog: false,
  });
  material.customProgramCacheKey = () => "marker-column";
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    if (
      !shader.vertexShader.includes(COMMON) ||
      !shader.vertexShader.includes(PROJECT_VERTEX) ||
      !shader.fragmentShader.includes(FRAG_COMMON) ||
      !shader.fragmentShader.includes(COLOR_FRAGMENT)
    ) {
      throw new Error(
        "MeshBasicMaterial no longer matches the anchors the marker-column patch uses",
      );
    }
    shader.vertexShader = shader.vertexShader
      .replace(
        COMMON,
        `${COMMON}\nvarying float vColAngle;\nvarying float vColHeight;\nvarying vec3 vColNormal;\nvarying vec3 vColViewPos;`,
      )
      .replace(
        PROJECT_VERTEX,
        `${PROJECT_VERTEX}
        vColAngle = atan(position.z, position.x);
        vColHeight = position.y;
        vec3 colRadial = vec3(position.x, 0.0, position.z);
        float colLen = length(colRadial);
        vec3 colLocalNorm = colLen > 1e-4 ? colRadial / colLen : vec3(0.0, 1.0, 0.0);
        vColNormal = normalize(normalMatrix * colLocalNorm);
        vColViewPos = -mvPosition.xyz;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        FRAG_COMMON,
        `${FRAG_COMMON}\nvarying float vColAngle;\nvarying float vColHeight;\nvarying vec3 vColNormal;\nvarying vec3 vColViewPos;`,
      )
      .replace(
        COLOR_FRAGMENT,
        `${COLOR_FRAGMENT}
        float colRibbon = 0.68 + 0.32 * sin(vColAngle * 6.0 + vColHeight * 0.8);
        float colRim = pow(1.0 - saturate(abs(dot(normalize(vColNormal), normalize(vColViewPos)))), 1.4);
        diffuseColor.a *= colRibbon * mix(0.42, 0.92, colRim);`,
      );
  };
  return material;
}
