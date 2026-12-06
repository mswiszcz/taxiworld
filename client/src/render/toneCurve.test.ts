import { Color, ShaderChunk } from "three";
import { describe, expect, it } from "vitest";
import { gradedCurve, gradedToneMapped } from "./toneCurve.ts";

function srgb(color: Color): [number, number, number] {
  const { r, g, b } = color.clone().convertLinearToSRGB();
  return [r, g, b];
}

function saturation(color: Color): number {
  const channels = srgb(color);
  const peak = Math.max(...channels);
  return peak === 0 ? 0 : (peak - Math.min(...channels)) / peak;
}

describe("gradedToneMapped", () => {
  describe("with white", () => {
    it("compresses it below the peak", () => {
      const mapped = gradedToneMapped(new Color(1, 1, 1));
      expect(Math.max(mapped.r, mapped.g, mapped.b)).toBeLessThan(1);
    });
  });

  describe("with black", () => {
    it("stays black", () => {
      expect(gradedToneMapped(new Color(0, 0, 0)).getHex()).toBe(0);
    });
  });

  describe("with an over-bright colour", () => {
    it("stays inside the display range", () => {
      const mapped = gradedToneMapped(new Color(40, 25, 3));
      expect(Math.max(mapped.r, mapped.g, mapped.b)).toBeLessThanOrEqual(1);
      expect(Math.min(mapped.r, mapped.g, mapped.b)).toBeGreaterThanOrEqual(0);
    });
  });

  describe("with a saturated sky blue", () => {
    it("saturates it", () => {
      const sky = new Color("#2EA6FC");
      expect(saturation(gradedToneMapped(sky))).toBeGreaterThan(saturation(sky));
    });
  });

  describe("with a dark grey", () => {
    it("cools it towards blue-violet", () => {
      const [r, , b] = srgb(gradedToneMapped(new Color(0.03, 0.03, 0.03)));
      expect(b).toBeGreaterThan(r);
    });
  });

  describe("with a light grey", () => {
    it("warms it", () => {
      const [r, , b] = srgb(gradedToneMapped(new Color(0.6, 0.6, 0.6)));
      expect(r).toBeGreaterThan(b);
    });
  });

  describe("with more exposure", () => {
    it("brightens a mid grey", () => {
      const grey = new Color(0.18, 0.18, 0.18);
      expect(gradedToneMapped(grey, 1.2).g).toBeGreaterThan(gradedToneMapped(grey, 1).g);
    });
  });
});

describe("gradedCurve", () => {
  describe("with the patch loaded", () => {
    it("grades on top of Neutral", () => {
      expect(ShaderChunk.tonemapping_pars_fragment).toMatch(
        /vec3 CustomToneMapping\( vec3 color \) \{\s*const vec3 lumaWeights[^]*NeutralToneMapping\( color \)/,
      );
    });
  });

  describe("without the custom stub", () => {
    it("throws instead of skipping the grade", () => {
      expect(() => gradedCurve("vec3 NeutralToneMapping( vec3 c ) { return c; }")).toThrow(
        /custom stub/,
      );
    });
  });
});
