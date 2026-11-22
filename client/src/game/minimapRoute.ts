import type { Vec2 } from "@taxiworld/shared";

export interface MapView {
  centre: Vec2;
  metresPerPixel: number;
  size: number;
}

export function toMapPoint(view: MapView, [x, y]: Vec2): Vec2 {
  const half = view.size / 2;
  return [
    half + (x - view.centre[0]) / view.metresPerPixel,
    half - (y - view.centre[1]) / view.metresPerPixel,
  ];
}

export function clampToDisc(point: Vec2, size: number, margin: number): Vec2 {
  const half = size / 2;
  const radius = half - margin;
  const dx = point[0] - half;
  const dy = point[1] - half;
  const distance = Math.hypot(dx, dy);
  if (distance <= radius) return point;
  return [half + (dx / distance) * radius, half + (dy / distance) * radius];
}

export interface MapRoute {
  points: Vec2[];
  flag: Vec2;
  pinned: boolean;
}

export function routeOnMap(view: MapView, waypoints: readonly Vec2[], margin: number): MapRoute {
  const radius = view.size / 2 - margin;
  const half = view.size / 2;
  const points: Vec2[] = [[half, half]];
  for (const waypoint of waypoints) {
    const point = toMapPoint(view, waypoint);
    const previous = points[points.length - 1]!;
    if (Math.hypot(point[0] - half, point[1] - half) <= radius) {
      points.push(point);
      continue;
    }
    points.push(edgeCrossing(previous, point, half, radius));
    return { points, flag: points[points.length - 1]!, pinned: true };
  }
  return { points, flag: points[points.length - 1]!, pinned: false };
}

function edgeCrossing(inside: Vec2, outside: Vec2, half: number, radius: number): Vec2 {
  const ox = inside[0] - half;
  const oy = inside[1] - half;
  const dx = outside[0] - inside[0];
  const dy = outside[1] - inside[1];
  const a = dx * dx + dy * dy;
  const b = 2 * (ox * dx + oy * dy);
  const c = ox * ox + oy * oy - radius * radius;
  const t = a === 0 ? 0 : (-b + Math.sqrt(Math.max(0, b * b - 4 * a * c))) / (2 * a);
  const clamped = Math.min(1, Math.max(0, t));
  return [inside[0] + dx * clamped, inside[1] + dy * clamped];
}
