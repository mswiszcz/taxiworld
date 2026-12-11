import type {
  Area,
  BuildingRole,
  Prop,
  AreaKind,
  Building,
  CityData,
  Landmark,
  LatLon,
  RampProp,
  Road,
  RoadKind,
  Vec2,
} from "@taxiworld/shared";
import {
  LANDMARK_SOLIDS,
  MIN_ROAD_WIDTH,
  TerrainSampler,
  buildRoadLayout,
  demoteFlatBridges,
  pointInPolygon,
  roadLayoutPolygons,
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
import { cutAtFootprints, dropStubs, sharedNodes, simplifyKeeping } from "./roads.ts";
import {
  NO_OVERLAY,
  buildShortcut,
  type CityOverlay,
  type LandmarkEstate,
  type PassageOverlay,
} from "./overlay.ts";
import { extractStreetElements } from "./busStops.ts";
import { simplifyRoadNetwork } from "./roadSimplify.ts";
import { generateProps, keepsDistance, type Sourced } from "./props.ts";
import { buildTerrain, buildingBases } from "./terrain.ts";
import { createSiteChecks, insidePolygons } from "./validate.ts";

export const OSM_ATTRIBUTION = "© OpenStreetMap contributors, ODbL";
export const ATTRIBUTION = `${OSM_ATTRIBUTION}; ${ELEVATION_ATTRIBUTION}`;
const SIMPLIFY_TOLERANCE = 0.4;
const MIN_BUILDING_AREA = 12;
const LEVEL_HEIGHT = 3.2;
const SPAWN_SPACING = 35;
const PASSAGE_MIN_RUN = 6;
const STUB_MAX_LENGTH = 100;
const CARVE_SIDEWALK = 1.4;
const CARVE_INNER_CLEARANCE = 0.9;
const CARVE_MIN_OVERLAP = 0.25;
const CARVE_ZERO_MIN_OVERLAP = 0.001;
const DEAD_END_BOUND_MARGIN = 15;
const DEAD_END_WALL_CLEAR = 4.0;
const DEAD_END_CORRIDOR_MARGIN = 2.0;
const DEAD_END_MAX_PULLBACK = 12;
const DEAD_END_MIN_LENGTH = 14;
const DEAD_END_PULLBACK_STEP = 0.5;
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
const BLOCKED_ACCESS = new Set(["private", "no"]);
const DROPPED_SERVICE = new Set(["parking_aisle", "driveway", "emergency_access", "spur", "yard"]);
const EXCLUDED_BUILDINGS = new Set([
  "construction",
  "ruins",
  "demolished",
  "proposed",
  "collapsed",
  "roof",
  "air_shaft",
  "hut",
  "kiosk",
  "shed",
  "bunker",
  "transformer_tower",
  "bridge",
  "houseboat",
  "static_caravan",
  "tent",
  "garage",
  "garages",
  "carport",
  "toilets",
]);
const CHURCH_BUILDINGS = new Set(["church", "cathedral", "chapel"]);
const CIVIC_BUILDINGS = new Set([
  "civic",
  "public",
  "government",
  "palace",
  "museum",
  "theatre",
  "train_station",
]);

const isYes = (value: string | undefined): boolean => value !== undefined && value !== "no";

function parseMetres(value: string | undefined): number | null {
  const match = value?.trim().match(/^(\d+(?:\.\d+)?)\s*m?$/);
  const metres = match ? Number(match[1]) : NaN;
  return metres > 0 ? metres : null;
}

function parsePositiveInt(value: string | undefined): number | null {
  if (!value) return null;
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function parseLevel(tags: Tags): number | undefined {
  const level = Number.parseInt(tags.layer?.split(";")[0] ?? "", 10);
  return Number.isFinite(level) && level !== 0 ? level : undefined;
}

function isOneway(tags: Tags): boolean {
  if (tags.oneway !== undefined) return ONEWAY_VALUES.has(tags.oneway);
  return ONEWAY_JUNCTIONS.has(tags.junction ?? "") || ONEWAY_HIGHWAYS.has(tags.highway ?? "");
}

const isArchway = (tags: Tags): boolean => tags.tunnel === "building_passage";

export function classifyRoad(
  tags: Tags,
  osmId = 0,
  keepWays: ReadonlySet<number> = new Set(),
): Omit<Road, "points"> | null {
  const kind = ROAD_KINDS[tags.highway ?? ""];
  if (!kind || tags.area === "yes") return null;
  const kept = keepWays.has(osmId);
  if (!kept && kind !== "pedestrian") {
    if (BLOCKED_ACCESS.has(tags.access ?? "") || BLOCKED_ACCESS.has(tags.motor_vehicle ?? "")) {
      return null;
    }
    if (kind === "service" && DROPPED_SERVICE.has(tags.service ?? "")) return null;
  }
  if (!isArchway(tags)) {
    if (isYes(tags.tunnel)) return null;
    if (isYes(tags.covered) && kind === "major") return null;
  }
  const oneway = isOneway(tags);
  const taggedWidth = parseMetres(tags.width);
  const totalLanes = parsePositiveInt(tags.lanes);
  const fwdLanes = parsePositiveInt(tags["lanes:forward"]);
  const bwdLanes = parsePositiveInt(tags["lanes:backward"]);
  const lanesForward = oneway
    ? Math.min(2, totalLanes ?? fwdLanes ?? 1)
    : Math.min(2, fwdLanes ?? (totalLanes ? Math.ceil(totalLanes / 2) : 1));
  const lanesBackward = oneway
    ? 0
    : Math.min(2, bwdLanes ?? (totalLanes ? Math.max(1, Math.floor(totalLanes / 2)) : 1));
  const bridge = isYes(tags.bridge) && tags.bridge !== "building_passage";
  const level = bridge ? undefined : parseLevel(tags);
  const baseWidth = taggedWidth ?? (oneway ? ONEWAY_WIDTH : DEFAULT_WIDTH)[kind];
  const width = Math.max(baseWidth, MIN_ROAD_WIDTH[kind]);
  return {
    kind,
    width,
    bridge,
    ...(oneway ? { oneway: true as const } : {}),
    ...(kind !== "pedestrian" ? { lanesForward, lanesBackward } : {}),
    ...(level !== undefined ? { level } : {}),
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
  return isYes(tags.building) && !EXCLUDED_BUILDINGS.has(tags.building ?? "");
}

function buildingRole(tags: Tags): BuildingRole | undefined {
  const b = tags.building ?? "";
  if (CHURCH_BUILDINGS.has(b) || tags.amenity === "place_of_worship") return "church";
  if (CIVIC_BUILDINGS.has(b)) return "civic";
  return undefined;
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

function areaRings(element: OsmElement, project: Project): { rings: Vec2[][]; unclosed: number } {
  if (element.type !== "relation" || element.tags?.type !== "multipolygon") {
    return outerRings(element, project);
  }
  const outerChains = element.members
    .filter((m) => m.type === "way" && (m.role === "outer" || m.role === ""))
    .map((m) => projectLine(m.geometry, project));
  const innerChains = element.members
    .filter((m) => m.type === "way" && m.role === "inner")
    .map((m) => projectLine(m.geometry, project));
  const { rings: outers, unclosed } = assembleRings(outerChains);
  const { rings: inners } = assembleRings(innerChains);
  if (inners.length === 0 || outers.length === 0) return { rings: outers, unclosed };
  const innerPolys = inners.map((ring) => [[...ring, ring[0]!]] as Polygon);
  const rings = outers.flatMap((outer) => {
    const subject: Polygon = [[...outer, outer[0]!]];
    return polygonClipping
      .difference(subject, ...innerPolys)
      .flatMap((poly) => withoutHoles(poly))
      .map(({ ring }) => openRing(ring as Vec2[]));
  });
  return { rings, unclosed };
}

export function toPolygon(
  ring: Vec2[],
  rect: Rect,
  minArea: number,
  tolerance = SIMPLIFY_TOLERANCE,
): Vec2[] | null {
  const clipped = clipPolygon(ring, rect);
  const simplified = tolerance > 0 ? simplifyRing(clipped, tolerance) : clipped;
  const polygon = openRing(roundPoints(simplified));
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

function boxOfRing(ring: readonly Vec2[]): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
} {
  const xs = ring.map((p) => p[0]);
  const ys = ring.map((p) => p[1]);
  return {
    minX: Math.min(...xs),
    minY: Math.min(...ys),
    maxX: Math.max(...xs),
    maxY: Math.max(...ys),
  };
}

function overlapsArea(
  subject: Polygon,
  candidates: readonly (Polygon & object)[] | readonly Polygon[],
  minArea: number,
): boolean {
  if (candidates.length === 0) return false;
  return (
    polygonsArea(
      polygonClipping.intersection(
        subject,
        polygonClipping.union(candidates[0]!, ...candidates.slice(1)),
      ),
    ) > minArea
  );
}

function indexedLayoutPolygons(roads: readonly Road[], bounds: Rect, offset: number) {
  if (roads.length === 0) return [];
  return roadLayoutPolygons(buildRoadLayout(roads, bounds), offset).map((ring) => ({
    ring: [[...ring, ring[0]!]] as Polygon,
    ...boxOfRing(ring),
  }));
}

export function carveRoads<T extends { footprint: Vec2[] }>(
  footprints: readonly T[],
  roads: readonly Road[],
  bounds: Rect,
  tolerance = SIMPLIFY_TOLERANCE,
): T[] {
  const majorMinor = roads.filter((r) => !r.bridge && (r.kind === "major" || r.kind === "minor"));
  const service = roads.filter((r) => !r.bridge && r.kind === "service");
  const mmOuter = indexedLayoutPolygons(majorMinor, bounds, CARVE_SIDEWALK);
  const mmZero = indexedLayoutPolygons(majorMinor, bounds, 0);
  const mmInner = indexedLayoutPolygons(majorMinor, bounds, CARVE_INNER_CLEARANCE);
  const svcOuter = indexedLayoutPolygons(service, bounds, CARVE_SIDEWALK);
  const svcZero = indexedLayoutPolygons(service, bounds, 0);

  const carveList = (
    items: readonly T[],
    outer: ReturnType<typeof indexedLayoutPolygons>,
    zero: ReturnType<typeof indexedLayoutPolygons>,
    inner: ReturnType<typeof indexedLayoutPolygons>,
    edgeOnly: boolean,
  ): T[] => {
    if (outer.length === 0) return [...items];
    return items.flatMap((item) => {
      const box = boxOfRing(item.footprint);
      const hitsBox = (p: { minX: number; minY: number; maxX: number; maxY: number }) =>
        p.minX <= box.maxX && p.maxX >= box.minX && p.minY <= box.maxY && p.maxY >= box.minY;
      const nearOuter = outer.filter(hitsBox).map((p) => p.ring);
      if (nearOuter.length === 0) return [item];
      const nearZero = zero.filter(hitsBox).map((p) => p.ring);
      const nearInner = inner.filter(hitsBox).map((p) => p.ring);
      const subject: Polygon = [[...item.footprint, item.footprint[0]!]];
      const touchesCarriageway = overlapsArea(subject, nearZero, CARVE_ZERO_MIN_OVERLAP);
      const crowdsMajorMinor = overlapsArea(subject, nearInner, CARVE_MIN_OVERLAP);
      if (!touchesCarriageway && !crowdsMajorMinor) return [item];
      const trimmed = polygonClipping
        .difference(subject, ...nearOuter)
        .flatMap((polygon) => withoutHoles(polygon))
        .flatMap(({ ring }) => {
          const footprint = toPolygon(
            openRing(ring as Vec2[]),
            bounds,
            MIN_BUILDING_AREA,
            tolerance,
          );
          return footprint ? [{ ...item, footprint }] : [];
        });
      if (edgeOnly && trimmed.length !== 1) return [item];
      return trimmed;
    });
  };

  const afterMajorMinor = carveList(footprints, mmOuter, mmZero, mmInner, false);
  return carveList(afterMajorMinor, svcOuter, svcZero, [], true);
}

function pointSegDistance(p: Vec2, a: Vec2, b: Vec2): { dist: number; closest: Vec2 } {
  const closest = closestPointOnSegment(p, a, b);
  return { dist: Math.hypot(p[0] - closest[0], p[1] - closest[1]), closest };
}

function polylineLength(points: readonly Vec2[]): number {
  let len = 0;
  for (let i = 1; i < points.length; i++) {
    len += Math.hypot(points[i]![0] - points[i - 1]![0], points[i]![1] - points[i - 1]![1]);
  }
  return len;
}

function pullBackTip(points: Vec2[], atStart: boolean, amount: number): boolean {
  let rem = amount;
  while (rem > 1e-6 && points.length >= 2) {
    const tipIdx = atStart ? 0 : points.length - 1;
    const nextIdx = atStart ? 1 : points.length - 2;
    const tip = points[tipIdx]!;
    const next = points[nextIdx]!;
    const segLen = Math.hypot(next[0] - tip[0], next[1] - tip[1]);
    if (segLen <= rem + 0.05) {
      if (points.length === 2) return false;
      if (atStart) points.shift();
      else points.pop();
      rem -= segLen;
    } else {
      const t = rem / segLen;
      points[tipIdx] = [
        Math.round((tip[0] + (next[0] - tip[0]) * t) * 100) / 100,
        Math.round((tip[1] + (next[1] - tip[1]) * t) * 100) / 100,
      ];
      return true;
    }
  }
  return false;
}

export function finishDeadEnds(
  roads: readonly Road[],
  footprints: readonly Vec2[][],
  bounds: Rect,
): Road[] {
  const nonPed = roads.filter((r) => r.kind !== "pedestrian" && r.points.length >= 2);
  const pedEnds = roads
    .filter((r) => r.kind === "pedestrian" && !r.bridge && r.points.length >= 2)
    .flatMap((r) => [r.points[0]!, r.points.at(-1)!]);
  const bridgeEnds = roads
    .filter((r) => r.bridge && r.points.length >= 2)
    .flatMap((r) => [r.points[0]!, r.points.at(-1)!]);
  const buildingBoxes = footprints.map((ring) => ({ ring, ...boxOfRing(ring) }));
  const insideBounds = ([x, y]: Vec2) =>
    x > bounds.minX + DEAD_END_BOUND_MARGIN &&
    x < bounds.maxX - DEAD_END_BOUND_MARGIN &&
    y > bounds.minY + DEAD_END_BOUND_MARGIN &&
    y < bounds.maxY - DEAD_END_BOUND_MARGIN;

  const isInteriorDeadEnd = (road: Road, tip: Vec2): boolean => {
    if (!insideBounds(tip)) return false;
    if (bridgeEnds.some((be) => Math.hypot(be[0] - tip[0], be[1] - tip[1]) < 5)) return false;
    if (pedEnds.some((pe) => Math.hypot(pe[0] - tip[0], pe[1] - tip[1]) < 2.5)) return false;
    for (const other of nonPed) {
      if (other === road) continue;
      const reach = other.width / 2 + road.width / 2 + 2;
      for (let i = 1; i < other.points.length; i++) {
        if (pointSegDistance(tip, other.points[i - 1]!, other.points[i]!).dist < reach) {
          return false;
        }
      }
    }
    return true;
  };

  const hasWallAhead = (tip: Vec2, ux: number, uy: number, halfWidth: number): boolean => {
    const need = halfWidth + DEAD_END_WALL_CLEAR;
    const reach = need + 1;
    const latLimit = halfWidth + DEAD_END_CORRIDOR_MARGIN;
    for (const { ring, minX, minY, maxX, maxY } of buildingBoxes) {
      if (
        tip[0] + reach < minX ||
        tip[0] - reach > maxX ||
        tip[1] + reach < minY ||
        tip[1] - reach > maxY
      ) {
        continue;
      }
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i]!;
        const b = ring[(i + 1) % ring.length]!;
        const { dist, closest } = pointSegDistance(tip, a, b);
        if (dist >= need) continue;
        const vx = closest[0] - tip[0];
        const vy = closest[1] - tip[1];
        const fwd = vx * ux + vy * uy;
        const lat = Math.abs(vx * -uy + vy * ux);
        if (fwd > -halfWidth && lat < latLimit) return true;
      }
    }
    return false;
  };

  return roads.map((road) => {
    if (road.bridge || (road.kind !== "major" && road.kind !== "minor") || road.points.length < 2) {
      return road;
    }
    const points = road.points.map((p): Vec2 => [p[0], p[1]]);
    let interiorDeadEnd = false;
    for (const atStart of [true, false]) {
      const tip = atStart ? points[0]! : points.at(-1)!;
      if (!isInteriorDeadEnd(road, tip)) continue;
      interiorDeadEnd = true;
      let pulled = 0;
      while (
        pulled < DEAD_END_MAX_PULLBACK &&
        polylineLength(points) - DEAD_END_PULLBACK_STEP >= DEAD_END_MIN_LENGTH
      ) {
        const currTip = atStart ? points[0]! : points.at(-1)!;
        const neighbor = atStart ? points[1]! : points.at(-2)!;
        const dx = currTip[0] - neighbor[0];
        const dy = currTip[1] - neighbor[1];
        const len = Math.hypot(dx, dy);
        if (len < 1e-6) break;
        if (!hasWallAhead(currTip, dx / len, dy / len, road.width / 2)) break;
        if (!pullBackTip(points, atStart, DEAD_END_PULLBACK_STEP)) break;
        pulled += DEAD_END_PULLBACK_STEP;
      }
    }
    if (!interiorDeadEnd) return road;
    const isDeadEndMinor = road.kind === "minor" && !road.oneway;
    return {
      ...road,
      points,
      ...(isDeadEndMinor ? { deadEnd: true as const } : {}),
    };
  });
}

export function resolveCityAreas(
  areas: readonly Sourced<Area>[],
  roads: readonly Road[],
  bounds: Rect,
): Sourced<Area>[] {
  const drivable = roads.filter((r) => !r.bridge && r.kind !== "pedestrian");
  const roadPolys =
    drivable.length > 0
      ? roadLayoutPolygons(buildRoadLayout(drivable, bounds), 0.3).map((ring) => ({
          ring: [[...ring, ring[0]!]] as Polygon,
          ...boxOfRing(ring),
        }))
      : [];
  const waters = areas.filter((a) => a.item.kind === "water");
  const waterPolys = waters.map((w) => ({
    ring: [[...w.item.polygon, w.item.polygon[0]!]] as Polygon,
    ...boxOfRing(w.item.polygon),
  }));
  const blockers = [...waterPolys, ...roadPolys];

  const landCandidates: { entry: Sourced<Area>; area: number }[] = [];
  for (const entry of areas) {
    if (entry.item.kind === "water") continue;
    const box = boxOfRing(entry.item.polygon);
    const near = blockers
      .filter(
        (p) => p.minX <= box.maxX && p.maxX >= box.minX && p.minY <= box.maxY && p.maxY >= box.minY,
      )
      .map((p) => p.ring);
    if (near.length === 0) {
      landCandidates.push({ entry, area: Math.abs(signedArea(entry.item.polygon)) });
      continue;
    }
    const subject: Polygon = [[...entry.item.polygon, entry.item.polygon[0]!]];
    for (const poly of polygonClipping.difference(subject, ...near)) {
      for (const { ring } of withoutHoles(poly)) {
        const polygon = toPolygon(openRing(ring as Vec2[]), bounds, 4);
        if (polygon) {
          landCandidates.push({
            entry: { osmId: entry.osmId, item: { ...entry.item, polygon } },
            area: Math.abs(signedArea(polygon)),
          });
        }
      }
    }
  }

  landCandidates.sort((a, b) => a.area - b.area);
  const resolved: {
    entry: Sourced<Area>;
    ring: Polygon;
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
  }[] = [];
  for (const { entry } of landCandidates) {
    const box = boxOfRing(entry.item.polygon);
    const overlapping = resolved
      .filter(
        (p) => p.minX <= box.maxX && p.maxX >= box.minX && p.minY <= box.maxY && p.maxY >= box.minY,
      )
      .map((p) => p.ring);
    const pieces =
      overlapping.length === 0
        ? [entry.item.polygon]
        : polygonClipping
            .difference(
              [[...entry.item.polygon, entry.item.polygon[0]!]] as Polygon,
              ...overlapping,
            )
            .flatMap((poly) => withoutHoles(poly))
            .flatMap(({ ring }) => {
              const p = toPolygon(openRing(ring as Vec2[]), bounds, 4);
              return p ? [p] : [];
            });
    for (const polygon of pieces) {
      resolved.push({
        entry: { osmId: entry.osmId, item: { ...entry.item, polygon } },
        ring: [[...polygon, polygon[0]!]] as Polygon,
        ...boxOfRing(polygon),
      });
    }
  }
  return [...waters, ...resolved.map((r) => r.entry)];
}

export function resolveFootprints(
  footprints: readonly Footprint[],
  warn: (message: string) => void = () => {},
): Omit<Building, "base">[] {
  const pieces = resolveOverlaps(footprints).map((piece) => {
    const inset = insetPiece(piece);
    if (!inset) warn(`way/relation ${piece.osmId}: footprint kept without party-wall inset`);
    return {
      height: piece.height,
      footprint: inset ?? piece.footprint,
      ...(piece.landmark ? { landmark: piece.landmark } : {}),
      ...(piece.role ? { role: piece.role } : {}),
    };
  });
  return partyWalls(pieces.map((piece) => piece.footprint)).map(({ footprint, party }, i) => ({
    height: pieces[i]!.height,
    footprint,
    ...(party.length > 0 ? { party } : {}),
    ...(pieces[i]!.landmark ? { landmark: pieces[i]!.landmark } : {}),
    ...(pieces[i]!.role ? { role: pieces[i]!.role } : {}),
  }));
}

function applyLandmarkEstates(
  footprints: readonly Footprint[],
  estates: readonly LandmarkEstate[],
  project: (point: LatLon) => Vec2,
): Footprint[] {
  if (estates.length === 0) return [...footprints];
  const projected = estates.map((e) => ({
    ...e,
    ring: e.polygon.map(project),
    suppress: new Set(e.suppressOsmIds ?? []),
  }));
  return footprints.flatMap((item) => {
    const xs = item.footprint.map((p) => p[0]);
    const ys = item.footprint.map((p) => p[1]);
    const cx = (Math.min(...xs) + Math.max(...xs)) * 0.5;
    const cy = (Math.min(...ys) + Math.max(...ys)) * 0.5;
    for (const estate of projected) {
      if (!pointInPolygon(cx, cy, estate.ring)) continue;
      if (estate.suppress.has(item.osmId)) return [];
      if (estate.minHeight !== undefined && item.height < estate.minHeight) return [];
      return [{ ...item, landmark: estate.landmark }];
    }
    return [item];
  });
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
  const keepWays = new Set(overlay.keepWays ?? []);

  const tunnelledNames = new Set(
    elements.flatMap((element) =>
      element.type === "way" && isYes(element.tags?.tunnel) && element.tags?.name
        ? [element.tags.name]
        : [],
    ),
  );

  const osmBridges = overlay.bridges.filter(
    (bridge): bridge is Extract<typeof bridge, { osmWay: number }> => "osmWay" in bridge,
  );
  const syntheticBridges = overlay.bridges.filter(
    (bridge): bridge is Extract<typeof bridge, { line: Vec2[] }> => "line" in bridge,
  );
  const overlayBridges = new Map(osmBridges.map((bridge) => [bridge.osmWay, bridge]));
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

  const VEHICULAR_HIGHWAYS = new Set([
    "motorway",
    "motorway_link",
    "trunk",
    "trunk_link",
    "primary",
    "primary_link",
    "secondary",
    "secondary_link",
    "tertiary",
    "tertiary_link",
    "unclassified",
    "residential",
    "living_street",
    "service",
  ]);
  const CONNECTIVE_HIGHWAYS = new Set(["footway", "steps", "cycleway"]);
  const tunnelLines: Vec2[][] = [];
  const pedestrianLines: Vec2[][] = [];
  const connectiveLines: Vec2[][] = [];
  const roadWays = [
    ...elements.flatMap((element) => {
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
          ...(bridge.cantilever ? { cantilever: bridge.cantilever } : {}),
          ...(bridge.cantileverHeight !== undefined
            ? { cantileverHeight: bridge.cantileverHeight }
            : {}),
          ...(tags.name ? { name: tags.name } : {}),
        };
        return [{ road, line: trimPolyline(lineOf(element.id), start, end), osmId: element.id }];
      }
      const line = projectLine(element.geometry, project);
      const highwayKind = ROAD_KINDS[tags.highway ?? ""];
      if (
        !isArchway(tags) &&
        VEHICULAR_HIGHWAYS.has(tags.highway ?? "") &&
        (isYes(tags.tunnel) || (isYes(tags.covered) && highwayKind === "major"))
      ) {
        const clipped = clipPolyline(line, bounds);
        tunnelLines.push(...clipped.map((p) => roundPoints(p)));
      }
      if (tags.highway === "pedestrian" && tags.area !== "yes") {
        pedestrianLines.push(...clipPolyline(line, bounds).map((p) => roundPoints(p)));
      }
      const road = classifyRoad(tags, element.id, keepWays);
      if (!road) {
        const hw = tags.highway ?? "";
        const surfaceCandidate =
          (CONNECTIVE_HIGHWAYS.has(hw) || VEHICULAR_HIGHWAYS.has(hw)) &&
          tags.area !== "yes" &&
          tags.indoor !== "yes" &&
          !isYes(tags.bridge) &&
          (isArchway(tags) || !isYes(tags.tunnel));
        if (surfaceCandidate) {
          connectiveLines.push(...clipPolyline(line, bounds).map((p) => roundPoints(p)));
        }
        return [];
      }
      if (road.bridge && road.name && tunnelledNames.has(road.name)) return [];
      if (tags.oneway === "-1") line.reverse();
      return [{ road, line, osmId: element.id }];
    }),
    ...syntheticBridges.map((bridge) => ({
      road: {
        kind: "pedestrian" as const,
        width: bridge.width,
        bridge: true,
        parapets: false as const,
        ...(bridge.cantilever ? { cantilever: bridge.cantilever } : {}),
        ...(bridge.cantileverHeight !== undefined
          ? { cantileverHeight: bridge.cantileverHeight }
          : {}),
        ...(bridge.name ? { name: bridge.name } : {}),
      },
      line: bridge.line,
      osmId: 0,
    })),
    ...(overlay.roads ?? []).map((road) => ({
      road: {
        kind: road.kind,
        width: road.width,
        bridge: false,
        ...(road.name ? { name: road.name } : {}),
      },
      line: road.line,
      osmId: 0,
    })),
  ];

  for (const element of elements) {
    const tags = element.tags ?? {};

    const kind = areaKind(tags, element.type === "relation");
    if (isBuilding(tags)) {
      const { rings, unclosed } = outerRings(element, project);
      if (unclosed > 0) {
        warnings.push(`${element.type}/${element.id}: ${unclosed} outer chain(s) did not close`);
      }
      for (const ring of rings) {
        const footprint = toPolygon(ring, bounds, MIN_BUILDING_AREA);
        if (footprint) {
          const role = buildingRole(tags);
          footprints.push({
            osmId: element.id,
            height: buildingHeight(element.id, tags),
            footprint,
            ...(role ? { role } : {}),
          });
        }
      }
    }
    if (kind) {
      const { rings, unclosed } =
        kind === "water" ? outerRings(element, project) : areaRings(element, project);
      if (unclosed > 0 && !isBuilding(tags)) {
        warnings.push(`${element.type}/${element.id}: ${unclosed} outer chain(s) did not close`);
      }
      for (const ring of rings) {
        const polygon = toPolygon(ring, bounds, 1);
        if (polygon) areas.push({ item: { kind, polygon }, osmId: element.id });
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
  const parks = cityAreas.filter((a) => a.kind === "park").map((a) => a.polygon);
  const plazas = cityAreas.filter((a) => a.kind === "plaza").map((a) => a.polygon);

  const junctions = sharedNodes(roadWays.map((way) => way.line));
  const rawWays: Sourced<Road>[] = roadWays.flatMap(({ road, line, osmId }) =>
    toRoads(road, line, bounds, junctions).map((item) => ({ item, osmId })),
  );
  const estateFootprints = applyLandmarkEstates(footprints, overlay.landmarkEstates ?? [], project);
  const simplifiedRoads = simplifyRoadNetwork({
    roads: rawWays,
    tunnelLines,
    pedestrianLines,
    connectiveLines,
    buildings: estateFootprints.map((f) => f.footprint),
    parks,
    plazas,
    water,
    bounds,
    protectedDeadEnds: overlay.protectedDeadEnds,
  });

  const rawOverlaps = overlappingPairs(estateFootprints.map((f) => f.footprint));
  const featured = new Set(config.featuredLandmarks.map(slugify));
  const solids = LANDMARK_SOLIDS.flatMap((solid) => {
    if (!featured.has(solid.landmark)) return [];
    const footprint = toPolygon(solidFootprint(solid, project), bounds, MIN_BUILDING_AREA);
    return footprint
      ? [
          {
            name: solid.landmark,
            osmId: 0,
            height: solid.height,
            footprint,
            landmark: solid.landmark,
          },
        ]
      : [];
  });
  const carved = carveRoads(
    estateFootprints,
    simplifiedRoads.map((road) => road.item),
    bounds,
  );
  const resolved = resolveFootprints(
    clearPolygons(
      [
        ...clearSolids(carved, solids, (message) => warnings.push(message)),
        ...solids.map(({ osmId, height, footprint, landmark }) => ({
          osmId,
          height,
          footprint,
          landmark,
        })),
      ],
      [...water, ...passageCutouts(overlay.passages, lineOf)],
    ),
    (message) => warnings.push(message),
  );
  const roads = throughBuildings(
    simplifiedRoads,
    resolved.map((building) => building.footprint),
  );
  const perimeter = buildPerimeter(bounds, roads, water, {
    buildings: resolved,
    protectedNames: new Set(overlay.protectedDeadEnds ?? []),
    protectedPoints: overlay.shortcuts.flatMap((s) => s.path),
    closeInteriorDeadEnds: false,
  });
  const { terrain, rawMin, rawMax } = buildTerrain(
    bounds,
    (point) => elevation(unproject(point)),
    water,
    config.verticalScale,
    resolved.map((building) => building.footprint),
  );
  const sampler = TerrainSampler.fromCity(terrain);
  const rawDemoted = demoteFlatBridges(
    perimeter.roads.map((r) => r.item),
    (x, y) => sampler.heightAt(x, y),
  ).flatMap((road) => {
    const points = dedupeConsecutive(road.points);
    return points.length >= 2 ? [{ ...road, points }] : [];
  });
  const finishedRoads = finishDeadEnds(
    rawDemoted,
    resolved.map((b) => b.footprint),
    bounds,
  );
  const carvedFinal = carveRoads(resolved, finishedRoads, bounds, 0);
  const withParty = partyWalls(carvedFinal.map((b) => b.footprint));
  const finalResolved = withParty.map(({ footprint, party }, i) => {
    const piece = carvedFinal[i]!;
    return {
      height: piece.height,
      footprint,
      ...(party.length > 0 ? { party } : {}),
      ...(piece.landmark ? { landmark: piece.landmark } : {}),
      ...(piece.role ? { role: piece.role } : {}),
    };
  });
  const finalBases = buildingBases(
    terrain,
    finalResolved.map((b) => b.footprint),
  );
  const buildings: Building[] = finalResolved.map((building, k) => ({
    ...building,
    base: finalBases[k]!,
  }));
  const carvedAreas = resolveCityAreas(areas, finishedRoads, bounds);
  const carvedCityAreas = carvedAreas.map((a) => a.item);
  const { isFree, isClear, isAirClear, isSpawnSite } = createSiteChecks({
    bounds,
    buildings,
    areas: carvedCityAreas,
    roads: finishedRoads,
    terrain,
    props: perimeter.blockades,
    perimeter: perimeter.lines,
    closureRibbons: perimeter.ribbons,
  });
  const shortcuts = overlay.shortcuts.map(buildShortcut);
  const { busStops, signals, roadsWithCrossings } = extractStreetElements(
    elements,
    project,
    finishedRoads,
    buildings.map((b) => b.footprint),
    water,
    shortcuts,
    isClear,
    config.driveSide,
  );
  const cityRoads = roadsWithCrossings;
  const sourcedRoads = perimeter.roads.slice(0, cityRoads.length).map((road, k) => ({
    ...road,
    item: cityRoads[k]!,
  }));
  const openRoads = cityRoads.filter((_, k) => !perimeter.sealedRoads.has(k));
  const openSourcedRoads = sourcedRoads.filter((_, k) => !perimeter.sealedRoads.has(k));
  const landmarks = selectLandmarks(
    candidates,
    config.featuredLandmarks,
    openRoads.length > 0 ? openRoads : cityRoads,
    isFree,
    (message) => warnings.push(message),
  );
  const spawnPoints = sampleSpawnPoints(openRoads.length > 0 ? openRoads : cityRoads, isSpawnSite);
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
  const excludedRamps = overlay.excludeRamps ?? [];
  const isExcludedRamp = (prop: Prop): boolean =>
    prop.kind === "ramp" &&
    excludedRamps.some(
      ({ position, radius }) =>
        Math.hypot(prop.position[0] - position[0], prop.position[1] - position[1]) <= radius,
    );
  const props: Prop[] = [
    ...generateProps({
      roads: openSourcedRoads.length > 0 ? openSourcedRoads : sourcedRoads,
      areas: carvedAreas,
      landmarks,
      spawnPoints,
      isClear,
      isAirClear,
      heightAt: (x, y) => sampler.heightAt(x, y),
      existingRamps: authored.filter((p): p is RampProp => p.kind === "ramp"),
    }).filter((prop) =>
      prop.kind === "ramp" ? !isExcludedRamp(prop) : !nearQuietPath(prop.position),
    ),
    ...authored,
    ...perimeter.blockades,
  ];
  const isExcludedAdSlot = (slot: { kind: string; position: Vec2 }) =>
    slot.kind !== "wall" &&
    (overlay.excludeAdSlots ?? []).some(
      ({ position, radius }) =>
        Math.hypot(slot.position[0] - position[0], slot.position[1] - position[1]) < radius + 1.5,
    );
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
  ).filter((slot) => !isExcludedAdSlot(slot));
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
      areas: carvedCityAreas,
      landmarks,
      spawnPoints,
      terrain,
      props,
      perimeter: perimeter.lines,
      ...(perimeter.ribbons.length > 0 ? { closureRibbons: perimeter.ribbons } : {}),
      adSlots,
      nextAdSlotId,
      ...(shortcuts.length > 0 ? { shortcuts } : {}),
      ...(busStops.length > 0 ? { busStops } : {}),
      ...(signals.length > 0 ? { signals } : {}),
    },
    warnings,
    elevation: { rawMin, rawMax },
    overlaps: {
      pairs: rawOverlaps.length,
      area: rawOverlaps.reduce((sum, pair) => sum + pair.area, 0),
    },
  };
}
