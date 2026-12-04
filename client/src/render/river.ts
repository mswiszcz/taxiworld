import { DataTexture, RedFormat } from "three";
import type { Area, CityData, Vec2 } from "@taxiworld/shared";
import { signedArea } from "./cityMath.ts";

type Bounds = CityData["bounds"];

export interface RiverPath {
  points: Vec2[];
  halfWidths: number[];
}

export interface EdgeInterval {
  edge: "west" | "east" | "south" | "north";
  from: number;
  to: number;
}

const EXIT_SAMPLE = 4;

function scanRow(polygon: readonly Vec2[], y: number): number[] {
  const crossings: number[] = [];
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i]!;
    const [xj, yj] = polygon[j]!;
    if (yi > y !== yj > y) crossings.push(((xj - xi) * (y - yi)) / (yj - yi) + xi);
  }
  return crossings.sort((a, b) => a - b);
}

function rasterise(
  polygon: readonly Vec2[],
  x0: number,
  y0: number,
  cols: number,
  rows: number,
  cell: number,
) {
  const inside = new Uint8Array(cols * rows);
  for (let row = 0; row < rows; row++) {
    const crossings = scanRow(polygon, y0 + (row + 0.5) * cell);
    for (let k = 0; k + 1 < crossings.length; k += 2) {
      const c0 = Math.max(0, Math.ceil((crossings[k]! - x0) / cell - 0.5));
      const c1 = Math.min(cols - 1, Math.floor((crossings[k + 1]! - x0) / cell - 0.5));
      for (let col = c0; col <= c1; col++) inside[row * cols + col] = 1;
    }
  }
  return inside;
}

export function riverTerrainMask(polygon: readonly Vec2[], bounds: Bounds, pad = false) {
  const width = bounds.maxX - bounds.minX;
  const height = bounds.maxY - bounds.minY;
  const cell = Math.max(0.75, Math.max(width, height) / 2048);
  const cols = Math.ceil(width / cell);
  const rows = Math.ceil(height / cell);
  const inside = rasterise(polygon, bounds.minX, bounds.minY, cols, rows, cell);
  const coverage = pad ? inside.slice() : inside;
  if (pad) {
    for (let row = 1; row < rows - 1; row++) {
      for (let col = 1; col < cols - 1; col++) {
        const index = row * cols + col;
        if (inside[index])
          coverage[index - 1] =
            coverage[index + 1] =
            coverage[index - cols] =
            coverage[index + cols] =
              1;
      }
    }
  }
  const texture = new DataTexture(coverage, cols, rows, RedFormat);
  texture.needsUpdate = true;
  return { texture, origin: [bounds.minX, bounds.minY], size: [cols * cell, rows * cell] };
}

function distanceField(inside: Uint8Array, cols: number, rows: number): Float32Array {
  const distance = new Float32Array(inside.length).fill(Infinity);
  let frontier: number[] = [];
  inside.forEach((value, index) => {
    if (!value) {
      distance[index] = 0;
      frontier.push(index);
    }
  });
  let step = 0;
  while (frontier.length > 0) {
    step++;
    const next: number[] = [];
    for (const index of frontier) {
      const col = index % cols;
      const row = (index - col) / cols;
      for (const [dc, dr] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const c = col + dc;
        const r = row + dr;
        if (c < 0 || r < 0 || c >= cols || r >= rows) continue;
        const neighbour = r * cols + c;
        if (distance[neighbour]! <= step) continue;
        distance[neighbour] = step;
        next.push(neighbour);
      }
    }
    frontier = next;
  }
  return distance;
}

class MinHeap {
  private readonly keys: number[] = [];
  private readonly values: number[] = [];

  get size(): number {
    return this.keys.length;
  }

  push(value: number, key: number): void {
    this.keys.push(key);
    this.values.push(value);
    let i = this.keys.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.keys[parent]! <= this.keys[i]!) break;
      this.swap(i, parent);
      i = parent;
    }
  }

  pop(): [number, number] {
    const top: [number, number] = [this.values[0]!, this.keys[0]!];
    const lastKey = this.keys.pop()!;
    const lastValue = this.values.pop()!;
    if (this.keys.length > 0) {
      this.keys[0] = lastKey;
      this.values[0] = lastValue;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let best = i;
        if (l < this.keys.length && this.keys[l]! < this.keys[best]!) best = l;
        if (r < this.keys.length && this.keys[r]! < this.keys[best]!) best = r;
        if (best === i) break;
        this.swap(i, best);
        i = best;
      }
    }
    return top;
  }

  private swap(a: number, b: number): void {
    [this.keys[a], this.keys[b]] = [this.keys[b]!, this.keys[a]!];
    [this.values[a], this.values[b]] = [this.values[b]!, this.values[a]!];
  }
}

interface Raster {
  x0: number;
  y0: number;
  cols: number;
  rows: number;
  cell: number;
}

function exitClusters(inside: Uint8Array, raster: Raster, bounds: Bounds): number[][] {
  const { x0, y0, cols, rows, cell } = raster;
  const reach = cell * 1.5;
  const border = (index: number) => {
    const col = index % cols;
    const x = x0 + (col + 0.5) * cell;
    const y = y0 + ((index - col) / cols + 0.5) * cell;
    return (
      x - bounds.minX < reach ||
      bounds.maxX - x < reach ||
      y - bounds.minY < reach ||
      bounds.maxY - y < reach
    );
  };
  const seen = new Uint8Array(inside.length);
  const clusters: number[][] = [];
  for (let index = 0; index < inside.length; index++) {
    if (!inside[index] || seen[index] || !border(index)) continue;
    const cluster: number[] = [];
    const stack = [index];
    seen[index] = 1;
    while (stack.length > 0) {
      const current = stack.pop()!;
      cluster.push(current);
      const col = current % cols;
      const row = (current - col) / cols;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const c = col + dc;
          const r = row + dr;
          if (c < 0 || r < 0 || c >= cols || r >= rows) continue;
          const neighbour = r * cols + c;
          if (seen[neighbour] || !inside[neighbour] || !border(neighbour)) continue;
          seen[neighbour] = 1;
          stack.push(neighbour);
        }
      }
    }
    clusters.push(cluster);
  }
  return clusters.sort((a, b) => b.length - a.length);
}

export function riverPath(polygon: readonly Vec2[], bounds: Bounds, cell = 8): RiverPath {
  const xs = polygon.map((p) => p[0]);
  const ys = polygon.map((p) => p[1]);
  const x0 = Math.max(bounds.minX, Math.min(...xs));
  const y0 = Math.max(bounds.minY, Math.min(...ys));
  const cols = Math.max(1, Math.ceil((Math.min(bounds.maxX, Math.max(...xs)) - x0) / cell));
  const rows = Math.max(1, Math.ceil((Math.min(bounds.maxY, Math.max(...ys)) - y0) / cell));
  const inside = rasterise(polygon, x0, y0, cols, rows, cell);
  const clusters = exitClusters(inside, { x0, y0, cols, rows, cell }, bounds);
  if (clusters.length < 2) return { points: [], halfWidths: [] };
  const distance = distanceField(inside, cols, rows);
  const centreOf = (cluster: number[]) =>
    cluster.reduce(
      (best, index) => (distance[index]! > distance[best]! ? index : best),
      cluster[0]!,
    );
  const start = centreOf(clusters[0]!);
  const goal = centreOf(clusters[1]!);

  const cost = new Float64Array(inside.length).fill(Infinity);
  const previous = new Int32Array(inside.length).fill(-1);
  const heap = new MinHeap();
  cost[start] = 0;
  heap.push(start, 0);
  while (heap.size > 0) {
    const [index, key] = heap.pop();
    if (key > cost[index]!) continue;
    if (index === goal) break;
    const col = index % cols;
    const row = (index - col) / cols;
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (!dr && !dc) continue;
        const c = col + dc;
        const r = row + dr;
        if (c < 0 || r < 0 || c >= cols || r >= rows) continue;
        const neighbour = r * cols + c;
        if (!inside[neighbour]) continue;
        const d = Math.max(distance[neighbour]!, 0.5);
        const next = key + Math.hypot(dc, dr) * (1 + 40 / (d * d));
        if (next >= cost[neighbour]!) continue;
        cost[neighbour] = next;
        previous[neighbour] = index;
        heap.push(neighbour, next);
      }
    }
  }
  if (previous[goal] === -1) return { points: [], halfWidths: [] };
  const cells: number[] = [];
  for (let index = goal; index !== -1; index = previous[index]!) cells.unshift(index);
  const raw: Vec2[] = cells.map((index) => {
    const col = index % cols;
    const row = (index - col) / cols;
    return [x0 + (col + 0.5) * cell, y0 + (row + 0.5) * cell];
  });
  const smooth = smoothLine(raw, 4);
  const points = smooth.filter((_, i) => i % 3 === 0 || i === smooth.length - 1);
  const halfWidths = points.map(([x, y]) => {
    const col = Math.min(cols - 1, Math.max(0, Math.floor((x - x0) / cell)));
    const row = Math.min(rows - 1, Math.max(0, Math.floor((y - y0) / cell)));
    return Math.min(distance[row * cols + col]!, 60) * cell;
  });
  return { points, halfWidths };
}

function smoothLine(line: Vec2[], passes: number): Vec2[] {
  let current = line;
  for (let pass = 0; pass < passes; pass++) {
    current = current.map((point, i) => {
      if (i === 0 || i === current.length - 1) return point;
      const a = current[i - 1]!;
      const b = current[i + 1]!;
      return [(a[0] + point[0] * 2 + b[0]) / 4, (a[1] + point[1] * 2 + b[1]) / 4];
    });
  }
  return current;
}

export function pointInsideRing(polygon: readonly Vec2[], x: number, y: number): boolean {
  const crossings = scanRow(polygon, y);
  return crossings.filter((value) => value < x).length % 2 === 1;
}

export function mainRiver(areas: readonly Area[]): Area | undefined {
  return areas
    .filter((area) => area.kind === "water")
    .sort((a, b) => Math.abs(signedArea(b.polygon)) - Math.abs(signedArea(a.polygon)))[0];
}

export function waterExits(polygon: readonly Vec2[], bounds: Bounds): EdgeInterval[] {
  const inset = 2;
  const edges: { edge: EdgeInterval["edge"]; at: (t: number) => Vec2; length: number }[] = [
    {
      edge: "west",
      at: (t) => [bounds.minX + inset, bounds.minY + t],
      length: bounds.maxY - bounds.minY,
    },
    {
      edge: "east",
      at: (t) => [bounds.maxX - inset, bounds.minY + t],
      length: bounds.maxY - bounds.minY,
    },
    {
      edge: "south",
      at: (t) => [bounds.minX + t, bounds.minY + inset],
      length: bounds.maxX - bounds.minX,
    },
    {
      edge: "north",
      at: (t) => [bounds.minX + t, bounds.maxY - inset],
      length: bounds.maxX - bounds.minX,
    },
  ];
  const intervals: EdgeInterval[] = [];
  for (const { edge, at, length } of edges) {
    let start: number | undefined;
    for (let t = 0; t <= length + EXIT_SAMPLE; t += EXIT_SAMPLE) {
      const clamped = Math.min(t, length);
      const wet = t <= length && pointInsideRing(polygon, ...at(clamped));
      if (wet && start === undefined) start = clamped;
      if (!wet && start !== undefined) {
        if (clamped - start >= EXIT_SAMPLE * 2) intervals.push({ edge, from: start, to: clamped });
        start = undefined;
      }
    }
  }
  return intervals;
}
