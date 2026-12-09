import {
  BufferAttribute,
  BufferGeometry,
  DataTexture,
  LinearFilter,
  RedFormat,
  type Color,
  type Texture,
} from "three";
import type { Ground, Vec2 } from "@taxiworld/shared";
import { SpatialGrid } from "./cityMath.ts";
import { surfaceWeights } from "./groundDetail.ts";

export const ROAD_SINK = 0.15;
export const DECK_SINK = ROAD_SINK - 0.02;
const TERRAIN_CUT = 0.3;
const MIN_CELL = 0.5;
const MAX_TEXELS = 2048;
const SUBSAMPLES = 4;
const PAD_CELLS = 4;
const FULL = SUBSAMPLES * SUBSAMPLES;
const ASPHALT_INDEX = surfaceWeights("asphalt").indexOf(255);
const SLAB_INDEX = surfaceWeights("slab").indexOf(255);
const CLIMB = [0.25, 0.75] as const;
const SKIRT_REACH = 1.5;
const SKIRT_ROWS = [-0.15, 0.375, 0.5625, 0.75, 0.9375, 1.125, 1.9];
const KERB_PROBES = [0.35, 0.7];
const KERB_SPACING = 0.2;
const WIDEN = 2;
const INDEX_CELL = 4;
const SIMPLIFY = 0.08;
const MAX_SPAN = 4;
const MAX_MITER = 1.25;
const ISO = 127.5;
const ON_ASPHALT = 0.75;

export interface RoadMask {
  data: Uint8Array;
  cols: number;
  rows: number;
  origin: [number, number];
  cell: number;
}

export interface RoadMaskTexture {
  texture: Texture;
  origin: number[];
  size: number[];
  threshold: number;
}

export function rasteriseRoadMask(
  roads: BufferGeometry | undefined,
  extraTriangles?: readonly number[],
): RoadMask | undefined {
  const triangles = surfaceTriangles(roads, ASPHALT_INDEX);
  if (extraTriangles?.length) {
    for (let i = 0; i < extraTriangles.length; i++) triangles.push(extraTriangles[i]!);
  }
  if (triangles.length === 0) return undefined;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < triangles.length; i += 2) {
    minX = Math.min(minX, triangles[i]!);
    maxX = Math.max(maxX, triangles[i]!);
    minY = Math.min(minY, triangles[i + 1]!);
    maxY = Math.max(maxY, triangles[i + 1]!);
  }
  const cell = Math.max(
    MIN_CELL,
    Math.max(maxX - minX, maxY - minY) / (MAX_TEXELS - 2 * PAD_CELLS),
  );
  const pad = PAD_CELLS + Math.ceil(SKIRT_ROWS.at(-1)! / cell);
  const mask: RoadMask = {
    data: new Uint8Array(0),
    cols: Math.ceil((maxX - minX) / cell) + 2 * pad,
    rows: Math.ceil((maxY - minY) / cell) + 2 * pad,
    origin: [minX - pad * cell, minY - pad * cell],
    cell,
  };
  const hits = rasterise(triangles, mask);
  mask.data = new Uint8Array(hits.length);
  for (let i = 0; i < hits.length; i++) {
    mask.data[i] = Math.round((255 * Math.min(FULL, hits[i]!)) / FULL);
  }
  return mask;
}

function rasterise(triangles: readonly number[], grid: Omit<RoadMask, "data">): Uint8Array {
  const { cols, rows, origin, cell } = grid;
  const hits = new Uint8Array(cols * rows);
  const sub = cell / SUBSAMPLES;
  for (let t = 0; t < triangles.length; t += 6) {
    const ax = triangles[t]! - origin[0];
    const ay = triangles[t + 1]! - origin[1];
    const bx = triangles[t + 2]! - origin[0];
    const by = triangles[t + 3]! - origin[1];
    const cx = triangles[t + 4]! - origin[0];
    const cy = triangles[t + 5]! - origin[1];
    const j0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) / sub - 0.5));
    const j1 = Math.min(rows * SUBSAMPLES - 1, Math.floor(Math.max(ay, by, cy) / sub - 0.5));
    for (let j = j0; j <= j1; j++) {
      const y = (j + 0.5) * sub;
      let lo = Infinity;
      let hi = -Infinity;
      for (const [px, py, qx, qy] of [
        [ax, ay, bx, by],
        [bx, by, cx, cy],
        [cx, cy, ax, ay],
      ] as const) {
        if (py === qy || (y < py && y < qy) || (y >= py && y >= qy)) continue;
        const x = px + ((y - py) / (qy - py)) * (qx - px);
        lo = Math.min(lo, x);
        hi = Math.max(hi, x);
      }
      if (!(hi > lo)) continue;
      const i0 = Math.max(0, Math.ceil(lo / sub - 0.5));
      const i1 = Math.min(cols * SUBSAMPLES - 1, Math.ceil(hi / sub - 0.5) - 1);
      const row = Math.floor(j / SUBSAMPLES) * cols;
      for (let i = i0; i <= i1; i++) {
        const index = row + Math.floor(i / SUBSAMPLES);
        if (hits[index]! < 255) hits[index]!++;
      }
    }
  }
  return hits;
}

export function asphaltTrianglesNearGround(
  geometry: BufferGeometry | undefined,
  heightAt: (x: number, y: number) => number,
  maxClearance = 0.5,
): number[] {
  if (!geometry) return [];
  const position = geometry.getAttribute("position");
  const surface = geometry.getAttribute("surface");
  if (!position || !surface) return [];
  const index = geometry.getIndex();
  const count = index ? index.count : position.count;
  const read = [surface.getX, surface.getY, surface.getZ, surface.getW][ASPHALT_INDEX]!.bind(
    surface,
  );
  const out: number[] = [];
  for (let k = 0; k < count; k += 3) {
    const corners = [0, 1, 2].map((c) => (index ? index.getX(k + c) : k + c));
    if (!corners.every((v) => Math.round(read(v) * 255) === 255)) continue;
    let minClear = Infinity;
    const coords: number[] = [];
    for (const v of corners) {
      const x = position.getX(v);
      const y = -position.getZ(v);
      const h = position.getY(v);
      const clear = h - heightAt(x, y);
      if (clear < minClear) minClear = clear;
      coords.push(x, y);
    }
    if (minClear <= maxClearance) out.push(...coords);
  }
  return out;
}

function surfaceTriangles(roads: BufferGeometry | undefined, channel: number): number[] {
  if (!roads) return [];
  const position = roads.getAttribute("position");
  const surface = roads.getAttribute("surface");
  const index = roads.getIndex();
  const count = index ? index.count : position.count;
  const read = [surface.getX, surface.getY, surface.getZ, surface.getW][channel]!.bind(surface);
  const out: number[] = [];
  for (let k = 0; k < count; k += 3) {
    const corners = [0, 1, 2].map((c) => (index ? index.getX(k + c) : k + c));
    if (!corners.every((v) => Math.round(read(v) * 255) === 255)) continue;
    for (const v of corners) out.push(position.getX(v), -position.getZ(v));
  }
  return out;
}

function sinkAt(coverage: number): number {
  const t = Math.min(1, Math.max(0, (coverage - CLIMB[0]) / (CLIMB[1] - CLIMB[0])));
  return ROAD_SINK * t * t * (3 - 2 * t);
}

const skirtCoverage = (reach: number): number => Math.min(1, Math.max(0, 1 - reach / SKIRT_REACH));

export interface SkirtOptions {
  heightAt: (x: number, y: number) => number;
  color: Color;
  blocked: (x: number, y: number) => boolean;
}

function onAsphalt(mask: RoadMask, x: number, y: number): boolean {
  const col = Math.floor((x - mask.origin[0]) / mask.cell);
  const row = Math.floor((y - mask.origin[1]) / mask.cell);
  if (col < 0 || col >= mask.cols || row < 0 || row >= mask.rows) return false;
  return mask.data[row * mask.cols + col]! > ISO;
}

export function skirtRoads(
  roads: BufferGeometry,
  mask: RoadMask,
  { heightAt, color, blocked }: SkirtOptions,
): BufferGeometry | undefined {
  const kerbed = triangleIndex(surfaceTriangles(roads, SLAB_INDEX));
  const blockedOrAsphalt = (x: number, y: number): boolean =>
    blocked(x, y) || onAsphalt(mask, x, y);
  const canPlace = (a: Vec2, b: Vec2): boolean => {
    const [nx, ny] = outward(a, b);
    const steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / KERB_SPACING);
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      for (const reach of [0.45, 1.0, 1.8]) {
        const x = a[0] + (b[0] - a[0]) * t + nx * reach;
        const y = a[1] + (b[1] - a[1]) * t + ny * reach;
        if (blockedOrAsphalt(x, y)) return false;
      }
    }
    return true;
  };
  const open = (a: Vec2, b: Vec2): boolean => {
    if (!canPlace(a, b)) return false;
    const [nx, ny] = outward(a, b);
    const steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / KERB_SPACING);
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      for (const reach of KERB_PROBES) {
        const x = a[0] + (b[0] - a[0]) * t + nx * reach;
        const y = a[1] + (b[1] - a[1]) * t + ny * reach;
        if (!kerbed(x, y) && !blocked(x, y)) return true;
      }
    }
    return false;
  };
  const runs = asphaltOutlines(mask).flatMap((outline) =>
    openRuns(outline, open, canPlace).map(simplify),
  );
  if (runs.length === 0) return undefined;
  const positions: number[] = [];
  const colors: number[] = [];
  const surfaces: number[] = [];
  const indices: number[] = [];
  const weights = surfaceWeights("slab");
  const stride = SKIRT_ROWS.length;
  for (const run of runs) {
    const base = positions.length / 3;
    run.forEach((point, i) => {
      const [nx, ny] = miter(run, i);
      for (const reach of SKIRT_ROWS) {
        const x = point[0] + nx * reach;
        const y = point[1] + ny * reach;
        const sink = reach > 0 && onAsphalt(mask, x, y) ? ROAD_SINK : sinkAt(skirtCoverage(reach));
        positions.push(x, heightAt(x, y) - sink, -y);
        colors.push(color.r, color.g, color.b);
        surfaces.push(...weights);
      }
    });
    for (let i = 0; i < run.length - 1; i++) {
      for (let k = 0; k < stride - 1; k++) {
        const a = base + i * stride + k;
        const c = a + stride;
        indices.push(a, a + 1, c, a + 1, c + 1, c);
      }
    }
    for (let i = 1; i < run.length; i++) paintSkirt(mask, run[i - 1]!, run[i]!);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute("color", new BufferAttribute(new Float32Array(colors), 3));
  geometry.setAttribute("surface", new BufferAttribute(new Uint8Array(surfaces), 4, true));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function triangleIndex(triangles: readonly number[]): (x: number, y: number) => boolean {
  const grid = new SpatialGrid<number>(INDEX_CELL);
  for (let t = 0; t < triangles.length; t += 6) {
    const xs = [triangles[t]!, triangles[t + 2]!, triangles[t + 4]!];
    const ys = [triangles[t + 1]!, triangles[t + 3]!, triangles[t + 5]!];
    grid.insertBox(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), t);
  }
  return (x, y) => {
    let inside = false;
    grid.forEachNear(x, y, 0, (t) => {
      if (inside) return;
      const d1 = edgeSide(x, y, triangles, t, t + 2);
      const d2 = edgeSide(x, y, triangles, t + 2, t + 4);
      const d3 = edgeSide(x, y, triangles, t + 4, t);
      inside = (d1 >= 0 && d2 >= 0 && d3 >= 0) || (d1 <= 0 && d2 <= 0 && d3 <= 0);
    });
    return inside;
  };
}

function edgeSide(x: number, y: number, v: readonly number[], a: number, b: number): number {
  return (v[b]! - v[a]!) * (y - v[a + 1]!) - (v[b + 1]! - v[a + 1]!) * (x - v[a]!);
}

function outward(a: Vec2, b: Vec2): Vec2 {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [(b[1] - a[1]) / len, -(b[0] - a[0]) / len];
}

function miter(run: readonly Vec2[], i: number): Vec2 {
  const before = i > 0 ? outward(run[i - 1]!, run[i]!) : undefined;
  const after = i < run.length - 1 ? outward(run[i]!, run[i + 1]!) : undefined;
  const one = before ?? after!;
  const other = after ?? before!;
  const sx = one[0] + other[0];
  const sy = one[1] + other[1];
  const len = Math.hypot(sx, sy);
  if (len < 1e-6) return one;
  const scale = Math.min(MAX_MITER, 1 / Math.max(1e-6, (sx / len) * one[0] + (sy / len) * one[1]));
  return [(sx / len) * scale, (sy / len) * scale];
}

function paintSkirt(mask: RoadMask, a: Vec2, b: Vec2): void {
  const [nx, ny] = outward(a, b);
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return;
  const xs = [a[0], b[0], a[0] + nx * SKIRT_REACH, b[0] + nx * SKIRT_REACH];
  const ys = [a[1], b[1], a[1] + ny * SKIRT_REACH, b[1] + ny * SKIRT_REACH];
  const toCol = (x: number) => (x - mask.origin[0]) / mask.cell - 0.5;
  const toRow = (y: number) => (y - mask.origin[1]) / mask.cell - 0.5;
  const c0 = Math.max(0, Math.floor(toCol(Math.min(...xs))));
  const c1 = Math.min(mask.cols - 1, Math.ceil(toCol(Math.max(...xs))));
  const r0 = Math.max(0, Math.floor(toRow(Math.min(...ys))));
  const r1 = Math.min(mask.rows - 1, Math.ceil(toRow(Math.max(...ys))));
  for (let row = r0; row <= r1; row++) {
    for (let col = c0; col <= c1; col++) {
      const x = mask.origin[0] + (col + 0.5) * mask.cell - a[0];
      const y = mask.origin[1] + (row + 0.5) * mask.cell - a[1];
      const along = (x * dx + y * dy) / len;
      const reach = x * nx + y * ny;
      if (along < 0 || along > len || reach < 0 || reach > SKIRT_REACH) continue;
      const index = row * mask.cols + col;
      mask.data[index] = Math.max(mask.data[index]!, Math.round(255 * skirtCoverage(reach)));
    }
  }
}

function asphaltOutlines(mask: RoadMask): Vec2[][] {
  const { data, cols, rows, origin, cell } = mask;
  const inside = (col: number, row: number) => data[row * cols + col]! > ISO;
  const crossing = (edge: number): Vec2 => {
    const vertical = edge % 2 === 1;
    const at = edge >> 1;
    const col = at % cols;
    const row = Math.floor(at / cols);
    const from = data[at]!;
    const to = vertical ? data[at + cols]! : data[at + 1]!;
    const t = (ISO - from) / (to - from);
    return [
      origin[0] + (col + 0.5 + (vertical ? 0 : t)) * cell,
      origin[1] + (row + 0.5 + (vertical ? t : 0)) * cell,
    ];
  };
  const next = new Map<number, number>();
  for (let row = 0; row < rows - 1; row++) {
    for (let col = 0; col < cols - 1; col++) {
      const corners = [
        inside(col, row),
        inside(col + 1, row),
        inside(col + 1, row + 1),
        inside(col, row + 1),
      ];
      const at = row * cols + col;
      const edges = [2 * at, 2 * (at + 1) + 1, 2 * (at + cols), 2 * at + 1];
      const cut = edges.filter((_, k) => corners[k] !== corners[(k + 1) % 4]);
      if (cut.length === 0) continue;
      const centre =
        (data[at]! + data[at + 1]! + data[at + cols]! + data[at + cols + 1]!) / 4 > ISO;
      const pairs: [number, number, number][] =
        cut.length === 2
          ? [[cut[0]!, cut[1]!, corners.indexOf(true)]]
          : [0, 1, 2, 3]
              .filter((k) => corners[k] !== centre)
              .map((k) => [edges[(k + 3) % 4]!, edges[k]!, k]);
      for (const [one, other, k] of pairs) {
        const p = crossing(one);
        const q = crossing(other);
        const cx = origin[0] + (col + 0.5 + (k === 1 || k === 2 ? 1 : 0)) * cell;
        const cy = origin[1] + (row + 0.5 + (k >= 2 ? 1 : 0)) * cell;
        const left = (q[0] - p[0]) * (cy - p[1]) - (q[1] - p[1]) * (cx - p[0]) > 0;
        if (left === corners[k]) next.set(one, other);
        else next.set(other, one);
      }
    }
  }
  const outlines: Vec2[][] = [];
  for (const start of next.keys()) {
    if (!next.has(start)) continue;
    const outline: Vec2[] = [];
    let edge: number | undefined = start;
    for (let guard = 0; edge !== undefined && guard <= next.size; guard++) {
      outline.push(crossing(edge));
      const following: number | undefined = next.get(edge);
      next.delete(edge);
      edge = following;
    }
    if (outline.length >= 2) outlines.push(outline);
  }
  return outlines;
}

function simplify(outline: readonly Vec2[]): Vec2[] {
  const kept: Vec2[] = [outline[0]!];
  let anchor = 0;
  for (let i = 2; i < outline.length; i++) {
    const a = outline[anchor]!;
    const b = outline[i]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const straight =
      len <= MAX_SPAN &&
      outline
        .slice(anchor + 1, i)
        .every(
          (p) =>
            Math.abs((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) <=
            SIMPLIFY * Math.max(len, 1e-6),
        );
    if (!straight) {
      anchor = i - 1;
      kept.push(outline[anchor]!);
    }
  }
  kept.push(outline.at(-1)!);
  return kept;
}

function openRuns(
  outline: readonly Vec2[],
  open: (a: Vec2, b: Vec2) => boolean,
  allowed?: (a: Vec2, b: Vec2) => boolean,
): Vec2[][] {
  const flags = outline.slice(1).map((point, i) => open(outline[i]!, point));
  const ok = allowed
    ? outline.slice(1).map((point, i) => allowed(outline[i]!, point))
    : flags.map(() => true);
  const widened = flags.map(
    (_, i) => ok[i]! && flags.slice(Math.max(0, i - WIDEN), i + WIDEN + 1).some(Boolean),
  );
  const runs: Vec2[][] = [];
  let run: Vec2[] = [];
  widened.forEach((flag, i) => {
    if (flag) {
      if (run.length === 0) run.push(outline[i]!);
      run.push(outline[i + 1]!);
    } else if (run.length > 0) {
      runs.push(run);
      run = [];
    }
  });
  if (run.length > 0) runs.push(run);
  const closed =
    outline.length > 2 &&
    outline[0]![0] === outline.at(-1)![0] &&
    outline[0]![1] === outline.at(-1)![1];
  if (closed && runs.length > 1 && widened[0] && widened.at(-1)) {
    runs[0] = [...runs.pop()!, ...runs[0]!.slice(1)];
  }
  return runs;
}

export class RoadSink {
  constructor(readonly mask?: RoadMask) {}

  coverage(x: number, y: number): number {
    const mask = this.mask;
    if (!mask) return 0;
    const fx = (x - mask.origin[0]) / mask.cell - 0.5;
    const fy = (y - mask.origin[1]) / mask.cell - 0.5;
    const col = Math.floor(fx);
    const row = Math.floor(fy);
    if (col < 0 || row < 0 || col >= mask.cols - 1 || row >= mask.rows - 1) return 0;
    const tx = fx - col;
    const ty = fy - row;
    const at = row * mask.cols + col;
    const { data } = mask;
    const bottom = data[at]! + (data[at + 1]! - data[at]!) * tx;
    const top = data[at + mask.cols]! + (data[at + mask.cols + 1]! - data[at + mask.cols]!) * tx;
    return (bottom + (top - bottom) * ty) / 255;
  }

  depth(x: number, y: number): number {
    return sinkAt(this.coverage(x, y));
  }

  onAsphalt(x: number, y: number): boolean {
    return this.coverage(x, y) >= ON_ASPHALT;
  }

  texture(): RoadMaskTexture | undefined {
    const mask = this.mask;
    if (!mask) return undefined;
    const texture = new DataTexture(mask.data, mask.cols, mask.rows, RedFormat);
    texture.magFilter = LinearFilter;
    texture.minFilter = LinearFilter;
    texture.needsUpdate = true;
    return {
      texture,
      origin: mask.origin,
      size: [mask.cols * mask.cell, mask.rows * mask.cell],
      threshold: Math.max(0.05, 0.5 - TERRAIN_CUT / mask.cell),
    };
  }
}

type GroundSource = {
  groundAt(x: number, y: number, fromZ?: number, out?: Ground): Ground;
};

export class DrawnGround {
  private readonly scratch: Ground = { height: 0, gx: 0, gy: 0, onDeck: false };

  constructor(
    private readonly world: GroundSource,
    readonly sink: RoadSink,
  ) {}

  drop(x: number, y: number, fromZ = Infinity): number {
    return this.world.groundAt(x, y, fromZ, this.scratch).onDeck
      ? DECK_SINK
      : this.sink.depth(x, y);
  }

  height(x: number, y: number, fromZ = Infinity): number {
    return this.at(x, y, fromZ, this.scratch).height;
  }

  at(x: number, y: number, fromZ: number, out: Ground): Ground {
    const { height, gx, gy, onDeck } = this.world.groundAt(x, y, fromZ, out);
    out.height = height - (onDeck ? DECK_SINK : this.sink.depth(x, y));
    out.gx = gx;
    out.gy = gy;
    out.onDeck = onDeck;
    return out;
  }
}
