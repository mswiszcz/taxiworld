export const FX_PRIORITY = ["delivery", "pickup", "boost", "drift", "ambient"] as const;
export type FxCategory = (typeof FX_PRIORITY)[number];

export interface FxCost {
  calls: number;
  triangles: number;
}

export interface LodBand {
  within: number;
  share: number;
}

export function lodShare(distance: number, bands: readonly LodBand[]): number {
  for (const band of bands) if (distance <= band.within) return band.share;
  return 0;
}

export function projectedShare(
  radius: number,
  distance: number,
  tanHalfFov: number,
  aspect: number,
): number {
  if (distance <= 0) return 1;
  const viewHeight = 2 * distance * tanHalfFov;
  return Math.min(1, (Math.PI * radius * radius) / (aspect * viewHeight * viewHeight));
}

export function coverageScale(covered: number, cap: number): number {
  return covered <= cap ? 1 : Math.sqrt(cap / covered);
}
