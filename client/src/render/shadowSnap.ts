import { Vector3 } from "three";

export const SUN_DIRECTION = new Vector3(-0.45, 0.45, 0.35).normalize();

const RIGHT = new Vector3(0, 1, 0).cross(SUN_DIRECTION).normalize();
const UP = SUN_DIRECTION.clone().cross(RIGHT).normalize();

export function snapToShadowTexels(point: Vector3, span: number, mapSize: number): Vector3 {
  if (mapSize <= 0) return point;
  const texel = span / mapSize;
  const right = point.dot(RIGHT);
  const up = point.dot(UP);
  const depth = point.dot(SUN_DIRECTION);
  return point
    .copy(SUN_DIRECTION)
    .multiplyScalar(depth)
    .addScaledVector(RIGHT, Math.round(right / texel) * texel)
    .addScaledVector(UP, Math.round(up / texel) * texel);
}
