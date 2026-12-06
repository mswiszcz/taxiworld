import type { Color } from "three";
import type { Vec2 } from "@taxiworld/shared";
import { BAY_METRES, wallSpan } from "../facadeAtlas.ts";
import { ATLAS_ROWS, NO_ATLAS, type WallSurface } from "../facades.ts";
import { PLAIN, type Quad } from "../buildings/quads.ts";
import type { RoofPoint } from "../buildings/roofShape.ts";

const EPSILON = 1e-6;
const MIN_PIECE = 1e-3;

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
  const breakAt = (s: number): Vec2 => {
    const t = (s - t0) / (t1 - t0);
    return [b0[0] + (b1[0] - b0[0]) * t, b0[1] + (b1[1] - b0[1]) * t];
  };
  const corner = (p: Vec2, h: number): [number, number, number] => [p[0], h, -p[1]];
  const uvOf = (p: Vec2, h: number): [number, number] => [
    (along(p) - face.along0) * stretch,
    Math.hypot(across(p), h - face.eaveHeight),
  ];
  const piece = (points: [Vec2, Vec2, Vec2, Vec2], facade: [number, number]): Quad => {
    const heights = [face.eaveHeight, face.eaveHeight, face.breakHeight, face.breakHeight];
    return {
      corners: points.map((p, k) => corner(p, heights[k]!)),
      uv: points.map((p, k) => uvOf(p, heights[k]!)),
      color: face.color,
      facade,
      surface: face.surface,
    };
  };
  const spread = ([p, q, r, s]: [Vec2, Vec2, Vec2, Vec2]) =>
    Math.max(Math.hypot(q[0] - p[0], q[1] - p[1]), Math.hypot(r[0] - s[0], r[1] - s[1]));

  const left: [Vec2, Vec2, Vec2, Vec2] = [e0, eaveAt(s0), breakAt(s0), b0];
  const middle: [Vec2, Vec2, Vec2, Vec2] = [eaveAt(s0), eaveAt(s1), breakAt(s1), breakAt(s0)];
  const right: [Vec2, Vec2, Vec2, Vec2] = [eaveAt(s1), e1, b1, breakAt(s1)];
  return [
    ...(spread(left) > MIN_PIECE ? [piece(left, PLAIN)] : []),
    piece(middle, [ATLAS_ROWS.dormer, NO_ATLAS]),
    ...(spread(right) > MIN_PIECE ? [piece(right, PLAIN)] : []),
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
  return dormerFace({
    eave: [eave[0]!, eave[1]!],
    eaveHeight: low,
    break: [top[0]!, top[1]!],
    breakHeight: high,
    along0: -along(eave[0]!),
    bay: (wall * BAY_METRES) / wallSpan(wall),
    color,
    surface,
  });
}
