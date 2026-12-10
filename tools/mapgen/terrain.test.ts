import { TerrainSampler, decodeHeights, type Terrain, type Vec2 } from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import {
  BANK_FREEBOARD,
  MAX_SLOPE,
  RIVER_DROP,
  blur,
  buildTerrain,
  buildingBase,
  flattenWater,
  limitSlope,
  raiseBanks,
  sampleGrid,
  waterClasses,
  type Grid,
} from "./terrain.ts";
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

const wide = { minX: -400, minY: -400, maxX: 400, maxY: 400 };
const along = (terrain: Terrain, y: number, from: number, to: number) => {
  const sampler = TerrainSampler.fromCity(terrain);
  const heights: number[] = [];
  for (let x = from; x <= to; x += 16) heights.push(sampler.heightAt(x, y));
  return heights;
};
const steps = (heights: number[]) => heights.slice(1).map((h, i) => h - heights[i]!);

describe("buildTerrain", () => {
  const slope = ([x]: Vec2) => 20 + x / 40;

  it("exaggerates around the lowest sample", () => {
    const { terrain, rawMin, rawMax } = buildTerrain(wide, slope, [], 3, []);
    const sampler = TerrainSampler.fromCity(terrain);
    expect(rawMin).toBeGreaterThanOrEqual(10);
    expect(rawMax).toBeLessThanOrEqual(30);
    expect(sampler.heightAt(50, 0) - sampler.heightAt(-50, 0)).toBeCloseTo(7.5, 0);
  });

  it("encodes the grid geometry", () => {
    const { terrain } = buildTerrain(bounds, slope, [], 3, []);
    expect(terrain).toMatchObject({ cellSize: 8, cols: 26, rows: 26, minX: -100, minY: -100 });
  });

  it("smooths a noisy slope", () => {
    const noisy = ([x, y]: Vec2) => 20 + x / 40 + 1.5 * Math.sin(x * 1.7 + y * 2.3);
    const heights = along(buildTerrain(wide, noisy, [], 3, []).terrain, 0, -200, 200);
    const bends = steps(steps(heights)).map(Math.abs);
    expect(Math.max(...bends)).toBeLessThan(0.3);
  });

  it("rounds the foot of a cut hill", () => {
    const kinked = ([x]: Vec2) => 20 + Math.max(0, x) / 10;
    const heights = along(buildTerrain(wide, kinked, [], 3, []).terrain, 0, -200, 200);
    expect(Math.max(...steps(steps(heights)).map(Math.abs))).toBeLessThan(0.5);
  });

  describe("with a hill steeper than the limit", () => {
    const steep = ([x]: Vec2) => 20 + x / 10;
    const houses = [-150, -90, -30, 30, 90, 150].map((x) => ring(x, 14, 10));
    const { terrain, bases } = buildTerrain(wide, steep, [], 3, houses);
    const grades = steps(along(terrain, 0, -200, 200)).map((rise) => rise / 16);

    it("climbs at one even grade", () => {
      for (const grade of grades) expect(Math.abs(grade - MAX_SLOPE)).toBeLessThan(0.01);
    });

    it("leaves no flat beside buildings", () => {
      expect(Math.min(...grades)).toBeGreaterThan(MAX_SLOPE * 0.9);
    });

    it("bases each building at its low corner", () => {
      const sampler = TerrainSampler.fromCity(terrain);
      expect(bases[0]).toBeCloseTo(sampler.heightAt(-160, 4), 1);
    });
  });

  describe("with water", () => {
    const river: Vec2[] = [
      [-100, -90],
      [100, -90],
      [100, -30],
      [-100, -30],
    ];
    const pond = ring(60, 60, 12);
    const { terrain } = buildTerrain(bounds, slope, [river, pond], 3, []);
    const sampler = TerrainSampler.fromCity(terrain);

    it("flattens each body level", () => {
      expect(sampler.heightAt(-24, -60)).toBeCloseTo(sampler.heightAt(24, -60), 1);
      expect(sampler.heightAt(56, 60)).toBeCloseTo(sampler.heightAt(64, 60), 1);
      expect(sampler.heightAt(56, 60)).toBeGreaterThan(sampler.heightAt(0, -60));
    });

    it("sets the level of the largest body", () => {
      expect(terrain.waterLevel).toBeCloseTo(sampler.heightAt(0, -60), 1);
    });

    it("keeps the bank out of the water blur", () => {
      const dry = TerrainSampler.fromCity(buildTerrain(bounds, slope, [], 3, []).terrain);
      expect(Math.abs(sampler.heightAt(4, -28) - dry.heightAt(4, -28))).toBeLessThan(0.2);
    });

    it("keeps every river bank above the water", () => {
      const heights = decodeHeights(terrain.heights);
      const grid = { ...terrain, values: heights };
      const classes = waterClasses(grid, [river], bounds);
      const banks = [...heights].filter(
        (_, i) =>
          classes[i]! < 0 &&
          [-1, 1, -terrain.cols, terrain.cols].some((step) => classes[i + step] === 0),
      );
      expect(banks.length).toBeGreaterThan(0);
      for (const bank of banks) {
        expect(bank).toBeGreaterThanOrEqual(terrain.waterLevel + BANK_FREEBOARD - 0.1);
      }
    });

    it("keeps the river without the pond", () => {
      const alone = buildTerrain(bounds, slope, [river], 3, []).terrain;
      const heights = decodeHeights(alone.heights);
      const nearRiver = (i: number) => alone.minY + Math.floor(i / alone.cols) * 8 < -48;
      expect(alone.waterLevel).toBe(terrain.waterLevel);
      expect([...decodeHeights(terrain.heights)].filter((_, i) => nearRiver(i))).toEqual(
        [...heights].filter((_, i) => nearRiver(i)),
      );
    });

    it("sets a small pool level with its rim", () => {
      const rim = [44, 76].flatMap((x) => [44, 60, 76].map((y) => sampler.heightAt(x, y)));
      const level = sampler.heightAt(60, 60);
      expect(sampler.heightAt(52, 52)).toBe(level);
      expect(level).toBeCloseTo(Math.min(...rim), 1);
    });

    it("grades the land down to a small pool", () => {
      const level = sampler.heightAt(60, 60);
      const rim = [44, 76].flatMap((x) => [44, 60, 76].map((y) => sampler.heightAt(x, y)));
      for (const height of rim) {
        expect(height - level).toBeLessThanOrEqual(MAX_SLOPE * 8 * Math.SQRT2 + 0.1);
        expect(height).toBeGreaterThanOrEqual(level);
      }
    });

    describe("with a pool on a steep hill", () => {
      const steep = ([x]: Vec2) => 20 + x / 10;
      const hill = TerrainSampler.fromCity(buildTerrain(bounds, steep, [pond], 3, []).terrain);

      it("keeps the pool level with its rim", () => {
        const level = hill.heightAt(60, 60);
        const rim = [44, 76].flatMap((x) => [44, 60, 76].map((y) => hill.heightAt(x, y)));
        expect(level).toBeCloseTo(Math.min(...rim), 1);
        expect(hill.heightAt(76, 60) - level).toBeLessThanOrEqual(MAX_SLOPE * 8 + 0.1);
      });
    });
  });
});

describe("flattenWater", () => {
  const box = { minX: 0, minY: 0, maxX: 32, maxY: 32 };
  const fromCentre = ([x, y]: Vec2) => Math.abs(x - 16) + Math.abs(y - 16);

  it("sinks a deep body below its banks", () => {
    const grid = sampleGrid(box, 8, fromCentre);
    const classes = Int32Array.from(grid.values, (v) => (v <= 8 ? 0 : -1));
    expect(flattenWater(grid, classes, [false])).toEqual([16 - RIVER_DROP]);
  });

  describe("with a small body", () => {
    it("levels it at its lowest rim node", () => {
      const grid = sampleGrid(box, 8, fromCentre);
      const classes = Int32Array.from(grid.values, (v) => (v <= 8 ? 0 : -1));
      expect(flattenWater(grid, classes, [true])).toEqual([16]);
      expect(grid.values[12]).toBe(16);
    });

    it("counts diagonal nodes as rim", () => {
      const grid = sampleGrid(box, 8, (point) => 40 - fromCentre(point));
      const classes = Int32Array.from(grid.values, (v) => (v === 40 ? 0 : -1));
      expect(flattenWater(grid, classes, [true])).toEqual([24]);
    });
  });

  it("sinks a deep body on a hilltop", () => {
    const grid = sampleGrid(box, 8, (point) => 40 - fromCentre(point));
    const classes = Int32Array.from(grid.values, (v) => (v === 40 ? 0 : -1));
    expect(flattenWater(grid, classes, [false])).toEqual([32 - RIVER_DROP]);
    expect(grid.values[12]).toBe(32 - RIVER_DROP);
  });
});

describe("with a river between two banks", () => {
  const box = { minX: 0, minY: 0, maxX: 64, maxY: 64 };
  const dip = new Set(["32,0", "32,8", "32,16"]);
  const river = () => {
    const grid = sampleGrid(box, 8, ([x, y]) => {
      if (y >= 24 && y <= 40) return 0;
      return dip.has(`${x},${y}`) ? 5 : 20;
    });
    const classes = Int32Array.from(grid.values, (_, i) => {
      const row = Math.floor(i / grid.cols);
      return row >= 3 && row <= 5 ? 0 : -1;
    });
    return { grid, classes };
  };
  const at = (grid: Grid, x: number, y: number) => grid.values[(y / 8) * grid.cols + x / 8]!;

  describe("flattenWater", () => {
    it("ignores a single low bank node", () => {
      const { grid, classes } = river();
      expect(flattenWater(grid, classes, [false])).toEqual([20 - RIVER_DROP]);
    });
  });

  describe("raiseBanks", () => {
    const settled = (shallow: boolean) => {
      const { grid, classes } = river();
      const levels = flattenWater(grid, classes, [shallow]);
      raiseBanks(grid, classes, levels, [shallow], MAX_SLOPE);
      return { grid, level: levels[0]! };
    };

    it("lifts a low bank above the water", () => {
      const { grid, level } = settled(false);
      expect(at(grid, 32, 16)).toBeCloseTo(level + BANK_FREEBOARD, 5);
    });

    it("ramps the land behind it at the slope limit", () => {
      const { grid, level } = settled(false);
      expect(at(grid, 32, 8)).toBeCloseTo(level + BANK_FREEBOARD - MAX_SLOPE * 8, 5);
      expect(at(grid, 32, 0)).toBeCloseTo(level + BANK_FREEBOARD - MAX_SLOPE * 16, 5);
    });

    it("leaves higher banks alone", () => {
      const { grid } = settled(false);
      expect([at(grid, 24, 16), at(grid, 40, 48)]).toEqual([20, 20]);
    });

    describe("with a small body", () => {
      it("leaves its banks alone", () => {
        const { grid } = settled(true);
        expect(at(grid, 32, 16)).toBe(5);
      });
    });
  });
});

describe("waterClasses", () => {
  it("tags nodes inside each polygon", () => {
    const grid = sampleGrid(bounds, 8, () => 0);
    const classes = waterClasses(grid, [ring(0, 0, 10), ring(50, 50, 10)], bounds);
    const at = (x: number, y: number) => classes[((y + 100) / 8) * grid.cols + (x + 100) / 8];
    expect([at(4, 4), at(52, 52), at(-20, -20)]).toEqual([0, 1, -1]);
  });

  describe("with water clipped at the bounds", () => {
    it("tags the nodes past the edge", () => {
      const edge = { minX: 0, minY: 0, maxX: 21, maxY: 21 };
      const grid = sampleGrid(edge, 8, () => 0);
      const basin: Vec2[] = [
        [10, 0],
        [21, 0],
        [21, 21],
        [10, 21],
      ];
      const classes = waterClasses(grid, [basin], edge);
      const at = (x: number, y: number) => classes[(y / 8) * grid.cols + x / 8];
      expect([at(24, 0), at(24, 24), at(16, 8), at(8, 8)]).toEqual([0, 0, 0, -1]);
    });
  });
});

describe("buildingBase", () => {
  it("takes the lowest ground under the footprint", () => {
    const grid = sampleGrid(bounds, 8, ([x]) => 20 + x / 10);
    expect(buildingBase(ring(0, 0, 20), grid)).toBeCloseTo(18, 1);
  });
});

const land = (grid: Grid) => new Int32Array(grid.values.length).fill(-1);
const node = (grid: Grid, x: number, y: number) =>
  ((y - grid.minY) / grid.cellSize) * grid.cols + (x - grid.minX) / grid.cellSize;
const steepest = (grid: Grid, classes: Int32Array) => {
  let worst = 0;
  for (let row = 0; row < grid.rows; row++) {
    for (let col = 0; col + 1 < grid.cols; col++) {
      const i = row * grid.cols + col;
      if (classes[i]! >= 0 || classes[i + 1]! >= 0) continue;
      worst = Math.max(worst, Math.abs(grid.values[i]! - grid.values[i + 1]!) / grid.cellSize);
    }
  }
  return worst;
};

describe("limitSlope", () => {
  it("cuts a single-node spike to the limit", () => {
    const grid = sampleGrid(bounds, 8, ([x, y]) => (x === 4 && y === 4 ? 30 : 10));
    limitSlope(grid, land(grid), 0.2, []);
    expect(grid.values[node(grid, 4, 4)]).toBeCloseTo(10 + 0.2 * 8, 3);
    expect(grid.values[node(grid, 12, 4)]).toBe(10);
  });

  it("leaves a gentle slope untouched", () => {
    const grid = sampleGrid(bounds, 8, ([x, y]) => x * 0.1 + y * 0.05);
    const before = [...grid.values];
    limitSlope(grid, land(grid), 0.2, []);
    expect([...grid.values]).toEqual(before);
  });

  it("turns a cliff into a ramp at the limit", () => {
    const grid = sampleGrid(bounds, 8, ([x]) => (x < 0 ? 0 : 10));
    limitSlope(grid, land(grid), 0.2, []);
    expect(steepest(grid, land(grid))).toBeCloseTo(0.2, 3);
    expect(grid.values[node(grid, -4, 4)]).toBe(0);
    expect(grid.values[node(grid, 4, 4)]).toBeCloseTo(1.6, 3);
    expect(grid.values[node(grid, 92, 4)]).toBe(10);
  });

  describe("with water", () => {
    it("neither moves water nor drags land to it", () => {
      const grid = sampleGrid(bounds, 8, ([x]) => (x < 0 ? 0 : 20));
      const classes = Int32Array.from(grid.values, (v) => (v === 0 ? 0 : -1));
      const before = [...grid.values];
      limitSlope(grid, classes, 0.2, [false]);
      expect([...grid.values]).toEqual(before);
    });
  });

  describe("with a small pool", () => {
    it("grades land down to the pool", () => {
      const grid = sampleGrid(bounds, 8, ([x, y]) => (x === 4 && y === 4 ? 0 : 10));
      const classes = Int32Array.from(grid.values, (v) => (v === 0 ? 0 : -1));
      limitSlope(grid, classes, 0.2, [true]);
      expect(grid.values[node(grid, 4, 4)]).toBe(0);
      expect(grid.values[node(grid, 12, 4)]).toBeCloseTo(1.6, 3);
      expect(grid.values[node(grid, 12, 12)]).toBeCloseTo(1.6 * Math.SQRT2, 3);
    });
  });
});
