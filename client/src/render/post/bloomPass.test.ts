import { Vector2 } from "three";
import { LuminosityHighPassShader } from "three/examples/jsm/shaders/LuminosityHighPassShader.js";
import { describe, expect, it } from "vitest";
import { BloomPass, sanitisedHighPass } from "./bloomPass.ts";
import type { BloomSettings } from "./postSettings.ts";

const SETTINGS: BloomSettings = { strength: 0.45, radius: 0.35, threshold: 1.7, ceiling: 16 };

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

describe("BloomPass", () => {
  describe("when constructed", () => {
    it("runs at half the passed resolution", () => {
      const pass = new BloomPass(new Vector2(800, 600), SETTINGS);
      expect(pass.resolution.toArray()).toEqual([400, 300]);
    });

    it("clamps tiny resolutions to one texel", () => {
      const pass = new BloomPass(new Vector2(1, 1), SETTINGS);
      expect(pass.resolution.toArray()).toEqual([1, 1]);
    });
  });

  describe("when resized", () => {
    it("halves the size before handing it to the parent pass", () => {
      const pass = new BloomPass(new Vector2(800, 600), SETTINGS);
      pass.setSize(1000, 800);
      const bright = (pass as unknown as { renderTargetBright: { width: number; height: number } })
        .renderTargetBright;
      // The parent halves again internally, so its bright target is quarter-res.
      expect([bright.width, bright.height]).toEqual([250, 200]);
    });

    it("clamps tiny sizes to one texel", () => {
      const pass = new BloomPass(new Vector2(800, 600), SETTINGS);
      pass.setSize(1, 1);
      const bright = (pass as unknown as { renderTargetBright: { width: number; height: number } })
        .renderTargetBright;
      expect([bright.width, bright.height]).toEqual([1, 1]);
    });
  });
});
