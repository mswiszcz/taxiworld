import {
  PERIMETER_BANK_MARGIN,
  PERIMETER_PAVEMENT,
  PERIMETER_ROAD_STOP,
  findCrossings,
  innerRect,
  insertRoadStops,
  perimeterLines,
  placeBlockades,
  type BlockadeProp,
  type PerimeterCrossing,
  type PerimeterSide,
  type Rect,
  type Road,
  type Vec2,
} from "@taxiworld/shared";
import type { Sourced } from "./props.ts";

export {
  findCrossings,
  innerRect,
  insertRoadStops,
  mergeIntervals,
  perimeterLines,
  perimeterSides,
  placeBlockades,
  uncoveredCrossings,
} from "@taxiworld/shared";

export const PAVEMENT = PERIMETER_PAVEMENT;
export const ROAD_STOP = PERIMETER_ROAD_STOP;
export const BANK_MARGIN = PERIMETER_BANK_MARGIN;

export type Side = PerimeterSide;
export type Crossing = PerimeterCrossing;

export interface Perimeter {
  roads: Sourced<Road>[];
  blockades: BlockadeProp[];
  lines: Vec2[][];
}

export function buildPerimeter(
  bounds: Rect,
  roads: readonly Sourced<Road>[],
  water: readonly Vec2[][],
): Perimeter {
  const rect = innerRect(bounds);
  const crossings = findCrossings(
    roads.map((road) => road.item),
    rect,
  );
  const blockades = placeBlockades(crossings, rect);
  return {
    roads: roads.map((road, r) => ({
      ...road,
      item: insertRoadStops(
        road.item,
        crossings.filter((crossing) => crossing.road === r),
      ),
    })),
    blockades,
    lines: perimeterLines(rect, blockades, water),
  };
}
