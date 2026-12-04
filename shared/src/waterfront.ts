import type { Area, CityData, Road, Vec2 } from "./city.ts";
import { distanceToSegment } from "./perimeter.ts";
import type { SurfacePoint } from "./terrain.ts";

const CELL = 2;
const ROAD_CELL = 32;
const APRON_DEPTH = 14;
const FLAT_PAVING = 3;
const WATER_MARGIN = 4;
const MAP_CUT = 0.3;

type Bounds = CityData["bounds"];
type HeightAt = (x: number, y: number) => number;
export interface BankEdge {
  a: Vec2;
  b: Vec2;
  nx: number;
  ny: number;
}

export type BankTile = readonly [
  x: number,
  y: number,
  size: number,
  heights: readonly [number, number, number, number],
];

function areaOf(ring: readonly Vec2[]): number {
  return (
    ring.reduce((sum, [x, y], i) => {
      const [u, v] = ring[(i + 1) % ring.length]!;
      return sum + x * v - y * u;
    }, 0) / 2
  );
}

export function throughRiver(areas: readonly Area[], bounds: Bounds): Area | undefined {
  const river = areas
    .filter((area) => area.kind === "water" && area.polygon.length >= 3)
    .sort((a, b) => Math.abs(areaOf(b.polygon)) - Math.abs(areaOf(a.polygon)))[0];
  return river?.polygon.some(([x, y], i, ring) => {
    const [u, v] = ring[(i + 1) % ring.length]!;
    return (
      Math.hypot(u - x, v - y) > 4 &&
      onCut(x, y, bounds) &&
      onCut(u, v, bounds) &&
      onCut((x + u) / 2, (y + v) / 2, bounds)
    );
  })
    ? river
    : undefined;
}

function onCut(x: number, y: number, bounds: Bounds): boolean {
  return Math.min(x - bounds.minX, bounds.maxX - x, y - bounds.minY, bounds.maxY - y) <= MAP_CUT;
}

function shoreEdges(polygon: Vec2[], bounds: Bounds): BankEdge[] {
  const sign = Math.sign(areaOf(polygon));
  return polygon.flatMap((a, i) => {
    const b = polygon[(i + 1) % polygon.length]!;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const length = Math.hypot(dx, dy);
    if (length === 0 || onCut(a[0] + dx / 2, a[1] + dy / 2, bounds)) return [];
    const nx = (sign * dy) / length;
    const ny = (-sign * dx) / length;
    const breaks = new Set([0, 1]);
    const splitAtGrid = (start: number, end: number): void => {
      for (
        let line = Math.floor(Math.min(start, end) / CELL + 1) * CELL;
        line < Math.max(start, end);
        line += CELL
      ) {
        const t = (line - start) / (end - start);
        if (t > 1e-6 && t < 1 - 1e-6) breaks.add(t);
      }
    };
    const x = a[0] - bounds.minX;
    const y = a[1] - bounds.minY;
    splitAtGrid(x, x + dx);
    splitAtGrid(y, y + dy);
    splitAtGrid(x - y, x + dx - y - dy);
    const sorted = [...breaks].sort((a, b) => a - b);
    const at = (t: number): Vec2 => [a[0] + dx * t, a[1] + dy * t];
    return sorted
      .slice(1)
      .flatMap((t, i) => (t - sorted[i]! > 1e-6 ? [{ a: at(sorted[i]!), b: at(t), nx, ny }] : []));
  });
}

function roadClearance(roads: readonly Road[]): HeightAt {
  type RoadEdge = { a: Vec2; b: Vec2; half: number };
  const cells = new Map<string, RoadEdge[]>();
  for (const road of roads) {
    if (road.bridge || road.kind === "pedestrian") continue;
    const half = road.width / 2;
    const reach = half + 3;
    road.points.slice(1).forEach((b, i) => {
      const a = road.points[i]!;
      const edge = { a, b, half };
      for (
        let y = Math.floor((Math.min(a[1], b[1]) - reach) / ROAD_CELL);
        y <= Math.floor((Math.max(a[1], b[1]) + reach) / ROAD_CELL);
        y++
      ) {
        for (
          let x = Math.floor((Math.min(a[0], b[0]) - reach) / ROAD_CELL);
          x <= Math.floor((Math.max(a[0], b[0]) + reach) / ROAD_CELL);
          x++
        ) {
          const key = `${x},${y}`;
          const list = cells.get(key);
          if (list) list.push(edge);
          else cells.set(key, [edge]);
        }
      }
    });
  }
  return (x, y) => {
    const edges = cells.get(`${Math.floor(x / ROAD_CELL)},${Math.floor(y / ROAD_CELL)}`);
    let clearance = 3;
    for (const { a, b, half } of edges ?? []) {
      clearance = Math.min(clearance, distanceToSegment(x, y, a, b) - half);
    }
    return smooth(Math.max(0, Math.min(1, clearance / 3)));
  };
}

const smooth = (t: number): number => t * t * (3 - 2 * t);

export class Waterfront {
  readonly edges: readonly BankEdge[];
  private readonly originX: number;
  private readonly originY: number;
  private readonly cols: number;
  private readonly tilesByCell = new Map<number, BankTile>();

  constructor(
    readonly river: Area,
    readonly bounds: Bounds,
    roads: readonly Road[],
    heightAt: HeightAt,
  ) {
    this.edges = shoreEdges(river.polygon, bounds);
    this.originX = bounds.minX;
    this.originY = bounds.minY;
    this.cols = Math.ceil((bounds.maxX - bounds.minX) / CELL) + 1;
    const rows = Math.ceil((bounds.maxY - bounds.minY) / CELL) + 1;
    const nodes = new Map<number, { distance: number; height: number }>();
    const allowed = roadClearance(roads);
    for (const { a, b, nx, ny } of this.edges) {
      const rise = ([x, y]: Vec2) =>
        Math.max(heightAt(x + nx * 9, y + ny * 9), heightAt(x + nx * 13, y + ny * 13));
      const from = rise(a);
      const to = rise(b);
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const length2 = dx * dx + dy * dy;
      const col0 = Math.max(
        0,
        Math.ceil((Math.min(a[0], b[0]) - APRON_DEPTH - this.originX) / CELL),
      );
      const col1 = Math.min(
        this.cols - 1,
        Math.floor((Math.max(a[0], b[0]) + APRON_DEPTH - this.originX) / CELL),
      );
      const row0 = Math.max(
        0,
        Math.ceil((Math.min(a[1], b[1]) - APRON_DEPTH - this.originY) / CELL),
      );
      const row1 = Math.min(
        rows - 1,
        Math.floor((Math.max(a[1], b[1]) + APRON_DEPTH - this.originY) / CELL),
      );
      for (let row = row0; row <= row1; row++) {
        const y = this.originY + row * CELL;
        for (let col = col0; col <= col1; col++) {
          const x = this.originX + col * CELL;
          const inward = (x - a[0]) * nx + (y - a[1]) * ny;
          if (inward < -WATER_MARGIN) continue;
          const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / length2));
          const distance = Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t);
          const key = row * this.cols + col;
          if (distance > APRON_DEPTH || distance >= (nodes.get(key)?.distance ?? Infinity))
            continue;
          const floor = heightAt(x, y);
          const blend =
            1 - smooth(Math.max(0, (distance - FLAT_PAVING) / (APRON_DEPTH - FLAT_PAVING)));
          const height =
            floor + Math.max(0, from + (to - from) * t - floor) * blend * allowed(x, y);
          nodes.set(key, { distance, height });
        }
      }
    }
    const candidates = new Set<number>();
    for (const key of nodes.keys()) {
      const row = Math.floor(key / this.cols);
      const col = key % this.cols;
      for (const [c, r] of [
        [col - 1, row - 1],
        [col, row - 1],
        [col - 1, row],
        [col, row],
      ] as const) {
        if (c >= 0 && c + 1 < this.cols && r >= 0 && r + 1 < rows)
          candidates.add(r * this.cols + c);
      }
    }
    const node = (index: number) =>
      nodes.get(index)?.height ??
      heightAt(
        this.originX + (index % this.cols) * CELL,
        this.originY + Math.floor(index / this.cols) * CELL,
      );
    for (const key of candidates) {
      const x = this.originX + (key % this.cols) * CELL;
      const y = this.originY + Math.floor(key / this.cols) * CELL;
      this.tilesByCell.set(key, [
        x,
        y,
        CELL,
        [node(key), node(key + 1), node(key + this.cols), node(key + this.cols + 1)],
      ]);
    }
  }

  get tiles(): Iterable<BankTile> {
    return this.tilesByCell.values();
  }

  sample(x: number, y: number, out: SurfacePoint): boolean {
    const uCell = (x - this.originX) / CELL;
    const vCell = (y - this.originY) / CELL;
    const col = Math.floor(uCell + 1e-4);
    const row = Math.floor(vCell + 1e-4);
    if (col < 0 || col >= this.cols || row < 0) return false;
    const at = (col: number, row: number) =>
      col >= 0 && col + 1 < this.cols ? this.tilesByCell.get(row * this.cols + col) : undefined;
    const left = col > 0 && Math.abs(uCell - col) < 1e-4;
    const below = row > 0 && Math.abs(vCell - row) < 1e-4;
    const tile =
      at(col, row) ??
      (left ? at(col - 1, row) : undefined) ??
      (below ? at(col, row - 1) : undefined) ??
      (left && below ? at(col - 1, row - 1) : undefined);
    if (!tile) return false;
    const [west, south, size, [a, b, c, d]] = tile;
    const u = (x - west) / size;
    const v = (y - south) / size;
    const dx = v <= u ? b - a : d - c;
    const dy = v <= u ? d - b : c - a;
    out.height = a + u * dx + v * dy;
    out.gx = dx / size;
    out.gy = dy / size;
    return true;
  }
}
