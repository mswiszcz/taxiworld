import type { BufferGeometry } from "three";
import { BufferAttribute } from "three";
import type { CityData, Vec2 } from "@taxiworld/shared";

export const SHORE_CELL = 2;
export const SHORE_REACH = 8;

const PAD = Math.ceil(SHORE_REACH / SHORE_CELL) + 1;
const GUTTER = 1;
const FAR = 1e20;

type Bounds = CityData["bounds"];

export interface ShoreRect {
  minX: number;
  minY: number;
  cols: number;
  rows: number;
  col: number;
  row: number;
}

export interface ShoreAtlas {
  data: Uint8Array;
  cols: number;
  rows: number;
}

export interface ShoreField extends ShoreAtlas {
  rects: ShoreRect[];
}

function distance1d(f: Float64Array, n: number, d: Float64Array, v: Int32Array, z: Float64Array) {
  let k = 0;
  v[0] = 0;
  z[0] = -Infinity;
  z[1] = Infinity;
  for (let q = 1; q < n; q++) {
    let s = (f[q]! + q * q - (f[v[k]!]! + v[k]! * v[k]!)) / (2 * q - 2 * v[k]!);
    while (s <= z[k]!) {
      k--;
      s = (f[q]! + q * q - (f[v[k]!]! + v[k]! * v[k]!)) / (2 * q - 2 * v[k]!);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = Infinity;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1]! < q) k++;
    d[q] = (q - v[k]!) * (q - v[k]!) + f[v[k]!]!;
  }
}

export function squaredDistanceToLand(water: Uint8Array, cols: number, rows: number): Float64Array {
  const grid = new Float64Array(cols * rows);
  for (let i = 0; i < grid.length; i++) grid[i] = water[i] ? FAR : 0;
  const n = Math.max(cols, rows);
  const f = new Float64Array(n);
  const d = new Float64Array(n);
  const v = new Int32Array(n);
  const z = new Float64Array(n + 1);
  for (let x = 0; x < cols; x++) {
    for (let y = 0; y < rows; y++) f[y] = grid[y * cols + x]!;
    distance1d(f, rows, d, v, z);
    for (let y = 0; y < rows; y++) grid[y * cols + x] = d[y]!;
  }
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) f[x] = grid[y * cols + x]!;
    distance1d(f, cols, d, v, z);
    for (let x = 0; x < cols; x++) grid[y * cols + x] = d[x]!;
  }
  return grid;
}

function rasterise(ring: readonly Vec2[], rect: ShoreRect): Uint8Array {
  const mask = new Uint8Array(rect.cols * rect.rows);
  const crossings: number[] = [];
  for (let row = 0; row < rect.rows; row++) {
    const y = rect.minY + (row + 0.5) * SHORE_CELL;
    crossings.length = 0;
    for (let i = 0; i < ring.length; i++) {
      const [ax, ay] = ring[i]!;
      const [bx, by] = ring[(i + 1) % ring.length]!;
      if (ay <= y === by <= y) continue;
      crossings.push(ax + ((y - ay) / (by - ay)) * (bx - ax));
    }
    crossings.sort((a, b) => a - b);
    for (let i = 0; i + 1 < crossings.length; i += 2) {
      const from = Math.max(0, Math.ceil((crossings[i]! - rect.minX) / SHORE_CELL - 0.5));
      const to = Math.min(
        rect.cols - 1,
        Math.floor((crossings[i + 1]! - rect.minX) / SHORE_CELL - 0.5),
      );
      mask.fill(1, row * rect.cols + from, row * rect.cols + to + 1);
    }
  }
  return mask;
}

function continuePastBounds(mask: Uint8Array, rect: ShoreRect, bounds: Bounds): void {
  const span = (min: number, max: number, origin: number, count: number): [number, number] => [
    Math.max(0, Math.ceil((min - origin) / SHORE_CELL - 0.5)),
    Math.min(count - 1, Math.floor((max - origin) / SHORE_CELL - 0.5)),
  ];
  const [firstCol, lastCol] = span(bounds.minX, bounds.maxX, rect.minX, rect.cols);
  const [firstRow, lastRow] = span(bounds.minY, bounds.maxY, rect.minY, rect.rows);
  if (firstCol > lastCol || firstRow > lastRow) return;
  for (let row = 0; row < rect.rows; row++) {
    const source = Math.min(lastRow, Math.max(firstRow, row));
    for (let col = 0; col < rect.cols; col++) {
      const from = Math.min(lastCol, Math.max(firstCol, col));
      if (from !== col || source !== row)
        mask[row * rect.cols + col] = mask[source * rect.cols + from]!;
    }
  }
}

function bodyRect(ring: readonly Vec2[]): ShoreRect {
  const xs = ring.map(([x]) => x);
  const ys = ring.map(([, y]) => y);
  const minX = Math.floor(Math.min(...xs) / SHORE_CELL - PAD) * SHORE_CELL;
  const minY = Math.floor(Math.min(...ys) / SHORE_CELL - PAD) * SHORE_CELL;
  const cols = Math.ceil(Math.max(...xs) / SHORE_CELL + PAD) - minX / SHORE_CELL;
  const rows = Math.ceil(Math.max(...ys) / SHORE_CELL + PAD) - minY / SHORE_CELL;
  return { minX, minY, cols, rows, col: 0, row: 0 };
}

function shelfPack(rects: ShoreRect[]): { cols: number; rows: number } {
  const area = rects.reduce((sum, rect) => sum + (rect.cols + GUTTER) * (rect.rows + GUTTER), 0);
  const width = Math.max(...rects.map((rect) => rect.cols + GUTTER), Math.ceil(Math.sqrt(area)));
  let x = 0;
  let y = 0;
  let shelf = 0;
  for (const rect of [...rects].sort((a, b) => b.rows - a.rows)) {
    if (x + rect.cols + GUTTER > width) {
      y += shelf;
      x = 0;
      shelf = 0;
    }
    rect.col = x;
    rect.row = y;
    x += rect.cols + GUTTER;
    shelf = Math.max(shelf, rect.rows + GUTTER);
  }
  return { cols: width, rows: y + shelf };
}

export function shoreField(rings: readonly (readonly Vec2[])[], bounds?: Bounds): ShoreField {
  if (rings.length === 0) return { data: new Uint8Array([255]), cols: 1, rows: 1, rects: [] };
  const rects = rings.map(bodyRect);
  const atlas = shelfPack(rects);
  const data = new Uint8Array(atlas.cols * atlas.rows);
  rings.forEach((ring, index) => {
    const rect = rects[index]!;
    const mask = rasterise(ring, rect);
    if (bounds) continuePastBounds(mask, rect, bounds);
    const squared = squaredDistanceToLand(mask, rect.cols, rect.rows);
    for (let row = 0; row < rect.rows; row++) {
      for (let col = 0; col < rect.cols; col++) {
        const metres = Math.sqrt(squared[row * rect.cols + col]!) * SHORE_CELL - SHORE_CELL / 2;
        const value = Math.min(1, Math.max(0, metres / SHORE_REACH));
        data[(rect.row + row) * atlas.cols + rect.col + col] = Math.round(value * 255);
      }
    }
  });
  return { data, ...atlas, rects };
}

function clampedOffset(rect: ShoreRect, x: number, y: number): number {
  const dx = Math.max(rect.minX - x, 0, x - (rect.minX + rect.cols * SHORE_CELL));
  const dy = Math.max(rect.minY - y, 0, y - (rect.minY + rect.rows * SHORE_CELL));
  return dx * dx + dy * dy;
}

export function setShoreUvs(geometry: BufferGeometry, field: ShoreField, body?: number): void {
  const position = geometry.getAttribute("position");
  const uvs = new Float32Array(position.count * 2);
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const y = -position.getZ(i);
    const rect =
      body !== undefined
        ? field.rects[body]
        : field.rects.reduce<ShoreRect | undefined>(
            (best, rect) =>
              !best || clampedOffset(rect, x, y) < clampedOffset(best, x, y) ? rect : best,
            undefined,
          );
    if (!rect) {
      uvs[i * 2] = 0.5;
      uvs[i * 2 + 1] = 0.5;
      continue;
    }
    const col = Math.min(rect.cols - 0.5, Math.max(0.5, (x - rect.minX) / SHORE_CELL));
    const row = Math.min(rect.rows - 0.5, Math.max(0.5, (y - rect.minY) / SHORE_CELL));
    uvs[i * 2] = (rect.col + col) / field.cols;
    uvs[i * 2 + 1] = (rect.row + row) / field.rows;
  }
  geometry.setAttribute("shore", new BufferAttribute(uvs, 2));
}
