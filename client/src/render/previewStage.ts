import { Vector3 } from "three";
import { STOCK_HEIGHTS, stockScale, type CabBounds } from "./cabSize.ts";

export interface PreviewShot {
  eye: Vector3;
  target: Vector3;
}

export const STOCK_SHOT: Readonly<PreviewShot> = {
  eye: new Vector3(8.5, 3.6, 8.5),
  target: new Vector3(0, 0.9, 0),
};
const STOCK_REACHES = { low: 2.3, high: 2.8 };
const BESIDE_DOOR = new Vector3(0.3, 0, 1.6);
const FIGURE_CLEARANCE = 0.44;

export function previewShot({ height, halfWidth, halfLength }: CabBounds): PreviewShot {
  const scale = Math.max(
    stockScale(height, STOCK_HEIGHTS),
    stockScale(Math.hypot(halfLength, halfWidth), STOCK_REACHES),
  );
  return {
    eye: STOCK_SHOT.eye.clone().multiplyScalar(scale),
    target: STOCK_SHOT.target.clone().multiplyScalar(scale),
  };
}

export function figureSpot({ halfWidth }: CabBounds): Vector3 {
  return BESIDE_DOOR.clone().setZ(Math.max(BESIDE_DOOR.z, halfWidth + FIGURE_CLEARANCE));
}
