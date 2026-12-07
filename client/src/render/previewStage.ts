import { MathUtils, Vector3 } from "three";
import { stockScale, type CabBounds } from "./cabSize.ts";

export interface PreviewShot {
  eye: Vector3;
  target: Vector3;
}

export const STOCK_SHOT: Readonly<PreviewShot> = {
  eye: new Vector3(8.5, 3.6, 8.5),
  target: new Vector3(0, 0.9, 0),
};
export const PREVIEW_FOV = 35;
const EYE_DISTANCE = STOCK_SHOT.eye.distanceTo(STOCK_SHOT.target);
const STOCK_REACHES = { low: 2.3, high: 2.8 };
const FIGURE_RADIUS = 0.35;
const FIGURE_HEIGHT = 1.9;
const BESIDE_DOOR = new Vector3(0.3, 0, 1.6);
const FIGURE_CLEARANCE = 0.44;

export function previewShot(size: CabBounds, aspect: number): PreviewShot {
  const cabReach = Math.hypot(size.halfLength, size.halfWidth);
  const spot = figureSpot(size);
  const reach = Math.max(cabReach, Math.hypot(spot.x, spot.z) + FIGURE_RADIUS);
  const rise = Math.max(size.height, FIGURE_HEIGHT) / 2;
  const halfFov = Math.atan(Math.tan(MathUtils.degToRad(PREVIEW_FOV / 2)) * aspect);
  const scale = Math.max(
    stockScale(cabReach, STOCK_REACHES),
    Math.hypot(reach, rise) / (EYE_DISTANCE * Math.sin(halfFov)),
  );
  return {
    eye: STOCK_SHOT.eye.clone().multiplyScalar(scale),
    target: STOCK_SHOT.target.clone().multiplyScalar(scale),
  };
}

export function figureSpot({ halfWidth }: CabBounds): Vector3 {
  return BESIDE_DOOR.clone().setZ(Math.max(BESIDE_DOOR.z, halfWidth + FIGURE_CLEARANCE));
}
