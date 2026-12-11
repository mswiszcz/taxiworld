import type { CityData, Vec2 } from "@taxiworld/shared";

export function innerSpawnPoints(
  points: Vec2[],
  bounds: CityData["bounds"],
  margin: number,
): Vec2[] {
  const inner = points.filter(
    ([x, y]) =>
      x - bounds.minX >= margin &&
      bounds.maxX - x >= margin &&
      y - bounds.minY >= margin &&
      bounds.maxY - y >= margin,
  );
  return inner.length > 0 ? inner : points;
}

export function farthestPoint(
  points: readonly Vec2[],
  taken: readonly Vec2[],
  random: () => number,
): Vec2 | undefined {
  if (taken.length === 0) {
    const seed = points[Math.floor(random() * points.length)];
    return seed && farthestPoint(points, [seed], random);
  }
  let farthest: Vec2 | undefined;
  let widest = -1;
  for (const point of points) {
    const gap = Math.min(...taken.map(([x, y]) => Math.hypot(point[0] - x, point[1] - y)));
    if (gap > widest) {
      widest = gap;
      farthest = point;
    }
  }
  return farthest;
}

export function selectClusterCenters(
  candidates: readonly Vec2[],
  maxClusters: number,
  minSpacing: number,
): Vec2[] {
  if (maxClusters <= 0 || candidates.length === 0) return [];
  const selected: Vec2[] = [];
  for (const point of candidates) {
    if (selected.length >= maxClusters) break;
    if (selected.every(([x, y]) => Math.hypot(point[0] - x, point[1] - y) >= minSpacing)) {
      selected.push(point);
    }
  }
  while (selected.length < maxClusters && selected.length < candidates.length) {
    let best: Vec2 | undefined;
    let widest = -1;
    for (const point of candidates) {
      if (selected.includes(point)) continue;
      const gap = Math.min(...selected.map(([x, y]) => Math.hypot(point[0] - x, point[1] - y)));
      if (gap > widest) {
        widest = gap;
        best = point;
      }
    }
    if (!best) break;
    selected.push(best);
  }
  return selected;
}

export function pickClusterSpawn(
  spawns: readonly Vec2[],
  center: Vec2,
  taken: readonly Vec2[],
  clusterRadius: number,
  minSpacing: number,
  random: () => number,
): Vec2 | undefined {
  if (spawns.length === 0) return undefined;
  const minDist = (point: Vec2) =>
    taken.length === 0
      ? Infinity
      : Math.min(...taken.map(([x, y]) => Math.hypot(point[0] - x, point[1] - y)));

  const tight = spawns.filter(
    (point) =>
      Math.hypot(point[0] - center[0], point[1] - center[1]) <= clusterRadius &&
      minDist(point) >= minSpacing,
  );
  if (tight.length > 0) return tight[Math.floor(random() * tight.length)];

  const wide = spawns.filter(
    (point) =>
      Math.hypot(point[0] - center[0], point[1] - center[1]) <= clusterRadius * 1.5 &&
      minDist(point) >= minSpacing,
  );
  if (wide.length > 0) return wide[Math.floor(random() * wide.length)];

  const inRadius = spawns.filter(
    (point) => Math.hypot(point[0] - center[0], point[1] - center[1]) <= clusterRadius,
  );
  const pool = inRadius.length > 0 ? inRadius : spawns;
  let best = pool[0]!;
  let bestGap = minDist(best);
  for (let i = 1; i < pool.length; i++) {
    const candidate = pool[i]!;
    const gap = minDist(candidate);
    if (gap > bestGap) {
      bestGap = gap;
      best = candidate;
    }
  }
  return best;
}
