import type { CityData, Road, Vec2 } from "./city.ts";
import { CITY_HOTSPOTS, type CityId, type PublicCityId } from "./constants.ts";
import { projectLatLon, type LatLon } from "./landmarkSolids.ts";
import { PARTY_MAPS } from "./party.ts";
import {
  buildSmartClosures,
  clipPolyline,
  distanceToSegment,
  insidePerimeter,
  isBlockade,
  nearBlockade,
} from "./perimeter.ts";
import { SCHOOL_LEVEL_ID, type DataLevelId, type LevelId, type PackLevelId } from "./school.ts";

export type DistrictId = Exclude<CityId, PublicCityId>;
export const DISTRICT_PACK_MARGIN = 150;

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

export function packLevelId(level: LevelId): PackLevelId {
  return level === "london-westminster" ? "london-westminster" : levelDataId(level);
}

function pointsOverlapBounds(points: readonly Vec2[], bounds: CityData["bounds"]): boolean {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of points) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  return maxX >= bounds.minX && minX <= bounds.maxX && maxY >= bounds.minY && minY <= bounds.maxY;
}

function filterEditorOverrides(
  base: CityData,
  bounds: CityData["bounds"],
): Partial<
  Pick<
    CityData,
    "podium" | "streetProps" | "orbSpawns" | "coinSpawns" | "parcelSpawns" | "eventSpawns"
  >
> {
  const inBounds = ([x, y]: Vec2) => insidePerimeter(bounds, x, y);
  const out: Partial<
    Pick<
      CityData,
      "podium" | "streetProps" | "orbSpawns" | "coinSpawns" | "parcelSpawns" | "eventSpawns"
    >
  > = {};

  if (base.podium && inBounds(base.podium.position)) {
    out.podium = base.podium;
  }

  if (base.streetProps) {
    const add = base.streetProps.add?.filter((p) => inBounds(p.position));
    const exclude = base.streetProps.exclude?.filter((e) => inBounds(e.position));
    if ((add && add.length > 0) || (exclude && exclude.length > 0)) {
      out.streetProps = {
        ...(add && add.length > 0 ? { add } : {}),
        ...(exclude && exclude.length > 0 ? { exclude } : {}),
      };
    }
  }

  if (base.orbSpawns) {
    const orbSpawns = base.orbSpawns.filter((o) => inBounds(o.position));
    if (orbSpawns.length > 0) out.orbSpawns = orbSpawns;
  }

  const filterSpawnCfg = <
    T extends { position: Vec2 },
    C extends {
      mode: "merge" | "manual";
      manual: T[];
      exclude?: { position: Vec2; radius: number }[];
    },
  >(
    cfg: C | undefined,
  ): C | undefined => {
    if (!cfg) return undefined;
    const manual = cfg.manual.filter((entry) => inBounds(entry.position));
    const exclude = cfg.exclude?.filter((entry) => inBounds(entry.position));
    if (cfg.mode === "manual") {
      if (manual.length === 0) return undefined;
      return {
        mode: "manual",
        manual,
        ...(exclude && exclude.length > 0 ? { exclude } : {}),
      } as C;
    }
    if (manual.length === 0 && (!exclude || exclude.length === 0)) return undefined;
    return {
      mode: "merge",
      manual,
      ...(exclude && exclude.length > 0 ? { exclude } : {}),
    } as C;
  };

  const coinSpawns = filterSpawnCfg(base.coinSpawns);
  if (coinSpawns) out.coinSpawns = coinSpawns;
  const parcelSpawns = filterSpawnCfg(base.parcelSpawns);
  if (parcelSpawns) out.parcelSpawns = parcelSpawns;
  const eventSpawns = filterSpawnCfg(base.eventSpawns);
  if (eventSpawns) out.eventSpawns = eventSpawns;

  return out;
}

const visualCache = new WeakMap<CityData, Map<DistrictId, CityData>>();

export function districtVisualCity(base: CityData, id: CityId): CityData {
  if (!isDistrict(id)) return base;
  const cached = visualCache.get(base)?.get(id);
  if (cached) return cached;

  const core = districtBounds(base.origin, id, base.bounds);
  const vis: CityData["bounds"] = {
    minX: Math.max(base.bounds.minX, core.minX - DISTRICT_PACK_MARGIN),
    minY: Math.max(base.bounds.minY, core.minY - DISTRICT_PACK_MARGIN),
    maxX: Math.min(base.bounds.maxX, core.maxX + DISTRICT_PACK_MARGIN),
    maxY: Math.min(base.bounds.maxY, core.maxY + DISTRICT_PACK_MARGIN),
  };

  const buildings = base.buildings.filter((b) => pointsOverlapBounds(b.footprint, vis));
  const areas = base.areas.filter((a) => pointsOverlapBounds(a.polygon, vis));
  const roads = base.roads.filter((r) => pointsOverlapBounds(r.points, vis));
  const props = base.props.filter((p) => insidePerimeter(vis, p.position[0], p.position[1]));
  const landmarks = base.landmarks.filter((l) =>
    insidePerimeter(vis, l.position[0], l.position[1]),
  );
  const spawnPoints = base.spawnPoints.filter(([x, y]) => insidePerimeter(vis, x, y));
  const adSlots = base.adSlots.filter((s) => insidePerimeter(vis, s.position[0], s.position[1]));
  const shortcuts = base.shortcuts?.filter((shortcut) =>
    shortcut.gates.some(
      (g) =>
        insidePerimeter(vis, g.left[0], g.left[1]) || insidePerimeter(vis, g.right[0], g.right[1]),
    ),
  );

  const overrides = filterEditorOverrides(base, vis);
  const visual: CityData = {
    ...base,
    id,
    name: PARTY_MAPS[id].name,
    bounds: vis,
    sourceBounds: base.bounds,
    roads,
    buildings,
    areas,
    landmarks,
    spawnPoints,
    props,
    adSlots,
    ...(shortcuts && { shortcuts }),
    ...overrides,
  };
  if (!overrides.podium) delete visual.podium;
  if (!overrides.streetProps) delete visual.streetProps;
  if (!overrides.orbSpawns) delete visual.orbSpawns;
  if (!overrides.coinSpawns) delete visual.coinSpawns;
  if (!overrides.parcelSpawns) delete visual.parcelSpawns;
  if (!overrides.eventSpawns) delete visual.eventSpawns;

  let byId = visualCache.get(base);
  if (!byId) {
    byId = new Map();
    visualCache.set(base, byId);
  }
  byId.set(id, visual);
  return visual;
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

function onUnsealedRoad(point: Vec2, roads: readonly Road[], sealed: ReadonlySet<number>): boolean {
  if (sealed.size === 0) return true;
  let bestOpen = Infinity;
  let bestSealed = Infinity;
  for (let r = 0; r < roads.length; r++) {
    const road = roads[r]!;
    if (road.kind === "pedestrian") continue;
    let best = Infinity;
    for (let i = 1; i < road.points.length; i++) {
      const d = distanceToSegment(point[0], point[1], road.points[i - 1]!, road.points[i]!);
      if (d < best) best = d;
    }
    if (sealed.has(r)) bestSealed = Math.min(bestSealed, best);
    else bestOpen = Math.min(bestOpen, best);
  }
  return bestOpen <= 2.5 || bestOpen <= bestSealed;
}

export function applyDistrict(base: CityData, id: CityId): CityData {
  if (!isDistrict(id)) return base;
  const cached = derivedCache.get(base)?.get(id);
  if (cached) return cached;

  const bounds = districtBounds(base.origin, id, base.bounds);
  const water = base.areas.filter((a) => a.kind === "water").map((a) => a.polygon);
  const shortcuts = base.shortcuts?.filter((shortcut) =>
    shortcut.gates.every(
      (gate) =>
        insidePerimeter(bounds, gate.left[0], gate.left[1]) &&
        insidePerimeter(bounds, gate.right[0], gate.right[1]),
    ),
  );
  const hotspotIds = new Set(CITY_HOTSPOTS[id]);
  const protectedPoints: Vec2[] = [
    ...base.landmarks.filter((l) => hotspotIds.has(l.id)).map((l) => l.position),
    ...(shortcuts ?? []).flatMap((s) => s.path),
  ];

  const closures = buildSmartClosures({
    bounds,
    roads: base.roads,
    water,
    buildings: base.buildings,
    protectedPoints,
    closeInteriorDeadEnds: false,
  });

  const roads: Road[] = [];
  for (const stopped of closures.roads) {
    if (stopped.bridge) {
      if (clipPolyline(stopped.points, bounds).length > 0) roads.push(stopped);
    } else {
      for (const points of clipPolyline(stopped.points, bounds)) roads.push({ ...stopped, points });
    }
  }

  const keptInteriorBlockades = base.props.filter(
    (prop) =>
      isBlockade(prop) &&
      prop.interior === true &&
      insidePerimeter(bounds, prop.position[0], prop.position[1], 1) &&
      onUnsealedRoad(prop.position, base.roads, closures.sealedRoadSegments) &&
      !closures.blockades.some(
        (b) => Math.hypot(b.position[0] - prop.position[0], b.position[1] - prop.position[1]) < 4,
      ),
  );
  const blockades = [...keptInteriorBlockades, ...closures.blockades];

  const keptLandmarks = base.landmarks.filter(
    (landmark) =>
      landmark.position[0] >= bounds.minX &&
      landmark.position[0] <= bounds.maxX &&
      landmark.position[1] >= bounds.minY &&
      landmark.position[1] <= bounds.maxY,
  );
  const spawnPoints = base.spawnPoints.filter(
    (point) =>
      insidePerimeter(bounds, point[0], point[1]) &&
      !nearBlockade(blockades, point[0], point[1]) &&
      onUnsealedRoad(point, base.roads, closures.sealedRoadSegments),
  );
  const props = [...base.props.filter((prop) => !isBlockade(prop)), ...blockades];
  const baseRibbons = (base.closureRibbons ?? []).filter((line) =>
    line.some(([x, y]) => insidePerimeter(bounds, x, y)),
  );
  const closureRibbons = [...baseRibbons, ...closures.ribbons];

  const overrides = filterEditorOverrides(base, bounds);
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
    perimeter: closures.perimeter,
    ...(closureRibbons.length > 0 ? { closureRibbons } : {}),
    ...(base.shortcuts && { shortcuts }),
    ...overrides,
  };
  if (!overrides.podium) delete derived.podium;
  if (!overrides.streetProps) delete derived.streetProps;
  if (!overrides.orbSpawns) delete derived.orbSpawns;
  if (!overrides.coinSpawns) delete derived.coinSpawns;
  if (!overrides.parcelSpawns) delete derived.parcelSpawns;
  if (!overrides.eventSpawns) delete derived.eventSpawns;

  let byId = derivedCache.get(base);
  if (!byId) {
    byId = new Map();
    derivedCache.set(base, byId);
  }
  byId.set(id, derived);
  return derived;
}
