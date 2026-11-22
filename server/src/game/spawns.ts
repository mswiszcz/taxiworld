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
