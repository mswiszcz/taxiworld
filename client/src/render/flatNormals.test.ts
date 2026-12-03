import { ShaderChunk } from "three";
import { describe, expect, it } from "vitest";
import { guardedFlatNormal } from "./flatNormals.ts";

describe("flat-shading normal", () => {
  describe("with the patch loaded", () => {
    const chunk = ShaderChunk.normal_fragment_begin;

    it("no longer normalises the raw cross", () => {
      expect(chunk).not.toContain("normalize( cross( fdx, fdy ) )");
    });

    it("falls back to facing the camera", () => {
      expect(chunk).toMatch(/flatUsable \? .* : vec3\( 0\.0, 0\.0, 1\.0 \)/);
    });

    it("rejects tiny, huge and NaN lengths", () => {
      expect(chunk).toMatch(/flatCrossSq > [\d.e-]+ && flatCrossSq < [\d.e+]+/);
    });
  });

  describe("without the expected normal line", () => {
    it("throws instead of skipping the guard", () => {
      expect(() => guardedFlatNormal("#ifdef FLAT_SHADED\n#endif")).toThrow(/no longer builds/);
    });
  });
});
