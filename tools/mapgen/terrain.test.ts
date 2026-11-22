import { TerrainSampler, decodeHeights, type Vec2 } from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import { blur, buildTerrain, buildingBase, sampleGrid, waterClasses } from "./terrain.ts";
import { square } from "./testing/factories.ts";

const bounds = { minX: -100, minY: -100, maxX: 100, maxY: 100 };
const ring = (cx: number, cy: number, half: number): Vec2[] => square(cx, cy, half).slice(0, 4);

describe("sampleGrid", () => {
  const grid = sampleGrid({ minX: 0, minY: 0, maxX: 20, maxY: 10 }, 8, ([x, y]) => x + 100 * y);

  it("covers the bounds with grid nodes", () => {
    expect([grid.cols, grid.rows]).toEqual([4, 3]);
  });

  it("samples nodes row-major from the minimum", () => {
    expect(grid.values[1]).toBe(8);
    expect(grid.values[grid.cols]).toBe(800);
  });
});

describe("blur", () => {
  const grid = sampleGrid(bounds, 8, ([x]) => (x < 0 ? 0 : 10));
  const land = new Int32Array(grid.values.length).fill(-1);

  it("keeps a flat field flat", () => {
    const flat = sampleGrid(bounds, 8, () => 7);
    expect([...blur(flat, 1, land).values].every((v) => Math.abs(v - 7) < 1e-5)).toBe(true);
  });

  it("softens a step", () => {
    const blurred = blur(grid, 1, land).values;
    const step = grid.values.findIndex((v) => v === 10);
    expect(blurred[step]).toBeGreaterThan(0);
    expect(blurred[step]).toBeLessThan(10);
  });

  describe("with water classes", () => {
    it("never mixes water into land", () => {
      const classes = grid.values.map((v) => (v === 0 ? 0 : -1));
      const blurred = blur(grid, 1, Int32Array.from(classes)).values;
      expect([...blurred]).toEqual([...grid.values]);
    });
  });
});

describe("buildTerrain", () => {
  const slope = ([x]: Vec2) => 20 + x / 10;

  it("exaggerates around the lowest sample", () => {
    const { terrain, rawMin, rawMax } = buildTerrain(bounds, slope, [], 3);
    const sampler = TerrainSampler.fromCity(terrain);
    expect(rawMin).toBeGreaterThanOrEqual(10);
    expect(rawMax).toBeLessThanOrEqual(30);
    expect(Math.min(...decodeHeights(terrain.heights))).toBe(0);
    expect(sampler.heightAt(50, 0) - sampler.heightAt(-50, 0)).toBeCloseTo(30, 0);
  });

  it("encodes the grid geometry", () => {
    const { terrain } = buildTerrain(bounds, slope, [], 3);
    expect(terrain).toMatchObject({ cellSize: 8, cols: 26, rows: 26, minX: -100, minY: -100 });
  });

  describe("with water", () => {
    const river = ring(0, -60, 30);
    const pond = ring(60, 60, 12);
    const { terrain } = buildTerrain(bounds, slope, [river, pond], 3);
    const sampler = TerrainSampler.fromCity(terrain);

    it("flattens each body to its lowest point", () => {
      expect(sampler.heightAt(-24, -60)).toBeCloseTo(sampler.heightAt(24, -60), 1);
      expect(sampler.heightAt(56, 60)).toBeCloseTo(sampler.heightAt(64, 60), 1);
      expect(sampler.heightAt(56, 60)).toBeGreaterThan(sampler.heightAt(0, -60));
    });

    it("sets the level of the largest body", () => {
      expect(terrain.waterLevel).toBeCloseTo(sampler.heightAt(0, -60), 1);
    });

    it("keeps the bank out of the water blur", () => {
      const dry = TerrainSampler.fromCity(buildTerrain(bounds, slope, [], 3).terrain);
      expect(sampler.heightAt(4, -28)).toBeCloseTo(dry.heightAt(4, -28), 1);
    });
  });
});

describe("waterClasses", () => {
  it("tags nodes inside each polygon", () => {
    const grid = sampleGrid(bounds, 8, () => 0);
    const classes = waterClasses(grid, [ring(0, 0, 10), ring(50, 50, 10)]);
    const at = (x: number, y: number) => classes[((y + 100) / 8) * grid.cols + (x + 100) / 8];
    expect([at(4, 4), at(52, 52), at(-20, -20)]).toEqual([0, 1, -1]);
  });
});

describe("buildingBase", () => {
  it("takes the lowest ground under the footprint", () => {
    const { terrain } = buildTerrain(bounds, ([x]) => 20 + x / 10, [], 1);
    const sampler = TerrainSampler.fromCity(terrain);
    expect(buildingBase(ring(0, 0, 20), sampler, 8)).toBeCloseTo(sampler.heightAt(-20, 0), 1);
  });
});
