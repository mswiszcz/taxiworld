import {
  TerrainSampler,
  encodeHeights,
  pointInPolygon,
  type Terrain,
  type Vec2,
} from "@taxiworld/shared";
import { round1, signedArea, type Rect } from "./geometry.ts";

export const CELL_SIZE = 8;
const BLUR_SIGMA_CELLS = 1;

export interface Grid {
  cols: number;
  rows: number;
  minX: number;
  minY: number;
  cellSize: number;
  values: Float32Array;
}

export interface TerrainBuild {
  terrain: Terrain;
  sampler: TerrainSampler;
  rawMin: number;
  rawMax: number;
}

export function sampleGrid(
  bounds: Rect,
  cellSize: number,
  heightAt: (point: Vec2) => number,
): Grid {
  const cols = Math.ceil((bounds.maxX - bounds.minX) / cellSize) + 1;
  const rows = Math.ceil((bounds.maxY - bounds.minY) / cellSize) + 1;
  const values = new Float32Array(cols * rows);
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      values[row * cols + col] = heightAt([
        bounds.minX + col * cellSize,
        bounds.minY + row * cellSize,
      ]);
    }
  }
  return { cols, rows, minX: bounds.minX, minY: bounds.minY, cellSize, values };
}

export function blur(grid: Grid, sigmaCells: number, classes: Int32Array): Grid {
  const radius = Math.ceil(sigmaCells * 3);
  const weights = Array.from({ length: radius * 2 + 1 }, (_, i) =>
    Math.exp(-((i - radius) ** 2) / (2 * sigmaCells * sigmaCells)),
  );
  const { cols, rows } = grid;
  const pass = (source: Float32Array, horizontal: boolean): Float32Array => {
    const out = new Float32Array(source.length);
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const own = classes[row * cols + col];
        let sum = 0;
        let total = 0;
        for (let k = -radius; k <= radius; k++) {
          const c = horizontal ? Math.min(cols - 1, Math.max(0, col + k)) : col;
          const r = horizontal ? row : Math.min(rows - 1, Math.max(0, row + k));
          if (classes[r * cols + c] !== own) continue;
          sum += source[r * cols + c]! * weights[k + radius]!;
          total += weights[k + radius]!;
        }
        out[row * cols + col] = sum / total;
      }
    }
    return out;
  };
  return { ...grid, values: pass(pass(grid.values, true), false) };
}

export function waterClasses(grid: Grid, water: Vec2[][]): Int32Array {
  const { cols, rows, minX, minY, cellSize } = grid;
  const classes = new Int32Array(cols * rows).fill(-1);
  water.forEach((polygon, index) => {
    const xs = polygon.map((p) => p[0]);
    const ys = polygon.map((p) => p[1]);
    const colFrom = Math.max(0, Math.ceil((Math.min(...xs) - minX) / cellSize));
    const colTo = Math.min(cols - 1, Math.floor((Math.max(...xs) - minX) / cellSize));
    const rowFrom = Math.max(0, Math.ceil((Math.min(...ys) - minY) / cellSize));
    const rowTo = Math.min(rows - 1, Math.floor((Math.max(...ys) - minY) / cellSize));
    for (let row = rowFrom; row <= rowTo; row++) {
      for (let col = colFrom; col <= colTo; col++) {
        if (pointInPolygon(minX + col * cellSize, minY + row * cellSize, polygon)) {
          classes[row * cols + col] = index;
        }
      }
    }
  });
  return classes;
}

export function flattenWater(grid: Grid, classes: Int32Array, bodies: number): number[] {
  const levels = new Array<number>(bodies).fill(Infinity);
  classes.forEach((body, i) => {
    if (body >= 0) levels[body] = Math.min(levels[body]!, grid.values[i]!);
  });
  classes.forEach((body, i) => {
    if (body >= 0) grid.values[i] = levels[body]!;
  });
  return levels;
}

export function buildTerrain(
  bounds: Rect,
  elevation: (point: Vec2) => number,
  water: Vec2[][],
  verticalScale: number,
): TerrainBuild {
  const raw = sampleGrid(bounds, CELL_SIZE, elevation);
  const classes = waterClasses(raw, water);
  const grid = blur(raw, BLUR_SIGMA_CELLS, classes);
  let rawMin = Infinity;
  let rawMax = -Infinity;
  for (const value of grid.values) {
    rawMin = Math.min(rawMin, value);
    rawMax = Math.max(rawMax, value);
  }
  for (let i = 0; i < grid.values.length; i++) {
    grid.values[i] = (grid.values[i]! - rawMin) * verticalScale;
  }
  const levels = flattenWater(grid, classes, water.length);
  const areas = water.map((polygon) => Math.abs(signedArea(polygon)));
  const largest = areas.indexOf(Math.max(...areas));
  const terrain: Terrain = {
    cellSize: grid.cellSize,
    cols: grid.cols,
    rows: grid.rows,
    minX: grid.minX,
    minY: grid.minY,
    waterLevel: round1(Number.isFinite(levels[largest]) ? levels[largest]! : 0),
    heights: encodeHeights(grid.values),
  };
  return { terrain, sampler: TerrainSampler.fromCity(terrain), rawMin, rawMax };
}

export function buildingBase(footprint: Vec2[], sampler: TerrainSampler, cellSize: number): number {
  const xs = footprint.map((p) => p[0]);
  const ys = footprint.map((p) => p[1]);
  let base = Math.min(...footprint.map(([x, y]) => sampler.heightAt(x, y)));
  for (
    let x = Math.ceil(Math.min(...xs) / cellSize) * cellSize;
    x <= Math.max(...xs);
    x += cellSize
  ) {
    for (
      let y = Math.ceil(Math.min(...ys) / cellSize) * cellSize;
      y <= Math.max(...ys);
      y += cellSize
    ) {
      if (pointInPolygon(x, y, footprint)) base = Math.min(base, sampler.heightAt(x, y));
    }
  }
  return round1(base);
}
