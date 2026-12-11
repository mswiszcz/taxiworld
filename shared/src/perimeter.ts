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
      .filter(
        (blockade) =>
          Math.abs(blockade.heading - side.heading) < 1e-3 &&
          Math.abs(inward(side, blockade.position)) <= 1.0,
      )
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

const CLOSURE_PROTECTED_RADIUS = 12;
const CLOSURE_MIN_PULLBACK_SAVING = 10;
const CLOSURE_MAX_STRIP_STRETCH = 5.5;
const CLOSURE_MAX_RIBBON_REACH = 75;
const CLOSURE_BACKWARD_WALL_REACH = 12;
const CLOSURE_WALL_EMBED = 0.4;
const CLOSURE_CORE_CLEARANCE = 1.4;
const CLOSURE_BORDER_TOL = 0.8;
const CLOSURE_SNAP_TOL = 1.2;

export interface SmartClosuresInput {
  bounds: Rect;
  roads: readonly Road[];
  water: readonly Vec2[][];
  buildings?: readonly { footprint: readonly Vec2[] }[];
  protectedNames?: ReadonlySet<string>;
  protectedPoints?: readonly Vec2[];
  closeInteriorDeadEnds?: boolean;
}

export interface SmartClosuresResult {
  roads: Road[];
  blockades: BlockadeProp[];
  ribbons: Vec2[][];
  perimeter: Vec2[][];
  sealedRoadSegments: Set<number>;
}

interface PolyBox {
  ring: readonly Vec2[];
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

interface ClosureEdge {
  id: number;
  roadIndex: number;
  road: Road;
  points: Vec2[];
  u: string;
  v: string;
  length: number;
  hitsBorder: boolean;
  protected: boolean;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

const ptKey = (p: Vec2): string => `${round1(p[0])},${round1(p[1])}`;
const ptDist = (a: Vec2, b: Vec2): number => Math.hypot(b[0] - a[0], b[1] - a[1]);

function lineLength(points: readonly Vec2[]): number {
  let len = 0;
  for (let i = 1; i < points.length; i++) len += ptDist(points[i - 1]!, points[i]!);
  return len;
}

function boxOfPoints(points: readonly Vec2[]): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
} {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of points) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  return { minX, minY, maxX, maxY };
}

function isOnOrOutsideRect([x, y]: Vec2, rect: Rect, tol = CLOSURE_BORDER_TOL): boolean {
  return (
    x <= rect.minX + tol || x >= rect.maxX - tol || y <= rect.minY + tol || y >= rect.maxY - tol
  );
}

function isStrictlyInsideRect([x, y]: Vec2, rect: Rect, tol = 0.05): boolean {
  return x > rect.minX + tol && x < rect.maxX - tol && y > rect.minY + tol && y < rect.maxY - tol;
}

function pointAtDistance(points: readonly Vec2[], target: number): { point: Vec2; tangent: Vec2 } {
  let travelled = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const segLen = ptDist(a, b);
    if (segLen < 1e-6) continue;
    if (travelled + segLen >= target || i === points.length - 1) {
      const t = Math.max(0, Math.min(1, (target - travelled) / segLen));
      return {
        point: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t],
        tangent: [(b[0] - a[0]) / segLen, (b[1] - a[1]) / segLen],
      };
    }
    travelled += segLen;
  }
  const a = points[0]!;
  const b = points.at(-1)!;
  const segLen = ptDist(a, b) || 1;
  return { point: b, tangent: [(b[0] - a[0]) / segLen, (b[1] - a[1]) / segLen] };
}

function raySegmentHit(origin: Vec2, dir: Vec2, a: Vec2, b: Vec2): number | null {
  const sx = b[0] - a[0];
  const sy = b[1] - a[1];
  const denom = dir[0] * sy - dir[1] * sx;
  if (Math.abs(denom) < 1e-9) return null;
  const qx = a[0] - origin[0];
  const qy = a[1] - origin[1];
  const t = (qx * sy - qy * sx) / denom;
  const u = (qx * dir[1] - qy * dir[0]) / denom;
  return t >= 0 && u >= -1e-6 && u <= 1 + 1e-6 ? t : null;
}

function rayPolysHit(
  origin: Vec2,
  dir: Vec2,
  maxDist: number,
  boxes: readonly PolyBox[],
): number | null {
  const endX = origin[0] + dir[0] * maxDist;
  const endY = origin[1] + dir[1] * maxDist;
  const rMinX = Math.min(origin[0], endX);
  const rMaxX = Math.max(origin[0], endX);
  const rMinY = Math.min(origin[1], endY);
  const rMaxY = Math.max(origin[1], endY);
  let best: number | null = null;
  for (const box of boxes) {
    if (box.maxX < rMinX || box.minX > rMaxX || box.maxY < rMinY || box.minY > rMaxY) continue;
    const { ring } = box;
    for (let i = 0; i < ring.length; i++) {
      const hit = raySegmentHit(origin, dir, ring[i]!, ring[(i + 1) % ring.length]!);
      if (hit !== null && hit <= maxDist && (best === null || hit < best)) best = hit;
    }
  }
  return best;
}

function rayRectHit(origin: Vec2, dir: Vec2, maxDist: number, rect: Rect): number | null {
  const sides = perimeterSides(rect);
  let best: number | null = null;
  for (const side of sides) {
    const hit = raySegmentHit(origin, dir, side.start, side.end);
    if (hit !== null && hit <= maxDist && (best === null || hit < best)) best = hit;
  }
  return best;
}

function raySpansHit(
  origin: Vec2,
  dir: Vec2,
  maxDist: number,
  spans: readonly [Vec2, Vec2][],
): number | null {
  let best: number | null = null;
  for (const [a, b] of spans) {
    const hit = raySegmentHit(origin, dir, a, b);
    if (hit !== null && hit <= maxDist && (best === null || hit < best)) best = hit;
  }
  return best;
}

function distancePointToEdge(x: number, y: number, edge: ClosureEdge): number {
  let best = Infinity;
  for (let i = 1; i < edge.points.length; i++) {
    const d = distanceToSegment(x, y, edge.points[i - 1]!, edge.points[i]!);
    if (d < best) best = d;
  }
  return best;
}

function rayCoreRoadClearLimit(
  origin: Vec2,
  dir: Vec2,
  maxDist: number,
  coreEdges: readonly ClosureEdge[],
  startAt = 0,
): number {
  const endX = origin[0] + dir[0] * maxDist;
  const endY = origin[1] + dir[1] * maxDist;
  const pad = 10;
  const rMinX = Math.min(origin[0], endX) - pad;
  const rMaxX = Math.max(origin[0], endX) + pad;
  const rMinY = Math.min(origin[1], endY) - pad;
  const rMaxY = Math.max(origin[1], endY) + pad;
  const near = coreEdges.filter(
    (e) =>
      !e.road.bridge &&
      e.road.kind !== "pedestrian" &&
      e.maxX >= rMinX &&
      e.minX <= rMaxX &&
      e.maxY >= rMinY &&
      e.minY <= rMaxY,
  );
  if (near.length === 0) return maxDist;
  for (let t = Math.max(1, startAt); t <= maxDist; t += 1) {
    const x = origin[0] + dir[0] * t;
    const y = origin[1] + dir[1] * t;
    for (const e of near) {
      if (distancePointToEdge(x, y, e) < e.road.width / 2 + CLOSURE_CORE_CLEARANCE) {
        return Math.max(0, t - 1);
      }
    }
  }
  return maxDist;
}

function pointNearAny(points: readonly Vec2[], targets: readonly Vec2[], radius: number): boolean {
  if (targets.length === 0) return false;
  for (const target of targets) {
    for (let i = 1; i < points.length; i++) {
      if (distanceToSegment(target[0], target[1], points[i - 1]!, points[i]!) <= radius) {
        return true;
      }
    }
  }
  return false;
}

function buildClosureGraph(
  roads: readonly Road[],
  rect: Rect,
  protectedNames: ReadonlySet<string>,
  protectedPoints: readonly Vec2[],
): {
  edges: ClosureEdge[];
  nodeCoords: Map<string, Vec2>;
  adj: Map<string, { edge: ClosureEdge; to: string }[]>;
} {
  const pieces: { roadIndex: number; road: Road; points: Vec2[] }[] = [];
  roads.forEach((road, roadIndex) => {
    if (road.points.length < 2) return;
    if (road.bridge) {
      const clipped = clipPolyline(road.points, rect);
      if (clipped.length > 0) pieces.push({ roadIndex, road, points: [...road.points] });
    } else {
      for (const piece of clipPolyline(road.points, rect)) {
        if (piece.length >= 2) pieces.push({ roadIndex, road, points: piece });
      }
    }
  });

  // Snap nearly-touching endpoints (e.g. pedestrian cuts or bridge approaches within 1.2 m)
  // onto existing vertices so graph connectivity does not miss tiny rounding gaps.
  const allVerts: { key: string; pt: Vec2 }[] = [];
  const vertSet = new Set<string>();
  for (const p of pieces) {
    for (const pt of p.points) {
      const k = ptKey(pt);
      if (!vertSet.has(k)) {
        vertSet.add(k);
        allVerts.push({ key: k, pt: roundPoint(pt) });
      }
    }
  }
  const endUse = new Map<string, number>();
  for (const p of pieces) {
    for (const k of new Set(p.points.map(ptKey))) endUse.set(k, (endUse.get(k) ?? 0) + 1);
  }
  for (const p of pieces) {
    for (const idx of [0, p.points.length - 1]) {
      const pt = p.points[idx]!;
      if ((endUse.get(ptKey(pt)) ?? 0) > 1 || isOnOrOutsideRect(pt, rect)) continue;
      let best: Vec2 | undefined;
      let bestD = CLOSURE_SNAP_TOL;
      for (const v of allVerts) {
        if (v.key === ptKey(pt)) continue;
        const d = ptDist(pt, v.pt);
        if (d < bestD) {
          bestD = d;
          best = v.pt;
        }
      }
      if (best) p.points[idx] = best;
    }
  }

  // Split every piece at any interior vertex shared by >= 2 pieces so junctions are graph nodes.
  const uses = new Map<string, number>();
  for (const p of pieces) {
    for (const k of new Set(p.points.map(ptKey))) uses.set(k, (uses.get(k) ?? 0) + 1);
  }

  const edges: ClosureEdge[] = [];
  const nodeCoords = new Map<string, Vec2>();
  const adj = new Map<string, { edge: ClosureEdge; to: string }[]>();
  const addAdj = (k: string, edge: ClosureEdge, to: string) => {
    const list = adj.get(k);
    if (list) list.push({ edge, to });
    else adj.set(k, [{ edge, to }]);
  };

  let nextId = 1;
  for (const { roadIndex, road, points } of pieces) {
    let start = 0;
    for (let i = 1; i < points.length; i++) {
      const isLast = i === points.length - 1;
      const shared = (uses.get(ptKey(points[i]!)) ?? 0) >= 2;
      if (!isLast && !shared) continue;
      const sub = dedupeConsecutive(points.slice(start, i + 1).map(roundPoint));
      start = i;
      if (sub.length < 2) continue;
      const len = lineLength(sub);
      if (len < 0.2) continue;
      const p0 = sub[0]!;
      const p1 = sub.at(-1)!;
      const u = ptKey(p0);
      const v = ptKey(p1);
      if (u === v) continue;
      nodeCoords.set(u, p0);
      nodeCoords.set(v, p1);
      const hitsBorder = isOnOrOutsideRect(p0, rect) || isOnOrOutsideRect(p1, rect);
      const isProt =
        Boolean(road.cantilever) ||
        Boolean(road.name && protectedNames.has(road.name)) ||
        pointNearAny(sub, protectedPoints, CLOSURE_PROTECTED_RADIUS);
      const edge: ClosureEdge = {
        id: nextId++,
        roadIndex,
        road,
        points: sub,
        u,
        v,
        length: len,
        hitsBorder,
        protected: isProt,
        ...boxOfPoints(sub),
      };
      edges.push(edge);
      addAdj(u, edge, v);
      addAdj(v, edge, u);
    }
  }

  return { edges, nodeCoords, adj };
}

function peelTwoCore(edges: readonly ClosureEdge[]): Set<number> {
  const active = new Set(edges.map((e) => e.id));
  let changed = true;
  while (changed) {
    changed = false;
    const deg = new Map<string, number>();
    for (const e of edges) {
      if (!active.has(e.id)) continue;
      deg.set(e.u, (deg.get(e.u) ?? 0) + 1);
      deg.set(e.v, (deg.get(e.v) ?? 0) + 1);
    }
    for (const e of edges) {
      if (!active.has(e.id) || e.protected) continue;
      if ((deg.get(e.u) ?? 0) <= 1 || (deg.get(e.v) ?? 0) <= 1) {
        active.delete(e.id);
        changed = true;
      }
    }
  }
  return active;
}

function shortestDistanceToBorder(
  rootKey: string,
  rootEdge: ClosureEdge,
  subEdges: readonly ClosureEdge[],
  adj: ReadonlyMap<string, { edge: ClosureEdge; to: string }[]>,
  nodeCoords: ReadonlyMap<string, Vec2>,
  rect: Rect,
): number {
  const subSet = new Set(subEdges.map((e) => e.id));
  const startNode = rootEdge.u === rootKey ? rootEdge.v : rootEdge.u;
  const dists = new Map<string, number>([
    [rootKey, 0],
    [startNode, rootEdge.length],
  ]);
  const queue = [startNode];
  let best = Infinity;
  if (isOnOrOutsideRect(nodeCoords.get(startNode)!, rect)) {
    best = Math.min(best, rootEdge.length);
  }
  while (queue.length > 0) {
    const cur = queue.shift()!;
    const curD = dists.get(cur)!;
    if (curD >= best) continue;
    for (const { edge, to } of adj.get(cur) ?? []) {
      if (!subSet.has(edge.id) || to === rootKey) continue;
      const nextD = curD + edge.length;
      if (nextD < (dists.get(to) ?? Infinity)) {
        dists.set(to, nextD);
        if (isOnOrOutsideRect(nodeCoords.get(to)!, rect)) {
          best = Math.min(best, nextD);
        } else {
          queue.push(to);
        }
      }
    }
  }
  return best;
}

function stripClearsCore(
  pos: Vec2,
  lateral: Vec2,
  halfW: number,
  coreEdges: readonly ClosureEdge[],
): boolean {
  for (const offset of [-halfW, 0, halfW]) {
    const x = pos[0] + lateral[0] * offset;
    const y = pos[1] + lateral[1] * offset;
    for (const core of coreEdges) {
      if (core.road.bridge || core.road.kind === "pedestrian") continue;
      if (x < core.minX - 10 || x > core.maxX + 10 || y < core.minY - 10 || y > core.maxY + 10) {
        continue;
      }
      if (distancePointToEdge(x, y, core) < core.road.width / 2 + CLOSURE_CORE_CLEARANCE) {
        return false;
      }
    }
  }
  return true;
}

function findAngledRibbonTarget(
  origin: Vec2,
  lateral: Vec2,
  intoClosed: Vec2,
  rect: Rect,
  wallBoxes: readonly PolyBox[],
  existingSpans: readonly [Vec2, Vec2][],
  coreEdges: readonly ClosureEdge[],
): Vec2 | null {
  const candidates: { angle: number; reach: number; startAt: number; allowRect: boolean }[] = [
    ...[0, Math.PI / 12, Math.PI / 6, Math.PI / 4, Math.PI / 3, Math.PI / 2].map((angle) => ({
      angle,
      reach: CLOSURE_MAX_RIBBON_REACH,
      startAt: 1,
      allowRect: true,
    })),
    ...[-Math.PI / 6, -Math.PI / 4].map((angle) => ({
      angle,
      reach: CLOSURE_BACKWARD_WALL_REACH,
      startAt: 0.5,
      allowRect: false,
    })),
  ];

  let bestPt: Vec2 | null = null;
  let bestScore = Infinity;
  for (const { angle, reach, startAt, allowRect } of candidates) {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const dir: Vec2 = [
      lateral[0] * cos + intoClosed[0] * sin,
      lateral[1] * cos + intoClosed[1] * sin,
    ];
    const safeLimit = rayCoreRoadClearLimit(origin, dir, reach, coreEdges, startAt);
    if (safeLimit < 1.5) continue;
    const wallHit = rayPolysHit(origin, dir, safeLimit, wallBoxes);
    const rectHit = allowRect ? rayRectHit(origin, dir, safeLimit, rect) : null;
    const spanHit = raySpansHit(origin, dir, safeLimit, existingSpans);
    const hits = [wallHit, rectHit, spanHit].filter(
      (v): v is number => v !== null && v > 0.5 && v <= reach,
    );
    if (hits.length === 0) continue;
    const hit = Math.min(...hits);
    const score = hit * (1 + 0.75 * Math.abs(Math.sin(angle)));
    if (score < bestScore) {
      bestScore = score;
      const extend = hit === wallHit ? Math.min(safeLimit, hit + CLOSURE_WALL_EMBED) : hit;
      bestPt = [round1(origin[0] + dir[0] * extend), round1(origin[1] + dir[1] * extend)];
    }
  }
  return bestPt;
}

export function buildSmartClosures({
  bounds,
  roads,
  water,
  buildings = [],
  protectedNames = new Set<string>(),
  protectedPoints = [],
  closeInteriorDeadEnds = false,
}: SmartClosuresInput): SmartClosuresResult {
  const rect = innerRect(bounds);
  const crossings = findCrossings(roads, rect);
  const { edges, nodeCoords, adj } = buildClosureGraph(
    roads,
    rect,
    protectedNames,
    protectedPoints,
  );
  const activeIds = peelTwoCore(edges);

  // If the network has no 2-core (e.g. a lone test road or school.json), keep standard perimeter blockades.
  if (activeIds.size === 0) {
    const blockades = placeBlockades(crossings, rect);
    const stoppedRoads = roads.map((road, r) =>
      insertRoadStops(
        road,
        crossings.filter((c) => c.road === r),
      ),
    );
    return {
      roads: stoppedRoads,
      blockades,
      ribbons: [],
      perimeter: perimeterLines(rect, blockades, water, buildings),
      sealedRoadSegments: new Set(),
    };
  }

  const coreEdges = edges.filter((e) => activeIds.has(e.id));
  const coreNodes = new Set<string>();
  const coreMaxWidth = new Map<string, number>();
  for (const e of coreEdges) {
    coreNodes.add(e.u);
    coreNodes.add(e.v);
    coreMaxWidth.set(e.u, Math.max(coreMaxWidth.get(e.u) ?? 0, e.road.width));
    coreMaxWidth.set(e.v, Math.max(coreMaxWidth.get(e.v) ?? 0, e.road.width));
  }

  const wallBoxes: PolyBox[] = [
    ...buildings
      .filter((b) => b.footprint.length >= 3)
      .map((b) => ({
        ring: b.footprint,
        ...boxOfPoints(b.footprint),
      })),
    ...water
      .filter((w) => w.length >= 3)
      .map((w) => ({
        ring: w,
        ...boxOfPoints(w),
      })),
  ];

  const pulledBlockades: BlockadeProp[] = [];
  const ribbons: Vec2[][] = [];
  const existingSpans: [Vec2, Vec2][] = [];
  const sealedCrossings = new Set<number>();
  const sealedRoadSegments = new Set<number>();
  const visitedPeeled = new Set<number>();

  const placeOnRootEdge = (
    rootKey: string,
    rootEdge: ClosureEdge,
    subEdges: readonly ClosureEdge[],
    reachesBorder: boolean,
  ): boolean => {
    const pts = rootEdge.u === rootKey ? rootEdge.points : [...rootEdge.points].reverse();
    const crossW = coreMaxWidth.get(rootKey) ?? rootEdge.road.width;
    const minSetback = Math.max(
      crossW / 2 + (reachesBorder ? 4.0 : 3.0),
      reachesBorder ? 8.0 : 6.5,
    );
    const maxSetback = Math.max(2.5, rootEdge.length - 1.2);
    let setback = Math.min(minSetback, maxSetback);

    // Nudge forward if acute Y-junction overlaps an open 2-core carriageway.
    const halfW = rootEdge.road.width / 2;
    let chosen = pointAtDistance(pts, setback);
    const initialLateral: Vec2 = [-chosen.tangent[1], chosen.tangent[0]];
    if (!stripClearsCore(chosen.point, initialLateral, halfW, coreEdges)) {
      let cleared = false;
      for (let s = setback + 2; s <= Math.min(maxSetback, setback + 16); s += 2) {
        const cand = pointAtDistance(pts, s);
        const candLat: Vec2 = [-cand.tangent[1], cand.tangent[0]];
        if (stripClearsCore(cand.point, candLat, halfW, coreEdges)) {
          setback = s;
          chosen = cand;
          cleared = true;
          break;
        }
      }
      if (!cleared) {
        // If root edge is too short to clear the core junction (e.g. splits immediately), try child edges.
        const farKey = rootEdge.u === rootKey ? rootEdge.v : rootEdge.u;
        const subSet = new Set(subEdges.map((e) => e.id));
        const children = (adj.get(farKey) ?? []).filter(
          ({ edge, to }) => edge.id !== rootEdge.id && subSet.has(edge.id) && to !== rootKey,
        );
        if (children.length > 0 && children.every(({ edge }) => edge.road.kind !== "pedestrian")) {
          return children.every(({ edge }) =>
            placeOnRootEdge(farKey, edge, subEdges, reachesBorder),
          );
        }
        return false;
      }
    }

    if (reachesBorder) {
      const borderDist = shortestDistanceToBorder(
        rootKey,
        rootEdge,
        subEdges,
        adj,
        nodeCoords,
        rect,
      );
      if (
        !isStrictlyInsideRect(chosen.point, rect, 2.5) ||
        borderDist <= setback + CLOSURE_MIN_PULLBACK_SAVING
      ) {
        return false;
      }
    }

    const pos = chosen.point;
    const intoClosed = chosen.tangent;
    const heading = Math.round(Math.atan2(-intoClosed[1] || 0, -intoClosed[0] || 0) * 1000) / 1000;
    // Matches blockadeSpan lateral axis: L = [-sin(heading), cos(heading)].
    const L: Vec2 = [-Math.sin(heading), Math.cos(heading)];
    const baseReach = halfW + PERIMETER_PAVEMENT;
    const reaches: Record<-1 | 1, number> = { "-1": baseReach, "1": baseReach };
    const newRibbons: Vec2[][] = [];

    for (const side of [-1, 1] as const) {
      const dir: Vec2 = [L[0] * side, L[1] * side];
      const safeLimit = rayCoreRoadClearLimit(pos, dir, CLOSURE_MAX_RIBBON_REACH, coreEdges, halfW);
      const wallHit = rayPolysHit(
        pos,
        dir,
        Math.min(safeLimit, CLOSURE_MAX_RIBBON_REACH),
        wallBoxes,
      );
      const rectHit = rayRectHit(pos, dir, Math.min(safeLimit, CLOSURE_MAX_RIBBON_REACH), rect);
      const spanHit = raySpansHit(
        pos,
        dir,
        Math.min(safeLimit, CLOSURE_MAX_RIBBON_REACH),
        existingSpans,
      );
      const stretchCap = Math.min(halfW + CLOSURE_MAX_STRIP_STRETCH, safeLimit);

      const nearestPinch = [wallHit, rectHit, spanHit].filter(
        (v): v is number => v !== null && v >= halfW * 0.5 && v <= stretchCap,
      );
      if (nearestPinch.length > 0) {
        const hit = Math.min(...nearestPinch);
        const extend = hit === wallHit ? Math.min(safeLimit, hit + CLOSURE_WALL_EMBED) : hit;
        reaches[side] = Math.max(Math.min(baseReach, safeLimit), extend);
      } else {
        reaches[side] = Math.min(baseReach + 0.5, Math.max(halfW + 0.5, safeLimit));
        if (reachesBorder) {
          const stripEnd: Vec2 = [
            round1(pos[0] + dir[0] * reaches[side]),
            round1(pos[1] + dir[1] * reaches[side]),
          ];
          const target = findAngledRibbonTarget(
            stripEnd,
            dir,
            intoClosed,
            rect,
            wallBoxes,
            existingSpans,
            coreEdges,
          );
          if (!target) return false;
          if (ptDist(stripEnd, target) >= 1.0) {
            newRibbons.push([stripEnd, target]);
          }
        }
      }
    }

    const leftReach = reaches[1];
    const rightReach = reaches[-1];
    const width = round1(leftReach + rightReach);
    if (width < 2.0) return false;
    const shift = (leftReach - rightReach) / 2;
    const position: Vec2 = [round1(pos[0] + L[0] * shift), round1(pos[1] + L[1] * shift)];
    const blockade: BlockadeProp = {
      kind: "blockade",
      position,
      heading,
      width,
      ...(reachesBorder ? {} : { interior: true as const }),
    };

    // Skip if another pulled blockade already sits right on top of this mouth.
    if (
      pulledBlockades.some(
        (other) => ptDist(other.position, blockade.position) < Math.min(other.width, width) * 0.45,
      )
    ) {
      return false;
    }

    pulledBlockades.push(blockade);
    existingSpans.push(blockadeSpan(blockade));
    for (const ribbon of newRibbons) {
      ribbons.push(ribbon);
      existingSpans.push([ribbon[0]!, ribbon[1]!]);
    }
    return true;
  };

  for (const e of edges) {
    if (activeIds.has(e.id) || visitedPeeled.has(e.id)) continue;
    const uCore = coreNodes.has(e.u);
    const vCore = coreNodes.has(e.v);
    if (uCore === vCore) continue;
    const rootKey = uCore ? e.u : e.v;
    const childKey = uCore ? e.v : e.u;

    // Collect entire dead-end subtree attached via this root edge.
    const subEdges: ClosureEdge[] = [e];
    const subNodes = new Set<string>([childKey]);
    visitedPeeled.add(e.id);
    const queue = [childKey];
    let reachesBorder = e.hitsBorder;
    while (queue.length > 0) {
      const cur = queue.shift()!;
      for (const { edge, to } of adj.get(cur) ?? []) {
        if (activeIds.has(edge.id) || visitedPeeled.has(edge.id)) continue;
        visitedPeeled.add(edge.id);
        subEdges.push(edge);
        if (edge.hitsBorder) reachesBorder = true;
        if (!coreNodes.has(to) && !subNodes.has(to)) {
          subNodes.add(to);
          queue.push(to);
        }
      }
    }

    if (e.road.kind === "pedestrian" || e.road.bridge) continue;
    if (!reachesBorder && !closeInteriorDeadEnds) continue;

    const placed = placeOnRootEdge(rootKey, e, subEdges, reachesBorder);
    if (!placed) continue;

    for (const se of subEdges) sealedRoadSegments.add(se.roadIndex);
    if (reachesBorder) {
      const subRoadSet = new Set(subEdges.map((se) => se.roadIndex));
      const subBorderPts = [...subNodes]
        .map((k) => nodeCoords.get(k)!)
        .filter((p) => isOnOrOutsideRect(p, rect));
      crossings.forEach((c, idx) => {
        if (!subRoadSet.has(c.road)) return;
        const r = roads[c.road]!;
        const a = r.points[c.segment - 1]!;
        const b = r.points[c.segment]!;
        const hitPt: Vec2 = [a[0] + (b[0] - a[0]) * c.t, a[1] + (b[1] - a[1]) * c.t];
        if (subBorderPts.some((bp) => ptDist(bp, hitPt) <= 2.5)) {
          sealedCrossings.add(idx);
        }
      });
    }
  }

  const remainingCrossings = crossings.filter((_, idx) => !sealedCrossings.has(idx));
  const outerBlockades = placeBlockades(remainingCrossings, rect);
  const blockades = [...outerBlockades, ...pulledBlockades];
  const stoppedRoads = roads.map((road, r) =>
    insertRoadStops(
      road,
      remainingCrossings.filter((c) => c.road === r),
    ),
  );
  return {
    roads: stoppedRoads,
    blockades,
    ribbons,
    perimeter: perimeterLines(rect, outerBlockades, water, buildings),
    sealedRoadSegments,
  };
}

function segmentCrossesBlockade(a: Vec2, b: Vec2, span: [Vec2, Vec2]): boolean {
  if (segmentsCross(a, b, span[0], span[1])) return true;
  // Also catch segments ending right on the blockade line.
  const mid: Vec2 = [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5];
  if (distanceToSegment(mid[0], mid[1], span[0], span[1]) < BLOCKADE_DEPTH * 0.5) return true;
  return (
    distanceToSegment(a[0], a[1], span[0], span[1]) < 0.25 ||
    distanceToSegment(b[0], b[1], span[0], span[1]) < 0.25
  );
}

export function uncoveredCrossings(city: Pick<CityData, "roads" | "props" | "bounds">): Vec2[] {
  const blockades = city.props.filter(isBlockade);
  const spans = blockades.map((b) => ({
    blockade: b,
    span: blockadeSpan(b),
    nx: Math.cos(b.heading),
    ny: Math.sin(b.heading),
  }));
  const rect = innerRect(city.bounds);
  const crossings = findCrossings(city.roads, rect);

  // Build adjacency of road segments inside `rect` lazily only if a crossing isn't directly spanned.
  let segAdj: Map<string, { to: string; fromPt: Vec2; toPt: Vec2 }[]> | undefined;
  const ensureGraph = () => {
    if (segAdj) return segAdj;
    segAdj = new Map();
    const add = (k: string, to: string, fromPt: Vec2, toPt: Vec2) => {
      const list = segAdj!.get(k);
      if (list) list.push({ to, fromPt, toPt });
      else segAdj!.set(k, [{ to, fromPt, toPt }]);
    };
    for (const road of city.roads) {
      for (const piece of clipPolyline(road.points, rect)) {
        for (let i = 1; i < piece.length; i++) {
          const p0 = roundPoint(piece[i - 1]!);
          const p1 = roundPoint(piece[i]!);
          const k0 = ptKey(p0);
          const k1 = ptKey(p1);
          if (k0 === k1) continue;
          add(k0, k1, p0, p1);
          add(k1, k0, p1, p0);
        }
      }
    }
    return segAdj;
  };

  const sealedUpstream = (crossingPt: Vec2, innerPt: Vec2): boolean => {
    if (spans.length === 0) return false;
    // Check direct segment from crossing point to inner endpoint first.
    for (const { span, nx, ny } of spans) {
      if (segmentCrossesBlockade(crossingPt, innerPt, span)) {
        const dx = innerPt[0] - crossingPt[0];
        const dy = innerPt[1] - crossingPt[1];
        if (dx * nx + dy * ny > 0) return true;
      }
    }
    const graph = ensureGraph();
    const startKey = ptKey(roundPoint(innerPt));
    const visited = new Set<string>([startKey]);
    const queue = [startKey];
    let hitBack = false;
    while (queue.length > 0) {
      const cur = queue.shift()!;
      for (const { to, fromPt, toPt } of graph.get(cur) ?? []) {
        let blockedEdge = false;
        for (const { blockade, span, nx, ny } of spans) {
          if (!segmentCrossesBlockade(fromPt, toPt, span)) continue;
          const dx = toPt[0] - fromPt[0];
          const dy = toPt[1] - fromPt[1];
          if (dx * nx + dy * ny > 0) {
            hitBack = true;
            blockedEdge = true;
            break;
          }
          // An outer blockade sitting right on `rect` seals another exit of the same closed pocket;
          // only hitting the front of an inward blockade means we reached the playable side.
          if (isOnOrOutsideRect(blockade.position, rect, 1.5)) {
            blockedEdge = true;
            break;
          }
          return false;
        }
        if (blockedEdge || visited.has(to)) continue;
        visited.add(to);
        queue.push(to);
      }
    }
    return hitBack;
  };

  return crossings.flatMap(({ road, segment, t }) => {
    const a = city.roads[road]!.points[segment - 1]!;
    const b = city.roads[road]!.points[segment]!;
    if (spans.some(({ span }) => segmentsCross(a, b, span[0], span[1]))) return [];
    const hitPt: Vec2 = [round1(a[0] + (b[0] - a[0]) * t), round1(a[1] + (b[1] - a[1]) * t)];
    const innerPt = isStrictlyInsideRect(a, rect) ? a : b;
    if (sealedUpstream(hitPt, innerPt)) return [];
    return [hitPt];
  });
}
