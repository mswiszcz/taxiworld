import type { BlockadeProp, CityData, Prop, Vec2 } from "./city.ts";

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
