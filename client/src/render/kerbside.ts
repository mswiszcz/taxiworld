import { BOT_ROAD_KINDS, type Road, type Vec2 } from "@taxiworld/shared";
import { closestPointOnSegment, distanceToSegment } from "./cityMath.ts";

export const KERB_STEP = 1.2;
const MAX_ROAD_WIDTH = 14;
const JUNCTION_BEARINGS = 16;

interface Nearest {
  distance: number;
  road: Road;
  px: number;
  py: number;
  nx: number;
  ny: number;
}

function nearestSegment(x: number, y: number, roads: readonly Road[]): Nearest | undefined {
  let best: Nearest | undefined;
  for (const road of roads) {
    if (!BOT_ROAD_KINDS.has(road.kind)) continue;
    for (let i = 1; i < road.points.length; i++) {
      const a = road.points[i - 1]!;
      const b = road.points[i]!;
      const distance = distanceToSegment(x, y, a, b);
      if (best && distance >= best.distance) continue;
      const [px, py] = closestPointOnSegment(x, y, a, b);
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      best = { distance, road, px, py, nx: -(b[1] - a[1]) / length, ny: (b[0] - a[0]) / length };
    }
  }
  return best;
}

function onAnyRoad(x: number, y: number, roads: readonly Road[]): boolean {
  for (const road of roads) {
    if (!BOT_ROAD_KINDS.has(road.kind)) continue;
    const half = road.width / 2;
    for (let i = 1; i < road.points.length; i++) {
      const a = road.points[i - 1]!;
      const b = road.points[i]!;
      if (Math.min(a[0], b[0]) - half > x || Math.max(a[0], b[0]) + half < x) continue;
      if (Math.min(a[1], b[1]) - half > y || Math.max(a[1], b[1]) + half < y) continue;
      if (distanceToSegment(x, y, a, b) <= half) return true;
    }
  }
  return false;
}

export function kerbside(
  stop: Vec2,
  roads: readonly Road[],
  isClear: (x: number, y: number) => boolean,
  seed: number,
): Vec2 {
  const [x, y] = stop;
  const near = nearestSegment(x, y, roads);
  if (!near) return stop;
  const half = near.road.width / 2;
  if (near.distance > half || near.road.width > MAX_ROAD_WIDTH) return stop;
  const offset = half + KERB_STEP;
  const sides = seed % 2 === 0 ? [1, -1] : [-1, 1];
  for (const side of sides) {
    const cx = near.px + near.nx * offset * side;
    const cy = near.py + near.ny * offset * side;
    if (Math.hypot(cx - x, cy - y) > offset) continue;
    if (isClear(cx, cy) && !onAnyRoad(cx, cy, roads)) return [cx, cy];
  }
  for (let k = 0; k < JUNCTION_BEARINGS; k++) {
    const angle = ((k + seed) / JUNCTION_BEARINGS) * Math.PI * 2;
    const cx = x + Math.cos(angle) * offset;
    const cy = y + Math.sin(angle) * offset;
    if (isClear(cx, cy) && !onAnyRoad(cx, cy, roads)) return [cx, cy];
  }
  return stop;
}
