import { ShapeUtils, Vector2 } from "three";
import type { Vec2 } from "@taxiworld/shared";
import { direction, lerp } from "../cityMath.ts";
import type { FacadeStyle } from "../facades.ts";

export const PITCH_SLOPE = 0.75;

const PITCH_MAX_INSET = 5;

const PITCH_RIDGE = 0.3;

const MANSARD_RISE = 2.4;

const MANSARD_INSET = 1.3;

const ROOF_MAX_CORNERS = 12;

const ROOF_TRIES = 3;
const CONVEX_SLACK = 1e-6;
const EAVE_SLACK = 0.5;

export interface PitchedRoof {
  ring: Vec2[];
  rise: number;
}

export function roofOutline(
  ring: readonly Vec2[],
  party: ReadonlySet<number>,
  shape: FacadeStyle["roofShape"],
): PitchedRoof | undefined {
  if (shape === "flat" || ring.length > ROOF_MAX_CORNERS) return undefined;
  const half = minimumWidth(ring, party) / 2;
  if (!Number.isFinite(half)) return undefined;
  let inset =
    shape === "pitched"
      ? Math.min(PITCH_MAX_INSET, half - PITCH_RIDGE)
      : Math.min(MANSARD_INSET, half * 0.5);
  for (let attempt = 0; attempt < ROOF_TRIES && inset > 0.4; attempt++, inset *= 0.6) {
    const inner = insetRing(
      ring,
      ring.map((_, i) => (party.has(i) ? 0 : inset)),
    );
    if (!inner || !sameShape(ring, inner)) continue;
    return { ring: inner, rise: shape === "pitched" ? inset * PITCH_SLOPE : MANSARD_RISE };
  }
  return undefined;
}

function minimumWidth(ring: readonly Vec2[], party: ReadonlySet<number>): number {
  let width = Infinity;
  for (let i = 0; i < ring.length; i++) {
    if (party.has(i)) continue;
    const a = ring[i]!;
    const [dx, dy] = direction(a, ring[(i + 1) % ring.length]!);
    const reach = ring.reduce(
      (max, p) => Math.max(max, (p[0] - a[0]) * -dy + (p[1] - a[1]) * dx),
      0,
    );
    if (reach > 1e-3) width = Math.min(width, reach);
  }
  return width;
}

export function insetRing(ring: readonly Vec2[], distances: readonly number[]): Vec2[] | undefined {
  const n = ring.length;
  const units = ring.map((a, i) => direction(a, ring[(i + 1) % n]!));
  const result: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    const j = (i - 1 + n) % n;
    const [ux, uy] = units[j]!;
    const [vx, vy] = units[i]!;
    const ax = ring[i]![0] - uy * distances[j]!;
    const ay = ring[i]![1] + ux * distances[j]!;
    const bx = ring[i]![0] - vy * distances[i]!;
    const by = ring[i]![1] + vx * distances[i]!;
    const cross = ux * vy - uy * vx;
    if (Math.abs(cross) < 1e-6) {
      if (Math.abs(distances[i]! - distances[j]!) > 1e-6) return undefined;
      result.push([bx, by]);
      continue;
    }
    const s = ((bx - ax) * vy - (by - ay) * vx) / cross;
    result.push([ax + ux * s, ay + uy * s]);
  }
  return result;
}

export function sameShape(ring: readonly Vec2[], inner: readonly Vec2[]): boolean {
  if (selfCrossing(inner)) return false;
  return ring.every((a, i) => {
    const b = ring[(i + 1) % ring.length]!;
    const p = inner[i]!;
    const q = inner[(i + 1) % inner.length]!;
    return (q[0] - p[0]) * (b[0] - a[0]) + (q[1] - p[1]) * (b[1] - a[1]) > -1e-6;
  });
}

function selfCrossing(ring: readonly Vec2[]): boolean {
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      if (segmentsCross(ring[i]!, ring[(i + 1) % n]!, ring[j]!, ring[(j + 1) % n]!)) return true;
    }
  }
  return false;
}

function segmentsCross(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
  const side = (p: Vec2, q: Vec2, r: Vec2) =>
    (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
}

export type HeightOnRoof = (x: number, y: number) => number | undefined;

export type RoofPoint = readonly [Vec2, number];

export interface RoofFace {
  edge: number;
  points: RoofPoint[];
}

export function roofFaces(
  ring: readonly Vec2[],
  party: ReadonlySet<number>,
  inner: readonly Vec2[],
  eaves: number,
  ridge: number,
): RoofFace[] {
  const slopes = ring.flatMap((a, i): RoofFace[] => {
    if (party.has(i)) return [];
    const j = (i + 1) % ring.length;
    return [
      {
        edge: i,
        points: [
          [a, eaves],
          [ring[j]!, eaves],
          [inner[j]!, ridge],
          [inner[i]!, ridge],
        ],
      },
    ];
  });
  const cap = ShapeUtils.triangulateShape(
    inner.map(([x, y]) => new Vector2(x, y)),
    [],
  ).map((triangle): RoofFace => {
    const [a, b, c] = triangle.map((k) => inner[k]!) as [Vec2, Vec2, Vec2];
    const upward = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0;
    return { edge: -1, points: (upward ? [a, b, c] : [a, c, b]).map((p) => [p, ridge]) };
  });
  return [...slopes, ...cap];
}

export function splitFace(
  points: readonly RoofPoint[],
  [a, b]: readonly [Vec2, Vec2],
  cuts: readonly number[],
): RoofPoint[][] {
  const axis = direction(a, b);
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const along = ([[x, y]]: RoofPoint) => (x - a[0]) * axis[0] + (y - a[1]) * axis[1];
  const overEave = points.every(
    (point) => along(point) > -EAVE_SLACK && along(point) < length + EAVE_SLACK,
  );
  if (!overEave || !convex(points)) return [[...points]];
  const bounds = [-Infinity, ...cuts.map((at) => at * length), Infinity];
  return bounds.slice(1).map((high, k) =>
    keepSide(
      keepSide(points, (point) => along(point) - bounds[k]!),
      (point) => high - along(point),
    ),
  );
}

function convex(points: readonly RoofPoint[]): boolean {
  const turns = points.map(([p], k) => {
    const [q] = points[(k + 1) % points.length]!;
    const [r] = points[(k + 2) % points.length]!;
    return (q[0] - p[0]) * (r[1] - q[1]) - (q[1] - p[1]) * (r[0] - q[0]);
  });
  return (
    turns.every((turn) => turn >= -CONVEX_SLACK) || turns.every((turn) => turn <= CONVEX_SLACK)
  );
}

function keepSide(points: readonly RoofPoint[], side: (point: RoofPoint) => number): RoofPoint[] {
  return points.flatMap((p, k) => {
    const q = points[(k + 1) % points.length]!;
    const [sp, sq] = [side(p), side(q)];
    const kept: RoofPoint[] = sp >= 0 ? [p] : [];
    if (sp >= 0 !== sq >= 0) {
      const t = sp / (sp - sq);
      kept.push([[lerp(p[0][0], q[0][0], t), lerp(p[0][1], q[0][1], t)], lerp(p[1], q[1], t)]);
    }
    return kept;
  });
}

export function surfaceUnder(faces: readonly RoofFace[]): HeightOnRoof {
  const triangles = faces.flatMap(({ points }) =>
    (points.length === 3 ? [0] : [0, 1]).map(
      (k) => [points[0]!, points[k + 1]!, points[k + 2]!] as const,
    ),
  );
  return (x, y) => {
    let best: number | undefined;
    for (const [[[ax, ay], ah], [[bx, by], bh], [[cx, cy], ch]] of triangles) {
      const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      if (Math.abs(area) < 1e-9) continue;
      const u = ((cx - bx) * (y - by) - (cy - by) * (x - bx)) / area;
      const v = ((ax - cx) * (y - cy) - (ay - cy) * (x - cx)) / area;
      const w = 1 - u - v;
      if (Math.min(u, v, w) < -1e-6) continue;
      const height = u * ah + v * bh + w * ch;
      best = best === undefined ? height : Math.max(best, height);
    }
    return best;
  };
}

export interface RoofDeck {
  height: number;
  heightAt: HeightOnRoof;
}
