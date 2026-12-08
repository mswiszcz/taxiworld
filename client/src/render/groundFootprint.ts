import type { Vec2 } from "@taxiworld/shared";
import { distanceToSegment } from "./cityMath.ts";

export interface GroundShape {
  from: Vec2;
  to: Vec2;
  radius: number;
}

const RAIL_HALF_SPAN = 0.8;
const RAIL_THICKNESS = 0.2;

export const disc = (position: Vec2, radius: number): GroundShape => ({
  from: position,
  to: position,
  radius,
});

export const span = (
  position: Vec2,
  heading: number,
  halfLength: number,
  radius: number,
): GroundShape => {
  const dx = Math.cos(heading) * halfLength;
  const dy = Math.sin(heading) * halfLength;
  return {
    from: [position[0] - dx, position[1] - dy],
    to: [position[0] + dx, position[1] + dy],
    radius,
  };
};

export const rail = (position: Vec2, heading: number): GroundShape =>
  span(position, heading, RAIL_HALF_SPAN, RAIL_THICKNESS);

const cross = (o: Vec2, a: Vec2, b: Vec2): number =>
  (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

const crossing = (a: GroundShape, b: GroundShape): boolean =>
  cross(a.from, a.to, b.from) * cross(a.from, a.to, b.to) < 0 &&
  cross(b.from, b.to, a.from) * cross(b.from, b.to, a.to) < 0;

const distanceToShape = (point: Vec2, shape: GroundShape): number =>
  distanceToSegment(point[0], point[1], shape.from, shape.to);

export function shapeGap(a: GroundShape, b: GroundShape): number {
  if (crossing(a, b)) return 0;
  return Math.min(
    distanceToShape(a.from, b),
    distanceToShape(a.to, b),
    distanceToShape(b.from, a),
    distanceToShape(b.to, a),
  );
}

export const occupySameGround = (a: GroundShape, b: GroundShape): boolean =>
  shapeGap(a, b) < a.radius + b.radius;

export interface FootBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export function lowestGround(
  groundAt: (x: number, y: number) => number,
  [x, y]: Vec2,
  heading: number,
  { minX, maxX, minZ, maxZ }: FootBox,
  size: number,
): number {
  const cos = Math.cos(heading) * size;
  const sin = Math.sin(heading) * size;
  let low = groundAt(x, y);
  for (const lx of [minX, maxX]) {
    for (const lz of [minZ, maxZ]) {
      low = Math.min(low, groundAt(x + lx * cos + lz * sin, y + lx * sin - lz * cos));
    }
  }
  return low;
}

export interface GroundFit {
  height: number;
  slopeX: number;
  slopeZ: number;
}

const MAX_SLOPE = 0.3;

const clampSlope = (slope: number): number => Math.max(-MAX_SLOPE, Math.min(MAX_SLOPE, slope));

export function groundFit(
  groundAt: (x: number, y: number) => number,
  [x, y]: Vec2,
  heading: number,
  { minX, maxX, minZ, maxZ }: FootBox,
  size: number,
): GroundFit {
  const cos = Math.cos(heading) * size;
  const sin = Math.sin(heading) * size;
  const at = (lx: number, lz: number) => groundAt(x + lx * cos + lz * sin, y + lx * sin - lz * cos);
  const [a, b, c, d] = [at(minX, minZ), at(maxX, minZ), at(minX, maxZ), at(maxX, maxZ)];
  const spanX = (maxX - minX) * size;
  const spanZ = (maxZ - minZ) * size;
  const slopeX = spanX > 0 ? clampSlope((b + d - a - c) / (2 * spanX)) : 0;
  const slopeZ = spanZ > 0 ? clampSlope((c + d - a - b) / (2 * spanZ)) : 0;
  const middleX = ((minX + maxX) / 2) * size;
  const middleZ = ((minZ + maxZ) / 2) * size;
  return {
    height: (a + b + c + d) / 4 - slopeX * middleX - slopeZ * middleZ,
    slopeX,
    slopeZ,
  };
}
