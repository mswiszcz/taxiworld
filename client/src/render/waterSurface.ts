import { pointInPolygon, type Area, type Vec2 } from "@taxiworld/shared";
import { WATER_LIFT, type CitySurface } from "./cityGeometry.ts";

export function waterSurface(
  areas: readonly Area[],
  surface: Pick<CitySurface, "waterLevel">,
  seaLevel: number,
): (x: number, y: number) => number {
  const bodies: { polygon: Vec2[]; level: number }[] = [];
  for (const { kind, polygon } of areas) {
    if (kind === "water") bodies.push({ polygon, level: surface.waterLevel(polygon) + WATER_LIFT });
  }
  const outside = seaLevel + WATER_LIFT;
  return (x, y) => {
    for (const body of bodies) if (pointInPolygon(x, y, body.polygon)) return body.level;
    return outside;
  };
}
