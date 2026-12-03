import { LuminosityHighPassShader } from "three/examples/jsm/shaders/LuminosityHighPassShader.js";
import { describe, expect, it } from "vitest";
import { sanitisedHighPass } from "./bloomPass.ts";

describe("sanitisedHighPass", () => {
  describe("with three's high-pass shader", () => {
    const shader = sanitisedHighPass(LuminosityHighPassShader.fragmentShader, 16);

    it("drops NaN texels before thresholding", () => {
      expect(shader).toMatch(/texture2D\( tDiffuse, vUv \);\s*texel\.rgb = any\(isnan/);
    });

    it("caps texels at the ceiling", () => {
      expect(shader).toContain("min(texel.rgb, vec3(16.0))");
    });
  });

  describe("without the texel sample", () => {
    it("throws instead of skipping the guard", () => {
      expect(() => sanitisedHighPass("void main() {}", 16)).toThrow(/no longer samples/);
    });
  });
});
