import type { BlockadeProp, CityData, Prop, Road, Vec2 } from "./city.ts";

export const PERIMETER_INSET = 5;
export const BLOCKADE_DEPTH = 1.2;
export const BLOCKADE_KEEPOUT = 15;

type Bounds = CityData["bounds"];

export function isBlockade(prop: Prop): prop is BlockadeProp {
  return prop.kind === "blockade";
}

export function blockadeSpan(blockade: BlockadeProp): [Vec2, Vec2] {
  const half = blockade.width / 2;
  const [x, y] = blockade.position;
  const ax = -Math.sin(blockade.heading) * half;
  const ay = Math.cos(blockade.heading) * half;
  return [
    [x - ax, y - ay],
    [x + ax, y + ay],
  ];
}

export function blockadeCorners(blockade: BlockadeProp): Vec2[] {
  const fx = Math.cos(blockade.heading) * (BLOCKADE_DEPTH / 2);
  const fy = Math.sin(blockade.heading) * (BLOCKADE_DEPTH / 2);
  const [a, b] = blockadeSpan(blockade);
  return [
    [a[0] - fx, a[1] - fy],
    [b[0] - fx, b[1] - fy],
    [b[0] + fx, b[1] + fy],
    [a[0] + fx, a[1] + fy],
  ];
}

export function insidePerimeter(bounds: Bounds, x: number, y: number, margin = 0): boolean {
  const inset = PERIMETER_INSET + margin;
  return (
    x >= bounds.minX + inset &&
    x <= bounds.maxX - inset &&
    y >= bounds.minY + inset &&
    y <= bounds.maxY - inset
  );
}

export function nearBlockade(
  props: readonly Prop[],
  x: number,
  y: number,
  distance = BLOCKADE_KEEPOUT,
): boolean {
  for (const prop of props) {
    if (!isBlockade(prop)) continue;
    const [a, b] = blockadeSpan(prop);
    if (distanceToSegment(x, y, a, b) < distance) return true;
  }
  return false;
}

export function segmentsCross(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
  const side = (p: Vec2, q: Vec2, r: Vec2): number =>
    (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const d1 = side(c, d, a);
  const d2 = side(c, d, b);
  const d3 = side(a, b, c);
  const d4 = side(a, b, d);
  return d1 * d2 < 0 && d3 * d4 < 0;
}

export function distanceToSegment(x: number, y: number, a: Vec2, b: Vec2): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lengthSq = dx * dx + dy * dy;
  const t =
    lengthSq === 0 ? 0 : Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / lengthSq));
  return Math.hypot(x - (a[0] + t * dx), y - (a[1] + t * dy));
}

export type Rect = CityData["bounds"];

export interface PerimeterSide {
  start: Vec2;
  end: Vec2;
  heading: number;
}

export interface PerimeterCrossing {
  road: number;
  segment: number;
  t: number;
  side: number;
  along: number;
  halfSpan: number;
}

export const PERIMETER_PAVEMENT = 1.5;
export const PERIMETER_ROAD_STOP = 6;
export const PERIMETER_BANK_MARGIN = 8;

const MAX_SPAN_STRETCH = 2.5;
const MERGE_GAP = 1;
const MIN_RUN = 1;
const MIN_STOP_GAP = 0.5;
const WATER_STEP = 1;
const BUILDING_PAD = 0.25;
const BUILDING_STEP = 0.5;

type Interval = [from: number, to: number];

const round1 = (value: number): number => Math.round(value * 10) / 10 || 0;

export function innerRect(bounds: Rect): Rect {
  return {
    minX: bounds.minX + PERIMETER_INSET,
    minY: bounds.minY + PERIMETER_INSET,
    maxX: bounds.maxX - PERIMETER_INSET,
    maxY: bounds.maxY - PERIMETER_INSET,
  };
}

export function perimeterSides(rect: Rect): PerimeterSide[] {
  return [
    { start: [rect.minX, rect.minY], end: [rect.maxX, rect.minY], heading: Math.PI / 2 },
    { start: [rect.maxX, rect.minY], end: [rect.maxX, rect.maxY], heading: Math.PI },
    { start: [rect.maxX, rect.maxY], end: [rect.minX, rect.maxY], heading: -Math.PI / 2 },
    { start: [rect.minX, rect.maxY], end: [rect.minX, rect.minY], heading: 0 },
  ];
}

const sideLength = (side: PerimeterSide): number =>
  Math.hypot(side.end[0] - side.start[0], side.end[1] - side.start[1]);

const pointAlong = (side: PerimeterSide, along: number): Vec2 => {
  const length = sideLength(side);
  return [
    side.start[0] + ((side.end[0] - side.start[0]) * along) / length,
    side.start[1] + ((side.end[1] - side.start[1]) * along) / length,
  ];
};

const inward = (side: PerimeterSide, [x, y]: Vec2): number =>
  (x - side.start[0]) * Math.cos(side.heading) + (y - side.start[1]) * Math.sin(side.heading);

export function findCrossings(roads: readonly Road[], rect: Rect): PerimeterCrossing[] {
  const sides = perimeterSides(rect);
  const crossings: PerimeterCrossing[] = [];
  roads.forEach((road, r) => {
    for (let i = 1; i < road.points.length; i++) {
      const a = road.points[i - 1]!;
      const b = road.points[i]!;
      sides.forEach((side, s) => {
        const fa = inward(side, a);
        const fb = inward(side, b);
        if (fa >= 0 === fb >= 0) return;
        const t = fa / (fa - fb);
        const point: Vec2 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
        const length = sideLength(side);
        const dx = (side.end[0] - side.start[0]) / length;
        const dy = (side.end[1] - side.start[1]) / length;
        const along = (point[0] - side.start[0]) * dx + (point[1] - side.start[1]) * dy;
        if (along < 0 || along > length) return;
        const segment = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const sin = Math.abs(((b[0] - a[0]) * dy - (b[1] - a[1]) * dx) / segment);
        const halfSpan =
          (road.width / 2 + PERIMETER_PAVEMENT) / Math.max(sin, 1 / MAX_SPAN_STRETCH);
        crossings.push({ road: r, segment: i, t, side: s, along, halfSpan });
      });
    }
  });
  return crossings;
}

export function mergeIntervals(intervals: readonly Interval[], gap = MERGE_GAP): Interval[] {
  const merged: Interval[] = [];
  for (const [from, to] of [...intervals].sort((a, b) => a[0] - b[0])) {
    const last = merged.at(-1);
    if (last && from <= last[1] + gap) last[1] = Math.max(last[1], to);
    else merged.push([from, to]);
  }
  return merged;
}

export function placeBlockades(
  crossings: readonly PerimeterCrossing[],
  rect: Rect,
): BlockadeProp[] {
  return perimeterSides(rect).flatMap((side, s) => {
    const length = sideLength(side);
    const spans = crossings
      .filter((crossing) => crossing.side === s)
      .map(({ along, halfSpan }): Interval => [
        Math.max(0, along - halfSpan),
        Math.min(length, along + halfSpan),
      ]);
    return mergeIntervals(spans).map(([from, to]): BlockadeProp => {
      const [x, y] = pointAlong(side, (from + to) / 2);
      return {
        kind: "blockade",
        position: [round1(x), round1(y)],
        heading: Math.round(side.heading * 1000) / 1000,
        width: round1(to - from),
      };
    });
  });
}

export function insertRoadStops(road: Road, crossings: readonly PerimeterCrossing[]): Road {
  const stops = new Map<number, number[]>();
  for (const { segment, t } of crossings) {
    const a = road.points[segment - 1]!;
    const b = road.points[segment]!;
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const list = stops.get(segment) ?? [];
    for (const offset of [-PERIMETER_ROAD_STOP, PERIMETER_ROAD_STOP]) {
      const stop = t + offset / length;
      if (stop * length > MIN_STOP_GAP && (1 - stop) * length > MIN_STOP_GAP) list.push(stop);
    }
    stops.set(segment, list);
  }
  const points: Vec2[] = [road.points[0]!];
  for (let i = 1; i < road.points.length; i++) {
    const a = road.points[i - 1]!;
    const b = road.points[i]!;
    for (const t of [...(stops.get(i) ?? [])].sort((x, y) => x - y)) {
      points.push([round1(a[0] + (b[0] - a[0]) * t), round1(a[1] + (b[1] - a[1]) * t)]);
    }
    points.push(b);
  }
  return { ...road, points };
}

const samePoint = (a: Vec2, b: Vec2): boolean => a[0] === b[0] && a[1] === b[1];

function dedupeConsecutive(points: Vec2[]): Vec2[] {
  return points.filter((p, i) => i === 0 || !samePoint(p, points[i - 1]!));
}

const lerp = (a: Vec2, b: Vec2, t: number): Vec2 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
];

const roundPoint = (point: Vec2): Vec2 => [round1(point[0]!), round1(point[1]!)];

function clipSegment(a: Vec2, b: Vec2, rect: Rect): { t0: number; t1: number } | null {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  let t0 = 0;
  let t1 = 1;
  const checks: [number, number][] = [
    [-dx, a[0] - rect.minX],
    [dx, rect.maxX - a[0]],
    [-dy, a[1] - rect.minY],
    [dy, rect.maxY - a[1]],
  ];
  for (const [p, q] of checks) {
    if (p === 0) {
      if (q < 0) return null;
      continue;
    }
    const t = q / p;
    if (p < 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);
    if (t0 > t1) return null;
  }
  return { t0, t1 };
}

export function clipPolyline(points: Vec2[], rect: Rect): Vec2[][] {
  const pieces: Vec2[][] = [];
  let current: Vec2[] = [];
  const flush = (): void => {
    const piece = dedupeConsecutive(current);
    if (piece.length >= 2) pieces.push(piece);
    current = [];
  };
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const clipped = clipSegment(a, b, rect);
    if (!clipped) {
      flush();
      continue;
    }
    if (current.length === 0) {
      current.push(clipped.t0 === 0 ? a : roundPoint(lerp(a, b, clipped.t0)));
    }
    current.push(clipped.t1 === 1 ? b : roundPoint(lerp(a, b, clipped.t1)));
    if (clipped.t1 < 1) flush();
  }
  flush();
  return pieces;
}

function pointInRing(x: number, y: number, ring: readonly Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]!;
    const [xj, yj] = ring[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function ringIntervals(
  side: PerimeterSide,
  ring: readonly Vec2[],
  pad: number,
  step: number,
): Interval[] {
  const length = sideLength(side);
  if (length === 0 || ring.length < 3) return [];
  const [ax, ay] = side.start;
  const rx = side.end[0] - ax;
  const ry = side.end[1] - ay;
  const cross = (ux: number, uy: number, vx: number, vy: number): number => ux * vy - uy * vx;
  const criticals: number[] = [0, length];
  const intervals: Interval[] = [];
  for (let i = 0; i < ring.length; i++) {
    const c = ring[i]!;
    const d = ring[(i + 1) % ring.length]!;
    const sx = d[0] - c[0];
    const sy = d[1] - c[1];
    const denom = cross(rx, ry, sx, sy);
    const qx = c[0] - ax;
    const qy = c[1] - ay;
    if (Math.abs(denom) < 1e-12) {
      if (Math.abs(cross(qx, qy, rx, ry)) > 1e-9) continue;
      const from = Math.max(0, Math.min(length, (qx * rx + qy * ry) / length));
      const to = Math.max(0, Math.min(length, ((d[0] - ax) * rx + (d[1] - ay) * ry) / length));
      if (from !== to) intervals.push([Math.min(from, to) - pad, Math.max(from, to) + pad]);
      continue;
    }
    const t = cross(qx, qy, sx, sy) / denom;
    const u = cross(qx, qy, rx, ry) / denom;
    if (t < 0 || t > 1 || u < 0 || u > 1) continue;
    criticals.push(t * length);
  }
  criticals.sort((a, b) => a - b);
  for (let i = 1; i < criticals.length; i++) {
    const from = criticals[i - 1]!;
    const to = criticals[i]!;
    if (to - from < 1e-9) continue;
    const [x, y] = pointAlong(side, (from + to) / 2);
    if (pointInRing(x, y, ring)) intervals.push([from - pad, to + pad]);
  }
  for (let along = 0; along < length; along += step) {
    const [x, y] = pointAlong(side, along);
    if (pointInRing(x, y, ring)) intervals.push([along - pad, along + pad]);
  }
  const [ex, ey] = pointAlong(side, length);
  if (pointInRing(ex, ey, ring)) intervals.push([length - pad, length + pad]);
  return mergeIntervals(intervals, 0);
}

function wetIntervals(side: PerimeterSide, water: readonly Vec2[][]): Interval[] {
  const intervals = water.flatMap((polygon) =>
    ringIntervals(side, polygon, PERIMETER_BANK_MARGIN, WATER_STEP),
  );
  return mergeIntervals(intervals, 0);
}

function buildingIntervals(
  side: PerimeterSide,
  buildings: readonly { footprint: readonly Vec2[] }[],
): Interval[] {
  const pad = BUILDING_PAD;
  const minX = Math.min(side.start[0], side.end[0]) - pad;
  const maxX = Math.max(side.start[0], side.end[0]) + pad;
  const minY = Math.min(side.start[1], side.end[1]) - pad;
  const maxY = Math.max(side.start[1], side.end[1]) + pad;
  const intervals: Interval[] = [];
  for (const building of buildings) {
    const footprint = building.footprint;
    if (footprint.length < 3) continue;
    let bMinX = Infinity;
    let bMinY = Infinity;
    let bMaxX = -Infinity;
    let bMaxY = -Infinity;
    for (const [x, y] of footprint) {
      if (x < bMinX) bMinX = x;
      if (y < bMinY) bMinY = y;
      if (x > bMaxX) bMaxX = x;
      if (y > bMaxY) bMaxY = y;
    }
    if (bMaxX < minX || bMinX > maxX || bMaxY < minY || bMinY > maxY) continue;
    intervals.push(...ringIntervals(side, footprint, BUILDING_PAD, BUILDING_STEP));
  }
  return mergeIntervals(intervals, 0);
}

function complement(gaps: readonly Interval[], length: number): Interval[] {
  const runs: Interval[] = [];
  let cursor = 0;
  for (const [from, to] of mergeIntervals(gaps, 0)) {
    if (from > cursor) runs.push([cursor, Math.min(from, length)]);
    cursor = Math.max(cursor, to);
  }
  if (cursor < length) runs.push([cursor, length]);
  return runs.filter(([from, to]) => to - from >= MIN_RUN);
}

export function perimeterLines(
  rect: Rect,
  blockades: readonly BlockadeProp[],
  water: readonly Vec2[][],
  buildings: readonly { footprint: readonly Vec2[] }[] = [],
): Vec2[][] {
  const lines: Vec2[][] = [];
  const sides = perimeterSides(rect);
  sides.forEach((side) => {
    const length = sideLength(side);
    const along = (p: Vec2): number =>
      ((p[0] - side.start[0]) * (side.end[0] - side.start[0]) +
        (p[1] - side.start[1]) * (side.end[1] - side.start[1])) /
      length;
    const closed = blockades
      .filter((blockade) => Math.abs(blockade.heading - side.heading) < 1e-3)
      .map((blockade): Interval => {
        const [a, b] = blockadeSpan(blockade).map(along) as [number, number];
        return [Math.min(a, b), Math.max(a, b)];
      });
    const gaps = [...closed, ...wetIntervals(side, water), ...buildingIntervals(side, buildings)];
    for (const [from, to] of complement(gaps, length)) {
      const start = pointAlong(side, from);
      const end = pointAlong(side, to);
      const line: Vec2[] = [
        [round1(start[0]), round1(start[1])],
        [round1(end[0]), round1(end[1])],
      ];
      const previous = lines.at(-1);
      const joins =
        previous &&
        from === 0 &&
        previous.at(-1)![0] === line[0]![0] &&
        previous.at(-1)![1] === line[0]![1];
      if (joins) previous.push(line[1]!);
      else lines.push(line);
    }
  });
  const first = lines[0];
  const last = lines.at(-1);
  if (first && last && first !== last) {
    const [fx, fy] = first[0]!;
    const [lx, ly] = last.at(-1)!;
    if (fx === lx && fy === ly) {
      lines.pop();
      lines[0] = [...last, ...first.slice(1)];
    }
  }
  return lines;
}

export function uncoveredCrossings(city: Pick<CityData, "roads" | "props" | "bounds">): Vec2[] {
  const spans = city.props.filter(isBlockade).map(blockadeSpan);
  const rect = innerRect(city.bounds);
  return findCrossings(city.roads, rect).flatMap(({ road, segment, t }) => {
    const a = city.roads[road]!.points[segment - 1]!;
    const b = city.roads[road]!.points[segment]!;
    if (spans.some(([c, d]) => segmentsCross(a, b, c, d))) return [];
    return [[round1(a[0] + (b[0] - a[0]) * t), round1(a[1] + (b[1] - a[1]) * t)] as Vec2];
  });
}
