import type { Vector2 } from "three";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import type { BloomSettings } from "./postSettings.ts";

const TEXEL_SAMPLE = "vec4 texel = texture2D( tDiffuse, vUv );";

export function sanitisedHighPass(fragmentShader: string, ceiling: number): string {
  if (!fragmentShader.includes(TEXEL_SAMPLE)) {
    throw new Error("Bloom high-pass shader no longer samples the texel this patch expects");
  }
  return fragmentShader.replace(
    TEXEL_SAMPLE,
    `${TEXEL_SAMPLE}
    texel.rgb = any(isnan(texel.rgb)) ? vec3(0.0) : min(texel.rgb, vec3(${ceiling.toFixed(1)}));`,
  );
}

export class BloomPass extends UnrealBloomPass {
  constructor(resolution: Vector2, { strength, radius, threshold, ceiling }: BloomSettings) {
    super(resolution, strength, radius, threshold);
    this.materialHighPassFilter.fragmentShader = sanitisedHighPass(
      this.materialHighPassFilter.fragmentShader,
      ceiling,
    );
    this.materialHighPassFilter.needsUpdate = true;
  }
}
