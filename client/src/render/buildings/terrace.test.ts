import { describe, expect, it } from "vitest";
import type { Vec2 } from "@taxiworld/shared";
import { MIN_BAY_METRES } from "../facadeAtlas.ts";
import { CUT, terraceSlices, wallSamples, type StepRule, type TerraceSlice } from "./terrace.ts";

const RULE: StepRule = { maxDrop: 1.05, minStep: 0.5 };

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

function frontHeights(slice: TerraceSlice, heightAt: (x: number, y: number) => number): number[] {
  return slice.ring.flatMap((a, i) =>
    slice.edges[i] === 0
      ? wallSamples(a, slice.ring[(i + 1) % slice.ring.length]!).map(([x, y]) => heightAt(x, y))
      : [],
  );
}

function drop(slice: TerraceSlice, heightAt: (x: number, y: number) => number): number {
  const heights = frontHeights(slice, heightAt);
  return Math.max(...heights) - Math.min(...heights);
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

    it("bounds the drop in each section", () => {
      for (const slice of slices) expect(drop(slice, heightAt)).toBeLessThanOrEqual(RULE.maxDrop);
    });

    it("cuts on bay edges", () => {
      const cuts = slices.flatMap((slice) =>
        slice.ring.filter((_, i) => slice.edges[i] === CUT).map(([x]) => x),
      );
      expect(cuts.length).toBeGreaterThan(0);
      for (const x of cuts) expect(x / 4 - Math.round(x / 4)).toBeCloseTo(0);
    });
  });

  describe("with a short ramp", () => {
    const ring = rect(0, 0, 50, 12);
    const heightAt = (x: number) => Math.min(1.3, Math.max(0, (x - 30) * 0.2));
    const slices = terraceSlices(ring, street(ring), heightAt, RULE);

    it("steps at least a rise", () => {
      const tops = slices
        .map((slice) => Math.max(...frontHeights(slice, heightAt)))
        .sort((p, q) => p - q);
      expect(tops.length).toBeGreaterThan(1);
      for (let k = 1; k < tops.length; k++)
        expect(tops[k]! - tops[k - 1]!).toBeGreaterThanOrEqual(RULE.minStep - 1e-9);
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
        [0, 0],
        [17.06, -23.91],
        [22.18, -20.29],
        [27.1, -16.82],
        [25.5, -14.42],
        [30.07, -11.41],
        [31.47, -13.61],
        [35.27, -11.11],
        [39.97, -18.31],
        [50.9, -10.73],
        [43.13, 0.25],
        [32.62, 15.1],
        [13.91, -1.11],
        [11.49, 3.74],
        [7.77, 2.95],
      ];
      const slices = terraceSlices(
        ring,
        ring.map(() => true),
        (x, y) => y * 0.05 - x * 0.078,
        RULE,
      );
      expect(slices.length).toBeGreaterThan(1);
      expect(slices.reduce((sum, slice) => sum + area(slice.ring), 0)).toBeCloseTo(area(ring));
    });
  });

  describe("with a notch beside a cut", () => {
    const ring: Vec2[] = [
      [0, 0],
      [40.18, -3.77],
      [41.4, 9.23],
      [17.23, 11.5],
      [17.09, 10.23],
      [10.69, 10.83],
      [10.81, 12.1],
      [1.22, 13],
    ];
    const fronts = [true, false, false, true, false, true, false, false];
    const slices = terraceSlices(ring, fronts, (x, y) => (x + y * 0.3) * 0.0832, RULE);

    it("leaves no stub wall", () => {
      expect(slices.length).toBeGreaterThan(1);
      for (const { ring: piece } of slices)
        piece.forEach((a, i) => {
          const b = piece[(i + 1) % piece.length]!;
          expect(Math.hypot(b[0] - a[0], b[1] - a[1])).toBeGreaterThan(0.1);
        });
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
