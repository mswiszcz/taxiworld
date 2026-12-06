import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { describe, expect, it } from "vitest";
import { foldSpeedBlur, speedBlurStrength } from "./speedBlur.ts";

describe("speedBlurStrength", () => {
  describe("below the threshold", () => {
    it("is zero", () => {
      expect(speedBlurStrength(0, false)).toBe(0);
      expect(speedBlurStrength(0.69, false)).toBe(0);
    });
  });

  describe("at the threshold", () => {
    it("is zero", () => {
      expect(speedBlurStrength(0.7, false)).toBe(0);
    });
  });

  describe("between threshold and top speed", () => {
    it("ramps up without a jump", () => {
      const samples = [0.72, 0.8, 0.85, 0.9, 0.95].map((share) => speedBlurStrength(share, false));
      expect(samples[0]).toBeGreaterThan(0);
      expect(samples.at(-1)).toBeLessThan(1);
      expect(samples).toEqual([...samples].sort((a, b) => a - b));
    });
  });

  describe("at and above top speed", () => {
    it("is full strength", () => {
      expect(speedBlurStrength(1, false)).toBe(1);
      expect(speedBlurStrength(1.4, false)).toBe(1);
    });
  });

  describe("with reduced motion", () => {
    it("is zero at any speed", () => {
      expect(speedBlurStrength(1, true)).toBe(0);
    });
  });

  describe("with a negative share", () => {
    it("is zero", () => {
      expect(speedBlurStrength(-1, false)).toBe(0);
    });
  });
});

describe("foldSpeedBlur", () => {
  it("adds a speedBlur uniform that starts at zero", () => {
    const pass = new OutputPass();
    foldSpeedBlur(pass);
    expect(pass.uniforms.speedBlur?.value).toBe(0);
    expect(pass.material.uniforms.speedBlur).toBe(pass.uniforms.speedBlur);
    expect(pass.material.fragmentShader).toContain("uniform float speedBlur;");
    pass.dispose();
  });
});
