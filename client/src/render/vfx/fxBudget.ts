export const FX_PRIORITY = ["delivery", "pickup", "boost", "drift", "ambient"] as const;
export type FxCategory = (typeof FX_PRIORITY)[number];

export interface FxCost {
  calls: number;
  triangles: number;
}

export interface FxDemand extends FxCost {
  category: FxCategory;
  growth: number;
}

export interface FxGrant {
  shown: boolean;
  triangles: number;
}

export interface LodBand {
  within: number;
  share: number;
}

export function allocate(limits: FxCost, demands: readonly FxDemand[], grants: FxGrant[]): void {
  let calls = limits.calls;
  let triangles = limits.triangles;
  for (const category of FX_PRIORITY) {
    const everything = category === "delivery";
    for (let i = 0; i < demands.length; i++) {
      const demand = demands[i]!;
      if (demand.category !== category) continue;
      const grant = grants[i]!;
      const idle = demand.calls === 0 && demand.triangles === 0;
      const shrinkable = demand.growth > 0;
      const fits = everything || idle || demand.calls <= calls;
      const room = everything ? demand.triangles : Math.min(demand.triangles, triangles);
      grant.shown = fits && (shrinkable || room >= demand.triangles);
      grant.triangles = grant.shown ? room : 0;
      if (!grant.shown) continue;
      calls = Math.max(0, calls - demand.calls);
      triangles = Math.max(0, triangles - room);
    }
  }
  for (const category of FX_PRIORITY) {
    for (let i = 0; i < demands.length; i++) {
      const grant = grants[i]!;
      if (demands[i]!.category !== category || !grant.shown) continue;
      const extra = Math.min(demands[i]!.growth, triangles);
      grant.triangles += extra;
      triangles -= extra;
    }
  }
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
