import { Color } from "three";
import { describe, expect, it } from "vitest";
import { plantVariation } from "./vegetation.ts";

const LEAF = new Color("#4CBB4A");
const SPOTS = Array.from({ length: 400 }, (_, i): [number, number] => [i * 13.7, (i % 17) * 9.3]);
const lightness = (color: Color) => color.getHSL({ h: 0, s: 0, l: 0 }).l;
const hue = (color: Color) => color.getHSL({ h: 0, s: 0, l: 0 }).h;

describe("plantVariation", () => {
  describe("with a lamp post", () => {
    it("is neither tinted nor scaled", () => {
      for (const [x, y] of SPOTS) {
        expect(plantVariation("lamp_post", x, y)).toEqual({ size: 1, tint: undefined });
      }
    });
  });

  describe("with a round tree", () => {
    it("differs from tree to tree", () => {
      const sizes = new Set(SPOTS.map(([x, y]) => plantVariation("tree_round", x, y).size));
      expect(sizes.size).toBeGreaterThan(100);
    });

    it("repeats for the same spot", () => {
      const a = plantVariation("tree_round", 12.3, -45.6);
      const b = plantVariation("tree_round", 12.3, -45.6);
      expect(a.size).toBe(b.size);
      expect(a.tint!.equals(b.tint!)).toBe(true);
    });

    it("turns the leaf towards yellow on some trees and towards blue on others", () => {
      const shifts = SPOTS.map(
        ([x, y]) =>
          hue(LEAF.clone().multiply(plantVariation("tree_round", x, y).tint!)) - hue(LEAF),
      );
      expect(Math.max(...shifts)).toBeGreaterThan(0.02);
      expect(Math.min(...shifts)).toBeLessThan(-0.02);
    });

    it("keeps the leaf as bright as untinted", () => {
      for (const [x, y] of SPOTS.slice(0, 50)) {
        const shifted = LEAF.clone().multiply(plantVariation("tree_round", x, y).tint!);
        expect(lightness(shifted)).toBeCloseTo(lightness(LEAF), 1);
      }
    });
  });

  describe("with a blossom or autumn tree", () => {
    it.each(["tree_small", "tree_autumn"] as const)("%s only varies in brightness", (kind) => {
      const levels = new Set<number>();
      for (const [x, y] of SPOTS) {
        const { tint } = plantVariation(kind, x, y);
        expect(tint!.r).toBeCloseTo(tint!.g, 6);
        expect(tint!.g).toBeCloseTo(tint!.b, 6);
        levels.add(Math.round(tint!.r * 1000));
      }
      expect(levels.size).toBeGreaterThan(50);
    });
  });

  describe("with a hedge", () => {
    it("keeps its length so runs stay joined", () => {
      for (const [x, y] of SPOTS) expect(plantVariation("hedge", x, y).size).toBe(1);
    });

    it("still takes a tint", () => {
      expect(plantVariation("hedge", 5, 5).tint).toBeDefined();
    });
  });
});
