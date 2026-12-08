import type { Color } from "three";
import type { Vec2 } from "@taxiworld/shared";
import { BAY_METRES, wallLayout } from "../facadeAtlas.ts";
import { ATLAS_ROWS, NO_ATLAS, type WallSurface } from "../facades.ts";
import { PLAIN, type Quad } from "../buildings/quads.ts";
import type { RoofPoint } from "../buildings/roofShape.ts";

export const DORMER_RISE = 35;

const EPSILON = 1e-6;
const MIN_PIECE = 0.05;
const DORMER_HEAD = 0.9;

export interface SlopeFace {
  eave: [Vec2, Vec2];
  eaveHeight: number;
  break: [Vec2, Vec2];
  breakHeight: number;
  along0: number;
  bay: number;
  color: Color;
  surface: WallSurface;
}

export function dormerFace(face: SlopeFace): Quad[] | undefined {
  const [e0, e1] = face.eave;
  const [b0, b1] = face.break;
  const length = Math.hypot(e1[0] - e0[0], e1[1] - e0[1]);
  if (length < EPSILON) return undefined;
  const [dx, dy] = [(e1[0] - e0[0]) / length, (e1[1] - e0[1]) / length];
  const along = ([x, y]: Vec2) => (x - e0[0]) * dx + (y - e0[1]) * dy;
  const across = ([x, y]: Vec2) => (x - e0[0]) * -dy + (y - e0[1]) * dx;
  const [t0, t1] = [along(b0), along(b1)];
  if (t1 - t0 < EPSILON) return undefined;
  const low = Math.max(0, t0);
  const high = Math.min(length, t1);
  const first = Math.ceil((low - face.along0) / face.bay - EPSILON);
  const last = Math.floor((high - face.along0) / face.bay + EPSILON);
  if (last <= first) return undefined;
  const s0 = face.along0 + first * face.bay;
  const s1 = face.along0 + last * face.bay;
  const stretch = BAY_METRES / face.bay;

  const eaveAt = (s: number): Vec2 => [e0[0] + dx * s, e0[1] + dy * s];
  const corner = (p: Vec2, h: number): [number, number, number] => [p[0], h, -p[1]];
  const uvOf = (p: Vec2, h: number): [number, number] => [
    (along(p) - face.along0) * stretch,
    Math.hypot(across(p), h - face.eaveHeight),
  ];
  const piece = (points: readonly [Vec2, number][], facade: [number, number]): Quad => ({
    corners: points.map(([p, h]) => corner(p, h)),
    uv: points.map(([p, h]) => uvOf(p, h)),
    color: face.color,
    facade,
    surface: face.surface,
  });
  const [eaveH, breakH] = [face.eaveHeight, face.breakHeight];
  const snap = (s: number, end: Vec2): Vec2 => {
    const m = eaveAt(s);
    return Math.hypot(end[0] - m[0], end[1] - m[1]) <= MIN_PIECE ? end : m;
  };
  const breakAt = (s: number): Vec2 => {
    const k = (s - t0) / (t1 - t0);
    return [b0[0] + (b1[0] - b0[0]) * k, b0[1] + (b1[1] - b0[1]) * k];
  };
  const head = (s: number): [Vec2, number] => {
    const [m, b] = [eaveAt(s), breakAt(s)];
    return [
      [m[0] + (b[0] - m[0]) * DORMER_HEAD, m[1] + (b[1] - m[1]) * DORMER_HEAD],
      eaveH + (breakH - eaveH) * DORMER_HEAD,
    ];
  };
  const [m0, m1] = [snap(s0, e0), snap(s1, e1)];
  const [flush0, flush1] = [m0 === e0, m1 === e1];
  const [q0, q1] = [head(s0), head(s1)];
  const c0: [Vec2, number] = flush0 ? [b0, breakH] : q0;
  const c1: [Vec2, number] = flush1 ? [b1, breakH] : q1;
  const ridge: [Vec2, number][] = [c0, c1, [b1, breakH], [b0, breakH]];
  const crown = ridge.filter(([p], k) => ridge.findIndex(([q]) => q === p) === k);
  return [
    ...(flush0 ? [] : [piece([[e0, eaveH], [m0, eaveH], q0, [b0, breakH]], PLAIN)]),
    piece([[m0, eaveH], [m1, eaveH], c1, c0], [ATLAS_ROWS.dormer, NO_ATLAS]),
    ...(crown.length > 2 ? [piece(crown, PLAIN)] : []),
    ...(flush1 ? [] : [piece([[m1, eaveH], [e1, eaveH], [b1, breakH], q1], PLAIN)]),
  ];
}

export function slopeDormers(
  points: readonly RoofPoint[],
  [a, b]: [Vec2, Vec2],
  color: Color,
  surface: WallSurface,
): Quad[] | undefined {
  const heights = points.map(([, h]) => h);
  const [low, high] = [Math.min(...heights), Math.max(...heights)];
  const wall = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (points.length !== 4 || high - low < EPSILON || wall < EPSILON) return undefined;
  const [dx, dy] = [(b[0] - a[0]) / wall, (b[1] - a[1]) / wall];
  const along = ([x, y]: Vec2) => (x - a[0]) * dx + (y - a[1]) * dy;
  const line = (h: number) =>
    points
      .filter(([, height]) => Math.abs(height - h) < EPSILON)
      .map(([p]) => p)
      .sort((p, q) => along(p) - along(q));
  const [eave, top] = [line(low), line(high)];
  if (eave.length !== 2 || top.length !== 2) return undefined;
  const layout = wallLayout(wall);
  if (layout.bays === 0) return undefined;
  return dormerFace({
    eave: [eave[0]!, eave[1]!],
    eaveHeight: low,
    break: [top[0]!, top[1]!],
    breakHeight: high,
    along0: layout.margin - along(eave[0]!),
    bay: layout.width,
    color,
    surface,
  });
}
