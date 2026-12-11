import type { CollisionWorld } from "@taxiworld/shared";
import type { CityGeometry } from "./cityGeometry.ts";
import { ShutZones } from "./eventLayout.ts";
import { podiumKeepouts } from "../game/podiumLayout.ts";
import { fountainSpots, type LandmarkPlan } from "./landmarks.ts";
import { scatterStreetLife, type ScatterCity, type ScatterItem } from "./scatter.ts";

const BIG_LANDMARK_KEEPOUT = 16;
const FOUNTAIN_KEEPOUT = 9;

export function placeStreetLife(
  city: ScatterCity,
  plan: Pick<LandmarkPlan, "models">,
  world: Pick<CollisionWorld, "isBlocked" | "isInWater" | "terrainHeight">,
  shut: ShutZones,
  geometry: Pick<CityGeometry, "crossings" | "trims" | "roadHoles">,
  density: number,
  dressed: boolean,
): ScatterItem[] {
  const keepouts = [
    ...plan.models.map((model) => ({ position: model.position, radius: BIG_LANDMARK_KEEPOUT })),
    ...fountainSpots(city.areas).map((spot) => ({
      position: spot.position,
      radius: FOUNTAIN_KEEPOUT,
    })),
    ...podiumKeepouts(city),
  ];
  const items = scatterStreetLife(
    city,
    {
      isFree: (x, y, r) =>
        !world.isBlocked(x, y, r) && !world.isInWater(x, y) && !shut.contains(x, y, r),
      isWater: (x, y) => world.isInWater(x, y),
      heightAt: (x, y) => world.terrainHeight(x, y),
    },
    density,
    keepouts,
    geometry.crossings,
    dressed,
    geometry.trims.flatMap(({ piece, x, y }) =>
      piece === "trim_portico" || piece.startsWith("trim_shop_") ? [[x, y] as const] : [],
    ),
    geometry.roadHoles,
  );
  const excludes = city.streetProps?.exclude ?? [];
  const filtered =
    excludes.length === 0
      ? items
      : items.filter(
          (item) =>
            !excludes.some(
              (zone) =>
                (!zone.kinds?.length || zone.kinds.includes(item.kind)) &&
                Math.hypot(
                  item.position[0] - zone.position[0],
                  item.position[1] - zone.position[1],
                ) <= zone.radius,
            ),
        );
  const added: ScatterItem[] = (city.streetProps?.add ?? [])
    .filter((prop) => !shut.contains(prop.position[0], prop.position[1], 0.5))
    .map((prop) => ({
      kind: prop.kind,
      position: prop.position,
      heading: prop.heading,
    }));
  return added.length === 0 ? filtered : [...filtered, ...added];
}
