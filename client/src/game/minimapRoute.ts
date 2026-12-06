import type { Vec2 } from "@taxiworld/shared";
import { nearestForward, toFrameGround, toFramePoint, type MapFrame } from "./minimapMode.ts";

export interface MapRoute {
  points: Vec2[];
  flag: Vec2;
}

type Rect = [x: number, y: number, width: number, height: number];

const FLAG_CELL = 4;
const FLAG_POLE: Rect = [-1.5, -20, 3, 21];
const FLAG_CLOTH: Rect = [0, -21, FLAG_CELL * 4 + 2, FLAG_CELL * 3 + 2];

export const FLAG_GLYPH = {
  cell: FLAG_CELL,
  pole: FLAG_POLE,
  cloth: FLAG_CLOTH,
  corners: glyphCorners([FLAG_POLE, FLAG_CLOTH]),
};

function glyphCorners(rects: readonly Rect[]): Vec2[] {
  const left = Math.min(...rects.map(([x]) => x));
  const top = Math.min(...rects.map(([, y]) => y));
  const right = Math.max(...rects.map(([x, , width]) => x + width));
  const bottom = Math.max(...rects.map(([, y, , height]) => y + height));
  return [
    [left, top],
    [right, top],
    [right, bottom],
    [left, bottom],
  ];
}

export function insideDisc(frame: MapFrame, [x, y]: Vec2, margin: number): boolean {
  return Math.hypot(x - frame.width / 2, y - frame.height / 2) <= discRadius(frame, margin);
}

export function routeOnMap(
  frame: MapFrame,
  from: Vec2,
  waypoints: readonly Vec2[],
  rimMargin?: number,
): MapRoute {
  const points: Vec2[] = [toFramePoint(frame, from)];
  let previous = from;
  for (const waypoint of waypoints) {
    const point = toFramePoint(frame, inFront(frame, previous, waypoint));
    previous = waypoint;
    if (rimMargin === undefined || insideDisc(frame, point, rimMargin)) {
      points.push(point);
      continue;
    }
    points.push(edgeCrossing(frame, points[points.length - 1]!, point, rimMargin));
    return { points, flag: points[points.length - 1]! };
  }
  return { points, flag: points[points.length - 1]! };
}

export function pinFlag(
  frame: MapFrame,
  flag: Vec2,
  corners: readonly Vec2[],
  margin: number,
): Vec2 {
  const cx = frame.width / 2;
  const cy = frame.height / 2;
  const vx = flag[0] - cx;
  const vy = flag[1] - cy;
  const reach = vx * vx + vy * vy;
  if (reach === 0) return flag;
  const radius = discRadius(frame, margin);
  const share = Math.min(
    1,
    ...corners.map(([kx, ky]) => {
      const along = vx * kx + vy * ky;
      const room = along * along - reach * (kx * kx + ky * ky - radius * radius);
      return Math.max(0, (-along + Math.sqrt(Math.max(0, room))) / reach);
    }),
  );
  return [cx + vx * share, cy + vy * share];
}

function inFront(frame: MapFrame, from: Vec2, to: Vec2): Vec2 {
  const limit = nearestForward(frame);
  const start = toFrameGround(frame, from)[1];
  const end = toFrameGround(frame, to)[1];
  if (end >= limit || start <= limit) return to;
  const t = (start - limit) / (start - end);
  return [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];
}

function discRadius(frame: MapFrame, margin: number): number {
  return Math.min(frame.width, frame.height) / 2 - margin;
}

function edgeCrossing(frame: MapFrame, inside: Vec2, outside: Vec2, margin: number): Vec2 {
  const radius = discRadius(frame, margin);
  const ox = inside[0] - frame.width / 2;
  const oy = inside[1] - frame.height / 2;
  const dx = outside[0] - inside[0];
  const dy = outside[1] - inside[1];
  const a = dx * dx + dy * dy;
  const b = 2 * (ox * dx + oy * dy);
  const c = ox * ox + oy * oy - radius * radius;
  const t = a === 0 ? 0 : (-b + Math.sqrt(Math.max(0, b * b - 4 * a * c))) / (2 * a);
  const clamped = Math.min(1, Math.max(0, t));
  return [inside[0] + dx * clamped, inside[1] + dy * clamped];
}
