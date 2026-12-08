import { describe, expect, it } from "vitest";
import type { Vec2 } from "@taxiworld/shared";
import { MIN_BAY_METRES } from "../facadeAtlas.ts";
import { CUT, terraceSlices, wallSamples, type StepRule, type TerraceSlice } from "./terrace.ts";

const RULE: StepRule = { maxPlinth: 1.2, floor: (ground) => ground + 0.15 };

function rect(x: number, y: number, width: number, depth: number): Vec2[] {
  return [
    [x, y],
    [x + width, y],
    [x + width, y + depth],
    [x, y + depth],
  ];
}

function area(ring: readonly Vec2[]): number {
  return ring.reduce((sum, [x, y], i) => {
    const [nx, ny] = ring[(i + 1) % ring.length]!;
    return sum + (x * ny - nx * y) / 2;
  }, 0);
}

function plinth(slice: TerraceSlice, heightAt: (x: number, y: number) => number): number {
  const heights = slice.ring.flatMap((a, i) =>
    slice.edges[i] === 0
      ? wallSamples(a, slice.ring[(i + 1) % slice.ring.length]!).map(([x, y]) => heightAt(x, y))
      : [],
  );
  return RULE.floor(Math.max(...heights)) - Math.min(...heights);
}

function width(slice: TerraceSlice): number {
  const xs = slice.ring.map(([x]) => x);
  return Math.max(...xs) - Math.min(...xs);
}

describe("terraceSlices", () => {
  const street = (ring: readonly Vec2[]) => ring.map((_, i) => i === 0);

  it("keeps a flat frontage whole", () => {
    const ring = rect(0, 0, 40, 12);
    expect(terraceSlices(ring, street(ring), () => 0, RULE)).toHaveLength(1);
  });

  it("keeps a gentle frontage whole", () => {
    const ring = rect(0, 0, 40, 12);
    expect(terraceSlices(ring, street(ring), (x) => x * 0.025, RULE)).toHaveLength(1);
  });

  describe("with a steep frontage", () => {
    const ring = rect(0, 0, 40, 12);
    const heightAt = (x: number) => x * 0.1;
    const slices = terraceSlices(ring, street(ring), heightAt, RULE);

    it("steps it in sections", () => {
      expect(slices.length).toBeGreaterThan(1);
      expect(slices.reduce((sum, slice) => sum + area(slice.ring), 0)).toBeCloseTo(480);
    });

    it("bounds the plinth in each section", () => {
      for (const slice of slices)
        expect(plinth(slice, heightAt)).toBeLessThanOrEqual(RULE.maxPlinth + 1e-9);
    });

    it("cuts on bay edges", () => {
      const cuts = slices.flatMap((slice) =>
        slice.ring.filter((_, i) => slice.edges[i] === CUT).map(([x]) => x),
      );
      expect(cuts.length).toBeGreaterThan(0);
      for (const x of cuts) expect(x / 4 - Math.round(x / 4)).toBeCloseTo(0);
    });
  });

  describe("with a very steep frontage", () => {
    it("keeps sections two bays wide", () => {
      const ring = rect(0, 0, 40, 12);
      const slices = terraceSlices(ring, street(ring), (x) => x * 0.5, RULE);
      expect(slices.length).toBeGreaterThan(1);
      for (const slice of slices) expect(width(slice)).toBeGreaterThanOrEqual(2 * MIN_BAY_METRES);
    });
  });

  describe("with a street on a short nub", () => {
    it("leaves the nub in one section", () => {
      const ring = rect(0, 0, 4, 12);
      expect(terraceSlices(ring, street(ring), (x) => x, RULE)).toHaveLength(1);
    });
  });

  describe("with a cut through a corner", () => {
    it("covers the footprint once", () => {
      const ring: Vec2[] = [
        [-0.16, 5.77],
        [3.53, 0.63],
        [11.93, 5.84],
        [13.73, 2.94],
        [20.06, 6.73],
        [14.87, 15.16],
      ];
      const slices = terraceSlices(
        ring,
        ring.map(() => true),
        (_x, y) => y * 0.1,
        RULE,
      );
      expect(slices.length).toBeGreaterThan(1);
      expect(slices.reduce((sum, slice) => sum + area(slice.ring), 0)).toBeCloseTo(area(ring));
    });
  });

  describe("with a concave footprint", () => {
    const ring: Vec2[] = [
      [0, 0],
      [40, 0],
      [40, 30],
      [32, 30],
      [32, 10],
      [8, 10],
      [8, 30],
      [0, 30],
    ];
    const slices = terraceSlices(ring, street(ring), (x) => x * 0.1, RULE);

    it("cuts each wing into its own piece", () => {
      expect(slices.every((slice) => area(slice.ring) > 0)).toBe(true);
      expect(slices.every((slice) => slice.edges.filter((edge) => edge < 0).length <= 2)).toBe(
        true,
      );
    });

    it("covers it once", () => {
      expect(slices.reduce((sum, slice) => sum + area(slice.ring), 0)).toBeCloseTo(720);
    });
  });
});
