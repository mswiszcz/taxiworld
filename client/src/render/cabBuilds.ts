export const BUILD_TTL_SECONDS = 30;

export interface BuildChoice {
  full: string;
  paint: string;
  distance: number;
}

export function fullBuilds(cabs: Iterable<BuildChoice>, limit: number): Set<string> {
  const chosen = new Set<string>();
  const nearest = new Map<string, number>();
  for (const { full, paint, distance } of cabs) {
    if (full === paint) chosen.add(full);
    else nearest.set(full, Math.min(distance, nearest.get(full) ?? Infinity));
  }
  const ranked = [...nearest].sort((a, b) => a[1] - b[1]);
  for (const [key] of ranked.slice(0, limit)) chosen.add(key);
  return chosen;
}

export function staleBuilds(seen: ReadonlyMap<string, number>, now: number): string[] {
  return [...seen].filter(([, at]) => now - at > BUILD_TTL_SECONDS).map(([key]) => key);
}
