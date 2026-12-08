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
  closestPointOnSegment,
  cumulativeLengths,
  dedupe,
  direction,
  distanceToSegment,
  hash2,
  pick,
  pointAlong,
  ringCentroid,
  signedArea,
  tangentAt,
} from "./cityMath.ts";
import {
  disc,
  occupySameGround,
  rail,
  shapeGap,
  span,
  type GroundShape,
} from "./groundFootprint.ts";
import type { ShopSite } from "./buildings/decor/shopLayout.ts";
import { facadeStyle, stuccoQuarter } from "./facades.ts";
import {
  dressEmbankment,
  dressShops,
  zebraLandings,
  LANDING_RADIUS,
  type DressingSite,
} from "./blockDressing.ts";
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
import { NEAR_ONLY, instanceSize, isSolid } from "./vegetation.ts";
import { PROP_BODIES } from "./propHits.ts";
import { dressForecourts, dressPlazaIslands, type ForecourtSite } from "./forecourts.ts";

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
  "rock",
  "rock_flat",
  "grass_tuft",
  "grass_clump",
  "flowers_yellow",
  "flowers_white",
  "fern",
  "reeds",
  "play_slide",
  "play_swing",
  "play_seesaw",
  "scaffold",
] as const;
export type ScatterKind = (typeof SCATTER_KINDS)[number];

export const FAR_LOD_KINDS: readonly ScatterKind[] = [
  "tree_round",
  "tree_tall",
  "tree_small",
  "tree_autumn",
  "play_swing",
  "scaffold",
];

export const farModelName = (kind: ScatterKind): string => `${kind}_far`;

export interface ScatterItem {
  kind: ScatterKind;
  position: Vec2;
  heading: number;
  signal?: SignalPlan;
}

interface Seat {
  position: Vec2;
  heading: number;
}

type SeatMode = "anchored" | "fixed" | "snapped";

export interface ScatterWorld {
  isFree(x: number, y: number, radius: number): boolean;
  isWater?(x: number, y: number): boolean;
  heightAt?(x: number, y: number): number;
}

export interface Keepout {
  position: Vec2;
  radius: number;
}

export type ScatterCity = Pick<
  CityData,
  "roads" | "areas" | "buildings" | "props" | "landmarks" | "spawnPoints" | "shortcuts"
> &
  Partial<Pick<CityData, "origin">>;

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
  rock: 0.5,
  rock_flat: 0.55,
  grass_tuft: 0.3,
  grass_clump: 0.45,
  flowers_yellow: 0.3,
  flowers_white: 0.25,
  fern: 0.6,
  reeds: 0.3,
  play_slide: 3,
  play_swing: 2.3,
  play_seesaw: 2.4,
  scaffold: 2.6,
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
  rock: 1,
  rock_flat: 1,
  grass_tuft: 0.8,
  grass_clump: 0.8,
  flowers_yellow: 0.8,
  flowers_white: 0.8,
  fern: 0.8,
  reeds: 0.8,
  play_slide: 4,
  play_swing: 4,
  play_seesaw: 4,
  scaffold: 0.4,
};

const RAIL_SIDE_CLEARANCE = 0.25;
const GROUND_STEP = 0.5;
const DRESSING: ReadonlySet<ScatterKind> = new Set([
  "cafe_set",
  "parasol",
  "a_board",
  "crate_stack",
  "barrel",
  "flower_cart",
]);
const LOW_PROFILE: ReadonlySet<ScatterKind> = new Set(["guard_rail", ...DRESSING, ...NEAR_ONLY]);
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

const SCAFFOLD_HALF_LENGTH = 2.5;
const SCAFFOLD_HALF_DEPTH = 1.87;
const SCAFFOLD_FREE_RADIUS = 0.3;

const groundShape = (kind: ScatterKind, position: Vec2, heading: number): GroundShape =>
  kind === "guard_rail"
    ? rail(position, heading)
    : kind === "scaffold"
      ? span(position, heading + Math.PI / 2, SCAFFOLD_HALF_LENGTH, SCAFFOLD_HALF_DEPTH)
      : kind === "bench"
        ? span(position, heading - Math.PI / 2, BENCH_HALF_LENGTH, BENCH_HALF_DEPTH)
        : disc(position, TRUNK_FOOTPRINT[kind] ?? RADIUS[kind]);

const bodyShape = (kind: ScatterKind, position: Vec2, heading: number): GroundShape =>
  kind === "bench" || kind === "guard_rail" || kind === "scaffold" || !isSolid(kind)
    ? groundShape(kind, position, heading)
    : disc(position, PROP_BODIES[kind].hitRadius);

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

interface Street {
  road: Road;
  edge: number;
  normal: Vec2;
  along: Vec2;
}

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
  streetOnly?: boolean;
  maxWidth?: number;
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
const KERB_PLANTER_PAVEMENT = 3.6;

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

const KERB_FILL_RULES: readonly RoadSideRule[] = [
  {
    kinds: ["major", "minor"],
    spacing: 32,
    start: 22,
    offset: 1.2,
    keep: 0.4,
    sides: "one",
    pick: plazaPlanter,
    salt: 11,
    dense: false,
    pavement: KERB_PLANTER_PAVEMENT,
  },
  {
    kinds: ["major", "minor"],
    spacing: 36,
    start: 14,
    offset: 1.2,
    keep: 0.55,
    sides: "one",
    pick: () => "bench",
    salt: 10,
    dense: false,
  },
];

const kerbPlanter = (unit: number): ScatterKind =>
  unit < 0.4 ? "planter" : unit < 0.75 ? "flower_planter" : "bike_rack";

const SERVICE_LANE = 6;
const SERVICE_RULES: readonly RoadSideRule[] = [
  {
    kinds: ["service"],
    spacing: 20,
    start: 8,
    offset: 0.9,
    keep: 0.85,
    sides: "alternate",
    pick: () => "lamp_post",
    salt: 81,
    dense: false,
    streetOnly: true,
    maxWidth: SERVICE_LANE,
  },
  {
    kinds: ["service"],
    spacing: 16,
    start: 6,
    offset: 2.2,
    keep: 0.6,
    sides: "both",
    pick: treeKind,
    salt: 82,
    dense: true,
    uniform: 0.75,
    lined: 0.5,
    streetOnly: true,
    maxWidth: SERVICE_LANE,
  },
  {
    kinds: ["service"],
    spacing: 26,
    start: 13,
    offset: 1.2,
    keep: 0.5,
    sides: "one",
    pick: kerbPlanter,
    salt: 83,
    dense: false,
    pavement: RACK_PAVEMENT,
    clearOfShops: true,
    streetOnly: true,
    maxWidth: SERVICE_LANE,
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
  { spacing: 34, inset: 1.6, keep: 0.8, pick: () => "bench", orient: "facing", salt: 12 },
  { spacing: 4.1, inset: 1.6, keep: 0.5, pick: () => "hedge", orient: "along", salt: 13 },
  { spacing: 11, inset: 5.5, keep: 0.6, pick: () => "bush", orient: "random", salt: 14 },
];

const PLAZA_EDGE: readonly EdgeRule[] = [
  { spacing: 14, inset: 2.5, keep: 0.75, pick: plazaPlanter, orient: "facing", salt: 21 },
  { spacing: 28, inset: 1.2, keep: 0.5, pick: () => "bench", orient: "facing", salt: 22 },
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
  "bench",
  "hedge",
  "scaffold",
  "bike_rack",
  "banner_pole",
  ...DRESSING,
]);

const shopfrontKind = (unit: number): ScatterKind =>
  unit < 0.3 ? "planter" : unit < 0.55 ? "flower_planter" : unit < 0.85 ? "bench" : "post_box";

export const BENCH_HALF_DEPTH = 0.45;
export const BENCH_HALF_LENGTH = 1.26;
export const WALK_CLEAR = 1.8;
const BENCH_STREET_REACH = 10;
const BENCH_WALL_GAP = BENCH_HALF_DEPTH + 0.15;
const WALL_BACK = 0.6;
const WALL_REFINE = 5;
const CORNER_REACH = 6;
const CORNER_TURN = 0.7;
const DOOR_CLEAR = 1.6;
const SHOP_DOOR_DEPTH = 3;

const SCAFFOLD_PAVEMENT = 4.5;
const SCAFFOLD_WALL_GAP = SCAFFOLD_HALF_DEPTH + 0.1;
const SCAFFOLD_KEEP = 0.015;
const SHOP_PROBE = 0.3;
const PLAYGROUND_AREA = 5000;
const PLAYGROUND_GRID = 9;
const PLAYGROUND_INSET = 6;
const PLAYGROUND_TRIES = 40;
const PLAYGROUND: readonly { kind: ScatterKind; along: number; turn: number }[] = [
  { kind: "play_slide", along: 0, turn: 0 },
  { kind: "play_swing", along: 7, turn: Math.PI / 2 },
  { kind: "play_seesaw", along: -6, turn: 0 },
];
const NATURE_GRID = 14;
const NATURE_EDGE = 8;
const NATURE_PATH = 6;
const NATURE_KEEP_BUSY = 0.85;
const NATURE_KEEP_QUIET = 0.2;
const NATURE_WATER = 6;

interface NatureTheme {
  kinds: readonly ScatterKind[];
  spread: number;
}

const NATURE_THEMES: readonly NatureTheme[] = [
  { kinds: ["flowers_yellow", "flowers_white", "grass_tuft", "grass_clump"], spread: 1.8 },
  { kinds: ["grass_tuft", "grass_clump", "grass_clump"], spread: 1.8 },
  { kinds: ["rock", "rock", "rock_flat"], spread: 1.2 },
  { kinds: ["fern", "grass_clump", "fern"], spread: 1.8 },
];
const WATERSIDE_THEME: NatureTheme = {
  kinds: ["reeds", "reeds", "grass_clump", "grass_tuft"],
  spread: 1.8,
};
const FLOWER_BED_KEEP = 0.5;
const FLOWER_BED_PITCH = 0.75;
const FLOWER_BED_MIN = 1;
const FLOWER_BED_SPAN = 1;
const FLOWER_BED_SHARE = 0.8;

const PARK_GRID = 11;
const PARK_GRID_KEEP = 0.75;
const PARK_BUSH_SHARE = 0.2;
const FLOWER_BED_AREA = 1500;

const DRIVE_HALF = 3;
const ISLAND_CLEAR = 5;
const ISLAND_WALL_CLEAR = 3.5;
const APPROACH_REACH = 60;

class Placer implements FurnitureSite, DressingSite, ForecourtSite {
  private readonly items: ScatterItem[] = [];
  private readonly occupied = new SpatialGrid<ScatterItem>(16);
  private readonly roads = new SpatialGrid<[Vec2, Vec2, number, Road]>(32);
  private readonly widestHalf: number;
  private readonly filledGaps: SpatialGrid<FilledGap>;
  private readonly footprints: FootprintIndex;
  private readonly junctions: FootprintIndex;
  private readonly keepouts = new SpatialGrid<Keepout>(32);
  private held = new SpatialGrid<Keepout>(32);
  private readonly shortcuts = new SpatialGrid<[Vec2, Vec2]>(32);
  private readonly walls = new SpatialGrid<[Vec2, Vec2]>(32);
  private readonly ramps: RampProp[];
  private readonly shopBuildings: ReadonlySet<number>;
  private readonly shopFronts = new SpatialGrid<ShopSite>(16);
  private readonly walkways = new SpatialGrid<Keepout>(16);
  private readonly driveLanes = new SpatialGrid<[Vec2, Vec2]>(32);
  private readonly grounds: FootprintIndex;
  private readonly parks: FootprintIndex;
  readonly junctionNodes: Junction[];

  constructor(
    city: ScatterCity,
    private readonly world: ScatterWorld,
    keepouts: readonly Keepout[],
    shops: readonly ShopSite[],
    crossings: readonly ZebraCrossing[],
    doors: readonly Vec2[],
    roadHoles: readonly Vec2[][],
  ) {
    for (const position of zebraLandings(crossings)) {
      this.addWalkway({ position, radius: LANDING_RADIUS });
    }
    for (const position of [...doors, ...shops.map((shop) => shop.position)]) {
      this.addWalkway({ position, radius: DOOR_CLEAR });
    }
    this.parks = new FootprintIndex(
      city.areas.flatMap((area) => (area.kind === "park" ? [area.polygon] : [])),
    );
    this.grounds = new FootprintIndex(
      city.areas.flatMap((area) =>
        area.kind === "park" || area.kind === "plaza" ? [area.polygon] : [],
      ),
    );
    for (const shop of shops) {
      const [x, y] = shop.position;
      const r = shop.width / 2;
      this.shopFronts.insertBox(x - r, y - r, x + r, y + r, shop);
    }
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
      city.buildings.flatMap((building, index) =>
        facadeStyle(building, undefined, city.origin && stuccoQuarter(city.origin, building)).shops
          ? [index]
          : [],
      ),
    );
    const snappedRoads = snapRoadEndpoints(
      city.roads,
      (x, y) => this.footprints.containing(x, y).length > 0,
    );
    this.widestHalf = Math.max(0, ...snappedRoads.map((road) => road.width / 2));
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
    this.junctions = new FootprintIndex([
      ...junctionPatches(
        snappedRoads.filter((r) => !r.bridge),
        (x, y) => this.footprints.containing(x, y).length > 0 || areas.containing(x, y).length > 0,
      ).map((patch) => patch.ring),
      ...roadHoles,
    ]);
    this.junctionNodes = [...findJunctions(snappedRoads).values()];
    for (const spawn of city.spawnPoints) this.addDriveLane(spawn, spawn);
    for (const { position } of city.landmarks) {
      const approach = this.nearestCarriageway(position, APPROACH_REACH);
      if (approach) this.addDriveLane(position, approach);
    }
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

  bareWall([x, y]: Vec2, [tx, ty]: Vec2, halfLength: number): boolean {
    for (const along of [-halfLength, 0, halfLength]) {
      if (this.hasShops(x + tx * along, y + ty * along)) return false;
    }
    for (const shop of this.shopFronts.near(x, y, halfLength)) {
      const gap = Math.hypot(shop.position[0] - x, shop.position[1] - y) - shop.width / 2;
      if (gap < halfLength) return false;
    }
    return true;
  }

  onGrounds(x: number, y: number): boolean {
    return this.grounds.containing(x, y).length > 0;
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

  placeCluster(
    pieces: readonly { kind: ScatterKind; position: Vec2; heading: number }[],
    anchored = false,
  ): boolean {
    const seated = pieces.map(({ kind, position, heading }) => ({
      kind,
      seat: this.seat(kind, position, heading, anchored ? "anchored" : "fixed"),
    }));
    if (!seated.every(({ kind, seat }) => seat && this.fits(kind, seat.position, seat.heading))) {
      return false;
    }
    for (const { kind, seat } of seated) this.insert({ kind, ...seat! });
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
        this.footprints.containing(px, py).length > 0 ||
        this.world.isWater?.(px, py)
      ) {
        return d;
      }
    }
    return PAVEMENT_REACH;
  }

  pathDistance(x: number, y: number, reach: number): number | undefined {
    let nearest: number | undefined;
    for (const [a, b, half, road] of this.roads.near(x, y, reach + 10)) {
      if (road.kind !== "pedestrian") continue;
      const gap = distanceToSegment(x, y, a, b) - half;
      if (gap < reach && (nearest === undefined || gap < nearest)) nearest = gap;
    }
    return nearest;
  }

  shaded(position: Vec2, radius: number): boolean {
    for (const other of this.occupied.near(position[0], position[1], MAX_CANOPY_REACH + radius)) {
      const reach = canopyReach(other.kind, other.position);
      const gap = Math.hypot(other.position[0] - position[0], other.position[1] - position[1]);
      if (reach > 0 && gap < reach + radius) return true;
    }
    return false;
  }

  nearWater(x: number, y: number, reach: number): boolean {
    const isWater = this.world.isWater;
    if (!isWater) return false;
    for (let k = 0; k < 8; k++) {
      const angle = (k * Math.PI) / 4;
      if (isWater(x + Math.cos(angle) * reach, y + Math.sin(angle) * reach)) return true;
    }
    return false;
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

  place(kind: ScatterKind, position: Vec2, wanted: number, signal?: SignalPlan): boolean {
    const seat = this.seat(kind, position, wanted, "snapped");
    if (!seat || !this.fits(kind, seat.position, seat.heading)) return false;
    this.insert(signal ? { kind, ...seat, signal } : { kind, ...seat });
    return true;
  }

  placeIsland(pieces: readonly { kind: ScatterKind; position: Vec2; heading: number }[]): boolean {
    for (const { kind, position, heading } of pieces) {
      const shape = groundShape(kind, position, heading);
      if (this.inDriveLane(shape)) return false;
    }
    return this.placeCluster(pieces, true);
  }

  forecourt(x: number, y: number, inPlaza = false): boolean {
    if (this.footprints.containing(x, y).length > 0 || this.parks.containing(x, y).length > 0)
      return false;
    if (!inPlaza && this.onGrounds(x, y)) return false;
    if (this.junctions.containing(x, y).length > 0 || this.world.isWater?.(x, y)) return false;
    if (!this.clearOfRoads(x, y, ISLAND_CLEAR)) return false;
    for (const [a, b] of this.walls.near(x, y, ISLAND_WALL_CLEAR)) {
      if (distanceToSegment(x, y, a, b) < ISLAND_WALL_CLEAR) return false;
    }
    return true;
  }

  bare(x: number, y: number, reach: number): boolean {
    for (const other of this.occupied.near(x, y, reach)) {
      if (other.kind === "lamp_post") continue;
      if (Math.hypot(other.position[0] - x, other.position[1] - y) < reach) return false;
    }
    return true;
  }

  shopNear(x: number, y: number, reach: number): boolean {
    for (const shop of this.shopFronts.near(x, y, reach)) {
      if (Math.hypot(shop.position[0] - x, shop.position[1] - y) < reach) return true;
    }
    return false;
  }

  private seat(
    kind: ScatterKind,
    position: Vec2,
    heading: number,
    mode: SeatMode,
  ): Seat | undefined {
    if (kind !== "bench") return { position, heading };
    return mode === "anchored"
      ? this.benchClear({ position, heading })
      : this.benchSeat(position, heading, mode === "snapped");
  }

  private benchSeat(position: Vec2, wanted: number, snapped: boolean): Seat | undefined {
    const [x, y] = position;
    const street = this.nearestStreet(x, y);
    if (!street || this.onGrounds(x, y)) return this.benchClear({ position, heading: wanted });
    const seat = this.pavementBench(position, street, snapped);
    if (!seat || this.atCorner(seat.position[0], seat.position[1], street)) return undefined;
    return this.benchClear(seat);
  }

  private benchClear(seat: Seat): Seat | undefined {
    const { position, heading } = seat;
    const shape = span(position, heading - Math.PI / 2, BENCH_HALF_LENGTH, BENCH_HALF_DEPTH);
    if (this.onWalkway(shape)) return undefined;
    return this.shopDoorAt(position, shape) ? undefined : seat;
  }

  private onWalkway(shape: GroundShape): boolean {
    const [x, y] = shape.from;
    const reach = Math.hypot(shape.to[0] - x, shape.to[1] - y) + shape.radius + LANDING_RADIUS;
    for (const walkway of this.walkways.near(x, y, reach)) {
      if (shapeGap(shape, disc(walkway.position, 0)) < walkway.radius + shape.radius) return true;
    }
    return false;
  }

  private inDriveLane(shape: GroundShape): boolean {
    const [x, y] = shape.from;
    const reach = Math.hypot(shape.to[0] - x, shape.to[1] - y) + shape.radius + DRIVE_HALF;
    for (const [a, b] of this.driveLanes.near(x, y, reach)) {
      if (shapeGap(shape, { from: a, to: b, radius: 0 }) < DRIVE_HALF + shape.radius) return true;
    }
    return false;
  }

  private addDriveLane(a: Vec2, b: Vec2): void {
    this.driveLanes.insertBox(
      Math.min(a[0], b[0]),
      Math.min(a[1], b[1]),
      Math.max(a[0], b[0]),
      Math.max(a[1], b[1]),
      [a, b],
    );
  }

  private nearestCarriageway([x, y]: Vec2, reach: number): Vec2 | undefined {
    let best: { gap: number; at: Vec2 } | undefined;
    for (const [a, b, , road] of this.roads.near(x, y, reach)) {
      if (road.kind === "pedestrian" || road.bridge) continue;
      const at = closestPointOnSegment(x, y, a, b);
      const gap = Math.hypot(at[0] - x, at[1] - y);
      if (gap < reach && (!best || gap < best.gap)) best = { gap, at };
    }
    return best?.at;
  }

  private pavementBench([x, y]: Vec2, street: Street, snapped: boolean): Seat | undefined {
    const [nx, ny] = street.normal;
    const pavement = this.backWall(x - nx * street.edge, y - ny * street.edge, nx, ny);
    if (pavement === undefined || pavement < SHOPFRONT_MIN) return undefined;
    const wall = pavement - street.edge;
    const shift = snapped ? wall - BENCH_WALL_GAP : 0;
    if (wall - shift - BENCH_HALF_DEPTH > WALL_BACK) return undefined;
    if (street.edge + shift - BENCH_HALF_DEPTH < WALK_CLEAR) return undefined;
    return { position: [x + nx * shift, y + ny * shift], heading: Math.atan2(-ny, -nx) };
  }

  private backWall(x: number, y: number, nx: number, ny: number): number | undefined {
    const solid = (d: number) =>
      this.footprints.containing(x + nx * d, y + ny * d).length > 0 ||
      this.world.isWater?.(x + nx * d, y + ny * d) === true;
    const depth = this.pavementDepth(x, y, nx, ny);
    if (depth >= PAVEMENT_REACH || !solid(depth)) return undefined;
    let [open, wall] = [depth - PAVEMENT_PROBE, depth];
    for (let i = 0; i < WALL_REFINE; i++) {
      const mid = (open + wall) / 2;
      if (solid(mid)) wall = mid;
      else open = mid;
    }
    return open;
  }

  private nearestStreet(x: number, y: number): Street | undefined {
    let nearest: Street | undefined;
    for (const [a, b, half, road] of this.roads.near(x, y, BENCH_STREET_REACH + 10)) {
      if (road.kind === "pedestrian" || road.bridge) continue;
      const edge = distanceToSegment(x, y, a, b) - half;
      if (edge >= BENCH_STREET_REACH || (nearest && edge >= nearest.edge)) continue;
      const [cx, cy] = closestPointOnSegment(x, y, a, b);
      const reach = Math.hypot(x - cx, y - cy);
      if (reach < 1e-6) continue;
      nearest = {
        road,
        edge,
        normal: [(x - cx) / reach, (y - cy) / reach],
        along: direction(a, b),
      };
    }
    return nearest;
  }

  private atCorner(x: number, y: number, { road, along }: Street): boolean {
    for (const [a, b, half, other] of this.roads.near(x, y, CORNER_REACH + 10)) {
      if (other === road || other.kind === "pedestrian" || other.bridge) continue;
      if (distanceToSegment(x, y, a, b) - half >= CORNER_REACH) continue;
      const [tx, ty] = direction(a, b);
      if (Math.abs(tx * along[0] + ty * along[1]) < CORNER_TURN) return true;
    }
    return false;
  }

  private shopDoorAt([x, y]: Vec2, seat: GroundShape): boolean {
    for (const shop of this.shopFronts.near(x, y, BENCH_HALF_LENGTH * 2 + SHOP_DOOR_DEPTH)) {
      const [nx, ny] = shop.normal;
      for (const [px, py] of [seat.from, seat.to]) {
        const dx = px - shop.position[0];
        const dy = py - shop.position[1];
        const out = dx * nx + dy * ny;
        const along = Math.abs(-dx * ny + dy * nx);
        if (out > -seat.radius && out < SHOP_DOOR_DEPTH && along < shop.width / 2) return true;
      }
    }
    return false;
  }

  private addWalkway(walkway: Keepout): void {
    const [x, y] = walkway.position;
    const r = walkway.radius;
    this.walkways.insertBox(x - r, y - r, x + r, y + r, walkway);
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
        : kind === "scaffold"
          ? SCAFFOLD_FREE_RADIUS
          : kind === "bench"
            ? BENCH_HALF_DEPTH
            : RADIUS[kind];
    const walkable = DRESSING.has(kind);
    if (!this.clearOfRoads(x, y, ROAD_CLEARANCE[kind] + RADIUS[kind] * 0.5, walkable)) return false;
    if (this.onCarriageway(bodyShape(kind, position, heading))) return false;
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
    if (this.onStep(shape)) return false;
    if (this.crownTouchesWall(kind, position)) return false;
    return !this.inRampCorridor(x, y, radius);
  }

  private onStep({ from, to, radius }: GroundShape): boolean {
    const heightAt = this.world.heightAt;
    if (!heightAt) return false;
    const heights = [from, to].flatMap(([x, y]) => [
      heightAt(x - radius, y),
      heightAt(x + radius, y),
      heightAt(x, y - radius),
      heightAt(x, y + radius),
    ]);
    return Math.max(...heights) - Math.min(...heights) > GROUND_STEP;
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

  private onCarriageway(shape: GroundShape): boolean {
    const [x, y] = shape.from;
    const reach = Math.hypot(shape.to[0] - x, shape.to[1] - y) + shape.radius + this.widestHalf;
    for (const [a, b, half, road] of this.roads.near(x, y, reach)) {
      if (road.kind === "pedestrian" || road.bridge) continue;
      if (shapeGap(shape, { from: a, to: b, radius: 0 }) < half + shape.radius) return true;
    }
    return false;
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
  doors: readonly Vec2[] = [],
  roadHoles: readonly Vec2[][] = [],
): ScatterItem[] {
  const placer = new Placer(city, world, keepouts, shops, crossings, doors, roadHoles);
  placeRoadRules(placer, city.roads, CIVIC_RULES, density);
  for (const area of city.areas) {
    if (area.kind === "park") placeInPark(placer, area, density);
    if (area.kind === "plaza") placeInPlaza(placer, area, density);
  }
  reserveSignalSpots(placer);
  placeRoadRules(placer, city.roads, ROAD_RULES, density);
  placeRoadRules(placer, city.roads, SERVICE_RULES, density);
  for (const road of city.roads) {
    if (!road.bridge && FRONTAGE_ROADS.includes(road.kind)) placeFrontage(placer, road, density);
  }
  placer.releaseHeld();
  placeJunctionFurniture(placer, placer.junctionNodes);
  placeRoadRules(placer, city.roads, KERBSIDE_RULES, density);
  placeCrossingRails(placer, crossings);
  placeRoadRules(placer, city.roads, KERB_FILL_RULES, density);
  if (dressed) {
    dressShops(placer, shops, crossings, density);
    for (const area of city.areas)
      if (area.kind === "plaza") dressPlazaIslands(placer, area, density, treeKind);
    for (const road of city.roads) dressEmbankment(placer, road, density);
    for (const area of city.areas)
      if (area.kind === "park") placeNatureInPark(placer, area, density);
    for (const road of city.roads) dressForecourts(placer, road, density, treeKind);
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
      if (rule.maxWidth !== undefined && road.width > rule.maxWidth) continue;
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
      if (rule.streetOnly && placer.onGrounds(x, y)) continue;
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
      } else if (
        front !== undefined &&
        pavement! >= SCAFFOLD_PAVEMENT &&
        hash2(px + nx * front, py + ny * front, 45) < SCAFFOLD_KEEP * density &&
        placer.bareWall(
          [px + nx * (front + SHOP_PROBE), py + ny * (front + SHOP_PROBE)],
          [tx, ty],
          SCAFFOLD_HALF_LENGTH,
        )
      ) {
        const d = front - SCAFFOLD_WALL_GAP;
        placer.place("scaffold", [px + nx * d, py + ny * d], toRoad);
      } else if (front !== undefined && pavement! >= SHOPFRONT_MIN) {
        const spot = front - SHOPFRONT_GAP;
        if (hash2(px + nx * spot, py + ny * spot, 41) < SHOPFRONT_KEEP * density) {
          const kind = shopfrontKind(hash2(px + nx * spot, py + ny * spot, 42));
          const d = front - (kind === "bench" ? BENCH_WALL_GAP : SHOPFRONT_GAP);
          placer.place(kind, [px + nx * d, py + ny * d], toRoad);
        }
      }
      if (pavement !== undefined && pavement < MID_ROW_MIN) continue;
      const open = pavement === undefined;
      const d = edge + (open ? OPEN_ROW : pavement / 2);
      const x = px + nx * d;
      const y = py + ny * d;
      if (hash2(x, y, 43) >= MID_ROW_KEEP * density) continue;
      if (step % 2 === 0 && !lined && !open) continue;
      const kind = step % 2 === 0 ? treeKind(species) : plazaPlanter(hash2(x, y, 46));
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
    const kind = unit < 0.6 ? treeKind(hash2(gx, gy, 53)) : "planter";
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
  if (Math.abs(signedArea(park.polygon)) >= PLAYGROUND_AREA) placePlayground(placer, park.polygon);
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

const edgeDistance = (ring: readonly Vec2[], x: number, y: number): number =>
  Math.min(...ring.map((a, i) => distanceToSegment(x, y, a, ring[(i + 1) % ring.length]!)));

function placePlayground(placer: Placer, ring: Vec2[]): void {
  const spots = [...gridNodes(ring, PLAYGROUND_GRID)]
    .filter(([x, y]) => pointInPolygon(x, y, ring))
    .sort((a, b) => hash2(a[0], a[1], 61) - hash2(b[0], b[1], 61))
    .slice(0, PLAYGROUND_TRIES);
  for (const [x, y] of spots) {
    const heading = Math.floor(hash2(x, y, 62) * 4) * (Math.PI / 2);
    const pieces = PLAYGROUND.map(({ kind, along, turn }) => ({
      kind,
      position: [x + Math.cos(heading) * along, y + Math.sin(heading) * along] as Vec2,
      heading: heading + turn,
    }));
    const inside = pieces.every(
      ({ position: [px, py] }) =>
        pointInPolygon(px, py, ring) && edgeDistance(ring, px, py) >= PLAYGROUND_INSET,
    );
    if (inside && placer.placeCluster(pieces)) return;
  }
}

function placeNatureCluster(
  placer: Placer,
  [x, y]: Vec2,
  { kinds, spread }: NatureTheme,
  inside: (x: number, y: number) => boolean,
): void {
  const count = 3 + Math.floor(hash2(x, y, 73) * 4);
  for (let k = 0; k < count; k++) {
    const angle = hash2(x, y, 80 + k) * Math.PI * 2;
    const reach = Math.sqrt(hash2(x, y, 90 + k)) * spread;
    const px = x + Math.cos(angle) * reach;
    const py = y + Math.sin(angle) * reach;
    if (!inside(px, py)) continue;
    const kind = pick(kinds, hash2(px, py, 74));
    placer.place(kind, [px, py], hash2(px, py, 75) * Math.PI * 2);
  }
}

function placeFlowerBed(
  placer: Placer,
  [x, y]: Vec2,
  radius: number,
  inside: (x: number, y: number) => boolean,
): void {
  const [main, accent]: ScatterKind[] =
    hash2(x, y, 64) < 0.5
      ? ["flowers_yellow", "flowers_white"]
      : ["flowers_white", "flowers_yellow"];
  for (let ring = 0; ring * FLOWER_BED_PITCH <= radius; ring++) {
    const count = Math.max(1, ring * 6);
    for (let k = 0; k < count; k++) {
      const angle = ((k + (ring % 2) * 0.5) / count) * Math.PI * 2;
      const px = x + Math.cos(angle) * ring * FLOWER_BED_PITCH;
      const py = y + Math.sin(angle) * ring * FLOWER_BED_PITCH;
      if (!inside(px, py)) continue;
      const kind = hash2(px, py, 65) < FLOWER_BED_SHARE ? main! : accent!;
      placer.place(kind, [px, py], hash2(px, py, 66) * Math.PI * 2);
    }
  }
}

function placeNatureInPark(placer: Placer, park: Area, density: number): void {
  const ring = park.polygon;
  const inside = (x: number, y: number): boolean => pointInPolygon(x, y, ring);
  for (const [gx, gy] of gridNodes(ring, NATURE_GRID)) {
    const x = gx + (hash2(gx, gy, 71) - 0.5) * NATURE_GRID * 0.8;
    const y = gy + (hash2(gx, gy, 72) - 0.5) * NATURE_GRID * 0.8;
    if (!inside(x, y)) continue;
    const busy =
      placer.pathDistance(x, y, NATURE_PATH) !== undefined ||
      edgeDistance(ring, x, y) < NATURE_EDGE;
    if (hash2(x, y, 76) >= (busy ? NATURE_KEEP_BUSY : NATURE_KEEP_QUIET) * density) continue;
    const bed = FLOWER_BED_MIN + hash2(x, y, 63) * FLOWER_BED_SPAN;
    if (busy && hash2(x, y, 79) < FLOWER_BED_KEEP * density && !placer.shaded([x, y], bed)) {
      placeFlowerBed(placer, [x, y], bed, inside);
      continue;
    }
    const theme = placer.nearWater(x, y, NATURE_WATER)
      ? WATERSIDE_THEME
      : pick(NATURE_THEMES, hash2(x, y, 77));
    placeNatureCluster(placer, [x, y], theme, inside);
  }
}
