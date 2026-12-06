import { Color } from "three";
import { describe, expect, it } from "vitest";
import { SCATTER_KINDS, type ScatterKind } from "./scatter.ts";
import { FOLIAGE_KINDS, plantVariation } from "./vegetation.ts";

const LEAF = new Color("#4CBB4A");
const SPOTS = Array.from({ length: 400 }, (_, i): [number, number] => [i * 13.7, (i % 17) * 9.3]);

function hueOf(color: Color): number {
  return color.getHSL({ h: 0, s: 0, l: 0 }).h;
}

function hueShift(kind: ScatterKind, x: number, y: number): number {
  const tint = plantVariation(kind, x, y).tint!;
  const shifted = LEAF.clone().multiply(tint);
  const delta = hueOf(shifted) - hueOf(LEAF);
  return Math.abs(delta) > 0.5 ? delta - Math.sign(delta) : delta;
}

describe("plantVariation", () => {
  describe("with a round tree", () => {
    it("scales between 0.85 and 1.2", () => {
      const sizes = SPOTS.map(([x, y]) => plantVariation("tree_round", x, y).size);
      expect(Math.min(...sizes)).toBeGreaterThanOrEqual(0.85);
      expect(Math.max(...sizes)).toBeLessThanOrEqual(1.2);
      expect(Math.max(...sizes) - Math.min(...sizes)).toBeGreaterThan(0.25);
    });

    it("shifts the leaf hue by at most 6 percent either way", () => {
      const shifts = SPOTS.map(([x, y]) => hueShift("tree_round", x, y));
      expect(Math.max(...shifts)).toBeLessThanOrEqual(0.0605);
      expect(Math.min(...shifts)).toBeGreaterThanOrEqual(-0.0605);
      expect(Math.max(...shifts)).toBeGreaterThan(0.04);
      expect(Math.min(...shifts)).toBeLessThan(-0.04);
    });

    it("keeps the leaf as bright as untinted", () => {
      for (const [x, y] of SPOTS.slice(0, 50)) {
        const shifted = LEAF.clone().multiply(plantVariation("tree_round", x, y).tint!);
        expect(shifted.getHSL({ h: 0, s: 0, l: 0 }).l).toBeCloseTo(
          LEAF.getHSL({ h: 0, s: 0, l: 0 }).l,
          1,
        );
      }
    });

    it("gives the same result for the same spot", () => {
      const a = plantVariation("tree_round", 12.3, -45.6);
      const b = plantVariation("tree_round", 12.3, -45.6);
      expect(a.size).toBe(b.size);
      expect(a.tint!.equals(b.tint!)).toBe(true);
    });
  });

  describe("with a blossom or autumn tree", () => {
    it.each(["tree_small", "tree_autumn"] as const)("%s only varies in brightness", (kind) => {
      for (const [x, y] of SPOTS) {
        const { tint } = plantVariation(kind, x, y);
        expect(tint!.r).toBeCloseTo(tint!.g, 6);
        expect(tint!.g).toBeCloseTo(tint!.b, 6);
        expect(Math.abs(tint!.r - 1)).toBeLessThanOrEqual(0.0601);
      }
    });
  });

  describe("with a hedge", () => {
    it("keeps its length", () => {
      for (const [x, y] of SPOTS) expect(plantVariation("hedge", x, y).size).toBe(1);
    });

    it("still takes a tint", () => {
      expect(plantVariation("hedge", 5, 5).tint).toBeDefined();
    });
  });

  describe("with street furniture", () => {
    it.each(SCATTER_KINDS.filter((kind) => !FOLIAGE_KINDS.has(kind)))(
      "leaves %s untinted and unscaled",
      (kind) => {
        expect(plantVariation(kind, 31, 7)).toEqual({ size: 1, tint: undefined });
      },
    );
  });
});
