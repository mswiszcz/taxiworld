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
