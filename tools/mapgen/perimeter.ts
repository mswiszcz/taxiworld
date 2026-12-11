import {
  PERIMETER_BANK_MARGIN,
  PERIMETER_PAVEMENT,
  PERIMETER_ROAD_STOP,
  buildSmartClosures,
  type BlockadeProp,
  type PerimeterCrossing,
  type PerimeterSide,
  type Rect,
  type Road,
  type Vec2,
} from "@taxiworld/shared";
import type { Sourced } from "./props.ts";

export {
  buildSmartClosures,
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
  ribbons: Vec2[][];
  lines: Vec2[][];
  sealedRoads: Set<number>;
}

export interface BuildPerimeterOptions {
  buildings?: readonly { footprint: readonly Vec2[] }[];
  protectedNames?: ReadonlySet<string>;
  protectedPoints?: readonly Vec2[];
  closeInteriorDeadEnds?: boolean;
}

export function buildPerimeter(
  bounds: Rect,
  roads: readonly Sourced<Road>[],
  water: readonly Vec2[][],
  options: BuildPerimeterOptions = {},
): Perimeter {
  const result = buildSmartClosures({
    bounds,
    roads: roads.map((road) => road.item),
    water,
    buildings: options.buildings ?? [],
    protectedNames: options.protectedNames,
    protectedPoints: options.protectedPoints,
    closeInteriorDeadEnds: options.closeInteriorDeadEnds ?? false,
  });
  return {
    roads: roads.map((road, r) => ({
      ...road,
      item: result.roads[r]!,
    })),
    blockades: result.blockades,
    ribbons: result.ribbons,
    lines: result.perimeter,
    sealedRoads: result.sealedRoadSegments,
  };
}
