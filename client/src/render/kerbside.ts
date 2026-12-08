import { BOT_ROAD_KINDS, PICKUP_RADIUS, type Road, type Vec2 } from "@taxiworld/shared";
import { closestPointOnSegment, distanceToSegment } from "./cityMath.ts";

export const KERB_STEP = 1.2;
const KERB_REACH = PICKUP_RADIUS - 0.5;
const RING_STEP = 0.5;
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
  if (!onAnyRoad(x, y, roads)) return stop;
  const standable = (cx: number, cy: number) => isClear(cx, cy) && !onAnyRoad(cx, cy, roads);
  const near = nearestSegment(x, y, roads);
  if (near) {
    const offset = near.road.width / 2 + KERB_STEP;
    for (const side of seed % 2 === 0 ? [1, -1] : [-1, 1]) {
      const cx = near.px + near.nx * offset * side;
      const cy = near.py + near.ny * offset * side;
      if (Math.hypot(cx - x, cy - y) <= KERB_REACH && standable(cx, cy)) return [cx, cy];
    }
  }
  for (let reach = KERB_STEP; reach <= KERB_REACH; reach += RING_STEP) {
    for (let k = 0; k < JUNCTION_BEARINGS; k++) {
      const angle = ((k + seed) / JUNCTION_BEARINGS) * Math.PI * 2;
      const cx = x + Math.cos(angle) * reach;
      const cy = y + Math.sin(angle) * reach;
      if (standable(cx, cy)) return [cx, cy];
    }
  }
  return near ? (roadEdge(stop, near, isClear, seed) ?? stop) : stop;
}

function roadEdge(
  [x, y]: Vec2,
  near: Nearest,
  isClear: (x: number, y: number) => boolean,
  seed: number,
): Vec2 | undefined {
  const half = near.road.width / 2;
  for (let inset = RING_STEP; inset < half; inset += RING_STEP) {
    for (const side of seed % 2 === 0 ? [1, -1] : [-1, 1]) {
      const cx = near.px + near.nx * (half - inset) * side;
      const cy = near.py + near.ny * (half - inset) * side;
      if (Math.hypot(cx - x, cy - y) <= KERB_REACH && isClear(cx, cy)) return [cx, cy];
    }
  }
  return undefined;
}

export function kerbGroup(
  kerb: Vec2,
  count: number,
  roads: readonly Road[],
  isClear: (x: number, y: number) => boolean,
  seed: number,
  gap: number,
): Vec2[] {
  const group: Vec2[] = [kerb];
  if (count <= 1) return group;
  const [x, y] = kerb;
  const near = nearestSegment(x, y, roads);
  const first = seed % 2 === 0 ? 1 : -1;
  const along: Vec2[] = near
    ? [1, -1, 2, -2].map((step) => [near.ny * step * first, -near.nx * step * first])
    : [];
  const around = Array.from({ length: JUNCTION_BEARINGS }, (_, k): Vec2 => {
    const angle = ((k + seed) / JUNCTION_BEARINGS) * Math.PI * 2;
    return [Math.cos(angle), Math.sin(angle)];
  });
  for (const [dx, dy] of [...along, ...around]) {
    const spot: Vec2 = [x + dx * gap, y + dy * gap];
    const spaced = group.every(([gx, gy]) => Math.hypot(spot[0] - gx, spot[1] - gy) >= gap * 0.9);
    if (!spaced || !isClear(spot[0], spot[1]) || onAnyRoad(spot[0], spot[1], roads)) continue;
    group.push(spot);
    if (group.length === count) return group;
  }
  while (group.length < count) group.push(kerb);
  return group;
}
