import {
  BRIDGE,
  CollisionWorld,
  bridgeSpans,
  DECK_STEP,
  SMASHABLE_RADIUS,
  insidePerimeter,
  isBlockade,
  nearBlockade,
  pointInPolygon,
  RoadGraph,
  type BridgeSpan,
  type CityData,
  type Prop,
  type RampProp,
  type Road,
  type Vec2,
  type WorldSource,
} from "@taxiworld/shared";
import { overlappingPairs } from "./footprints.ts";
import { signedArea } from "./geometry.ts";
import { uncoveredCrossings } from "./perimeter.ts";
import { createRunCheck } from "./roads.ts";

export const CLEARANCE = 2.5;
export const LANDMARK_PROP_DISTANCE = 10;
export const SPAWN_RUN = 40;
const ON_ROAD = 1;
const MIN_SPAWN_SHARE = 0.95;
const MIN_WATER_BODY_AREA = 10_000;
const RAMP_SAMPLE_STEP = 1.5;
export const MAX_FILE_BYTES = 5 * 1024 * 1024;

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

function bridgeErrors(city: CityData, world: CollisionWorld): string[] {
  const inWater = insidePolygons(
    city.areas.filter((a) => a.kind === "water").map((a) => a.polygon),
  );
  const floor = city.terrain.waterLevel + BRIDGE.clearance;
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
      return inWater(centre) && station.height < floor;
    });
    if (!station) return [];
    const at = station.left.map((v) => Math.round(v)).join(",");
    return [`Bridge deck at ${at} is under ${BRIDGE.clearance} m above the water`];
  });
  return [...unspanned, ...bent, ...low, ...railCrossings(city, spans, world)];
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

export function validateCity(city: CityData, expectWater: boolean): string[] {
  const errors: string[] = [];
  const { world, isFree, isClear, isSpawnSite } = createSiteChecks(city);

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

  errors.push(...bridgeErrors(city, world));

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

  return errors;
}
