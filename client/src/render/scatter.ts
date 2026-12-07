import {
  CARS,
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
import { disc, occupySameGround, rail, shapeGap, type GroundShape } from "./groundFootprint.ts";
import type { ShopSite } from "./buildings/decor/shopLayout.ts";
import { facadeStyle } from "./facades.ts";
import { dressEmbankment, dressPlaza, dressShops, type DressingSite } from "./blockDressing.ts";
import {
  placeCrossingRails,
  placeJunctionFurniture,
  type FurnitureSite,
} from "./junctionFurniture.ts";
import type { SignalPlan } from "./signals.ts";
import { findJunctions, type Junction, type ZebraCrossing } from "./streetMarkings.ts";
import { junctionPatches } from "./junctionPatches.ts";
import { type FilledGap, findLaneGapStrips, insideFilledGap } from "./laneGaps.ts";
import { snapRoadEndpoints } from "./roadSnap.ts";
import { instanceSize } from "./vegetation.ts";

export const SCATTER_KINDS = [
  "tree_round",
  "tree_tall",
  "tree_small",
  "tree_autumn",
  "bush",
  "hedge",
  "flower_planter",
  "lamp_post",
  "phone_box",
  "post_box",
  "bench",
  "bus_stop",
  "planter",
  "traffic_light",
  "guard_rail",
  "street_sign",
  "banner_pole",
  "bike_rack",
  "cafe_set",
  "parasol",
  "a_board",
  "crate_stack",
  "barrel",
  "flower_cart",
] as const;
export type ScatterKind = (typeof SCATTER_KINDS)[number];

export const FAR_LOD_KINDS: readonly ScatterKind[] = [
  "tree_round",
  "tree_tall",
  "tree_small",
  "tree_autumn",
];

export const farModelName = (kind: ScatterKind): string => `${kind}_far`;

export interface ScatterItem {
  kind: ScatterKind;
  position: Vec2;
  heading: number;
  signal?: SignalPlan;
}

export interface ScatterWorld {
  isFree(x: number, y: number, radius: number): boolean;
  isWater?(x: number, y: number): boolean;
}

export interface Keepout {
  position: Vec2;
  radius: number;
}

export type ScatterCity = Pick<
  CityData,
  "roads" | "areas" | "buildings" | "props" | "landmarks" | "spawnPoints" | "shortcuts"
>;

export const RADIUS: Record<ScatterKind, number> = {
  tree_round: 2.4,
  tree_tall: 2,
  tree_small: 1.8,
  tree_autumn: 2.4,
  bush: 0.8,
  hedge: 1,
  flower_planter: 1.1,
  lamp_post: 0.5,
  phone_box: 0.7,
  post_box: 0.45,
  bench: 1.1,
  bus_stop: 2,
  planter: 1.2,
  traffic_light: 0.5,
  guard_rail: 1,
  street_sign: 0.35,
  banner_pole: 0.5,
  bike_rack: 0.7,
  cafe_set: 0.95,
  parasol: 0.4,
  a_board: 0.45,
  crate_stack: 0.65,
  barrel: 0.4,
  flower_cart: 1,
};

const ROAD_CLEARANCE: Record<ScatterKind, number> = {
  tree_round: 1.3,
  tree_tall: 1.2,
  tree_small: 0.9,
  tree_autumn: 1.3,
  bush: 0.5,
  hedge: 0.6,
  flower_planter: 0.7,
  lamp_post: 0.4,
  phone_box: 0.6,
  post_box: 0.5,
  bench: 0.8,
  bus_stop: 0.5,
  planter: 0.8,
  traffic_light: 0.4,
  guard_rail: 0.3,
  street_sign: 0.4,
  banner_pole: 0.4,
  bike_rack: 0.5,
  cafe_set: 0.3,
  parasol: 0.3,
  a_board: 0.3,
  crate_stack: 0.3,
  barrel: 0.3,
  flower_cart: 0.3,
};

const RAIL_SIDE_CLEARANCE = 0.25;
const DRESSING: ReadonlySet<ScatterKind> = new Set([
  "cafe_set",
  "parasol",
  "a_board",
  "crate_stack",
  "barrel",
  "flower_cart",
]);
const LOW_PROFILE: ReadonlySet<ScatterKind> = new Set(["guard_rail", ...DRESSING]);
const DRESSING_FREE_RADIUS = 0.3;
const CAB_LANE_HALF = Math.max(...Object.values(CARS).map((car) => car.radius)) + 1;
const TRUNK_FOOTPRINT: Partial<Record<ScatterKind, number>> = {
  tree_round: 0.35,
  tree_tall: 0.35,
  tree_small: 0.3,
  tree_autumn: 0.35,
};

export const CANOPY_HALF_WIDTH: Partial<Record<ScatterKind, number>> = {
  tree_round: 2.9,
  tree_autumn: 2.9,
  tree_small: 2.5,
  tree_tall: 2.45,
};

const CANOPY_POLES: ReadonlySet<ScatterKind> = new Set([
  "lamp_post",
  "traffic_light",
  "street_sign",
  "banner_pole",
]);

const canopyReach = (kind: ScatterKind, [x, y]: Vec2): number =>
  (CANOPY_HALF_WIDTH[kind] ?? 0) * instanceSize(kind, x, y);

const groundShape = (kind: ScatterKind, position: Vec2, heading: number): GroundShape =>
  kind === "guard_rail"
    ? rail(position, heading)
    : disc(position, TRUNK_FOOTPRINT[kind] ?? RADIUS[kind]);

export const standOff = (kind: ScatterKind): number =>
  ROAD_CLEARANCE[kind] + RADIUS[kind] * 0.5 + 0.05;

const MAX_CANOPY_REACH = 3.5;
export const CROWN_WALL_OVERLAP = 0.3;
const LANDMARK_KEEPOUT = 9;
const SPAWN_KEEPOUT = 3;
const PROP_KEEPOUT = 1.5;
const BLOCKADE_MARGIN = 4;
const JUNCTION_KEEPOUT = 7;
const SHORTCUT_KEEPOUT = 4;
const GATE_POST_KEEPOUT = 0.8;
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
  uniform?: number;
  lined?: number;
  pavement?: number;
  clearOfShops?: boolean;
}

const plazaPlanter = (unit: number): ScatterKind => (unit < 0.5 ? "planter" : "flower_planter");

const treeKind = (unit: number): ScatterKind =>
  unit < 0.1
    ? "tree_autumn"
    : unit < 0.58
      ? "tree_round"
      : unit < 0.72
        ? "tree_small"
        : "tree_tall";

const SIGNAL_RESERVE = 0.6;
const BANNER_PAVEMENT = 1.8;
const RACK_PAVEMENT = 2.6;

const CIVIC_RULES: readonly RoadSideRule[] = [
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
];

const KERBSIDE_RULES: readonly RoadSideRule[] = [
  {
    kinds: ["major"],
    spacing: 70,
    start: 35,
    offset: 0.9,
    keep: 0.4,
    sides: "one",
    pick: () => "banner_pole",
    salt: 8,
    dense: false,
    pavement: BANNER_PAVEMENT,
    clearOfShops: true,
  },
  {
    kinds: ["major", "minor"],
    spacing: 55,
    start: 20,
    offset: 1.4,
    keep: 0.35,
    sides: "one",
    pick: () => "bike_rack",
    salt: 9,
    dense: false,
    pavement: RACK_PAVEMENT,
    clearOfShops: true,
  },
];

const ROAD_RULES: readonly RoadSideRule[] = [
  {
    kinds: ["major", "minor"],
    spacing: 15,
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
    spacing: 14,
    start: 5,
    offset: 2.6,
    keep: 0.75,
    sides: "both",
    pick: treeKind,
    salt: 2,
    dense: true,
    uniform: 0.75,
    lined: 0.6,
  },
  {
    kinds: ["minor"],
    spacing: 16,
    start: 9,
    offset: 2.2,
    keep: 0.65,
    sides: "both",
    pick: treeKind,
    salt: 3,
    dense: true,
    uniform: 0.75,
    lined: 0.43,
  },
  {
    kinds: ["pedestrian"],
    spacing: 12,
    start: 6,
    offset: -1.2,
    keep: 0.7,
    sides: "alternate",
    pick: (unit) => (unit < 0.5 ? "bench" : unit < 0.75 ? "planter" : "flower_planter"),
    salt: 7,
    dense: true,
  },
];

type Orient = "facing" | "along" | "random";

interface EdgeRule {
  spacing: number;
  inset: number;
  keep: number;
  pick: (unit: number) => ScatterKind;
  orient: Orient;
  salt: number;
}

const PARK_EDGE: readonly EdgeRule[] = [
  { spacing: 8, inset: 3.5, keep: 0.9, pick: treeKind, orient: "random", salt: 11 },
  { spacing: 34, inset: 6, keep: 0.8, pick: () => "bench", orient: "facing", salt: 12 },
  { spacing: 4.1, inset: 1.6, keep: 0.5, pick: () => "hedge", orient: "along", salt: 13 },
  { spacing: 11, inset: 5.5, keep: 0.6, pick: () => "bush", orient: "random", salt: 14 },
];

const PLAZA_EDGE: readonly EdgeRule[] = [
  { spacing: 14, inset: 2.5, keep: 0.75, pick: plazaPlanter, orient: "facing", salt: 21 },
  { spacing: 28, inset: 4, keep: 0.5, pick: () => "bench", orient: "facing", salt: 22 },
  { spacing: 30, inset: 4.5, keep: 0.4, pick: treeKind, orient: "random", salt: 23 },
];

const PLAZA_GRID = 13;
const PLAZA_GRID_KEEP = 0.4;

const FRONTAGE_ROADS: readonly Road["kind"][] = ["major", "minor"];
const FRONTAGE_STEP = 8;
const FRONTAGE_REACH = 24;
const FRONTAGE_PROBE = 1;
const SHOPFRONT_MIN = 5;
const SHOPFRONT_GAP = 1.3;
const SHOPFRONT_KEEP = 0.55;
const MID_ROW_MIN = 11;
const OPEN_ROW = 8;
const MID_ROW_KEEP = 0.6;
const MID_ROW_TREE_LINED = 0.4;

const GARDEN_ROADS: readonly Road["kind"][] = ["minor"];
const GARDEN_MIN = 12;
const GARDEN_SETBACK = 1;
const GARDEN_KEEP = 0.5;
const HEDGE_PITCH = 2.05;
const HEDGE_RUN = 4;
const BUS_STOP_CLEAR = 7;
const SHOP_REACH = 6;
const PAVEMENT_PROBE = 0.25;
const PAVEMENT_REACH = 12;
const BUS_STOP_SHY: ReadonlySet<ScatterKind> = new Set([
  "hedge",
  "bike_rack",
  "banner_pole",
  ...DRESSING,
]);

const shopfrontKind = (unit: number): ScatterKind =>
  unit < 0.3 ? "planter" : unit < 0.55 ? "flower_planter" : unit < 0.85 ? "bench" : "post_box";

const PARK_GRID = 11;
const PARK_GRID_KEEP = 0.75;
const PARK_BUSH_SHARE = 0.2;
const FLOWER_BED_AREA = 1500;

class Placer implements FurnitureSite, DressingSite {
  private readonly items: ScatterItem[] = [];
  private readonly occupied = new SpatialGrid<ScatterItem>(16);
  private readonly roads = new SpatialGrid<[Vec2, Vec2, number, Road]>(32);
  private readonly filledGaps: SpatialGrid<FilledGap>;
  private readonly footprints: FootprintIndex;
  private readonly junctions: FootprintIndex;
  private readonly keepouts = new SpatialGrid<Keepout>(32);
  private held = new SpatialGrid<Keepout>(32);
  private readonly shortcuts = new SpatialGrid<[Vec2, Vec2]>(32);
  private readonly walls = new SpatialGrid<[Vec2, Vec2]>(32);
  private readonly ramps: RampProp[];
  private readonly shopBuildings: ReadonlySet<number>;
  readonly junctionNodes: Junction[];

  constructor(
    city: ScatterCity,
    private readonly world: ScatterWorld,
    keepouts: readonly Keepout[],
  ) {
    this.footprints = new FootprintIndex(city.buildings.map((building) => building.footprint));
    for (const { footprint } of city.buildings) {
      footprint.forEach((a, i) => {
        const b = footprint[(i + 1) % footprint.length]!;
        this.walls.insertBox(
          Math.min(a[0], b[0]),
          Math.min(a[1], b[1]),
          Math.max(a[0], b[0]),
          Math.max(a[1], b[1]),
          [a, b],
        );
      });
    }
    this.shopBuildings = new Set(
      city.buildings.flatMap((building, index) => (facadeStyle(building).shops ? [index] : [])),
    );
    const snappedRoads = snapRoadEndpoints(
      city.roads,
      (x, y) => this.footprints.containing(x, y).length > 0,
    );
    for (const road of snappedRoads) {
      const line = dedupe(road.points);
      for (let i = 1; i < line.length; i++) {
        const a = line[i - 1]!;
        const b = line[i]!;
        this.roads.insertBox(
          Math.min(a[0], b[0]),
          Math.min(a[1], b[1]),
          Math.max(a[0], b[0]),
          Math.max(a[1], b[1]),
          [a, b, road.width / 2, road],
        );
      }
    }
    this.filledGaps = findLaneGapStrips(snappedRoads).gaps;
    const areas = new FootprintIndex(city.areas.map((area) => area.polygon));
    this.junctions = new FootprintIndex(
      junctionPatches(
        snappedRoads.filter((r) => !r.bridge),
        (x, y) => this.footprints.containing(x, y).length > 0 || areas.containing(x, y).length > 0,
      ).map((patch) => patch.ring),
    );
    this.junctionNodes = [...findJunctions(snappedRoads).values()];
    for (const junction of this.junctionNodes) {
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
    for (const { path, gates } of city.shortcuts ?? []) {
      for (const { left, right } of gates) {
        this.addKeepout({ position: left, radius: GATE_POST_KEEPOUT });
        this.addKeepout({ position: right, radius: GATE_POST_KEEPOUT });
      }
      for (let i = 1; i < path.length; i++) {
        const [a, b] = [path[i - 1]!, path[i]!];
        this.shortcuts.insertBox(
          Math.min(a[0], b[0]),
          Math.min(a[1], b[1]),
          Math.max(a[0], b[0]),
          Math.max(a[1], b[1]),
          [a, b],
        );
      }
    }
  }

  get placed(): ScatterItem[] {
    return this.items;
  }

  buildingAlong(x: number, y: number, nx: number, ny: number, reach: number): number | undefined {
    for (let d = FRONTAGE_PROBE; d <= reach; d += FRONTAGE_PROBE) {
      if (this.footprints.containing(x + nx * d, y + ny * d).length > 0) return d;
    }
    return undefined;
  }

  shopAlong(x: number, y: number, nx: number, ny: number, reach: number): boolean {
    const d = this.buildingAlong(x, y, nx, ny, reach);
    return d !== undefined && this.hasShops(x + nx * d, y + ny * d);
  }

  hasShops(x: number, y: number): boolean {
    return this.footprints.containing(x, y).some((index) => this.shopBuildings.has(index));
  }

  unobstructed(kind: ScatterKind, positions: readonly Vec2[], heading: number): Vec2[] {
    const open: Vec2[] = [];
    for (const position of positions) {
      if (!this.clear(kind, position, heading)) break;
      if (!this.crowded(kind, position, heading)) open.push(position);
    }
    return open;
  }

  placeCluster(pieces: readonly { kind: ScatterKind; position: Vec2; heading: number }[]): boolean {
    if (!pieces.every(({ kind, position, heading }) => this.fits(kind, position, heading))) {
      return false;
    }
    for (const { kind, position, heading } of pieces) this.insert({ kind, position, heading });
    return true;
  }

  reserve(position: Vec2, radius: number): void {
    this.addKeepout({ position, radius });
  }

  pavementDepth(x: number, y: number, nx: number, ny: number): number {
    for (let d = PAVEMENT_PROBE; d <= PAVEMENT_REACH; d += PAVEMENT_PROBE) {
      const px = x + nx * d;
      const py = y + ny * d;
      if (
        !this.clearOfRoads(px, py, 0, true) ||
        this.junctions.containing(px, py).length > 0 ||
        this.footprints.containing(px, py).length > 0
      ) {
        return d;
      }
    }
    return PAVEMENT_REACH;
  }

  waterAlong(x: number, y: number, nx: number, ny: number, reach: number): number | undefined {
    if (!this.world.isWater) return undefined;
    for (let d = PAVEMENT_PROBE; d <= reach; d += PAVEMENT_PROBE) {
      if (this.footprints.containing(x + nx * d, y + ny * d).length > 0) return undefined;
      if (this.world.isWater(x + nx * d, y + ny * d)) return d;
    }
    return undefined;
  }

  placeRun(kind: ScatterKind, positions: readonly Vec2[], heading: number): boolean {
    if (!positions.every((position) => this.fits(kind, position, heading))) return false;
    for (const position of positions) this.place(kind, position, heading);
    return true;
  }

  standOff(kind: ScatterKind): number {
    return standOff(kind);
  }

  place(kind: ScatterKind, position: Vec2, heading: number, signal?: SignalPlan): boolean {
    if (!this.fits(kind, position, heading)) return false;
    this.insert(signal ? { kind, position, heading, signal } : { kind, position, heading });
    return true;
  }

  private insert(item: ScatterItem): void {
    const [x, y] = item.position;
    this.items.push(item);
    this.occupied.insertBox(x, y, x, y, item);
  }

  private fits(kind: ScatterKind, position: Vec2, heading: number): boolean {
    return this.clear(kind, position, heading) && !this.crowded(kind, position, heading);
  }

  private clear(kind: ScatterKind, position: Vec2, heading: number): boolean {
    const [x, y] = position;
    const shape = groundShape(kind, position, heading);
    const radius = DRESSING.has(kind)
      ? DRESSING_FREE_RADIUS
      : kind === "guard_rail"
        ? RAIL_SIDE_CLEARANCE
        : RADIUS[kind];
    const walkable = DRESSING.has(kind);
    if (!this.clearOfRoads(x, y, ROAD_CLEARANCE[kind] + RADIUS[kind] * 0.5, walkable)) return false;
    if (insideFilledGap(x, y, this.filledGaps, radius + 0.4)) return false;
    if (this.inNarrowMedian(x, y)) return false;
    if (this.footprints.containing(x, y).length > 0) return false;
    if (this.junctions.containing(x, y).length > 0) return false;
    const samples = shape.from === shape.to ? [position] : [shape.from, position, shape.to];
    if (!samples.every(([sx, sy]) => this.world.isFree(sx, sy, radius))) return false;
    const reach = Math.hypot(shape.to[0] - shape.from[0], shape.to[1] - shape.from[1]) / 2;
    const grids = kind.startsWith("tree") ? [this.keepouts, this.held] : [this.keepouts];
    for (const grid of grids) {
      for (const keepout of grid.near(x, y, radius + reach)) {
        if (shapeGap(shape, disc(keepout.position, 0)) < keepout.radius + radius) return false;
      }
    }
    if (this.onShortcut(shape, position, reach)) return false;
    if (this.crownTouchesWall(kind, position)) return false;
    return !this.inRampCorridor(x, y, radius);
  }

  private crownTouchesWall(kind: ScatterKind, position: Vec2): boolean {
    const reach = canopyReach(kind, position);
    if (reach === 0) return false;
    for (const [a, b] of this.walls.near(position[0], position[1], reach)) {
      if (distanceToSegment(position[0], position[1], a, b) < reach - CROWN_WALL_OVERLAP)
        return true;
    }
    return false;
  }

  private crowded(kind: ScatterKind, position: Vec2, heading: number): boolean {
    const [x, y] = position;
    const shape = groundShape(kind, position, heading);
    const radius = RADIUS[kind];
    for (const other of this.occupied.near(x, y, radius + 3.5)) {
      const crowds =
        LOW_PROFILE.has(kind) || LOW_PROFILE.has(other.kind)
          ? occupySameGround(shape, groundShape(other.kind, other.position, other.heading))
          : Math.hypot(other.position[0] - x, other.position[1] - y) < RADIUS[other.kind] + radius;
      if (crowds) return true;
    }
    return (
      this.crownSwallowsPole(kind, position) || (BUS_STOP_SHY.has(kind) && this.nearBusStop(x, y))
    );
  }

  private crownSwallowsPole(kind: ScatterKind, position: Vec2): boolean {
    const crown = canopyReach(kind, position);
    if (crown === 0 && !CANOPY_POLES.has(kind)) return false;
    for (const other of this.occupied.near(position[0], position[1], MAX_CANOPY_REACH)) {
      const reach =
        crown > 0
          ? CANOPY_POLES.has(other.kind)
            ? crown
            : 0
          : canopyReach(other.kind, other.position);
      if (
        reach > 0 &&
        Math.hypot(other.position[0] - position[0], other.position[1] - position[1]) < reach
      ) {
        return true;
      }
    }
    return false;
  }

  private nearBusStop(x: number, y: number): boolean {
    for (const other of this.occupied.near(x, y, BUS_STOP_CLEAR)) {
      if (
        other.kind === "bus_stop" &&
        Math.hypot(other.position[0] - x, other.position[1] - y) < BUS_STOP_CLEAR
      ) {
        return true;
      }
    }
    return false;
  }

  hold({ position: [x, y], radius }: Keepout): void {
    this.held.insertBox(x - radius, y - radius, x + radius, y + radius, {
      position: [x, y],
      radius,
    });
  }

  releaseHeld(): void {
    this.held = new SpatialGrid<Keepout>(32);
  }

  private addKeepout(keepout: Keepout): void {
    const [x, y] = keepout.position;
    const r = keepout.radius;
    this.keepouts.insertBox(x - r, y - r, x + r, y + r, keepout);
  }

  private clearOfRoads(x: number, y: number, clearance: number, walkable = false): boolean {
    for (const [a, b, half, road] of this.roads.near(x, y, clearance + 10)) {
      const reach = walkable && road.kind === "pedestrian" ? CAB_LANE_HALF : half;
      if (distanceToSegment(x, y, a, b) < reach + clearance) return false;
    }
    return true;
  }

  private onShortcut(shape: GroundShape, [x, y]: Vec2, reach: number): boolean {
    const lane = SHORTCUT_KEEPOUT + shape.radius;
    for (const [a, b] of this.shortcuts.near(x, y, lane + reach)) {
      if (shapeGap(shape, { from: a, to: b, radius: 0 }) < lane) return true;
    }
    return false;
  }

  private inNarrowMedian(x: number, y: number): boolean {
    const closest = new Map<Road, { ux: number; uy: number; edgeDist: number }>();
    for (const [a, b, half, road] of this.roads.near(x, y, 12)) {
      if (road.bridge || road.kind === "pedestrian") continue;
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const len2 = dx * dx + dy * dy;
      const t =
        len2 > 1e-6 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / len2)) : 0;
      const vx = a[0] + dx * t - x;
      const vy = a[1] + dy * t - y;
      const dist = Math.hypot(vx, vy);
      const edgeDist = dist - half;
      if (edgeDist >= 2.2 || dist < 1e-4) continue;
      const prev = closest.get(road);
      if (!prev || edgeDist < prev.edgeDist) {
        closest.set(road, { ux: vx / dist, uy: vy / dist, edgeDist });
      }
    }
    if (closest.size < 2) return false;
    const dirs = [...closest.values()];
    for (let i = 0; i < dirs.length; i++) {
      for (let j = i + 1; j < dirs.length; j++) {
        if (dirs[i]!.ux * dirs[j]!.ux + dirs[i]!.uy * dirs[j]!.uy < -0.3) return true;
      }
    }
    return false;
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
  crossings: readonly ZebraCrossing[] = [],
  shops: readonly ShopSite[] = [],
  dressed = true,
): ScatterItem[] {
  const placer = new Placer(city, world, keepouts);
  for (const area of city.areas) {
    if (area.kind === "park") placeInPark(placer, area, density);
    if (area.kind === "plaza") placeInPlaza(placer, area, density);
  }
  placeRoadRules(placer, city.roads, CIVIC_RULES, density);
  reserveSignalSpots(placer);
  placeRoadRules(placer, city.roads, ROAD_RULES, density);
  for (const road of city.roads) {
    if (!road.bridge && FRONTAGE_ROADS.includes(road.kind)) placeFrontage(placer, road, density);
  }
  placer.releaseHeld();
  placeJunctionFurniture(placer, placer.junctionNodes);
  placeRoadRules(placer, city.roads, KERBSIDE_RULES, density);
  placeCrossingRails(placer, crossings);
  if (dressed) {
    dressShops(placer, shops, crossings, density);
    for (const area of city.areas) if (area.kind === "plaza") dressPlaza(placer, area, density);
    for (const road of city.roads) dressEmbankment(placer, road, density);
  }
  return placer.placed;
}

function reserveSignalSpots(placer: Placer): void {
  placeJunctionFurniture(
    {
      place: (kind, position) => {
        if (kind === "traffic_light") placer.hold({ position, radius: SIGNAL_RESERVE });
        return true;
      },
      placeRun: () => true,
      unobstructed: () => [],
      buildingAlong: (x, y, nx, ny, reach) => placer.buildingAlong(x, y, nx, ny, reach),
      standOff: (kind) => placer.standOff(kind),
    },
    placer.junctionNodes,
  );
}

function placeRoadRules(
  placer: Placer,
  roads: readonly Road[],
  rules: readonly RoadSideRule[],
  density: number,
): void {
  for (const rule of rules) {
    for (const road of roads) {
      if (road.bridge || !rule.kinds.includes(road.kind)) continue;
      placeAlongRoad(placer, road, rule, density);
    }
  }
}

function keepRate(keep: number, dense: boolean, density: number): number {
  return dense ? keep * density : keep * Math.min(1, density * 1.6);
}

function placeAlongRoad(placer: Placer, road: Road, rule: RoadSideRule, density: number): void {
  const line = dedupe(road.points);
  if (line.length < 2) return;
  const species = hash2(line[0]![0], line[0]![1], rule.salt + 200);
  if (rule.lined !== undefined && hash2(line[0]![0], line[0]![1], rule.salt + 300) >= rule.lined) {
    return;
  }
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
      const baseOffset = road.width / 2 + rule.offset;
      const baseX = px - ty * side * baseOffset;
      const baseY = py + tx * side * baseOffset;
      if (hash2(baseX, baseY, rule.salt) >= keep) continue;
      const unit =
        hash2(baseX, baseY, rule.salt + 150) < (rule.uniform ?? 0)
          ? species
          : hash2(baseX, baseY, rule.salt + 100);
      const kind = rule.pick(unit);
      const offset = road.width / 2 + Math.max(rule.offset, standOff(kind));
      const x = px - ty * side * offset;
      const y = py + tx * side * offset;
      if (
        rule.pavement !== undefined &&
        placer.buildingAlong(x, y, -ty * side, tx * side, rule.pavement) !== undefined
      ) {
        continue;
      }
      if (rule.clearOfShops && placer.shopAlong(x, y, -ty * side, tx * side, SHOP_REACH)) continue;
      placer.place(kind, [x, y], Math.atan2(-tx * side, ty * side));
    }
  }
}

function placeFrontage(placer: Placer, road: Road, density: number): void {
  const line = dedupe(road.points);
  if (line.length < 2) return;
  const lengths = cumulativeLengths(line);
  const total = lengths.at(-1)!;
  const edge = road.width / 2;
  const species = hash2(line[0]![0], line[0]![1], 202);
  const lined = hash2(line[0]![0], line[0]![1], 203) < MID_ROW_TREE_LINED;
  let step = 0;
  for (let s = FRONTAGE_STEP / 2; s < total - 2; s += FRONTAGE_STEP, step++) {
    const [px, py] = pointAlong(line, lengths, s);
    const [tx, ty] = tangentAt(line, lengths, s);
    for (const side of [1, -1]) {
      const nx = -ty * side;
      const ny = tx * side;
      const toRoad = Math.atan2(-tx * side, ty * side);
      const front = placer.buildingAlong(px, py, nx, ny, edge + FRONTAGE_REACH);
      const pavement = front === undefined ? undefined : front - edge;
      const garden =
        front !== undefined &&
        GARDEN_ROADS.includes(road.kind) &&
        pavement! >= GARDEN_MIN &&
        hash2(px + nx * front, py + ny * front, 44) < GARDEN_KEEP * density;
      if (garden) {
        const d = front - GARDEN_SETBACK;
        const run = Array.from({ length: HEDGE_RUN }, (_, k): Vec2 => {
          const along = (k - (HEDGE_RUN - 1) / 2) * HEDGE_PITCH;
          return [px + nx * d + tx * along, py + ny * d + ty * along];
        });
        const shopsBehind = run.some(([x, y]) =>
          placer.hasShops(x + nx * (GARDEN_SETBACK + 0.3), y + ny * (GARDEN_SETBACK + 0.3)),
        );
        if (!shopsBehind) placer.placeRun("hedge", run, Math.atan2(ty, tx));
      } else if (front !== undefined && pavement! >= SHOPFRONT_MIN) {
        const d = front - SHOPFRONT_GAP;
        const x = px + nx * d;
        const y = py + ny * d;
        if (hash2(x, y, 41) < SHOPFRONT_KEEP * density) {
          placer.place(shopfrontKind(hash2(x, y, 42)), [x, y], toRoad);
        }
      }
      if (pavement !== undefined && pavement < MID_ROW_MIN) continue;
      const d = edge + (pavement === undefined ? OPEN_ROW : pavement / 2);
      const x = px + nx * d;
      const y = py + ny * d;
      if (hash2(x, y, 43) >= MID_ROW_KEEP * density) continue;
      if (step % 2 === 0 && !lined) continue;
      const kind = step % 2 === 0 ? treeKind(species) : "bench";
      placer.place(kind, [x, y], toRoad);
    }
  }
}

function placeInPlaza(placer: Placer, plaza: Area, density: number): void {
  placeAlongEdges(placer, plaza, PLAZA_EDGE, density);
  const ring = plaza.polygon;
  const keep = PLAZA_GRID_KEEP * density;
  for (const [gx, gy] of gridNodes(ring, PLAZA_GRID)) {
    if (hash2(gx, gy, 51) >= keep || !pointInPolygon(gx, gy, ring)) continue;
    const unit = hash2(gx, gy, 52);
    const kind = unit < 0.5 ? treeKind(hash2(gx, gy, 53)) : unit < 0.8 ? "bench" : "planter";
    placer.place(kind, [gx, gy], Math.floor(hash2(gx, gy, 54) * 4) * (Math.PI / 2));
  }
}

function* gridNodes(ring: readonly Vec2[], spacing: number): Generator<Vec2> {
  const xs = ring.map((p) => p[0]);
  const ys = ring.map((p) => p[1]);
  const maxX = Math.max(...xs);
  const maxY = Math.max(...ys);
  for (let gx = Math.ceil(Math.min(...xs) / spacing) * spacing; gx < maxX; gx += spacing) {
    for (let gy = Math.ceil(Math.min(...ys) / spacing) * spacing; gy < maxY; gy += spacing) {
      yield [gx, gy];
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
        const heading =
          rule.orient === "facing"
            ? Math.atan2(tx, -ty)
            : rule.orient === "along"
              ? Math.atan2(ty, tx)
              : hash2(x, y, rule.salt + 9) * Math.PI * 2;
        placer.place(rule.pick(hash2(x, y, rule.salt + 100)), [x, y], heading);
      }
    }
  }
}

function placeInPark(placer: Placer, park: Area, density: number): void {
  placeAlongEdges(placer, park, PARK_EDGE, density);
  const ring = park.polygon;
  const keep = PARK_GRID_KEEP * density;
  for (const [gx, gy] of gridNodes(ring, PARK_GRID)) {
    const x = gx + (hash2(gx, gy, 31) - 0.5) * PARK_GRID * 0.7;
    const y = gy + (hash2(gx, gy, 32) - 0.5) * PARK_GRID * 0.7;
    if (hash2(x, y, 33) >= keep || !pointInPolygon(x, y, ring)) continue;
    const kind = hash2(x, y, 36) < PARK_BUSH_SHARE ? "bush" : treeKind(hash2(x, y, 34));
    placer.place(kind, [x, y], hash2(x, y, 35) * Math.PI * 2);
  }
  if (Math.abs(signedArea(ring)) >= FLOWER_BED_AREA) {
    const centre = ringCentroid(ring);
    if (pointInPolygon(centre[0], centre[1], ring)) placer.place("planter", centre, 0);
  }
}
