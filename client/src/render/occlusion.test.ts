import { describe, expect, it } from "vitest";
import { contactOcclusion } from "./occlusion.ts";

const shade = { reach: 2, depth: 0.4 };

describe("contactOcclusion", () => {
  describe("when touching the contact", () => {
    it("is darkest", () => {
      expect(contactOcclusion(0, shade)).toBeCloseTo(0.6);
    });
  });

  describe("with distance beyond the reach", () => {
    it("is fully lit", () => {
      expect(contactOcclusion(2, shade)).toBe(1);
      expect(contactOcclusion(50, shade)).toBe(1);
    });
  });

  describe("with distance inside the reach", () => {
    it("brightens steadily outward", () => {
      const samples = [0, 0.5, 1, 1.5, 2].map((d) => contactOcclusion(d, shade));
      for (let i = 1; i < samples.length; i++) {
        expect(samples[i]).toBeGreaterThan(samples[i - 1]!);
      }
    });
  });

  describe("with a negative distance", () => {
    it("clamps to the contact", () => {
      expect(contactOcclusion(-1, shade)).toBeCloseTo(0.6);
    });
  });
});
