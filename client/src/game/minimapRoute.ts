import type { Vec2 } from "@taxiworld/shared";
import { toFramePoint, type MapFrame } from "./minimapMode.ts";

export interface MapRoute {
  points: Vec2[];
  flag: Vec2;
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
  for (const waypoint of waypoints) {
    const point = toFramePoint(frame, waypoint);
    if (rimMargin === undefined || insideDisc(frame, point, rimMargin)) {
      points.push(point);
      continue;
    }
    points.push(edgeCrossing(frame, points[points.length - 1]!, point, rimMargin));
    return { points, flag: points[points.length - 1]! };
  }
  return { points, flag: points[points.length - 1]! };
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
