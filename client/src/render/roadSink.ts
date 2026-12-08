import { DataTexture, LinearFilter, RedFormat, type BufferGeometry, type Texture } from "three";
import type { Ground } from "@taxiworld/shared";
import { surfaceWeights } from "./groundDetail.ts";

export const ROAD_SINK = 0.15;
export const DECK_SINK = ROAD_SINK - 0.02;
const TERRAIN_CUT = 0.3;
const MIN_CELL = 0.5;
const MAX_TEXELS = 2048;
const SUBSAMPLES = 4;
const PAD_CELLS = 2;
const FULL = SUBSAMPLES * SUBSAMPLES;
const ASPHALT = surfaceWeights("asphalt")[0];
const CLIMB = [0.25, 0.75] as const;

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

export function rasteriseRoadMask(roads: BufferGeometry | undefined): RoadMask | undefined {
  const triangles = asphaltTriangles(roads);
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
  const origin: [number, number] = [minX - PAD_CELLS * cell, minY - PAD_CELLS * cell];
  const cols = Math.ceil((maxX - minX) / cell) + 2 * PAD_CELLS;
  const rows = Math.ceil((maxY - minY) / cell) + 2 * PAD_CELLS;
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
  const data = new Uint8Array(cols * rows);
  for (let i = 0; i < data.length; i++) {
    data[i] = Math.round((255 * Math.min(FULL, hits[i]!)) / FULL);
  }
  return { data, cols, rows, origin, cell };
}

function asphaltTriangles(roads: BufferGeometry | undefined): number[] {
  if (!roads) return [];
  const position = roads.getAttribute("position");
  const surface = roads.getAttribute("surface");
  const index = roads.getIndex();
  const count = index ? index.count : position.count;
  const out: number[] = [];
  for (let k = 0; k < count; k += 3) {
    const corners = [0, 1, 2].map((c) => (index ? index.getX(k + c) : k + c));
    if (!corners.every((v) => Math.round(surface.getX(v) * 255) === ASPHALT)) continue;
    for (const v of corners) out.push(position.getX(v), -position.getZ(v));
  }
  return out;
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
    const t = Math.min(1, Math.max(0, (this.coverage(x, y) - CLIMB[0]) / (CLIMB[1] - CLIMB[0])));
    return ROAD_SINK * t * t * (3 - 2 * t);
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
    private readonly sink: RoadSink,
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
