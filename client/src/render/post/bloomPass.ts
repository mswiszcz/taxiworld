import { Vector2 } from "three";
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
    super(
      new Vector2(
        Math.max(1, Math.round(resolution.x * 0.5)),
        Math.max(1, Math.round(resolution.y * 0.5)),
      ),
      strength,
      radius,
      threshold,
    );
    this.materialHighPassFilter.fragmentShader = sanitisedHighPass(
      this.materialHighPassFilter.fragmentShader,
      ceiling,
    );
    const smoothWidth = this.materialHighPassFilter.uniforms.smoothWidth;
    if (smoothWidth) smoothWidth.value = 0.22;
    this.materialHighPassFilter.needsUpdate = true;
  }

  override setSize(width: number, height: number): void {
    super.setSize(Math.max(1, Math.round(width * 0.5)), Math.max(1, Math.round(height * 0.5)));
  }
}
