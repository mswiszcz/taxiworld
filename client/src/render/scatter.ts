import {
  pointInPolygon,
  type Area,
  type CityData,
  type RampProp,
  type Road,
  type Vec2,
} from "@taxiworld/shared";
import {
  FootprintIndex,
  SpatialGrid,
  cumulativeLengths,
  dedupe,
  distanceToSegment,
  hash2,
  pointAlong,
  ringCentroid,
  signedArea,
  tangentAt,
} from "./cityMath.ts";
import { findJunctions } from "./streetMarkings.ts";

export const SCATTER_KINDS = [
  "tree_round",
  "tree_tall",
  "tree_small",
  "lamp_post",
  "phone_box",
  "post_box",
  "bench",
  "bus_stop",
  "planter",
] as const;
export type ScatterKind = (typeof SCATTER_KINDS)[number];

export interface ScatterItem {
  kind: ScatterKind;
  position: Vec2;
  heading: number;
}

export interface ScatterWorld {
  isFree(x: number, y: number, radius: number): boolean;
}

export interface Keepout {
  position: Vec2;
  radius: number;
}

export type ScatterCity = Pick<
  CityData,
  "roads" | "areas" | "buildings" | "props" | "landmarks" | "spawnPoints"
>;

export const RADIUS: Record<ScatterKind, number> = {
  tree_round: 2.2,
  tree_tall: 1.8,
  tree_small: 1.4,
  lamp_post: 0.5,
  phone_box: 0.7,
  post_box: 0.45,
  bench: 1.1,
  bus_stop: 2,
  planter: 1.2,
};

const ROAD_CLEARANCE: Record<ScatterKind, number> = {
  tree_round: 1.4,
  tree_tall: 1.2,
  tree_small: 0.9,
  lamp_post: 0.4,
  phone_box: 0.6,
  post_box: 0.5,
  bench: 0.8,
  bus_stop: 0.5,
  planter: 0.8,
};

const LANDMARK_KEEPOUT = 9;
const SPAWN_KEEPOUT = 3;
const PROP_KEEPOUT = 1.5;
const BLOCKADE_MARGIN = 4;
const JUNCTION_KEEPOUT = 7;
const RAMP_RUN_UP = 40;
const RAMP_LANDING = 20;

interface RoadSideRule {
  kinds: readonly Road["kind"][];
  spacing: number;
  start: number;
  offset: number;
  keep: number;
  sides: "both" | "alternate" | "one";
  pick: (unit: number) => ScatterKind;
  salt: number;
  dense: boolean;
}

const treeKind = (unit: number): ScatterKind =>
  unit < 0.45 ? "tree_round" : unit < 0.8 ? "tree_small" : "tree_tall";

const ROAD_RULES: readonly RoadSideRule[] = [
  {
    kinds: ["major", "minor"],
    spacing: 28,
    start: 10,
    offset: 0.9,
    keep: 1,
    sides: "alternate",
    pick: () => "lamp_post",
    salt: 1,
    dense: false,
  },
  {
    kinds: ["major"],
    spacing: 17,
    start: 5,
    offset: 2.6,
    keep: 0.65,
    sides: "both",
    pick: treeKind,
    salt: 2,
    dense: true,
  },
  {
    kinds: ["minor"],
    spacing: 24,
    start: 14,
    offset: 2.2,
    keep: 0.4,
    sides: "both",
    pick: treeKind,
    salt: 3,
    dense: true,
  },
  {
    kinds: ["major"],
    spacing: 190,
    start: 80,
    offset: 2,
    keep: 1,
    sides: "one",
    pick: () => "bus_stop",
    salt: 4,
    dense: false,
  },
  {
    kinds: ["major"],
    spacing: 130,
    start: 45,
    offset: 1.7,
    keep: 0.8,
    sides: "one",
    pick: () => "phone_box",
    salt: 5,
    dense: false,
  },
  {
    kinds: ["major", "minor"],
    spacing: 150,
    start: 25,
    offset: 1.2,
    keep: 0.4,
    sides: "one",
    pick: () => "post_box",
    salt: 6,
    dense: false,
  },
  {
    kinds: ["pedestrian"],
    spacing: 16,
    start: 6,
    offset: -1.2,
    keep: 0.7,
    sides: "alternate",
    pick: (unit) => (unit < 0.5 ? "bench" : "planter"),
    salt: 7,
    dense: true,
  },
];

interface EdgeRule {
  spacing: number;
  inset: number;
  keep: number;
  pick: (unit: number) => ScatterKind;
  facing: boolean;
  salt: number;
}

const PARK_EDGE: readonly EdgeRule[] = [
  { spacing: 11, inset: 3.5, keep: 0.85, pick: treeKind, facing: false, salt: 11 },
  { spacing: 34, inset: 6, keep: 0.8, pick: () => "bench", facing: true, salt: 12 },
];

const PLAZA_EDGE: readonly EdgeRule[] = [
  { spacing: 22, inset: 2.5, keep: 0.6, pick: () => "planter", facing: true, salt: 21 },
  { spacing: 28, inset: 4, keep: 0.5, pick: () => "bench", facing: true, salt: 22 },
  { spacing: 30, inset: 4.5, keep: 0.4, pick: treeKind, facing: false, salt: 23 },
];

const PARK_GRID = 16;
const PARK_GRID_KEEP = 0.5;
const FLOWER_BED_AREA = 1500;

class Placer {
  private readonly items: ScatterItem[] = [];
  private readonly occupied = new SpatialGrid<ScatterItem>(16);
  private readonly roads = new SpatialGrid<[Vec2, Vec2, number]>(32);
  private readonly footprints: FootprintIndex;
  private readonly keepouts = new SpatialGrid<Keepout>(32);
  private readonly ramps: RampProp[];

  constructor(
    city: ScatterCity,
    private readonly world: ScatterWorld,
    keepouts: readonly Keepout[],
  ) {
    for (const road of city.roads) {
      const line = dedupe(road.points);
      for (let i = 1; i < line.length; i++) {
        const a = line[i - 1]!;
        const b = line[i]!;
        this.roads.insertBox(
          Math.min(a[0], b[0]),
          Math.min(a[1], b[1]),
          Math.max(a[0], b[0]),
          Math.max(a[1], b[1]),
          [a, b, road.width / 2],
        );
      }
    }
    this.footprints = new FootprintIndex(city.buildings.map((building) => building.footprint));
    for (const junction of findJunctions(city.roads).values()) {
      this.addKeepout({ position: junction.point, radius: JUNCTION_KEEPOUT });
    }
    for (const landmark of city.landmarks) {
      this.addKeepout({ position: landmark.position, radius: LANDMARK_KEEPOUT });
    }
    for (const spawn of city.spawnPoints)
      this.addKeepout({ position: spawn, radius: SPAWN_KEEPOUT });
    this.ramps = [];
    for (const prop of city.props) {
      if (prop.kind === "ramp") this.ramps.push(prop);
      else if (prop.kind === "blockade") {
        this.addKeepout({ position: prop.position, radius: prop.width / 2 + BLOCKADE_MARGIN });
      } else this.addKeepout({ position: prop.position, radius: PROP_KEEPOUT });
    }
    for (const keepout of keepouts) this.addKeepout(keepout);
  }

  get placed(): ScatterItem[] {
    return this.items;
  }

  place(kind: ScatterKind, position: Vec2, heading: number): boolean {
    const [x, y] = position;
    const radius = RADIUS[kind];
    if (!this.clearOfRoads(x, y, ROAD_CLEARANCE[kind] + radius * 0.5)) return false;
    if (this.footprints.containing(x, y).length > 0) return false;
    if (!this.world.isFree(x, y, radius)) return false;
    for (const keepout of this.keepouts.near(x, y, radius)) {
      if (Math.hypot(keepout.position[0] - x, keepout.position[1] - y) < keepout.radius + radius) {
        return false;
      }
    }
    if (this.inRampCorridor(x, y, radius)) return false;
    for (const other of this.occupied.near(x, y, radius + 2.5)) {
      const gap = RADIUS[other.kind] + radius;
      if (Math.hypot(other.position[0] - x, other.position[1] - y) < gap) return false;
    }
    const item = { kind, position, heading };
    this.items.push(item);
    this.occupied.insertBox(x, y, x, y, item);
    return true;
  }

  private addKeepout(keepout: Keepout): void {
    const [x, y] = keepout.position;
    const r = keepout.radius;
    this.keepouts.insertBox(x - r, y - r, x + r, y + r, keepout);
  }

  private clearOfRoads(x: number, y: number, clearance: number): boolean {
    for (const [a, b, half] of this.roads.near(x, y, clearance + 10)) {
      if (distanceToSegment(x, y, a, b) < half + clearance) return false;
    }
    return true;
  }

  private inRampCorridor(x: number, y: number, radius: number): boolean {
    return this.ramps.some((ramp) => {
      const dx = x - ramp.position[0];
      const dy = y - ramp.position[1];
      const u = dx * Math.cos(ramp.heading) + dy * Math.sin(ramp.heading);
      const v = -dx * Math.sin(ramp.heading) + dy * Math.cos(ramp.heading);
      const half = ramp.length / 2;
      return (
        u > -half - RAMP_RUN_UP - radius &&
        u < half + RAMP_LANDING + radius &&
        Math.abs(v) < ramp.width / 2 + 3 + radius
      );
    });
  }
}

export function scatterStreetLife(
  city: ScatterCity,
  world: ScatterWorld,
  density = 1,
  keepouts: readonly Keepout[] = [],
): ScatterItem[] {
  const placer = new Placer(city, world, keepouts);
  for (const rule of ROAD_RULES) {
    for (const road of city.roads) {
      if (road.bridge || !rule.kinds.includes(road.kind)) continue;
      placeAlongRoad(placer, road, rule, density);
    }
  }
  for (const area of city.areas) {
    if (area.kind === "park") placeInPark(placer, area, density);
    if (area.kind === "plaza") placeAlongEdges(placer, area, PLAZA_EDGE, density);
  }
  return placer.placed;
}

function keepRate(keep: number, dense: boolean, density: number): number {
  return dense ? keep * density : keep * Math.min(1, density * 1.6);
}

function placeAlongRoad(placer: Placer, road: Road, rule: RoadSideRule, density: number): void {
  const line = dedupe(road.points);
  if (line.length < 2) return;
  const lengths = cumulativeLengths(line);
  const total = lengths.at(-1)!;
  const keep = keepRate(rule.keep, rule.dense, density);
  let step = 0;
  for (let s = rule.start; s < total - 2; s += rule.spacing, step++) {
    const [px, py] = pointAlong(line, lengths, s);
    const [tx, ty] = tangentAt(line, lengths, s);
    const sides =
      rule.sides === "both"
        ? [1, -1]
        : rule.sides === "alternate"
          ? [step % 2 === 0 ? 1 : -1]
          : [hash2(px, py, rule.salt + 50) < 0.5 ? 1 : -1];
    for (const side of sides) {
      const offset = road.width / 2 + rule.offset;
      const x = px - ty * side * offset;
      const y = py + tx * side * offset;
      if (hash2(x, y, rule.salt) >= keep) continue;
      const heading = Math.atan2(-tx * side, ty * side);
      placer.place(rule.pick(hash2(x, y, rule.salt + 100)), [x, y], heading);
    }
  }
}

function placeAlongEdges(
  placer: Placer,
  area: Area,
  rules: readonly EdgeRule[],
  density: number,
): void {
  const ring = signedArea(area.polygon) < 0 ? [...area.polygon].reverse() : area.polygon;
  for (const rule of rules) {
    const keep = rule.keep * density;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]!;
      const b = ring[(i + 1) % ring.length]!;
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (length < rule.spacing * 0.5) continue;
      const tx = (b[0] - a[0]) / length;
      const ty = (b[1] - a[1]) / length;
      const count = Math.max(1, Math.floor(length / rule.spacing));
      for (let k = 0; k < count; k++) {
        const s = (k + 0.5) * (length / count);
        const x = a[0] + tx * s - ty * rule.inset;
        const y = a[1] + ty * s + tx * rule.inset;
        if (hash2(x, y, rule.salt) >= keep) continue;
        if (!pointInPolygon(x, y, ring as Vec2[])) continue;
        const heading = rule.facing
          ? Math.atan2(tx, -ty)
          : hash2(x, y, rule.salt + 9) * Math.PI * 2;
        placer.place(rule.pick(hash2(x, y, rule.salt + 100)), [x, y], heading);
      }
    }
  }
}

function placeInPark(placer: Placer, park: Area, density: number): void {
  placeAlongEdges(placer, park, PARK_EDGE, density);
  const ring = park.polygon;
  const xs = ring.map((p) => p[0]);
  const ys = ring.map((p) => p[1]);
  const keep = PARK_GRID_KEEP * density;
  for (
    let gx = Math.ceil(Math.min(...xs) / PARK_GRID) * PARK_GRID;
    gx < Math.max(...xs);
    gx += PARK_GRID
  ) {
    for (
      let gy = Math.ceil(Math.min(...ys) / PARK_GRID) * PARK_GRID;
      gy < Math.max(...ys);
      gy += PARK_GRID
    ) {
      const x = gx + (hash2(gx, gy, 31) - 0.5) * PARK_GRID * 0.7;
      const y = gy + (hash2(gx, gy, 32) - 0.5) * PARK_GRID * 0.7;
      if (hash2(x, y, 33) >= keep || !pointInPolygon(x, y, ring)) continue;
      placer.place(treeKind(hash2(x, y, 34)), [x, y], hash2(x, y, 35) * Math.PI * 2);
    }
  }
  if (Math.abs(signedArea(ring)) >= FLOWER_BED_AREA) {
    const centre = ringCentroid(ring);
    if (pointInPolygon(centre[0], centre[1], ring)) placer.place("planter", centre, 0);
  }
}
