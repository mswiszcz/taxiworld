import type {
  Area,
  Prop,
  AreaKind,
  Building,
  CityData,
  Landmark,
  LatLon,
  Road,
  RoadKind,
  Vec2,
} from "@taxiworld/shared";
import {
  LANDMARK_SOLIDS,
  TerrainSampler,
  demoteFlatBridges,
  solidFootprint,
} from "@taxiworld/shared";
import polygonClipping, { type Polygon } from "polygon-clipping";
import type { CityConfig } from "./cities.ts";
import {
  assembleRings,
  clipPolygon,
  clipPolyline,
  closestPointOnSegment,
  counterClockwise,
  createProjection,
  createUnprojection,
  dedupeConsecutive,
  openRing,
  round1,
  roundPoints,
  samplePolyline,
  signedArea,
  simplifyRing,
  trimPolyline,
  type Rect,
} from "./geometry.ts";
import type { OsmElement, Tags } from "./osm.ts";
import { ELEVATION_ATTRIBUTION, type ElevationSource } from "./elevation.ts";
import {
  clearSolids,
  clearPolygons,
  insetPiece,
  overlappingPairs,
  partyWalls,
  resolveOverlaps,
  withoutHoles,
  type Footprint,
} from "./footprints.ts";
import { advertisingNodes, assignSlotIds, generateAdSlots, type SlotHistory } from "./adSlots.ts";
import { hashUnit } from "./hash.ts";
import { buildPerimeter } from "./perimeter.ts";
import {
  cutAtFootprints,
  dropStubs,
  mergeContinuations,
  sharedNodes,
  simplifyKeeping,
  snapDanglingEnds,
} from "./roads.ts";
import { NO_OVERLAY, buildShortcut, type CityOverlay, type PassageOverlay } from "./overlay.ts";
import { generateProps, keepsDistance, type Sourced } from "./props.ts";
import { buildTerrain } from "./terrain.ts";
import { createSiteChecks, insidePolygons } from "./validate.ts";

export const OSM_ATTRIBUTION = "© OpenStreetMap contributors, ODbL";
export const ATTRIBUTION = `${OSM_ATTRIBUTION}; ${ELEVATION_ATTRIBUTION}`;
const SIMPLIFY_TOLERANCE = 0.4;
const MIN_BUILDING_AREA = 12;
const LEVEL_HEIGHT = 3.2;
const SPAWN_SPACING = 35;
const PASSAGE_MIN_RUN = 6;
const STUB_MAX_LENGTH = 100;
const CARVE_KINDS: ReadonlySet<RoadKind> = new Set(["major", "minor"]);
const CARVE_MARGIN = 0.1;
const CARVE_MIN_OVERLAP = 0.1;
const MAX_LANDMARKS = 50;
const LANDMARK_SPACING = 70;
const NO_SMASH_CLEARANCE = 10;

const ROAD_KINDS: Record<string, RoadKind> = {
  motorway: "major",
  motorway_link: "major",
  trunk: "major",
  trunk_link: "major",
  primary: "major",
  primary_link: "major",
  secondary: "major",
  secondary_link: "major",
  tertiary: "major",
  tertiary_link: "major",
  residential: "minor",
  unclassified: "minor",
  living_street: "minor",
  service: "service",
  pedestrian: "pedestrian",
};

const DEFAULT_WIDTH: Record<RoadKind, number> = { major: 12, minor: 8, service: 5, pedestrian: 6 };
const ONEWAY_WIDTH: Record<RoadKind, number> = {
  major: 7,
  minor: 4.5,
  service: 3.5,
  pedestrian: 6,
};
const ONEWAY_VALUES = new Set(["yes", "1", "true", "-1"]);
const ONEWAY_JUNCTIONS = new Set(["roundabout", "circular"]);
const ONEWAY_HIGHWAYS = new Set(["motorway", "motorway_link"]);

const isYes = (value: string | undefined): boolean => value !== undefined && value !== "no";

function parseMetres(value: string | undefined): number | null {
  const match = value?.trim().match(/^(\d+(?:\.\d+)?)\s*m?$/);
  const metres = match ? Number(match[1]) : NaN;
  return metres > 0 ? metres : null;
}

function isOneway(tags: Tags): boolean {
  if (tags.oneway !== undefined) return ONEWAY_VALUES.has(tags.oneway);
  return ONEWAY_JUNCTIONS.has(tags.junction ?? "") || ONEWAY_HIGHWAYS.has(tags.highway ?? "");
}

const isArchway = (kind: RoadKind, tags: Tags): boolean =>
  tags.tunnel === "building_passage" && (kind === "major" || kind === "minor");

export function classifyRoad(tags: Tags): Omit<Road, "points"> | null {
  const kind = ROAD_KINDS[tags.highway ?? ""];
  if (!kind || tags.area === "yes" || (isYes(tags.tunnel) && !isArchway(kind, tags))) return null;
  const oneway = isOneway(tags);
  return {
    kind,
    width: parseMetres(tags.width) ?? (oneway ? ONEWAY_WIDTH : DEFAULT_WIDTH)[kind],
    bridge: isYes(tags.bridge),
    ...(oneway ? { oneway: true as const } : {}),
    ...(tags.name ? { name: tags.name } : {}),
  };
}

export function buildingHeight(id: number, tags: Tags): number {
  const height = parseMetres(tags.height);
  if (height) return round1(height);
  const levels = parseMetres(tags["building:levels"]);
  if (levels) return round1(levels * LEVEL_HEIGHT);
  return round1(12 + 12 * hashUnit(id));
}

function isBuilding(tags: Tags): boolean {
  return isYes(tags.building) && tags.building !== "roof";
}

export function areaKind(tags: Tags, isRelation: boolean): AreaKind | null {
  if (tags.natural === "water" || tags.waterway === "riverbank") return "water";
  if (tags.leisure === "park" || tags.leisure === "garden" || tags.landuse === "grass") {
    return "park";
  }
  if (tags.place === "square") return "plaza";
  if (tags.highway === "pedestrian" && (isRelation || tags.area === "yes")) return "plaza";
  return null;
}

const LANDMARK_RULES: ((tags: Tags) => boolean)[] = [
  (t) => t.place === "square" || /^(attraction|museum|gallery)$/.test(t.tourism ?? ""),
  (t) => t.railway === "station",
  (t) => /^(theatre|cinema)$/.test(t.amenity ?? ""),
  (t) => t.historic !== undefined,
];

export function landmarkRank(tags: Tags): number | null {
  if (!tags.name) return null;
  const rank = LANDMARK_RULES.findIndex((rule) => rule(tags));
  return rank === -1 ? null : rank;
}

export function slugify(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

type Project = (point: LatLon) => Vec2;

function projectLine(geometry: (LatLon | null)[] | undefined, project: Project): Vec2[] {
  return (geometry ?? []).filter((p): p is LatLon => p !== null).map(project);
}

function outerRings(element: OsmElement, project: Project): { rings: Vec2[][]; unclosed: number } {
  if (element.type === "way") {
    const line = projectLine(element.geometry, project);
    const closed =
      line.length >= 4 &&
      line[0]![0] === line[line.length - 1]![0] &&
      line[0]![1] === line[line.length - 1]![1];
    return { rings: closed ? [openRing(line)] : [], unclosed: 0 };
  }
  if (element.type === "relation" && element.tags?.type === "multipolygon") {
    const chains = element.members
      .filter((m) => m.type === "way" && (m.role === "outer" || m.role === ""))
      .map((m) => projectLine(m.geometry, project));
    return assembleRings(chains);
  }
  return { rings: [], unclosed: 0 };
}

export function toPolygon(ring: Vec2[], rect: Rect, minArea: number): Vec2[] | null {
  const clipped = clipPolygon(ring, rect);
  const polygon = openRing(roundPoints(simplifyRing(clipped, SIMPLIFY_TOLERANCE)));
  if (polygon.length < 3 || Math.abs(signedArea(polygon)) < minArea) return null;
  return counterClockwise(polygon);
}

export function toRoads(
  road: Omit<Road, "points">,
  line: Vec2[],
  rect: Rect,
  junctions: ReadonlySet<string> = new Set(),
): Road[] {
  return clipPolyline(line, rect)
    .map((piece) =>
      dedupeConsecutive(roundPoints(simplifyKeeping(piece, SIMPLIFY_TOLERANCE, junctions))),
    )
    .filter((points) => points.length >= 2)
    .map((points) => ({ ...road, points }));
}

function elementCentre(element: OsmElement): LatLon {
  if (element.type === "node") return element;
  const { minlat, minlon, maxlat, maxlon } = element.bounds;
  return { lat: (minlat + maxlat) / 2, lon: (minlon + maxlon) / 2 };
}

export function snapToRoad(point: Vec2, roads: Road[], isFree: (p: Vec2) => boolean): Vec2 | null {
  const candidates: { point: Vec2; distance: number; bridge: boolean }[] = [];
  for (const road of roads) {
    if (road.kind === "pedestrian") continue;
    for (let i = 1; i < road.points.length; i++) {
      const closest = closestPointOnSegment(point, road.points[i - 1]!, road.points[i]!);
      const distance = Math.hypot(closest[0] - point[0], closest[1] - point[1]);
      candidates.push({ point: closest, distance, bridge: road.bridge });
    }
  }
  candidates.sort((a, b) => Number(a.bridge) - Number(b.bridge) || a.distance - b.distance);
  for (const candidate of candidates) {
    const snapped: Vec2 = [round1(candidate.point[0]), round1(candidate.point[1])];
    if (isFree(snapped)) return snapped;
  }
  return null;
}

interface LandmarkCandidate {
  name: string;
  rank: number;
  point: Vec2;
}

const normalizeName = (name: string): string => name.trim().toLowerCase();

function roadCentre(name: string, roads: Road[]): Vec2 | null {
  const points = roads.filter((r) => r.name === name).flatMap((r) => r.points);
  if (points.length === 0) return null;
  const sum = points.reduce((acc, p) => [acc[0] + p[0], acc[1] + p[1]], [0, 0]);
  return [sum[0] / points.length, sum[1] / points.length];
}

export function selectLandmarks(
  candidates: LandmarkCandidate[],
  featured: string[],
  roads: Road[],
  isFree: (p: Vec2) => boolean,
  warn: (message: string) => void,
): Landmark[] {
  const byName = new Map<string, LandmarkCandidate>();
  for (const candidate of candidates) {
    const key = normalizeName(candidate.name);
    const existing = byName.get(key);
    if (!existing || candidate.rank < existing.rank) byName.set(key, candidate);
  }

  const chosen: LandmarkCandidate[] = [];
  for (const name of featured) {
    const point = byName.get(normalizeName(name))?.point ?? roadCentre(name, roads);
    if (point) chosen.push({ name, rank: -1, point });
    else warn(`Featured landmark "${name}" not found in OSM data`);
  }
  const taken = new Set(chosen.map((c) => normalizeName(c.name)));
  const ranked = [...byName.values()].sort(
    (a, b) => a.rank - b.rank || a.name.localeCompare(b.name),
  );
  for (const candidate of ranked) {
    if (chosen.length >= MAX_LANDMARKS) break;
    if (taken.has(normalizeName(candidate.name))) continue;
    const crowded = chosen.some(
      (c) =>
        Math.hypot(c.point[0] - candidate.point[0], c.point[1] - candidate.point[1]) <
        LANDMARK_SPACING,
    );
    if (crowded) continue;
    chosen.push(candidate);
    taken.add(normalizeName(candidate.name));
  }

  const ids = new Set<string>();
  const landmarks: Landmark[] = [];
  for (const { name, point } of chosen) {
    const position = snapToRoad(point, roads, isFree);
    if (!position) {
      warn(`Landmark "${name}" has no free road point nearby; dropped`);
      continue;
    }
    let id = slugify(name);
    for (let n = 2; ids.has(id); n++) id = `${slugify(name)}-${n}`;
    ids.add(id);
    landmarks.push({ id, name, position });
  }
  return landmarks;
}

export function sampleSpawnPoints(roads: Road[], isSpawnSite: (p: Vec2) => boolean): Vec2[] {
  return roads
    .filter((r) => r.kind === "major" || r.kind === "minor")
    .flatMap((r) => samplePolyline(r.points, SPAWN_SPACING))
    .map(([x, y]): Vec2 => [round1(x), round1(y)])
    .filter(isSpawnSite);
}

export function throughBuildings<T extends { item: Road }>(
  roads: readonly T[],
  footprints: readonly Vec2[][],
): T[] {
  return dropStubs(
    cutAtFootprints(roads, insidePolygons(footprints), PASSAGE_MIN_RUN),
    STUB_MAX_LENGTH,
  );
}

export interface ConversionResult {
  city: CityData;
  warnings: string[];
  elevation: { rawMin: number; rawMax: number };
  overlaps: { pairs: number; area: number };
}

interface Corridor {
  a: Vec2;
  b: Vec2;
  half: number;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

function corridorRing({ a, b }: Pick<Corridor, "a" | "b">, half: number): Polygon {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const ux = ((b[0] - a[0]) / length) * half;
  const uy = ((b[1] - a[1]) / length) * half;
  const ring: Vec2[] = [
    [a[0] - ux + uy, a[1] - uy - ux],
    [b[0] + ux + uy, b[1] + uy - ux],
    [b[0] + ux - uy, b[1] + uy + ux],
    [a[0] - ux - uy, a[1] - uy + ux],
  ];
  return [[...ring, ring[0]!]];
}

function carriageways(roads: readonly Road[]): Corridor[] {
  return roads
    .filter((road) => !road.bridge && CARVE_KINDS.has(road.kind))
    .flatMap((road) =>
      road.points.slice(1).flatMap((b, i) => {
        const a = road.points[i]!;
        if (a[0] === b[0] && a[1] === b[1]) return [];
        const half = road.width / 2;
        return [
          {
            a,
            b,
            half,
            minX: Math.min(a[0], b[0]) - half,
            minY: Math.min(a[1], b[1]) - half,
            maxX: Math.max(a[0], b[0]) + half,
            maxY: Math.max(a[1], b[1]) + half,
          },
        ];
      }),
    );
}

function passageCutouts(
  passages: readonly PassageOverlay[],
  lineOf: (osmWay: number) => Vec2[],
): Vec2[][] {
  return passages.flatMap((passage) => {
    const line = "line" in passage ? passage.line : lineOf(passage.osmWay);
    return line
      .slice(1)
      .map((b, i) => openRing(corridorRing({ a: line[i]!, b }, passage.width / 2)[0] as Vec2[]));
  });
}

const polygonsArea = (polygons: Polygon[]): number =>
  polygons.reduce(
    (sum, polygon) =>
      sum +
      polygon.reduce(
        (total, ring, k) => total + (k === 0 ? 1 : -1) * Math.abs(signedArea(ring as Vec2[])),
        0,
      ),
    0,
  );

export function carveRoads(
  footprints: readonly Footprint[],
  roads: readonly Road[],
  bounds: Rect,
): Footprint[] {
  const corridors = carriageways(roads);
  return footprints.flatMap((item) => {
    const xs = item.footprint.map((p) => p[0]);
    const ys = item.footprint.map((p) => p[1]);
    const [minX, maxX, minY, maxY] = [
      Math.min(...xs),
      Math.max(...xs),
      Math.min(...ys),
      Math.max(...ys),
    ];
    const near = corridors.filter(
      (c) => c.minX <= maxX && c.maxX >= minX && c.minY <= maxY && c.maxY >= minY,
    );
    const subject: Polygon = [[...item.footprint, item.footprint[0]!]];
    const inner = near
      .filter((c) => c.half > CARVE_MARGIN)
      .map((c) => corridorRing(c, c.half - CARVE_MARGIN));
    if (
      inner.length === 0 ||
      polygonsArea(
        polygonClipping.intersection(subject, polygonClipping.union(inner[0]!, ...inner.slice(1))),
      ) <= CARVE_MIN_OVERLAP
    ) {
      return [item];
    }
    return polygonClipping
      .difference(subject, ...near.map((c) => corridorRing(c, c.half)))
      .flatMap((polygon) => withoutHoles(polygon))
      .flatMap(({ ring }) => {
        const footprint = toPolygon(openRing(ring as Vec2[]), bounds, MIN_BUILDING_AREA);
        return footprint ? [{ ...item, footprint }] : [];
      });
  });
}

export function resolveFootprints(
  footprints: readonly Footprint[],
  warn: (message: string) => void = () => {},
): Omit<Building, "base">[] {
  const pieces = resolveOverlaps(footprints).map((piece) => {
    const inset = insetPiece(piece);
    if (!inset) warn(`way/relation ${piece.osmId}: footprint kept without party-wall inset`);
    return { height: piece.height, footprint: inset ?? piece.footprint };
  });
  return partyWalls(pieces.map((piece) => piece.footprint)).map(({ footprint, party }, i) => ({
    height: pieces[i]!.height,
    footprint,
    ...(party.length > 0 ? { party } : {}),
  }));
}

export function convertCity(
  elements: OsmElement[],
  config: CityConfig,
  elevation: ElevationSource,
  advertising: OsmElement[] = [],
  history?: SlotHistory,
  overlay: CityOverlay = NO_OVERLAY,
): ConversionResult {
  const warnings: string[] = [];
  const { south, west, north, east } = config.bbox;
  const origin = { lat: (south + north) / 2, lon: (west + east) / 2 };
  const project = createProjection(origin);
  const unproject = createUnprojection(origin);
  const [minX, minY] = project({ lat: south, lon: west });
  const [maxX, maxY] = project({ lat: north, lon: east });
  const bounds: Rect = {
    minX: round1(minX),
    minY: round1(minY),
    maxX: round1(maxX),
    maxY: round1(maxY),
  };

  const footprints: Footprint[] = [];
  const areas: Sourced<Area>[] = [];
  const candidates: LandmarkCandidate[] = [];

  const tunnelledNames = new Set(
    elements.flatMap((element) =>
      element.type === "way" && isYes(element.tags?.tunnel) && element.tags?.name
        ? [element.tags.name]
        : [],
    ),
  );

  const overlayBridges = new Map(overlay.bridges.map((bridge) => [bridge.osmWay, bridge]));
  const wayLines = new Map(
    elements.flatMap((element) =>
      element.type === "way" ? [[element.id, projectLine(element.geometry, project)] as const] : [],
    ),
  );
  const lineOf = (osmWay: number): Vec2[] => {
    const line = wayLines.get(osmWay);
    if (!line) throw new Error(`Overlay way ${osmWay} is not in the OSM data`);
    return line;
  };

  const roadWays = elements.flatMap((element) => {
    if (element.type !== "way") return [];
    const tags = element.tags ?? {};
    const bridge = overlayBridges.get(element.id);
    if (bridge) {
      const [start, end] = bridge.trim ?? [0, 0];
      const road: Omit<Road, "points"> = {
        kind: "pedestrian",
        width: bridge.width,
        bridge: true,
        parapets: false,
        ...(tags.name ? { name: tags.name } : {}),
      };
      return [{ road, line: trimPolyline(lineOf(element.id), start, end), osmId: element.id }];
    }
    const road = classifyRoad(tags);
    if (!road || (road.bridge && road.name && tunnelledNames.has(road.name))) return [];
    const line = projectLine(element.geometry, project);
    if (tags.oneway === "-1") line.reverse();
    return [{ road, line, osmId: element.id }];
  });
  const junctions = sharedNodes(roadWays.map((way) => way.line));
  const ways: Sourced<Road>[] = roadWays.flatMap(({ road, line, osmId }) =>
    toRoads(road, line, bounds, junctions).map((item) => ({ item, osmId })),
  );
  const snapped = snapDanglingEnds(mergeContinuations(ways));

  for (const element of elements) {
    const tags = element.tags ?? {};

    const kind = areaKind(tags, element.type === "relation");
    if (isBuilding(tags) || kind) {
      const { rings, unclosed } = outerRings(element, project);
      if (unclosed > 0) {
        warnings.push(`${element.type}/${element.id}: ${unclosed} outer chain(s) did not close`);
      }
      for (const ring of rings) {
        if (isBuilding(tags)) {
          const footprint = toPolygon(ring, bounds, MIN_BUILDING_AREA);
          if (footprint) {
            footprints.push({
              osmId: element.id,
              height: buildingHeight(element.id, tags),
              footprint,
            });
          }
        }
        if (kind) {
          const polygon = toPolygon(ring, bounds, 1);
          if (polygon) areas.push({ item: { kind, polygon }, osmId: element.id });
        }
      }
    }

    const rank = landmarkRank(tags);
    if (rank !== null) {
      const point = project(elementCentre(element));
      const inside =
        point[0] >= bounds.minX &&
        point[0] <= bounds.maxX &&
        point[1] >= bounds.minY &&
        point[1] <= bounds.maxY;
      const nodePenalty = element.type === "node" ? 1 : 0;
      if (inside) candidates.push({ name: tags.name!, rank: rank * 2 + nodePenalty, point });
    }
  }

  const cityAreas = areas.map((a) => a.item);
  const water = cityAreas.filter((a) => a.kind === "water").map((a) => a.polygon);
  const rawOverlaps = overlappingPairs(footprints.map((f) => f.footprint));
  const featured = new Set(config.featuredLandmarks.map(slugify));
  const solids = LANDMARK_SOLIDS.flatMap((solid) => {
    if (!featured.has(solid.landmark)) return [];
    const footprint = toPolygon(solidFootprint(solid, project), bounds, MIN_BUILDING_AREA);
    return footprint ? [{ name: solid.landmark, osmId: 0, height: solid.height, footprint }] : [];
  });
  const carved = carveRoads(
    footprints,
    snapped.map((road) => road.item),
    bounds,
  );
  const resolved = resolveFootprints(
    clearPolygons(
      [
        ...clearSolids(carved, solids, (message) => warnings.push(message)),
        ...solids.map(({ osmId, height, footprint }) => ({ osmId, height, footprint })),
      ],
      [...water, ...passageCutouts(overlay.passages, lineOf)],
    ),
    (message) => warnings.push(message),
  );
  const roads = throughBuildings(
    snapped,
    resolved.map((building) => building.footprint),
  );
  const perimeter = buildPerimeter(bounds, roads, water);
  const { terrain, bases, rawMin, rawMax } = buildTerrain(
    bounds,
    (point) => elevation(unproject(point)),
    water,
    config.verticalScale,
    resolved.map((building) => building.footprint),
  );
  const sampler = TerrainSampler.fromCity(terrain);
  const cityRoads = demoteFlatBridges(
    perimeter.roads.map((r) => r.item),
    (x, y) => sampler.heightAt(x, y),
  );
  const sourcedRoads = perimeter.roads.map((road, k) => ({ ...road, item: cityRoads[k]! }));
  const buildings: Building[] = resolved.map((building, k) => ({ ...building, base: bases[k]! }));
  const { isFree, isClear, isSpawnSite } = createSiteChecks({
    bounds,
    buildings,
    areas: cityAreas,
    roads: cityRoads,
    terrain,
    props: perimeter.blockades,
    perimeter: perimeter.lines,
  });
  const landmarks = selectLandmarks(
    candidates,
    config.featuredLandmarks,
    cityRoads,
    isFree,
    (message) => warnings.push(message),
  );
  const spawnPoints = sampleSpawnPoints(cityRoads, isSpawnSite);
  const authored = overlay.props.filter((prop) => {
    if (keepsDistance({ landmarks, spawnPoints }, prop)) return true;
    warnings.push(`Overlay ${prop.kind} at ${prop.position} crowds a landmark or spawn; dropped`);
    return false;
  });
  const quietPaths = overlay.shortcuts.filter((s) => s.noSmash).map((s) => s.path);
  const nearQuietPath = (point: Vec2): boolean =>
    quietPaths.some((path) =>
      path.slice(1).some((b, i) => {
        const closest = closestPointOnSegment(point, path[i]!, b);
        return Math.hypot(closest[0] - point[0], closest[1] - point[1]) < NO_SMASH_CLEARANCE;
      }),
    );
  const props: Prop[] = [
    ...generateProps({ roads: sourcedRoads, areas, landmarks, spawnPoints, isClear }).filter(
      (prop) => prop.kind === "ramp" || !nearQuietPath(prop.position),
    ),
    ...authored,
    ...perimeter.blockades,
  ];
  const shortcuts = overlay.shortcuts.map(buildShortcut);
  const placements = generateAdSlots(
    {
      roads: cityRoads,
      buildings,
      solids: solids.map((solid) => solid.footprint),
      landmarks,
      spawnPoints,
      props,
      isClear,
      advertising: advertisingNodes(advertising, project),
    },
    history?.adSlots,
  );
  const { adSlots, nextAdSlotId } = assignSlotIds(placements, history);

  return {
    city: {
      id: config.id,
      name: config.name,
      attribution: ATTRIBUTION,
      origin,
      bounds,
      roads: cityRoads,
      buildings,
      areas: cityAreas,
      landmarks,
      spawnPoints,
      terrain,
      props,
      perimeter: perimeter.lines,
      adSlots,
      nextAdSlotId,
      ...(shortcuts.length > 0 ? { shortcuts } : {}),
    },
    warnings,
    elevation: { rawMin, rawMax },
    overlaps: {
      pairs: rawOverlaps.length,
      area: rawOverlaps.reduce((sum, pair) => sum + pair.area, 0),
    },
  };
}
