import type { CityData, Road } from "./city.ts";
import type { CityId, PublicCityId } from "./constants.ts";
import { projectLatLon, type LatLon } from "./landmarkSolids.ts";
import { PARTY_MAPS } from "./party.ts";
import {
  clipPolyline,
  findCrossings,
  innerRect,
  insertRoadStops,
  insidePerimeter,
  isBlockade,
  perimeterLines,
  placeBlockades,
} from "./perimeter.ts";
import { SCHOOL_LEVEL_ID, type DataLevelId, type LevelId } from "./school.ts";

export type DistrictId = Exclude<CityId, PublicCityId>;

export const DISTRICT_BBOXES: Record<
  DistrictId,
  { south: number; west: number; north: number; east: number }
> = {
  "london-westminster": { south: 51.4985, west: -0.1305, north: 51.507, east: -0.1158 },
  "london-covent-garden": { south: 51.5055, west: -0.1285, north: 51.5135, east: -0.1145 },
  "london-soho": { south: 51.5055, west: -0.1399, north: 51.5135, east: -0.1259 },
};

export function isDistrict(id: CityId): id is DistrictId {
  return PARTY_MAPS[id].parent !== null;
}

export function levelDataId(level: LevelId): DataLevelId {
  if (level === SCHOOL_LEVEL_ID) return SCHOOL_LEVEL_ID;
  return PARTY_MAPS[level].parent ?? (level as PublicCityId);
}

export function districtBounds(
  origin: LatLon,
  id: DistrictId,
  parentBounds: CityData["bounds"],
): CityData["bounds"] {
  const bbox = DISTRICT_BBOXES[id];
  const round = (value: number): number => Math.round(value * 10) / 10;
  const [swX, swY] = projectLatLon(origin, { lat: bbox.south, lon: bbox.west });
  const [neX, neY] = projectLatLon(origin, { lat: bbox.north, lon: bbox.east });
  return {
    minX: Math.max(parentBounds.minX, round(swX)),
    minY: Math.max(parentBounds.minY, round(swY)),
    maxX: Math.min(parentBounds.maxX, round(neX)),
    maxY: Math.min(parentBounds.maxY, round(neY)),
  };
}

const derivedCache = new WeakMap<CityData, Map<DistrictId, CityData>>();

export function applyDistrict(base: CityData, id: CityId): CityData {
  if (!isDistrict(id)) return base;
  const cached = derivedCache.get(base)?.get(id);
  if (cached) return cached;

  const bounds = districtBounds(base.origin, id, base.bounds);
  const rect = innerRect(bounds);
  const crossings = findCrossings(base.roads, rect);
  const blockades = placeBlockades(crossings, rect);
  const water = base.areas.filter((a) => a.kind === "water").map((a) => a.polygon);
  const perimeter = perimeterLines(rect, blockades, water, base.buildings);

  const roads: Road[] = [];
  for (let r = 0; r < base.roads.length; r++) {
    const road = base.roads[r]!;
    const roadCrossings = crossings.filter((c) => c.road === r);
    const stopped = roadCrossings.length > 0 ? insertRoadStops(road, roadCrossings) : road;
    if (stopped.bridge) {
      if (clipPolyline(stopped.points, bounds).length > 0) roads.push(stopped);
    } else {
      for (const points of clipPolyline(stopped.points, bounds)) roads.push({ ...stopped, points });
    }
  }

  const keptLandmarks = base.landmarks.filter(
    (landmark) =>
      landmark.position[0] >= bounds.minX &&
      landmark.position[0] <= bounds.maxX &&
      landmark.position[1] >= bounds.minY &&
      landmark.position[1] <= bounds.maxY,
  );
  const spawnPoints = base.spawnPoints.filter(([x, y]) => insidePerimeter(bounds, x, y));
  const shortcuts = base.shortcuts?.filter((shortcut) =>
    shortcut.gates.every(
      (gate) =>
        insidePerimeter(bounds, gate.left[0], gate.left[1]) &&
        insidePerimeter(bounds, gate.right[0], gate.right[1]),
    ),
  );
  const props = [...base.props.filter((prop) => !isBlockade(prop)), ...blockades];

  const derived: CityData = {
    ...base,
    id,
    name: PARTY_MAPS[id].name,
    bounds,
    sourceBounds: base.bounds,
    roads,
    landmarks: keptLandmarks,
    spawnPoints,
    props,
    perimeter,
    ...(base.shortcuts && { shortcuts }),
  };

  let byId = derivedCache.get(base);
  if (!byId) {
    byId = new Map();
    derivedCache.set(base, byId);
  }
  byId.set(id, derived);
  return derived;
}
