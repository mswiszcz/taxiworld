import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { describe, expect, it } from "vitest";
import { OutputShader } from "three/examples/jsm/shaders/OutputShader.js";
import { foldSpeedBlur, patchOutputShader, speedBlurStrength } from "./speedBlur.ts";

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

describe("patchOutputShader", () => {
  describe("with the real output shader", () => {
    it("patches it", () => {
      expect(patchOutputShader(OutputShader.fragmentShader)).not.toBe(OutputShader.fragmentShader);
    });
  });

  describe("without the sample line", () => {
    it("throws", () => {
      expect(() => patchOutputShader("uniform sampler2D tDiffuse;")).toThrow(/anchors/);
    });
  });

  describe("without the uniform line", () => {
    it("throws", () => {
      expect(() => patchOutputShader("gl_FragColor = texture2D( tDiffuse, vUv );")).toThrow(
        /anchors/,
      );
    });
  });
});

describe("foldSpeedBlur", () => {
  it("starts with the blur at zero", () => {
    const pass = new OutputPass();
    foldSpeedBlur(pass);
    expect(pass.material.uniforms.speedBlur?.value).toBe(0);
    pass.dispose();
  });
});
