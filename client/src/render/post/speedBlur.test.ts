import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { describe, expect, it } from "vitest";
import { OutputShader } from "three/examples/jsm/shaders/OutputShader.js";
import { BoostGrade, foldSpeedBlur, patchOutputShader, speedBlurStrength } from "./speedBlur.ts";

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

describe("speedBlurStrength with boost", () => {
  it("blurs below the speed threshold", () => {
    expect(speedBlurStrength(0.2, false, 1)).toBeGreaterThan(0.3);
  });

  it("keeps the speed ramp above the floor", () => {
    expect(speedBlurStrength(1, false, 1)).toBe(1);
  });

  it("matches plain speed without boost", () => {
    expect(speedBlurStrength(0.2, false, 0)).toBe(0);
    expect(speedBlurStrength(0.85, false, 0)).toBe(speedBlurStrength(0.85, false));
  });

  it("scales the floor with the grade", () => {
    expect(speedBlurStrength(0.2, false, 0.5)).toBeLessThan(speedBlurStrength(0.2, false, 1));
  });

  it("is zero with reduced motion", () => {
    expect(speedBlurStrength(1, true, 1)).toBe(0);
  });
});

describe("BoostGrade", () => {
  it("rises to full within a quarter second", () => {
    const grade = new BoostGrade();
    for (let i = 0; i < 15; i++) grade.update(true, 1 / 60, false);
    expect(grade.value).toBe(1);
  });

  it("is part way up after a tenth of a second", () => {
    const grade = new BoostGrade();
    for (let i = 0; i < 6; i++) grade.update(true, 1 / 60, false);
    expect(grade.value).toBeGreaterThan(0.2);
    expect(grade.value).toBeLessThan(1);
  });

  it("falls slower than it rises", () => {
    const grade = new BoostGrade();
    for (let i = 0; i < 30; i++) grade.update(true, 1 / 60, false);
    for (let i = 0; i < 15; i++) grade.update(false, 1 / 60, false);
    expect(grade.value).toBeGreaterThan(0.5);
    for (let i = 0; i < 60; i++) grade.update(false, 1 / 60, false);
    expect(grade.value).toBe(0);
  });

  it("stays at zero with reduced motion", () => {
    const grade = new BoostGrade();
    for (let i = 0; i < 30; i++) grade.update(true, 1 / 60, true);
    expect(grade.value).toBe(0);
  });

  it("returns its value", () => {
    expect(new BoostGrade().update(true, 0.05, false)).toBeGreaterThan(0);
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
    expect(pass.material.uniforms.boostGrade?.value).toBe(0);
    pass.dispose();
  });
});
