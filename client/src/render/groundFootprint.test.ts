import { describe, expect, it } from "vitest";
import { disc, occupySameGround, rail } from "./groundFootprint.ts";

describe("ground footprint", () => {
  describe("of a rail against a pole", () => {
    const piece = rail([0, 0], 0);

    it("blocks a pole 0.8 m along the rail axis", () => {
      expect(occupySameGround(piece, disc([0.8, 0], 0.3))).toBe(true);
    });

    it("blocks a pole at the rail's end post", () => {
      expect(occupySameGround(piece, disc([0.96, 0], 0.3))).toBe(true);
    });

    it("allows a pole 1.5 m behind the rail", () => {
      expect(occupySameGround(piece, disc([0, 1.5], 0.35))).toBe(false);
    });

    it("allows a pole beyond the rail's end", () => {
      expect(occupySameGround(piece, disc([1.6, 0], 0.3))).toBe(false);
    });

    it("blocks a pole beside the rail's middle", () => {
      expect(occupySameGround(piece, disc([0, 0.4], 0.3))).toBe(true);
    });
  });

  describe("of a rail against a rail", () => {
    it("blocks two rails that overlap along the axis", () => {
      expect(occupySameGround(rail([0, 0], 0), rail([1.5, 0], 0))).toBe(true);
    });

    it("allows rails one pitch apart", () => {
      expect(occupySameGround(rail([0, 0], 0), rail([2.05, 0], 0))).toBe(false);
    });

    it("blocks two rails that cross", () => {
      expect(occupySameGround(rail([0, 0], 0), rail([0, 0], Math.PI / 2))).toBe(true);
    });

    it("allows parallel rails one metre apart", () => {
      expect(occupySameGround(rail([0, 0], 0), rail([0, 1], 0))).toBe(false);
    });
  });

  describe("of two discs", () => {
    it("blocks discs closer than their radii", () => {
      expect(occupySameGround(disc([0, 0], 0.5), disc([0.8, 0], 0.5))).toBe(true);
    });

    it("allows discs farther than their radii", () => {
      expect(occupySameGround(disc([0, 0], 0.5), disc([1.1, 0], 0.5))).toBe(false);
    });
  });
});
