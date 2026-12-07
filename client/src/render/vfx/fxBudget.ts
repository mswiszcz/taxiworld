export const FX_PRIORITY = ["delivery", "pickup", "boost", "drift", "ambient"] as const;
export type FxCategory = (typeof FX_PRIORITY)[number];

export interface FxCost {
  calls: number;
  triangles: number;
}

export interface FxDemand extends FxCost {
  category: FxCategory;
  growth: number;
  need?: number;
}

export interface FxGrant {
  shown: boolean;
  triangles: number;
}

export type FxRooms = Record<FxCategory, boolean>;

export interface LodBand {
  within: number;
  share: number;
}

export function allocate(
  limits: FxCost,
  demands: readonly FxDemand[],
  grants: FxGrant[],
  rooms?: FxRooms,
): void {
  let calls = limits.calls;
  let triangles = limits.triangles;
  for (const category of FX_PRIORITY) {
    const everything = category === "delivery";
    if (rooms) rooms[category] = everything || calls >= 1;
    for (let i = 0; i < demands.length; i++) {
      const demand = demands[i]!;
      if (demand.category !== category) continue;
      const grant = grants[i]!;
      const idle = demand.calls === 0 && demand.triangles === 0;
      const shrinkable = demand.growth > 0;
      const needed = idle ? (demand.need ?? 1) : demand.calls;
      const fits = everything || needed <= calls;
      const room = everything ? demand.triangles : Math.min(demand.triangles, triangles);
      grant.shown = fits && (shrinkable || idle || room >= demand.triangles);
      grant.triangles = grant.shown || shrinkable ? room : 0;
      calls = Math.max(0, calls - demand.calls);
      triangles = Math.max(0, triangles - demand.triangles);
    }
  }
  for (const category of FX_PRIORITY) {
    let served = 0;
    for (;;) {
      let smallest = -1;
      for (let i = 0; i < demands.length; i++) {
        const demand = demands[i]!;
        if (demand.category !== category || demand.growth <= 0 || (served & (1 << i)) !== 0)
          continue;
        if (smallest < 0 || demand.growth < demands[smallest]!.growth) smallest = i;
      }
      if (smallest < 0) break;
      served |= 1 << smallest;
      const extra = Math.min(demands[smallest]!.growth, triangles);
      grants[smallest]!.triangles += extra;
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
