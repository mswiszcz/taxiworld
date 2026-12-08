import {
  AD_FACES,
  BRIDGE,
  CARS,
  CollisionWorld,
  bridgeSpans,
  DECK_STEP,
  DEEP_WATER_M2,
  decodeHeights,
  SMASHABLE_RADIUS,
  insidePerimeter,
  isBlockade,
  nearBlockade,
  pointInPolygon,
  RoadGraph,
  type AdSlot,
  type BridgeSpan,
  type Building,
  type CityData,
  type Landmark,
  type Prop,
  type RampProp,
  type Road,
  type Shortcut,
  type Vec2,
  type WorldSource,
} from "@taxiworld/shared";
import { overlappingPairs } from "./footprints.ts";
import { closestPointOnSegment, samplePolyline, signedArea } from "./geometry.ts";
import { uncoveredCrossings } from "./perimeter.ts";
import { createRunCheck } from "./roads.ts";
import { BANK_FREEBOARD, SIDES, waterClasses } from "./terrain.ts";

export const CLEARANCE = 2.5;
export const LANDMARK_PROP_DISTANCE = 10;
export const RUN_UP = 40;
export const LANDING = 20;
const AD_ROAD_GAP = 1.5;
const AD_LANDMARK_GAP = LANDMARK_PROP_DISTANCE + 6;
const AD_SPAWN_GAP = CLEARANCE + 6;
const AD_PROP_GAP = 3;
const AD_RAMP_LANE_GAP = 1;
const AD_FACE_RADIUS = 1;
const WALL_FRONT = 2;
const WALL_FRONT_RADIUS = 0.5;
const WALL_EDGE_TOLERANCE = 0.5;
export const WALL_MIN_HEIGHT = AD_FACES.wall.elevation + AD_FACES.wall.height + 2;
export const AD_ON_ROAD = "stands on a road";
export const SPAWN_RUN = 40;
const ON_ROAD = 1;
const MIN_SPAWN_SHARE = 0.95;
const MIN_WATER_BODY_AREA = 10_000;
const RAMP_SAMPLE_STEP = 1.5;
export const MAX_FILE_BYTES = 5 * 1024 * 1024;
const SHORTCUT_CAB_RADIUS = Math.max(...Object.values(CARS).map((car) => car.radius));
const SHORTCUT_SAMPLE_STEP = 1;
const GATE_PATH_TOLERANCE = 2;
const HEIGHT_STEP = 0.1;

interface Box {
  polygon: Vec2[];
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

function boxed(polygon: Vec2[]): Box {
  const xs = polygon.map((p) => p[0]);
  const ys = polygon.map((p) => p[1]);
  return {
    polygon,
    minX: Math.min(...xs),
    maxX: Math.max(...xs),
    minY: Math.min(...ys),
    maxY: Math.max(...ys),
  };
}

const BUCKET_SIZE = 64;

export function insidePolygons(polygons: readonly Vec2[][]): (point: Vec2) => boolean {
  const boxes = polygons.map(boxed);
  const buckets = new Map<string, Box[]>();
  for (const box of boxes) {
    for (
      let bx = Math.floor(box.minX / BUCKET_SIZE);
      bx <= Math.floor(box.maxX / BUCKET_SIZE);
      bx++
    ) {
      for (
        let by = Math.floor(box.minY / BUCKET_SIZE);
        by <= Math.floor(box.maxY / BUCKET_SIZE);
        by++
      ) {
        const key = `${bx},${by}`;
        const list = buckets.get(key);
        if (list) list.push(box);
        else buckets.set(key, [box]);
      }
    }
  }
  return ([x, y]) =>
    (buckets.get(`${Math.floor(x / BUCKET_SIZE)},${Math.floor(y / BUCKET_SIZE)}`) ?? []).some(
      (b) =>
        x >= b.minX && x <= b.maxX && y >= b.minY && y <= b.maxY && pointInPolygon(x, y, b.polygon),
    );
}

export interface SiteChecks {
  world: CollisionWorld;
  isFree: (point: Vec2) => boolean;
  isClear: (point: Vec2, radius: number) => boolean;
  isSpawnSite: (point: Vec2) => boolean;
}

export function createSiteChecks(city: WorldSource): SiteChecks {
  const world = new CollisionWorld(city);
  const insideBuilding = insidePolygons(city.buildings.map((b) => b.footprint));
  const insideWater = insidePolygons(
    city.areas.filter((a) => a.kind === "water").map((a) => a.polygon),
  );
  const underDeck = ([x, y]: Vec2): boolean =>
    world.groundHeight(x, y) > world.terrainHeight(x, y) + DECK_STEP;
  const blockades = (city.props ?? []).filter(isBlockade);
  const isFree = (point: Vec2): boolean =>
    insidePerimeter(city.bounds, point[0], point[1], CLEARANCE) &&
    !nearBlockade(blockades, point[0], point[1]) &&
    !world.isBlocked(point[0], point[1], CLEARANCE) &&
    !world.isInWater(point[0], point[1]) &&
    !insideBuilding(point) &&
    !underDeck(point);
  const insidePlaza = insidePolygons(
    city.areas.filter((a) => a.kind === "plaza").map((a) => a.polygon),
  );
  const graph = new RoadGraph(
    city.roads,
    (x, y, radius) => world.isBlocked(x, y, radius) || world.isInWater(x, y),
  );
  const hasOpenRun = createRunCheck(city.roads, (a, b) => graph.isClear(a, b), SPAWN_RUN);
  const onMainNetwork = ([x, y]: Vec2): boolean =>
    (graph.snap(x, y)?.distance ?? Infinity) <= ON_ROAD;
  return {
    world,
    isFree,
    isSpawnSite: (point) =>
      isFree(point) && !insidePlaza(point) && onMainNetwork(point) && hasOpenRun(point),
    isClear: (point, radius) =>
      insidePerimeter(city.bounds, point[0], point[1], radius) &&
      !world.isBlocked(point[0], point[1], radius) &&
      !insideWater(point) &&
      !insideBuilding(point) &&
      !world.groundAt(point[0], point[1]).onDeck,
  };
}

export function createSpotCheck(city: WorldSource): (point: Vec2) => boolean {
  return createSiteChecks(city).isFree;
}

export function rampSamples(
  ramp: Pick<RampProp, "position" | "heading" | "length" | "width">,
): Vec2[] {
  const cos = Math.cos(ramp.heading);
  const sin = Math.sin(ramp.heading);
  const samples: Vec2[] = [];
  const along = Math.ceil(ramp.length / RAMP_SAMPLE_STEP);
  const across = Math.ceil(ramp.width / RAMP_SAMPLE_STEP);
  for (let i = 0; i <= along; i++) {
    for (let j = 0; j <= across; j++) {
      const u = (i / along - 0.5) * ramp.length;
      const v = (j / across - 0.5) * ramp.width;
      samples.push([ramp.position[0] + u * cos - v * sin, ramp.position[1] + u * sin + v * cos]);
    }
  }
  return samples;
}

export function propReach(prop: Prop): number {
  if (prop.kind === "ramp") return Math.hypot(prop.length, prop.width) / 2;
  if (prop.kind === "blockade") return prop.width / 2;
  return SMASHABLE_RADIUS[prop.kind];
}

const distance = (a: Vec2, b: Vec2): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

interface RoadSegment {
  a: Vec2;
  b: Vec2;
  road: Road;
}

export function createSegmentGrid(
  roads: Road[],
  reach: (road: Road) => number,
): (point: Vec2) => RoadSegment[] {
  const buckets = new Map<string, RoadSegment[]>();
  for (const road of roads) {
    const pad = reach(road);
    for (let i = 1; i < road.points.length; i++) {
      const segment = { a: road.points[i - 1]!, b: road.points[i]!, road };
      const minX = Math.floor((Math.min(segment.a[0], segment.b[0]) - pad) / BUCKET_SIZE);
      const maxX = Math.floor((Math.max(segment.a[0], segment.b[0]) + pad) / BUCKET_SIZE);
      const minY = Math.floor((Math.min(segment.a[1], segment.b[1]) - pad) / BUCKET_SIZE);
      const maxY = Math.floor((Math.max(segment.a[1], segment.b[1]) + pad) / BUCKET_SIZE);
      for (let bx = minX; bx <= maxX; bx++) {
        for (let by = minY; by <= maxY; by++) {
          const key = `${bx},${by}`;
          const list = buckets.get(key);
          if (list) list.push(segment);
          else buckets.set(key, [segment]);
        }
      }
    }
  }
  return ([x, y]) =>
    buckets.get(`${Math.floor(x / BUCKET_SIZE)},${Math.floor(y / BUCKET_SIZE)}`) ?? [];
}

function adFaceSamples(slot: Pick<AdSlot, "kind" | "position" | "heading">): Vec2[] {
  if (slot.kind !== "billboard") return [slot.position];
  const cos = Math.cos(slot.heading);
  const sin = Math.sin(slot.heading);
  const half = AD_FACES.billboard.width / 2;
  return [0, -1].flatMap((depth) =>
    [-1, -0.5, 0, 0.5, 1].map((k): Vec2 => {
      const along = k * half;
      return [
        slot.position[0] + depth * cos - along * sin,
        slot.position[1] + depth * sin + along * cos,
      ];
    }),
  );
}

export interface AdCheckSite {
  roads: Road[];
  landmarks: Landmark[];
  spawnPoints: Vec2[];
  props: Prop[];
  isClear: (point: Vec2, radius: number) => boolean;
}

function inRunUp(ramp: RampProp, [x, y]: Vec2): boolean {
  const dx = x - ramp.position[0];
  const dy = y - ramp.position[1];
  const u = dx * Math.cos(ramp.heading) + dy * Math.sin(ramp.heading);
  const v = -dx * Math.sin(ramp.heading) + dy * Math.cos(ramp.heading);
  const half = ramp.length / 2;
  return (
    u >= -half - RUN_UP && u <= half + LANDING && Math.abs(v) <= ramp.width / 2 + AD_RAMP_LANE_GAP
  );
}

export type AdSlotCheck = (slot: Omit<AdSlot, "id">) => string | null;

export function createAdSlotCheck(site: AdCheckSite): AdSlotCheck {
  const segmentsNear = createSegmentGrid(site.roads, (road) => road.width / 2 + AD_ROAD_GAP);
  const onRoad = (point: Vec2): boolean =>
    segmentsNear(point).some(
      ({ a, b, road }) =>
        distance(point, closestPointOnSegment(point, a, b)) <= road.width / 2 + AD_ROAD_GAP,
    );
  const ramps = site.props.filter((p): p is RampProp => p.kind === "ramp");
  return (slot) => {
    if (slot.kind === "wall") {
      const front: Vec2 = [
        slot.position[0] + WALL_FRONT * Math.cos(slot.heading),
        slot.position[1] + WALL_FRONT * Math.sin(slot.heading),
      ];
      return site.isClear(front, WALL_FRONT_RADIUS) ? null : "faces a blocked spot";
    }
    const samples = adFaceSamples(slot);
    if (samples.some(onRoad)) return AD_ON_ROAD;
    if (!samples.every((p) => site.isClear(p, AD_FACE_RADIUS))) return "is blocked";
    if (samples.some((p) => ramps.some((ramp) => inRunUp(ramp, p)))) return "blocks a ramp run-up";
    if (site.landmarks.some((l) => distance(l.position, slot.position) < AD_LANDMARK_GAP)) {
      return "crowds a landmark";
    }
    if (site.spawnPoints.some((s) => distance(s, slot.position) < AD_SPAWN_GAP)) {
      return "sits on a spawn point";
    }
    if (site.props.some((p) => distance(p.position, slot.position) < propReach(p) + AD_PROP_GAP)) {
      return "crowds a prop";
    }
    return null;
  };
}

interface WallEdge {
  building: Building;
  index: number;
  length: number;
}

function wallEdgesAt(point: Vec2, buildings: Building[]): WallEdge[] {
  return buildings.flatMap((building) =>
    building.footprint.flatMap((a, index, ring) => {
      const b = ring[(index + 1) % ring.length]!;
      return distance(point, closestPointOnSegment(point, a, b)) <= WALL_EDGE_TOLERANCE
        ? [{ building, index, length: distance(a, b) }]
        : [];
    }),
  );
}

function wallProblem(edges: WallEdge[]): string | null {
  if (edges.length === 0) return "is not on a building wall";
  const tall = edges.filter((e) => e.building.height >= WALL_MIN_HEIGHT);
  if (tall.length === 0) return `is on a building lower than ${WALL_MIN_HEIGHT} m`;
  const wide = tall.filter((e) => e.length >= AD_FACES.wall.width);
  if (wide.length === 0) return `is on a wall shorter than ${AD_FACES.wall.width} m`;
  if (wide.every((e) => e.building.party?.includes(e.index))) return "is on a party wall";
  return null;
}

function adSlotErrors(city: CityData, isClear: SiteChecks["isClear"]): string[] {
  const errors: string[] = [];
  const ids = city.adSlots.map((slot) => slot.id);
  if (new Set(ids).size !== ids.length) errors.push("Ad slot ids repeat");
  const next = city.nextAdSlotId ?? 0;
  if (ids.some((id) => !Number.isInteger(id) || id < 0 || id >= next)) {
    errors.push(`Ad slot ids fall outside 0..${next - 1}`);
  }
  const check = createAdSlotCheck({ ...city, isClear });
  for (const slot of city.adSlots) {
    const label = `Ad slot ${slot.id} (${slot.kind}) at ${slot.position}`;
    const problem = check(slot);
    if (problem) errors.push(`${label} ${problem}`);
    const wall =
      slot.kind === "wall" ? wallProblem(wallEdgesAt(slot.position, city.buildings)) : null;
    if (wall) errors.push(`${label} ${wall}`);
  }
  return errors;
}

function bridgeLabel(city: CityData, road: Road): string {
  const id = city.roads.indexOf(road);
  return road.name ? `Bridge road ${id} "${road.name}"` : `Bridge road ${id}`;
}

function bentRoads(span: BridgeSpan): Road[] {
  const [ux, uy] = span.axis;
  return span.pieces
    .filter(({ road }) => {
      const [ox, oy] = road.points[0]!;
      const offsets = road.points.map(([x, y]) => (y - oy) * ux - (x - ox) * uy);
      return Math.max(...offsets) - Math.min(...offsets) > road.width;
    })
    .map(({ source }) => source);
}

interface WaterBody {
  polygon: Vec2[];
  level: number;
  deep: boolean;
}

interface Water {
  bodies: WaterBody[];
  classes: Int32Array;
  heights: Float32Array;
}

function waterOf(city: CityData): Water {
  const { terrain } = city;
  const heights = decodeHeights(terrain.heights);
  const polygons = city.areas.filter((a) => a.kind === "water").map((a) => a.polygon);
  const classes = waterClasses({ ...terrain, values: heights }, polygons, city.bounds);
  const levels = polygons.map(() => Infinity);
  classes.forEach((body, i) => {
    if (body >= 0) levels[body] = Math.min(levels[body]!, heights[i]!);
  });
  const bodies = polygons.map((polygon, body) => ({
    polygon,
    level: Number.isFinite(levels[body]) ? levels[body]! : terrain.waterLevel,
    deep: Math.abs(signedArea(polygon)) >= DEEP_WATER_M2,
  }));
  return { bodies, classes, heights };
}

function bankErrors(city: CityData, { bodies, classes, heights }: Water): string[] {
  const { cols, rows, minX, minY, cellSize } = city.terrain;
  const lowest = bodies.map(() => ({ height: Infinity, at: [0, 0] as Vec2 }));
  classes.forEach((body, i) => {
    if (body < 0) return;
    const row = Math.floor(i / cols);
    const col = i % cols;
    for (const [dc, dr] of SIDES) {
      const c = col + dc;
      const r = row + dr;
      if (c < 0 || c >= cols || r < 0 || r >= rows || classes[r * cols + c]! >= 0) continue;
      const height = heights[r * cols + c]!;
      if (height < lowest[body]!.height) {
        lowest[body] = { height, at: [minX + c * cellSize, minY + r * cellSize] };
      }
    }
  });
  return bodies.flatMap(({ level, deep }, body) => {
    const freeboard = deep ? BANK_FREEBOARD : 0;
    const { height, at } = lowest[body]!;
    if (height >= level + freeboard - HEIGHT_STEP) return [];
    return [
      `Water body ${body} bank at ${at.map(Math.round).join(",")} is ${height.toFixed(1)} m, under its ${level.toFixed(1)} m water plus ${freeboard} m`,
    ];
  });
}

function bridgeErrors(city: CityData, world: CollisionWorld, { bodies }: Water): string[] {
  const bridges = city.roads.filter((road) => road.bridge);
  const spans = bridgeSpans(bridges, (x, y) => world.terrainHeight(x, y));
  const spanned = new Set(spans.flatMap((span) => span.roads));
  const unspanned = bridges
    .filter((road) => !spanned.has(road))
    .map(
      (road) => `${bridgeLabel(city, road)} has no deck (no outer end on one side of its crossing)`,
    );
  const bent = [...new Set(spans.flatMap(bentRoads))].map(
    (road) => `${bridgeLabel(city, road)} strays from its span axis by more than its width`,
  );
  const low = spans.flatMap((span) => {
    const station = span.stations.find((station) => {
      const centre: Vec2 = [
        (station.left[0] + station.right[0]) / 2,
        (station.left[1] + station.right[1]) / 2,
      ];
      return bodies.some(
        ({ polygon, level }) =>
          station.height < level + BRIDGE.clearance &&
          pointInPolygon(centre[0], centre[1], polygon),
      );
    });
    if (!station) return [];
    const at = station.left.map((v) => Math.round(v)).join(",");
    return [`Bridge deck at ${at} is under ${BRIDGE.clearance} m above the water`];
  });
  const open = (road: Road): boolean => road.parapets === false;
  const mixed = spans
    .filter((span) => span.roads.some(open) && !span.roads.every(open))
    .map(
      (span) =>
        `${bridgeLabel(city, span.roads.find(open)!)} has no parapets but shares its span with railed roads`,
    );
  return [...unspanned, ...bent, ...low, ...mixed, ...railCrossings(city, spans, world)];
}

function railCrossings(
  city: CityData,
  spans: readonly BridgeSpan[],
  world: CollisionWorld,
): string[] {
  const roads = city.roads.filter((road) => road.kind !== "pedestrian");
  return spans.flatMap((span) =>
    span.rails.flatMap((rail) =>
      rail.points.slice(1).flatMap((b, k) => {
        const a = rail.points[k]!;
        const crossed = roads.find((road) =>
          road.points.slice(1).some((d, i) => {
            const hit = segmentHit(a, b, road.points[i]!, d);
            if (hit === null) return false;
            const height = rail.heights[k]! + (rail.heights[k + 1]! - rail.heights[k]!) * hit;
            const [x, y] = [a[0] + (b[0] - a[0]) * hit, a[1] + (b[1] - a[1]) * hit];
            const surface = road.bridge
              ? world.groundHeight(x, y, height)
              : world.terrainHeight(x, y);
            return surface >= height - BRIDGE.railBelow && surface <= height + BRIDGE.railAbove;
          }),
        );
        if (!crossed) return [];
        const at = a.map((v) => Math.round(v)).join(",");
        return [`Bridge rail at ${at} crosses road ${city.roads.indexOf(crossed)}`];
      }),
    ),
  );
}

function segmentHit(a: Vec2, b: Vec2, c: Vec2, d: Vec2): number | null {
  const [rx, ry] = [b[0] - a[0], b[1] - a[1]];
  const [sx, sy] = [d[0] - c[0], d[1] - c[1]];
  const denominator = rx * sy - ry * sx;
  if (denominator === 0) return null;
  const t = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / denominator;
  const u = ((c[0] - a[0]) * ry - (c[1] - a[1]) * rx) / denominator;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : null;
}

function onPath(path: readonly Vec2[], point: Vec2): { offset: number; along: number } {
  let best = { offset: Infinity, along: 0 };
  let travelled = 0;
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1]!, path[i]!];
    const closest = closestPointOnSegment(point, a, b);
    const offset = distance(closest, point);
    if (offset < best.offset) best = { offset, along: travelled + distance(a, closest) };
    travelled += distance(a, b);
  }
  return best;
}

function gateErrors({ id, path, gates, maxSeconds }: Shortcut): string[] {
  const errors: string[] = [];
  if (gates.length < 2) errors.push(`Shortcut "${id}" has ${gates.length} gates (needs both ends)`);
  if (!(maxSeconds > 0)) errors.push(`Shortcut "${id}" has maxSeconds ${maxSeconds} (must be > 0)`);
  const placed = gates.map(({ left, right }) =>
    onPath(path, [(left[0] + right[0]) / 2, (left[1] + right[1]) / 2]),
  );
  placed.forEach(({ offset }, i) => {
    if (offset > GATE_PATH_TOLERANCE) {
      errors.push(`Shortcut "${id}" gate ${i} is ${offset.toFixed(1)} m off its path`);
    }
  });
  if (placed.some(({ along }, i) => i > 0 && along <= placed[i - 1]!.along)) {
    errors.push(`Shortcut "${id}" gates are not in path order`);
  }
  return errors;
}

function shortcutErrors(city: CityData, world: CollisionWorld): string[] {
  const shortcuts = city.shortcuts ?? [];
  const ids = shortcuts.map((shortcut) => shortcut.id);
  const repeated = [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))].map(
    (id) => `Shortcut id "${id}" repeats`,
  );
  return [
    ...repeated,
    ...shortcuts.flatMap((shortcut) => {
      const errors = gateErrors(shortcut);
      const samples = [
        shortcut.path[0]!,
        ...samplePolyline(shortcut.path, SHORTCUT_SAMPLE_STEP),
        shortcut.path.at(-1)!,
      ];
      const stuck = samples.find(
        ([x, y]) => world.isBlocked(x, y, SHORTCUT_CAB_RADIUS) || world.isSubmerged(x, y, Infinity),
      );
      if (stuck) {
        const at = stuck.map((v) => Math.round(v)).join(",");
        errors.push(`Shortcut "${shortcut.id}" is not drivable at ${at}`);
      }
      const ends = shortcut.gates.flatMap((gate) => [gate.left, gate.right]);
      if (ends.some(([x, y]) => !insidePerimeter(city.bounds, x, y))) {
        errors.push(`Shortcut "${shortcut.id}" has a gate outside the perimeter`);
      }
      return errors;
    }),
  ];
}

export function validateCity(city: CityData, expectWater: boolean): string[] {
  const errors: string[] = [];
  const { world, isFree, isClear, isSpawnSite } = createSiteChecks({ ...city, adSlots: [] });

  for (const landmark of city.landmarks) {
    if (!isFree(landmark.position)) {
      errors.push(`Landmark "${landmark.name}" at ${landmark.position} is blocked or in water`);
    }
  }

  const freeSpawns = city.spawnPoints.filter(isSpawnSite).length;
  const share = city.spawnPoints.length === 0 ? 0 : freeSpawns / city.spawnPoints.length;
  if (share < MIN_SPAWN_SHARE) {
    errors.push(`Only ${(share * 100).toFixed(1)}% of spawn points are free (need 95%)`);
  }

  if (expectWater) {
    const largestWater = Math.max(
      0,
      ...city.areas.filter((a) => a.kind === "water").map((a) => signedArea(a.polygon)),
    );
    if (largestWater < MIN_WATER_BODY_AREA) {
      errors.push(`Expected a water body of at least ${MIN_WATER_BODY_AREA} m², found none`);
    }
  }

  const { terrain } = city;
  const coversX = terrain.minX + (terrain.cols - 1) * terrain.cellSize >= city.bounds.maxX;
  const coversY = terrain.minY + (terrain.rows - 1) * terrain.cellSize >= city.bounds.maxY;
  if (terrain.minX > city.bounds.minX || terrain.minY > city.bounds.minY || !coversX || !coversY) {
    errors.push("Terrain grid does not cover the city bounds");
  }

  for (const { a, b, area } of overlappingPairs(city.buildings.map((b) => b.footprint))) {
    errors.push(`Buildings ${a} and ${b} overlap by ${area.toFixed(1)} m²`);
  }

  for (const point of uncoveredCrossings(city)) {
    errors.push(`Road crosses the perimeter at ${point} without a blockade`);
  }

  const water = waterOf(city);
  errors.push(...bankErrors(city, water));
  errors.push(...bridgeErrors(city, world, water));
  errors.push(...shortcutErrors(city, world));

  city.props.forEach((prop, i) => {
    if (prop.kind === "blockade") return;
    const label = `Prop ${i} (${prop.kind}) at ${prop.position}`;
    const reach = propReach(prop);
    if (prop.kind === "ramp" && !rampSamples(prop).every((p) => isClear(p, 0.5))) {
      errors.push(`${label} overlaps a building, water or a bridge`);
    }
    if (
      city.landmarks.some(
        (l) => distance(l.position, prop.position) < LANDMARK_PROP_DISTANCE + reach,
      )
    ) {
      errors.push(`${label} is within ${LANDMARK_PROP_DISTANCE} m of a landmark`);
    }
    if (city.spawnPoints.some((s) => distance(s, prop.position) < CLEARANCE + reach)) {
      errors.push(`${label} sits on a spawn point`);
    }
  });

  errors.push(...adSlotErrors(city, isClear));

  return errors;
}
