import type { Area, CityData, Road, Vec2 } from "./city.ts";
import { distanceToSegment } from "./perimeter.ts";
import { decksOf } from "./bridgeDecks.ts";
import { pointInPolygon, type BridgeSpan } from "./physics.ts";
import type { SurfacePoint } from "./terrain.ts";

const CELL = 2;
const ROAD_CELL = 32;
const APRON_DEPTH = 14;
const RISE_PROBES = [9, 13];
const PROBE_CLEARANCE = 0.5;
const FLAT_PAVING = 3;
const WATER_MARGIN = 4;
const MAP_CUT = 0.3;
const OPEN_STEP = 0.1;
const OPEN_MARGIN = 0.5;
const JOINT = 1e-6;

export const SHORE_PARAPET = 1.1;
export const PARAPET_CLEARANCE = 0.2;

type Bounds = CityData["bounds"];
type HeightAt = (x: number, y: number) => number;
export interface BankEdge {
  a: Vec2;
  b: Vec2;
  nx: number;
  ny: number;
}

export interface ShoreEdge extends BankEdge {
  open: boolean;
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

export function shoreChains<T extends BankEdge>(edges: readonly T[]): T[][] {
  const chains: T[][] = [];
  for (const edge of edges) {
    const last = chains.at(-1)?.at(-1);
    if (last && joined(last.b, edge.a)) chains.at(-1)!.push(edge);
    else chains.push([edge]);
  }
  const first = chains[0];
  const tail = chains.at(-1);
  if (chains.length > 1 && first && tail && joined(tail.at(-1)!.b, first[0]!.a)) {
    chains[0] = [...chains.pop()!, ...first];
  }
  return chains;
}

const joined = (p: Vec2, q: Vec2): boolean =>
  Math.abs(p[0] - q[0]) <= JOINT && Math.abs(p[1] - q[1]) <= JOINT;

export function openShore(
  edges: readonly BankEdge[],
  spans: readonly BridgeSpan[],
  floorAt: HeightAt,
): ShoreEdge[] {
  const decks = spans.flatMap(decksOf).map((deck) => ({
    ...deck,
    minX: Math.min(deck.ax, deck.bx) - deck.halfWidth,
    maxX: Math.max(deck.ax, deck.bx) + deck.halfWidth,
    minY: Math.min(deck.ay, deck.by) - deck.halfWidth,
    maxY: Math.max(deck.ay, deck.by) + deck.halfWidth,
  }));
  const crossable = (x: number, y: number, near: typeof decks): boolean => {
    let floor: number | undefined;
    for (const { ax, ay, bx, by, halfWidth, ha, hb } of near) {
      const dx = bx - ax;
      const dy = by - ay;
      const length2 = dx * dx + dy * dy;
      const t =
        length2 === 0 ? 0 : Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / length2));
      if (Math.hypot(x - ax - dx * t, y - ay - dy * t) > halfWidth) continue;
      floor ??= floorAt(x, y);
      const height = ha + (hb - ha) * t;
      if (height >= floor && height < floor + SHORE_PARAPET + PARAPET_CLEARANCE) return true;
    }
    return false;
  };
  return shoreChains(edges).flatMap((chain) => {
    const gaps: [number, number][] = [];
    let start = 0;
    for (const { a, b } of chain) {
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const near = decks.filter(
        (deck) =>
          deck.minX <= Math.max(a[0], b[0]) &&
          deck.maxX >= Math.min(a[0], b[0]) &&
          deck.minY <= Math.max(a[1], b[1]) &&
          deck.maxY >= Math.min(a[1], b[1]),
      );
      const steps = near.length === 0 ? 0 : Math.max(1, Math.ceil(length / OPEN_STEP));
      for (let k = 0; k <= steps && near.length > 0; k++) {
        const t = k / steps;
        if (!crossable(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, near)) continue;
        const at = start + length * t;
        const from = at - length / steps - OPEN_MARGIN;
        const to = at + length / steps + OPEN_MARGIN;
        const last = gaps.at(-1);
        if (last && from <= last[1]) last[1] = Math.max(last[1], to);
        else gaps.push([from, to]);
      }
      start += length;
    }
    start = 0;
    return chain.flatMap((edge) => {
      const { a, b } = edge;
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const end = start + length;
      const cuts = [0, 1];
      for (const [from, to] of gaps) {
        for (const s of [from, to]) {
          if (s > start && s < end) cuts.push((s - start) / length);
        }
      }
      cuts.sort((p, q) => p - q);
      const at = (t: number): Vec2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      const pieces = cuts.slice(1).flatMap((t, i) => {
        const from = cuts[i]!;
        if (t - from <= 1e-9) return [];
        const centre = start + length * ((from + t) / 2);
        return [
          {
            ...edge,
            a: from === 0 ? a : at(from),
            b: t === 1 ? b : at(t),
            open: gaps.some(([g0, g1]) => centre > g0 && centre < g1),
          },
        ];
      });
      start = end;
      return pieces;
    });
  });
}

interface Rise {
  land: number | undefined;
  any: number;
  along: number;
}

function shoreRises(
  edges: readonly BankEdge[],
  river: Vec2[],
  heightAt: HeightAt,
): Map<BankEdge, [number, number]> {
  const shore = shoreGrid(edges, Math.max(...RISE_PROBES) * PROBE_CLEARANCE);
  const probe = ([x, y]: Vec2, nx: number, ny: number, along: number): Rise => {
    const probes = RISE_PROBES.map((reach) => [x + nx * reach, y + ny * reach, reach] as const);
    const dry = probes.filter(
      ([px, py, reach]) =>
        !pointInPolygon(px, py, river) && shore(px, py) >= reach * PROBE_CLEARANCE,
    );
    return {
      land: dry.length > 0 ? Math.max(...dry.map(([px, py]) => heightAt(px, py))) : undefined,
      any: Math.max(...probes.map(([px, py]) => heightAt(px, py))),
      along,
    };
  };
  const rises = new Map<BankEdge, [number, number]>();
  for (const chain of shoreChains(edges)) {
    let along = 0;
    const ends = chain.flatMap(({ a, b, nx, ny }) => {
      const start = along;
      along += Math.hypot(b[0] - a[0], b[1] - a[1]);
      return [probe(a, nx, ny, start), probe(b, nx, ny, along)];
    });
    const known = ends.filter((end) => end.land !== undefined);
    const rise = (end: Rise): number =>
      Math.max(end.any, end.land ?? alongShore(known, end.along) ?? end.any);
    chain.forEach((edge, k) => rises.set(edge, [rise(ends[2 * k]!), rise(ends[2 * k + 1]!)]));
  }
  return rises;
}

function shoreGrid(edges: readonly BankEdge[], reach: number): (x: number, y: number) => number {
  const cells = new Map<string, BankEdge[]>();
  const cell = (v: number): number => Math.floor(v / ROAD_CELL);
  for (const edge of edges) {
    const { a, b } = edge;
    for (let y = cell(Math.min(a[1], b[1]) - reach); y <= cell(Math.max(a[1], b[1]) + reach); y++) {
      for (
        let x = cell(Math.min(a[0], b[0]) - reach);
        x <= cell(Math.max(a[0], b[0]) + reach);
        x++
      ) {
        const key = `${x},${y}`;
        const list = cells.get(key);
        if (list) list.push(edge);
        else cells.set(key, [edge]);
      }
    }
  }
  return (x, y) =>
    Math.min(
      reach,
      ...(cells.get(`${cell(x)},${cell(y)}`) ?? []).map(({ a, b }) =>
        distanceToSegment(x, y, a, b),
      ),
    );
}

function alongShore(known: readonly Rise[], along: number): number | undefined {
  const next = known.findIndex((end) => end.along >= along);
  const after = next === -1 ? undefined : known[next];
  const before = next === -1 ? known.at(-1) : next > 0 ? known[next - 1] : undefined;
  if (!before || !after || after.along === before.along) return (after ?? before)?.land;
  const t = (along - before.along) / (after.along - before.along);
  return before.land! + (after.land! - before.land!) * t;
}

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
    const rises = shoreRises(this.edges, river.polygon, heightAt);
    for (const edge of this.edges) {
      const { a, b, nx, ny } = edge;
      const [from, to] = rises.get(edge)!;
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
