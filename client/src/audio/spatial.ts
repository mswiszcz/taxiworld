export interface SpatialCue {
  gain: number;
  pan: number;
  cutoff: number;
}

export const DEFAULT_WORLD_RANGE = 50;
export const SPATIAL_NEAR = 8;
export const MAX_PAN = 0.75;
export const NEAR_CUTOFF = 14000;
export const FAR_CUTOFF = 1400;

export function spatialCue(
  dx: number,
  dy: number,
  forwardX: number,
  forwardY: number,
  maxDistance = DEFAULT_WORLD_RANGE,
): SpatialCue | undefined {
  const distance = Math.hypot(dx, dy);
  if (!Number.isFinite(distance) || maxDistance <= SPATIAL_NEAR || distance >= maxDistance) {
    return undefined;
  }
  const t = Math.max(0, (distance - SPATIAL_NEAR) / (maxDistance - SPATIAL_NEAR));
  const gain = (1 - t) * (1 - t);
  const cutoff = NEAR_CUTOFF + (FAR_CUTOFF - NEAR_CUTOFF) * t;
  const forwardLength = Math.hypot(forwardX, forwardY);
  let pan = 0;
  if (forwardLength > 1e-6 && distance > 0.5) {
    const fx = forwardX / forwardLength;
    const fy = forwardY / forwardLength;
    // Right vector in (east=x, north=y) plane is (fy, -fx).
    const rightDot = (dx * fy - dy * fx) / distance;
    pan = Math.max(-MAX_PAN, Math.min(MAX_PAN, rightDot * MAX_PAN));
  }
  return { gain, pan, cutoff };
}

export function distanceCue(
  distance: number,
  maxDistance = DEFAULT_WORLD_RANGE,
): SpatialCue | undefined {
  return spatialCue(distance, 0, 1, 0, maxDistance);
}
