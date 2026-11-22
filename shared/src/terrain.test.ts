import { describe, expect, it } from "vitest";
import { TerrainSampler, decodeHeights, encodeHeights } from "./terrain.ts";

const encode = (decimetres: number[]): string => encodeHeights(decimetres.map((d) => d / 10));

describe("decodeHeights", () => {
  it("reads little-endian decimetres", () => {
    expect(decodeHeights(btoa("\xfb\xff\x7b\x00"))).toEqual(Float32Array.of(-0.5, 12.3));
  });

  it("round-trips encoded heights", () => {
    expect([...decodeHeights(encodeHeights([-0.5, 12.34, 3276.7]))]).toEqual(
      [-0.5, 12.3, 3276.7].map(Math.fround),
    );
  });

  it("clamps heights beyond Int16", () => {
    expect([...decodeHeights(encodeHeights([5000, -5000]))]).toEqual(
      [3276.7, -3276.8].map(Math.fround),
    );
  });

  it("decodes an empty grid", () => {
    expect(decodeHeights("")).toHaveLength(0);
  });
});

describe("TerrainSampler", () => {
  const sampler = TerrainSampler.fromCity({
    cellSize: 10,
    cols: 2,
    rows: 2,
    minX: 0,
    minY: 0,
    waterLevel: 0,
    heights: encode([0, 100, 200, 300]),
  });

  it("interpolates bilinearly", () => {
    expect(sampler.heightAt(5, 5)).toBeCloseTo(15);
    expect(sampler.heightAt(10, 0)).toBeCloseTo(10);
    expect(sampler.heightAt(2.5, 7.5)).toBeCloseTo(17.5);
  });

  it("reports the gradient", () => {
    const point = sampler.sample(5, 5, { height: 0, gx: 0, gy: 0 });
    expect(point.gx).toBeCloseTo(1);
    expect(point.gy).toBeCloseTo(2);
  });

  it("clamps to the edge outside the grid", () => {
    expect(sampler.heightAt(-100, -100)).toBeCloseTo(0);
    expect(sampler.heightAt(100, 100)).toBeCloseTo(30);
    expect(sampler.sample(100, 5, { height: 0, gx: 0, gy: 0 }).gx).toBe(0);
  });

  it("rejects a grid of the wrong size", () => {
    expect(() =>
      TerrainSampler.fromCity({
        cellSize: 10,
        cols: 3,
        rows: 2,
        minX: 0,
        minY: 0,
        waterLevel: 0,
        heights: encode([0, 1]),
      }),
    ).toThrow(/expected 3×2/);
  });

  describe("when flat", () => {
    it("returns the level everywhere", () => {
      expect(TerrainSampler.flat(4).heightAt(123, -45)).toBe(4);
    });
  });
});
