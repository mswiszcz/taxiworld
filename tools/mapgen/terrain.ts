import {
  TerrainSampler,
  decodeHeights,
  encodeHeights,
  pointInPolygon,
  throughRiver,
  type Terrain,
  type Vec2,
} from "@taxiworld/shared";
import { round1, signedArea, type Rect } from "./geometry.ts";

export const CELL_SIZE = 8;
export const MAX_SLOPE = 0.11;
export const RIVER_DROP = 4.5;
export const BANK_FREEBOARD = 1.5;
const BLUR_SIGMA_CELLS = 4;
const SETTLE_ROUNDS = 8;
const EDGE_INSET = 0.05;
const SLOPE_EPSILON = 1e-3;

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
  bases: number[];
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

export function waterClasses(grid: Grid, water: Vec2[][], bounds: Rect): Int32Array {
  const { cols, rows, minX, minY, cellSize } = grid;
  const classes = new Int32Array(cols * rows).fill(-1);
  const inside = (value: number, from: number, to: number) =>
    Math.min(Math.max(value, from + EDGE_INSET), to - EDGE_INSET);
  water.forEach((polygon, index) => {
    const xs = polygon.map((p) => p[0]);
    const ys = polygon.map((p) => p[1]);
    const colFrom = Math.max(0, Math.floor((Math.min(...xs) - minX) / cellSize));
    const colTo = Math.min(cols - 1, Math.ceil((Math.max(...xs) - minX) / cellSize));
    const rowFrom = Math.max(0, Math.floor((Math.min(...ys) - minY) / cellSize));
    const rowTo = Math.min(rows - 1, Math.ceil((Math.max(...ys) - minY) / cellSize));
    for (let row = rowFrom; row <= rowTo; row++) {
      const y = inside(minY + row * cellSize, bounds.minY, bounds.maxY);
      for (let col = colFrom; col <= colTo; col++) {
        const x = inside(minX + col * cellSize, bounds.minX, bounds.maxX);
        if (pointInPolygon(x, y, polygon)) classes[row * cols + col] = index;
      }
    }
  });
  return classes;
}

export const SIDES = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
] as const;
const AROUND = [...SIDES, [-1, -1], [1, -1], [-1, 1], [1, 1]] as const;

function median(values: number[]): number {
  const sorted = values.toSorted((a, b) => a - b);
  const middle = sorted.length / 2;
  return sorted.length % 2 === 1
    ? sorted[Math.floor(middle)]!
    : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

function slopeNeighbours(maxSlope: number, cellSize: number) {
  const straight = maxSlope * cellSize;
  const diagonal = straight * Math.SQRT2;
  return [
    [-1, 0, straight],
    [-1, -1, diagonal],
    [0, -1, straight],
    [1, -1, diagonal],
  ] as const;
}

export function flattenWater(
  grid: Grid,
  classes: Int32Array,
  shallow: readonly boolean[],
): number[] {
  const { cols, rows, values } = grid;
  const lowest = new Array<number>(shallow.length).fill(Infinity);
  const rims = shallow.map((): number[] => []);
  classes.forEach((body, i) => {
    if (body < 0) return;
    lowest[body] = Math.min(lowest[body]!, values[i]!);
    const row = Math.floor(i / cols);
    const col = i % cols;
    for (const [dc, dr] of shallow[body] ? AROUND : SIDES) {
      const c = col + dc;
      const r = row + dr;
      if (c < 0 || c >= cols || r < 0 || r >= rows || classes[r * cols + c]! >= 0) continue;
      rims[body]!.push(values[r * cols + c]!);
    }
  });
  const levels = rims.map((rim, body) => {
    if (rim.length === 0) return lowest[body]!;
    return shallow[body] ? Math.min(...rim) : median(rim) - RIVER_DROP;
  });
  classes.forEach((body, i) => {
    if (body >= 0) values[i] = levels[body]!;
  });
  return levels;
}

export function raiseBanks(
  grid: Grid,
  classes: Int32Array,
  levels: readonly number[],
  shallow: readonly boolean[],
  maxSlope: number,
): void {
  const { cols, rows, values } = grid;
  const floor = new Float32Array(values.length).fill(-Infinity);
  classes.forEach((body, i) => {
    if (body < 0 || shallow[body]) return;
    const row = Math.floor(i / cols);
    const col = i % cols;
    for (const [dc, dr] of SIDES) {
      const c = col + dc;
      const r = row + dr;
      if (c < 0 || c >= cols || r < 0 || r >= rows) continue;
      const k = r * cols + c;
      if (classes[k]! < 0) floor[k] = Math.max(floor[k]!, levels[body]! + BANK_FREEBOARD);
    }
  });
  const behind = slopeNeighbours(maxSlope, grid.cellSize);
  const spread = (row: number, col: number, sign: number): boolean => {
    const i = row * cols + col;
    if (classes[i]! >= 0) return false;
    let target = floor[i]!;
    for (const [dc, dr, rise] of behind) {
      const c = col + dc * sign;
      const r = row + dr * sign;
      if (c < 0 || c >= cols || r < 0 || r >= rows) continue;
      target = Math.max(target, floor[r * cols + c]! - rise);
    }
    if (target <= floor[i]!) return false;
    floor[i] = target;
    return true;
  };
  for (let sweep = 0; sweep < cols + rows; sweep++) {
    let changed = false;
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) changed = spread(row, col, 1) || changed;
    }
    for (let row = rows - 1; row >= 0; row--) {
      for (let col = cols - 1; col >= 0; col--) changed = spread(row, col, -1) || changed;
    }
    if (!changed) break;
  }
  floor.forEach((least, i) => {
    if (least > values[i]!) values[i] = least;
  });
}

export function limitSlope(
  grid: Grid,
  classes: Int32Array,
  maxSlope: number,
  shallow: readonly boolean[],
): boolean {
  const { cols, rows, values } = grid;
  const behind = slopeNeighbours(maxSlope, grid.cellSize);
  const relax = (row: number, col: number, sign: number): boolean => {
    const i = row * cols + col;
    if (classes[i]! >= 0) return false;
    let limit = values[i]!;
    for (const [dc, dr, rise] of behind) {
      const c = col + dc * sign;
      const r = row + dr * sign;
      if (c < 0 || c >= cols || r < 0 || r >= rows) continue;
      const body = classes[r * cols + c]!;
      if (body >= 0 && !shallow[body]) continue;
      limit = Math.min(limit, values[r * cols + c]! + rise);
    }
    if (limit >= values[i]! - SLOPE_EPSILON) return false;
    values[i] = limit;
    return true;
  };
  let lowered = false;
  for (let sweep = 0; sweep < cols + rows; sweep++) {
    let changed = false;
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) changed = relax(row, col, 1) || changed;
    }
    for (let row = rows - 1; row >= 0; row--) {
      for (let col = cols - 1; col >= 0; col--) changed = relax(row, col, -1) || changed;
    }
    if (!changed) return lowered;
    lowered = true;
  }
  return lowered;
}

function footprintNodes(grid: Grid, footprint: Vec2[]): number[] {
  const { cols, rows, minX, minY, cellSize } = grid;
  const xs = footprint.map((p) => p[0]);
  const ys = footprint.map((p) => p[1]);
  const colFrom = Math.max(0, Math.ceil((Math.min(...xs) - minX) / cellSize));
  const colTo = Math.min(cols - 1, Math.floor((Math.max(...xs) - minX) / cellSize));
  const rowFrom = Math.max(0, Math.ceil((Math.min(...ys) - minY) / cellSize));
  const rowTo = Math.min(rows - 1, Math.floor((Math.max(...ys) - minY) / cellSize));
  const nodes: number[] = [];
  for (let row = rowFrom; row <= rowTo; row++) {
    for (let col = colFrom; col <= colTo; col++) {
      if (pointInPolygon(minX + col * cellSize, minY + row * cellSize, footprint)) {
        nodes.push(row * cols + col);
      }
    }
  }
  return nodes;
}

export function buildingBase(footprint: Vec2[], grid: Grid): number {
  const sampler = new TerrainSampler(grid, grid.values);
  const corners = footprint.map(([x, y]) => sampler.heightAt(x, y));
  const inside = footprintNodes(grid, footprint).map((i) => grid.values[i]!);
  let lowest = Infinity;
  for (const height of [...corners, ...inside]) lowest = Math.min(lowest, height);
  return round1(lowest);
}

export function buildingBases(terrain: Terrain, footprints: Vec2[][]): number[] {
  const encoded: Grid = {
    cols: terrain.cols,
    rows: terrain.rows,
    minX: terrain.minX,
    minY: terrain.minY,
    cellSize: terrain.cellSize,
    values: decodeHeights(terrain.heights),
  };
  return footprints.map((footprint) => buildingBase(footprint, encoded));
}

export function buildTerrain(
  bounds: Rect,
  elevation: (point: Vec2) => number,
  water: Vec2[][],
  verticalScale: number,
  footprints: Vec2[][],
): TerrainBuild {
  const raw = sampleGrid(bounds, CELL_SIZE, elevation);
  const classes = waterClasses(raw, water, bounds);
  const areas = water.map((polygon) => Math.abs(signedArea(polygon)));
  const river = throughRiver(
    water.map((polygon) => ({ kind: "water" as const, polygon })),
    bounds,
  );
  const shallow = water.map((polygon) => !river || polygon !== river.polygon);
  let grid = blur(raw, BLUR_SIGMA_CELLS, classes);
  let rawMin = Infinity;
  let rawMax = -Infinity;
  for (const value of grid.values) {
    rawMin = Math.min(rawMin, value);
    rawMax = Math.max(rawMax, value);
  }
  for (let i = 0; i < grid.values.length; i++) {
    grid.values[i] = (grid.values[i]! - rawMin) * verticalScale;
  }
  const settleWater = (): number[] => {
    const levels = flattenWater(grid, classes, shallow);
    raiseBanks(grid, classes, levels, shallow, MAX_SLOPE);
    return levels;
  };
  settleWater();
  limitSlope(grid, classes, MAX_SLOPE, shallow);
  grid = blur(grid, BLUR_SIGMA_CELLS, classes);
  let levels = settleWater();
  let round = 0;
  while (round++ < SETTLE_ROUNDS && limitSlope(grid, classes, MAX_SLOPE, shallow)) {
    levels = settleWater();
  }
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
  const encoded = { ...grid, values: decodeHeights(terrain.heights) };
  return {
    terrain,
    bases: footprints.map((footprint) => buildingBase(footprint, encoded)),
    rawMin,
    rawMax,
  };
}
