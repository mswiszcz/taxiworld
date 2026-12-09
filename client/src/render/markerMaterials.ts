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

const FLAT_GLOW = 0.55;

export const glowStrength = (bloom: boolean): number => (bloom ? 1 : FLAT_GLOW);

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
  const clock = patchVertex(
    material,
    "marker-breath",
    "attribute float breath;",
    `transformed.xz *= 1.0 + breath * sin(markerTime * ${BREATH.speed.toFixed(3)}) * ${BREATH.amplitude.toFixed(3)};`,
  );
  return { material, clock };
}

export function columnMaterial(): MeshBasicMaterial {
  return new MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    side: FrontSide,
    fog: false,
  });
}
