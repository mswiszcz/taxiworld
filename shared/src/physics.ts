import { AD_FACES, AD_FRAMES, adSlotProp } from "./ads.ts";
import type { AdSlot, CityData, Prop, Road, SmashableKind, Vec2 } from "./city.ts";
import { decksOf, type Deck } from "./bridgeDecks.ts";
import { blockadeCorners } from "./perimeter.ts";
import {
  CAR_WIDTH_SHARE,
  DEEP_WATER_M2,
  ITEMS,
  PINBALL_EFFECT,
  SLIPSTREAM,
  STOP_ZONE,
  TICK_DT,
  TRAFFIC_FLING,
} from "./constants.ts";
import { fountainCurbPolygon, fountainSpots } from "./fountains.ts";
import type { CarSpec } from "./roster.ts";
import { TerrainSampler, type SurfacePoint } from "./terrain.ts";
import { Waterfront, throughRiver } from "./waterfront.ts";

export type DriftBoostTier = 0 | 1 | 2;
export const AIR_STUNT_KINDS = ["rollLeft", "rollRight", "backflip", "spin360"] as const;
export type AirStuntKind = (typeof AIR_STUNT_KINDS)[number];
export type StuntLandingTier = 0 | 1 | 2;

export interface StuntAngles {
  roll: number;
  pitch: number;
  yaw: number;
}

export interface CarState {
  x: number;
  y: number;
  z: number;
  heading: number;
  vx: number;
  vy: number;
  vz: number;
  airborne: boolean;
  airTime: number;
  drifting: boolean;
  driftCharge: number;
  driftDir?: -1 | 0 | 1;
  driftCounter?: number;
  driftNeutral?: number;
  boosting: boolean;
  nitro: number;
  brakeHold?: number;
  stunt?: AirStuntKind;
  stuntProgress?: number;
  stuntCount?: number;
  prevHandbrake?: boolean;
}

export const VERTICAL_CLEARANCE = 2.0;

export interface DriveInput {
  throttle: number;
  steer: number;
  handbrake: boolean;
  nitro: boolean;
  spinning?: boolean;
  pinball?: boolean;
  soapy?: boolean;
  driftChargeFactor?: number;
  driftNitroFactor?: number;
  gravityFactor?: number;
  nitroRegenFactor?: number;
  tubeExpress?: boolean;
  inStopZone?: boolean;
  bashing?: boolean;
  drafting?: boolean;
  draftCharge?: number;
}

export interface StepResult {
  hitWall: boolean;
  splashed: boolean;
  launched: boolean;
  landed: boolean;
  airTime: number;
  smashed: number[];
  driftBoost: DriftBoostTier;
  stuntStarted: AirStuntKind | null;
  stuntCompleted: AirStuntKind | null;
  stuntLanding: StuntLandingTier;
  stuntSloppy: boolean;
  stuntsLanded: number;
}

export interface Ground extends SurfacePoint {
  onDeck: boolean;
}

export type WorldSource = Pick<CityData, "bounds" | "buildings" | "areas" | "roads"> &
  Partial<
    Pick<
      CityData,
      "terrain" | "props" | "perimeter" | "closureRibbons" | "adSlots" | "sourceBounds"
    >
  >;

interface Segment {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  halfWidth: number;
  top?: number;
}

interface Footprint {
  polygon: Vec2[];
  edges: Segment[];
  exits: Segment[];
  outward: number;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

interface Probe {
  x: number;
  y: number;
  radius: number;
  own: Footprint | undefined;
  blocked: boolean;
  after: number;
  best: number;
  edge: Segment | undefined;
  cx: number;
  cy: number;
  ignoreBelow: number | undefined;
}

const EXIT_TRIES = 8;
const EXIT_EPSILON = 1e-6;
const SHARE_TOLERANCE = 0.05;
const SHARE_SAMPLES = [0.25, 0.5, 0.75];

export type HeightAt = (x: number, y: number) => number;

export interface BridgeStation {
  left: Vec2;
  right: Vec2;
  height: number;
}

export interface BridgeRail {
  points: Vec2[];
  heights: number[];
}

export interface BridgePiece {
  road: Road;
  source: Road;
}

export interface BridgeSpan {
  roads: readonly Road[];
  pieces: readonly BridgePiece[];
  axis: Vec2;
  stations: BridgeStation[];
  abutments: [BridgeStation, BridgeStation][];
  rails: BridgeRail[];
  cantilever?: -1 | 1;
}

export const BRIDGE = {
  abutment: 16,
  flare: 2.5,
  footway: 1.5,
  station: 4,
  riseRatio: 1 / 80,
  maxRise: 3,
  parallel: 0.9,
  pairGap: 6,
  railBelow: 1,
  railAbove: 2.5,
  railDrop: 2,
  clearance: 3.5,
} as const;

export const BUMP_SHOULDER_T = 0.25;
export const BUMP_SHOULDER_H = 0.85;

/** Symmetric speed bump height and longitudinal slope at local coordinate `u`. */
export function bumpProfile(
  u: number,
  halfLength: number,
  height: number,
): { rise: number; slope: number } {
  const t = Math.min(1, Math.abs(u) / halfLength);
  let rise: number;
  let magSlope: number;
  if (t <= BUMP_SHOULDER_T) {
    rise = height * (1 - (1 - BUMP_SHOULDER_H) * (t / BUMP_SHOULDER_T));
    magSlope = (height * (1 - BUMP_SHOULDER_H)) / (BUMP_SHOULDER_T * halfLength);
  } else {
    rise = height * BUMP_SHOULDER_H * ((1 - t) / (1 - BUMP_SHOULDER_T));
    magSlope = (height * BUMP_SHOULDER_H) / ((1 - BUMP_SHOULDER_T) * halfLength);
  }
  const slope = u < 0 ? magSlope : u > 0 ? -magSlope : 0;
  return { rise, slope };
}

interface Ramp {
  cx: number;
  cy: number;
  cos: number;
  sin: number;
  halfLength: number;
  halfWidth: number;
  height: number;
  slope: number;
  bump: boolean;
}

interface Smashable {
  index: number;
  ax: number;
  ay: number;
  bx: number;
  by: number;
  radius: number;
  floor: number;
  clearance: number;
}

const CELL_SIZE = 32;
const GRAVITY = 22;
export const AIR_GRAVITY = 32;
export const NITRO = {
  burnSeconds: 4,
  igniteMin: 0.1,
  regenPerSecond: 1 / 60,
  styleRefill: 0.15,
} as const;
const BRAKE_SPEED_SCALE = 150 / 3.6;
const BRAKE_MAX_MULTIPLIER = 1.6;
const WALL_RESTITUTION = 0.3;
const WALL_FRICTION = 0.2;
const DRIFT_LATERAL_SPEED = 4;
const DRIFT_MIN_SPEED = 8;
const DRIFT_SPEED_RETENTION = 0.5;
export const DRIFT_BOOST = {
  tier1Seconds: 0.8,
  tier2Seconds: 1.6,
  tier1Speed: 4,
  tier2Speed: 7,
  tier1Cap: 1.15,
  tier2Cap: 1.25,
  tier1Nitro: 0.1,
  tier2Nitro: 0.2,
} as const;

/** Returns the drift mini-turbo tier (0, 1, or 2) earned for `charge` seconds of drifting. */
export function driftBoostTier(charge: number): DriftBoostTier {
  if (charge >= DRIFT_BOOST.tier2Seconds) return 2;
  if (charge >= DRIFT_BOOST.tier1Seconds) return 1;
  return 0;
}

export const AIR_STUNT = {
  durationSeconds: 0.5,
  minClearance: 0.55,
  minLaunchVz: 2.5,
  popVz: 3.2,
  maxPopVz: 10.5,
  forwardImpulse: 5.5,
  dodgeImpulse: 5.5,
  chainImpulseScale: 0.5,
  maxImpulseCap: 1.32,
  cleanGrace: 0.78,
  landingSpeedTier1: 4.5,
  landingSpeedTier2: 7.5,
  landingCapTier1: 1.18,
  landingCapTier2: 1.28,
  landingNitroTier1: 0.2,
  landingNitroTier2: 0.35,
  landingLateralDamp: 0.5,
  sloppySpeedFactor: 0.78,
  steerThreshold: 0.3,
  brakeThreshold: -0.3,
} as const;

export const AIR_NITRO = {
  thrustFactor: 0.65,
  gravityFactor: 0.78,
  burnFactor: 1,
} as const;

const NO_STUNT_ANGLES: StuntAngles = { roll: 0, pitch: 0, yaw: 0 };

/** Eased local chassis Euler angles (radians) for an in-progress mid-air stunt. */
export function stuntRotation(kind: AirStuntKind | undefined, progress: number): StuntAngles {
  if (!kind || progress <= 0 || progress >= 1) return NO_STUNT_ANGLES;
  const p = Math.min(1, Math.max(0, progress));
  const smooth = p * p * (3 - 2 * p);
  const angle = (0.35 * p + 0.65 * smooth) * Math.PI * 2;
  switch (kind) {
    case "rollLeft":
      return { roll: -angle, pitch: 0, yaw: 0 };
    case "rollRight":
      return { roll: angle, pitch: 0, yaw: 0 };
    case "backflip":
      return { roll: 0, pitch: angle, yaw: 0 };
    case "spin360":
      return { roll: 0, pitch: 0, yaw: angle };
  }
}

function pickAirStunt(input: DriveInput): AirStuntKind {
  if (input.steer >= AIR_STUNT.steerThreshold) return "rollLeft";
  if (input.steer <= -AIR_STUNT.steerThreshold) return "rollRight";
  if (input.throttle <= AIR_STUNT.brakeThreshold) return "backflip";
  return "spin360";
}

export const NFS_DRIFT = {
  entrySteerMin: 0.15,
  entrySlipMin: 5.0,
  steerInTurnFactor: 0.72,
  handbrakeTurnFactor: 1.2,
  neutralTurnFactor: 0.3,
  counterTurnFactor: 0.05,
  gripFactor: 0.65,
  slipBlend: 4.5,
  slipRatioIn: 0.34,
  slipRatioNeutral: 0.22,
  slipRatioCounter: 0.16,
  slipFloorMargin: 1.2,
  counterSteerThreshold: -0.3,
  counterExitSeconds: 0.35,
  counterDecayRate: 2.5,
  neutralSteerBand: 0.12,
  neutralExitSeconds: 0.65,
  neutralDecayRate: 3.0,
  chargeRateIn: 1.0,
  chargeRateNeutral: 0.25,
  chargeRateCounter: 0.45,
} as const;
const SLOPE_GRAVITY = 0.7;
const SLOPE_SPEED_LOSS = 1.5;
const AUTO_HOLD_SPEED = 0.5;
const COAST_DECEL = 2.5;
const MIN_SPEED_CAP = 0.5;
const MAX_OVERSPEED = 1.25;
const OVERSPEED_DECAY = 1.2;
const LAUNCH_GAP = 0.08;
export const DECK_STEP = 1;
const SMASH_SLOWDOWN = 0.85;
const SMASH_CLEARANCE = 1.5;
export const MAX_CAR_RADIUS = 2.5;
const CAB_HEIGHT = 1.5;
const AD_PANEL_DEPTH = 0.4;
const SHALLOW_WATER_DRAG = 0.8;
const RAMP_WALL_MIN_HEIGHT = 0.25;
const RAMP_TOP_MARGIN = 0.45;

export const SMASHABLE_RADIUS: Record<SmashableKind, number> = {
  stall: 1.6,
  bin: 0.5,
  bollard: 0.3,
  cone: 0.35,
  barrier: 1,
  bump_sign: 0.25,
  road_end_sign: 0.25,
};

export const IDLE_INPUT: DriveInput = {
  throttle: 0,
  steer: 0,
  handbrake: false,
  nitro: false,
};

export function createCarState(position: Vec2, heading = 0, world?: CollisionWorld): CarState {
  return {
    x: position[0],
    y: position[1],
    z: world ? world.groundHeight(position[0], position[1]) : 0,
    heading,
    vx: 0,
    vy: 0,
    vz: 0,
    airborne: false,
    airTime: 0,
    drifting: false,
    driftCharge: 0,
    driftDir: 0,
    driftCounter: 0,
    driftNeutral: 0,
    boosting: false,
    nitro: 1,
    brakeHold: 0,
    stunt: undefined,
    stuntProgress: 0,
    stuntCount: 0,
    prevHandbrake: false,
  };
}

export function wrapAngle(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

export function speedOf(car: CarState): number {
  return Math.hypot(car.vx, car.vy);
}

export function forwardSpeedOf(car: Pick<CarState, "vx" | "vy" | "heading">): number {
  return car.vx * Math.cos(car.heading) + car.vy * Math.sin(car.heading);
}

export function lateralSpeedOf(car: Pick<CarState, "vx" | "vy" | "heading">): number {
  return -car.vx * Math.sin(car.heading) + car.vy * Math.cos(car.heading);
}

const CELL_OFFSET = 1 << 20;
const CELL_STRIDE = 1 << 21;
const NO_ITEMS: readonly never[] = [];

function cellKey(cx: number, cy: number): number {
  return (cx + CELL_OFFSET) * CELL_STRIDE + (cy + CELL_OFFSET);
}

class SpatialGrid<T> {
  private cells = new Map<number, T[]>();

  add(item: T, minX: number, minY: number, maxX: number, maxY: number): void {
    for (let cx = Math.floor(minX / CELL_SIZE); cx <= Math.floor(maxX / CELL_SIZE); cx++) {
      for (let cy = Math.floor(minY / CELL_SIZE); cy <= Math.floor(maxY / CELL_SIZE); cy++) {
        const key = cellKey(cx, cy);
        const list = this.cells.get(key);
        if (list) list.push(item);
        else this.cells.set(key, [item]);
      }
    }
  }

  addSegment(segment: T & Segment): void {
    const pad = segment.halfWidth;
    this.add(
      segment,
      Math.min(segment.ax, segment.bx) - pad,
      Math.min(segment.ay, segment.by) - pad,
      Math.max(segment.ax, segment.bx) + pad,
      Math.max(segment.ay, segment.by) + pad,
    );
  }

  at(x: number, y: number): readonly T[] {
    return (
      this.cells.get(cellKey(Math.floor(x / CELL_SIZE), Math.floor(y / CELL_SIZE))) ?? NO_ITEMS
    );
  }

  near(x: number, y: number, radius: number): Set<T> {
    const found = new Set<T>();
    this.forEachNear(x, y, radius, (item) => found.add(item));
    return found;
  }

  forEachNear(x: number, y: number, radius: number, visit: (item: T) => unknown): void {
    const minCx = Math.floor((x - radius) / CELL_SIZE);
    const maxCx = Math.floor((x + radius) / CELL_SIZE);
    const minCy = Math.floor((y - radius) / CELL_SIZE);
    const maxCy = Math.floor((y + radius) / CELL_SIZE);
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cy = minCy; cy <= maxCy; cy++) {
        for (const item of this.cells.get(cellKey(cx, cy)) ?? NO_ITEMS) visit(item);
      }
    }
  }
}

interface WaterBody {
  polygon: Vec2[];
  deep: boolean;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

const DRIVABLE_JUNCTION_KINDS = new Set(["major", "minor", "service"]);

/**
 * Returns `[x, y, radius]` keepout discs around true drivable intersections (skipping 2-arm
 * collinear continuations) so smashable props are kept clear of junction asphalt.
 */
export function drivableJunctionKeepouts(
  roads: readonly Road[],
): [x: number, y: number, radius: number][] {
  interface Node {
    point: Vec2;
    roads: Set<Road>;
    dirs: [number, number][];
    clearance: number;
  }
  const nodes = new Map<string, Node>();
  for (const road of roads) {
    if (road.bridge || !DRIVABLE_JUNCTION_KINDS.has(road.kind)) continue;
    const pts = road.points.filter(
      (p, i, arr) => i === 0 || p[0] !== arr[i - 1]![0] || p[1] !== arr[i - 1]![1],
    );
    for (let i = 0; i < pts.length; i++) {
      const point = pts[i]!;
      const key = `${point[0]},${point[1]}`;
      let node = nodes.get(key);
      if (!node) {
        node = { point, roads: new Set(), dirs: [], clearance: 0 };
        nodes.set(key, node);
      }
      node.roads.add(road);
      node.clearance = Math.max(node.clearance, road.width / 2);
      for (const nb of [pts[i - 1], pts[i + 1]]) {
        if (!nb) continue;
        const dx = nb[0] - point[0];
        const dy = nb[1] - point[1];
        const len = Math.hypot(dx, dy);
        if (len > 1e-6) node.dirs.push([dx / len, dy / len]);
      }
    }
  }
  const keepouts: [number, number, number][] = [];
  for (const node of nodes.values()) {
    if (node.roads.size < 2) continue;
    if (
      node.roads.size === 2 &&
      node.dirs.length === 2 &&
      node.dirs[0]![0] * node.dirs[1]![0] + node.dirs[0]![1] * node.dirs[1]![1] <= -0.82
    ) {
      continue;
    }
    keepouts.push([node.point[0], node.point[1], node.clearance + 2.5]);
  }
  return keepouts;
}

export class CollisionWorld {
  readonly bounds: CityData["bounds"];
  readonly terrain: TerrainSampler;
  readonly waterfront: Waterfront | undefined;
  private shoreWalls = new SpatialGrid<Segment & { nx: number; ny: number }>();
  private walls = new SpatialGrid<Segment>();
  private buildingPolygons: Vec2[][] = [];
  private footprintGrid: SpatialGrid<Footprint> | undefined;
  private decks = new SpatialGrid<Deck>();
  private rails = new SpatialGrid<Deck>();
  private ramps = new SpatialGrid<Ramp>();
  private smashables = new SpatialGrid<Smashable>();
  private junctionKeepouts = new SpatialGrid<[number, number, number]>();
  private activeSmashables = new Set<number>();
  private water: WaterBody[] = [];
  private broken = new Set<number>();
  private scratch: Ground = { height: 0, gx: 0, gy: 0, onDeck: false };

  constructor(city: WorldSource) {
    this.bounds = city.bounds;
    this.terrain = city.terrain ? TerrainSampler.fromCity(city.terrain) : TerrainSampler.flat();
    for (const [kx, ky, kr] of drivableJunctionKeepouts(city.roads)) {
      this.junctionKeepouts.add([kx, ky, kr], kx - kr, ky - kr, kx + kr, ky + kr);
    }
    const terrain = this.terrain;
    const waterBounds = city.sourceBounds ?? city.bounds;
    const river = throughRiver(city.areas, waterBounds);
    if (river) {
      this.waterfront = new Waterfront(river, waterBounds, city.roads, (x, y) =>
        terrain.meshHeightAt(x, y),
      );
      for (const { a, b, nx, ny } of this.waterfront.edges) {
        this.shoreWalls.addSegment({
          ax: a[0],
          ay: a[1],
          bx: b[0],
          by: b[1],
          halfWidth: 0,
          nx,
          ny,
        });
      }
    }

    const drivableDecks = new SpatialGrid<Deck>();
    for (const span of bridgeSpans(
      city.roads.filter((r) => r.bridge),
      (x, y) => terrain.heightAt(x, y),
      city.roads.filter((r) => !r.bridge && r.kind !== "pedestrian"),
    )) {
      const drivable = span.roads.some((r) => r.kind !== "pedestrian");
      for (const deck of decksOf(span)) {
        this.decks.addSegment(deck);
        if (drivable) drivableDecks.addSegment(deck);
      }
      for (const rail of railsOf(span)) this.rails.addSegment(rail);
    }
    for (const building of city.buildings) {
      const bTop = building.base + building.height;
      const minDeckH = bridgeClearance(building.footprint, drivableDecks);
      if (minDeckH !== undefined) continue;
      this.buildingPolygons.push(building.footprint);
      forEachEdge(building.footprint, (a, b) => this.addWall(a, b, bTop));
    }
    for (const line of [...(city.perimeter ?? []), ...(city.closureRibbons ?? [])]) {
      for (let i = 1; i < line.length; i++) this.addWall(line[i - 1]!, line[i]!);
    }
    for (const spot of fountainSpots(city.areas)) {
      const curb = fountainCurbPolygon(spot.water.polygon);
      if (curb.length < 3) continue;
      this.buildingPolygons.push(curb);
      forEachEdge(curb, (a, b) => this.addWall(a, b));
    }
    for (const area of city.areas.filter((a) => a.kind === "water")) {
      const xs = area.polygon.map((p) => p[0]);
      const ys = area.polygon.map((p) => p[1]);
      this.water.push({
        polygon: area.polygon,
        deep: Math.abs(polygonArea(area.polygon)) >= DEEP_WATER_M2,
        minX: Math.min(...xs),
        minY: Math.min(...ys),
        maxX: Math.max(...xs),
        maxY: Math.max(...ys),
      });
    }
    (city.props ?? []).forEach((prop, index) => this.addProp(prop, index));
    for (const slot of city.adSlots ?? []) this.addAdSlot(slot);
  }

  hasSmashable(index: number): boolean {
    return this.activeSmashables.has(index);
  }

  get brokenProps(): ReadonlySet<number> {
    return this.broken;
  }

  breakProp(index: number): void {
    this.broken.add(index);
  }

  restoreProp(index: number): void {
    this.broken.delete(index);
  }

  resetBroken(): void {
    this.broken.clear();
  }

  terrainHeight(x: number, y: number): number {
    return this.terrain.heightAt(x, y);
  }

  groundHeight(x: number, y: number, fromZ = Infinity): number {
    return this.groundAt(x, y, fromZ, this.scratch).height;
  }

  deckHeight(x: number, y: number, fromZ = Infinity): number {
    return this.surfaceBaseAt(x, y, fromZ, this.scratch).height;
  }

  private surfaceBaseAt(
    x: number,
    y: number,
    fromZ = Infinity,
    out: Ground = { height: 0, gx: 0, gy: 0, onDeck: false },
  ): Ground {
    if (!this.waterfront?.sample(x, y, out)) this.terrain.sample(x, y, out);
    out.onDeck = false;
    let nearest = Infinity;
    const floor = out.height;
    for (const deck of this.decks.at(x, y)) {
      const { distance, t } = distanceToSegment(x, y, deck);
      if (distance > deck.halfWidth || distance >= nearest) continue;
      const height = deck.ha + (deck.hb - deck.ha) * t;
      if (height > fromZ + DECK_STEP || height < floor) continue;
      const dx = deck.bx - deck.ax;
      const dy = deck.by - deck.ay;
      const grade = (deck.hb - deck.ha) / (dx * dx + dy * dy || 1);
      nearest = distance;
      out.height = height;
      out.gx = dx * grade;
      out.gy = dy * grade;
      out.onDeck = true;
    }
    return out;
  }

  groundAt(
    x: number,
    y: number,
    fromZ = Infinity,
    out: Ground = { height: 0, gx: 0, gy: 0, onDeck: false },
  ): Ground {
    this.surfaceBaseAt(x, y, fromZ, out);
    for (const ramp of this.ramps.at(x, y)) {
      const dx = x - ramp.cx;
      const dy = y - ramp.cy;
      const u = dx * ramp.cos + dy * ramp.sin;
      const v = -dx * ramp.sin + dy * ramp.cos;
      if (Math.abs(u) > ramp.halfLength || Math.abs(v) > ramp.halfWidth) continue;
      if (ramp.bump) {
        const { rise, slope } = bumpProfile(u, ramp.halfLength, ramp.height);
        out.height += rise;
        out.gx += ramp.cos * slope;
        out.gy += ramp.sin * slope;
      } else {
        out.height += (u + ramp.halfLength) * ramp.slope;
        out.gx += ramp.cos * ramp.slope;
        out.gy += ramp.sin * ramp.slope;
      }
      break;
    }
    return out;
  }

  isInWater(x: number, y: number): boolean {
    if (!this.waterAt(x, y)) return false;
    for (const deck of this.decks.at(x, y)) {
      if (distanceToSegment(x, y, deck).distance <= deck.halfWidth) return false;
    }
    return true;
  }

  isSubmerged(x: number, y: number, z: number): boolean {
    return this.waterAt(x, y)?.deep === true && !this.groundAt(x, y, z, this.scratch).onDeck;
  }

  isWading(x: number, y: number, z: number): boolean {
    return this.waterAt(x, y)?.deep === false && !this.groundAt(x, y, z, this.scratch).onDeck;
  }

  private deckAt(x: number, y: number): number | undefined {
    let highest: number | undefined;
    for (const deck of this.decks.at(x, y)) {
      const { distance, t } = distanceToSegment(x, y, deck);
      if (distance > deck.halfWidth) continue;
      const h = deck.ha + (deck.hb - deck.ha) * t;
      if (highest === undefined || h > highest) highest = h;
    }
    return highest;
  }

  isBlocked(x: number, y: number, radius: number, z?: number): boolean {
    const probe = this.probe;
    probe.x = x;
    probe.y = y;
    probe.radius = radius;
    probe.blocked = false;
    if (z !== undefined) {
      probe.ignoreBelow = this.groundAt(x, y, z, this.scratch).onDeck ? z + 0.5 : undefined;
    } else {
      const deckH = this.deckAt(x, y);
      probe.ignoreBelow = deckH !== undefined ? deckH - 0.5 : undefined;
    }
    this.walls.forEachNear(x, y, radius, this.testWall);
    probe.ignoreBelow = undefined;
    return probe.blocked;
  }

  insideBuilding(x: number, y: number): boolean {
    return this.footprintAt(x, y) !== undefined;
  }

  sightBlocked(ax: number, ay: number, bx: number, by: number): boolean {
    const minX = Math.min(ax, bx);
    const maxX = Math.max(ax, bx);
    const minY = Math.min(ay, by);
    const maxY = Math.max(ay, by);
    const seen = new Set<Footprint>();
    let blocked = false;
    const visit = (footprint: Footprint): void => {
      if (blocked || seen.has(footprint)) return;
      seen.add(footprint);
      if (footprint.maxX < minX || footprint.minX > maxX) return;
      if (footprint.maxY < minY || footprint.minY > maxY) return;
      blocked = footprint.edges.some((edge) => properlyCrosses(ax, ay, bx, by, edge));
    };
    this.footprintIndex().forEachNear(
      (ax + bx) / 2,
      (ay + by) / 2,
      Math.hypot(bx - ax, by - ay) / 2,
      visit,
    );
    return blocked;
  }

  keepOutside(x: number, y: number, radius: number, out: { x: number; y: number }): boolean {
    out.x = x;
    out.y = y;
    const footprint = this.footprintAt(x, y);
    return this.leave(x, y, radius, footprint, out);
  }

  private leave(
    x: number,
    y: number,
    radius: number,
    footprint: Footprint | undefined,
    out: { x: number; y: number },
  ): boolean {
    const exits = footprint && (footprint.exits.length > 0 ? footprint.exits : footprint.edges);
    const side = footprint ? footprint.outward : -1;
    const sign = footprint ? 1 : -1;
    let first: { x: number; y: number } | undefined;
    let clear: { x: number; y: number } | undefined;
    let after = -Infinity;
    for (let attempt = 0; attempt < EXIT_TRIES; attempt++) {
      const edge = exits
        ? this.nearestOf(x, y, exits, after)
        : this.nearestWall(x, y, radius, after);
      if (!edge) break;
      const { cx, cy, best: distance } = this.probe;
      let ux = (sign * (cx - x)) / (distance || 1);
      let uy = (sign * (cy - y)) / (distance || 1);
      if (distance === 0) {
        const ex = edge.bx - edge.ax;
        const ey = edge.by - edge.ay;
        const length = Math.hypot(ex, ey);
        ux = (side * ey) / length;
        uy = (-side * ex) / length;
      }
      const exit = { x: cx + ux * radius, y: cy + uy * radius };
      first ??= exit;
      if (this.footprintAt(exit.x, exit.y) === undefined) {
        clear ??= exit;
        if (this.isOpen(exit.x, exit.y, radius, footprint)) {
          out.x = exit.x;
          out.y = exit.y;
          return true;
        }
      }
      after = distance;
    }
    const chosen = clear ?? (footprint ? first : undefined);
    if (!chosen) return false;
    out.x = chosen.x;
    out.y = chosen.y;
    return true;
  }

  private nearestWall(x: number, y: number, radius: number, after: number): Segment | undefined {
    const probe = this.probe;
    probe.x = x;
    probe.y = y;
    probe.after = after;
    probe.best = radius;
    probe.edge = undefined;
    this.walls.forEachNear(x, y, radius, this.seekWall);
    return probe.edge;
  }

  private nearestOf(
    x: number,
    y: number,
    edges: readonly Segment[],
    after: number,
  ): Segment | undefined {
    const probe = this.probe;
    probe.x = x;
    probe.y = y;
    probe.after = after;
    probe.best = Infinity;
    probe.edge = undefined;
    for (const edge of edges) {
      const hit = distanceToSegment(x, y, edge);
      if (hit.distance > after && hit.distance < probe.best) {
        probe.best = hit.distance;
        probe.edge = edge;
        probe.cx = hit.cx;
        probe.cy = hit.cy;
      }
    }
    return probe.edge;
  }

  private isOpen(x: number, y: number, radius: number, own: Footprint | undefined): boolean {
    if (this.footprintAt(x, y) !== undefined) return false;
    const probe = this.probe;
    probe.x = x;
    probe.y = y;
    probe.radius = radius;
    probe.own = own;
    probe.blocked = false;
    this.footprintIndex().forEachNear(x, y, radius, this.testFootprint);
    return !probe.blocked;
  }

  private readonly probe: Probe = {
    x: 0,
    y: 0,
    radius: 0,
    own: undefined,
    blocked: false,
    after: 0,
    best: 0,
    edge: undefined,
    cx: 0,
    cy: 0,
    ignoreBelow: undefined,
  };

  private readonly testWall = (wall: Segment): void => {
    const probe = this.probe;
    if (probe.blocked) return;
    if (
      probe.ignoreBelow !== undefined &&
      wall.top !== undefined &&
      wall.top <= probe.ignoreBelow
    ) {
      return;
    }
    if (distanceToSegment(probe.x, probe.y, wall).distance - wall.halfWidth < probe.radius) {
      probe.blocked = true;
    }
  };

  private readonly seekWall = (wall: Segment): void => {
    const probe = this.probe;
    const hit = distanceToSegment(probe.x, probe.y, wall);
    if (hit.distance > probe.after && hit.distance < probe.best) {
      probe.best = hit.distance;
      probe.edge = wall;
      probe.cx = hit.cx;
      probe.cy = hit.cy;
    }
  };

  private readonly testFootprint = (footprint: Footprint): void => {
    const probe = this.probe;
    if (footprint === probe.own || probe.blocked) return;
    for (const edge of footprint.edges) {
      if (distanceToSegment(probe.x, probe.y, edge).distance < probe.radius - EXIT_EPSILON) {
        probe.blocked = true;
        return;
      }
    }
  };

  resolveShore(car: CarState, x: number, y: number, radius: number, pinball = false): boolean {
    const river = this.waterfront?.river.polygon;
    if (!river || this.waterAt(x, y)?.polygon === river) return false;
    const dx = car.x - x;
    const dy = car.y - y;
    const distance = Math.hypot(dx, dy);
    if (distance === 0) return false;
    let first = Infinity;
    let normalX = 0;
    let normalY = 0;
    let separation = 0;
    for (const edge of this.shoreWalls.near(x + dx / 2, y + dy / 2, radius + distance / 2)) {
      const { ax, ay, bx, by, nx, ny } = edge;
      const approach = dx * nx + dy * ny;
      if (approach >= 0) continue;
      const before = (x - ax) * nx + (y - ay) * ny;
      if (before + approach >= radius || before < -radius) continue;
      let t = Math.max(0, (radius - before) / approach);
      let push = Math.max(0, radius - before);
      const length = Math.hypot(bx - ax, by - ay);
      const onSegment = (t: number, margin: number) => {
        const along = ((x + dx * t - ax) * (bx - ax) + (y + dy * t - ay) * (by - ay)) / length;
        return along >= -margin && along <= length + margin;
      };
      if (!onSegment(t, radius * 0.3)) {
        t = -before / approach;
        if (t < 0 || t > 1 || !onSegment(t, 0)) continue;
        push = radius;
      }
      if (t >= first) continue;
      const cx = x + dx * t;
      const cy = y + dy * t;
      if (
        this.groundAt(cx, cy, car.z, this.scratch).onDeck ||
        this.groundAt(car.x, car.y, car.z, this.scratch).onDeck
      )
        continue;
      first = t;
      normalX = nx;
      normalY = ny;
      separation = push + 0.02;
    }
    if (Number.isFinite(first)) {
      car.x = x + dx * first + normalX * separation;
      car.y = y + dy * first + normalY * separation;
    } else {
      if (
        this.waterAt(car.x, car.y)?.polygon !== river ||
        this.groundAt(car.x, car.y, car.z, this.scratch).onDeck
      )
        return false;
      normalX = -dx / distance;
      normalY = -dy / distance;
    }
    if (this.waterAt(car.x, car.y)?.polygon === river) {
      car.x = x;
      car.y = y;
    }
    const intoBank = car.vx * normalX + car.vy * normalY;
    if (intoBank < 0) {
      if (pinball) {
        const vt = car.vy * normalX - car.vx * normalY;
        car.vx = -PINBALL_EFFECT.wallRestitution * intoBank * normalX - vt * normalY;
        car.vy = -PINBALL_EFFECT.wallRestitution * intoBank * normalY + vt * normalX;
      } else {
        car.vx -= normalX * intoBank * 1.2;
        car.vy -= normalY * intoBank * 1.2;
      }
    }
    return true;
  }

  resolveWalls(
    car: CarState,
    radius: number,
    prevX = car.x,
    prevY = car.y,
    pinball = false,
  ): boolean {
    const onDeck = this.groundAt(car.x, car.y, car.z, this.scratch).onDeck;
    let hit = false;
    for (const wall of this.walls.near(car.x, car.y, radius)) {
      if (onDeck && wall.top !== undefined && car.z >= wall.top - 0.5) continue;
      hit = pushOff(car, wall, radius, pinball) || hit;
    }
    for (const rail of this.rails.near(car.x, car.y, radius)) {
      const { t } = distanceToSegment(car.x, car.y, rail);
      const height = rail.ha + (rail.hb - rail.ha) * t;
      if (car.z < height - BRIDGE.railBelow || car.z > height + BRIDGE.railAbove) continue;
      hit = pushOff(car, rail, radius, pinball) || hit;
    }
    for (const ramp of this.ramps.near(car.x, car.y, radius)) {
      if (ramp.bump) continue;
      hit = this.resolveRampWall(car, ramp, radius, prevX, prevY, pinball) || hit;
    }
    return hit;
  }

  private resolveRampWall(
    car: CarState,
    ramp: Ramp,
    radius: number,
    prevX: number,
    prevY: number,
    pinball = false,
  ): boolean {
    const dx = car.x - ramp.cx;
    const dy = car.y - ramp.cy;
    const u = dx * ramp.cos + dy * ramp.sin;
    const v = -dx * ramp.sin + dy * ramp.cos;
    if (
      u < -ramp.halfLength - radius ||
      u > ramp.halfLength + radius ||
      Math.abs(v) > ramp.halfWidth + radius
    ) {
      return false;
    }
    const pdx = prevX - ramp.cx;
    const pdy = prevY - ramp.cy;
    const pu = pdx * ramp.cos + pdy * ramp.sin;
    const pv = -pdx * ramp.sin + pdy * ramp.cos;
    const riseAt = (lu: number): number =>
      (clamp(lu, -ramp.halfLength, ramp.halfLength) + ramp.halfLength) * ramp.slope;
    const baseZ = this.deckHeight(car.x, car.y, car.z);
    const prevBaseZ = this.deckHeight(prevX, prevY, car.z);
    if (
      pu >= -ramp.halfLength &&
      pu <= ramp.halfLength &&
      Math.abs(pv) <= ramp.halfWidth &&
      car.z >= prevBaseZ + riseAt(pu) - RAMP_TOP_MARGIN
    ) {
      return false;
    }
    if (pu < -ramp.halfLength && Math.abs(pv) <= ramp.halfWidth) {
      return false;
    }
    const uMin = -ramp.halfLength + Math.min(ramp.halfLength, RAMP_WALL_MIN_HEIGHT / ramp.slope);
    const uMax = ramp.halfLength;
    const vMin = -ramp.halfWidth;
    const vMax = ramp.halfWidth;
    if (u < uMin && Math.abs(v) <= ramp.halfWidth) return false;

    let nu: number;
    let nv: number;
    let push: number;
    if (u < uMin || u > uMax || v < vMin || v > vMax) {
      const cu = clamp(u, uMin, uMax);
      const cv = clamp(v, vMin, vMax);
      if (car.z >= baseZ + riseAt(cu) - RAMP_TOP_MARGIN) return false;
      const dist = Math.hypot(u - cu, v - cv);
      if (dist >= radius || dist < 1e-6) return false;
      nu = (u - cu) / dist;
      nv = (v - cv) / dist;
      push = radius - dist;
    } else {
      if (car.z >= baseZ + riseAt(u) - RAMP_TOP_MARGIN) return false;
      if (pu >= uMax) {
        nu = 1;
        nv = 0;
        push = uMax - u + radius;
      } else if (pv >= vMax) {
        nu = 0;
        nv = 1;
        push = vMax - v + radius;
      } else if (pv <= vMin) {
        nu = 0;
        nv = -1;
        push = v - vMin + radius;
      } else {
        const dBack = uMax - u;
        const dLeft = vMax - v;
        const dRight = v - vMin;
        if (dBack <= dLeft && dBack <= dRight) {
          nu = 1;
          nv = 0;
          push = dBack + radius;
        } else if (dLeft <= dRight) {
          nu = 0;
          nv = 1;
          push = dLeft + radius;
        } else {
          nu = 0;
          nv = -1;
          push = dRight + radius;
        }
      }
    }
    const nx = nu * ramp.cos - nv * ramp.sin;
    const ny = nu * ramp.sin + nv * ramp.cos;
    car.x += nx * push;
    car.y += ny * push;
    const vn = car.vx * nx + car.vy * ny;
    bounceOffWall(car, nx, ny, pinball);
    return vn <= 0.1;
  }

  smashAt(x: number, y: number, lift: number, radius: number, out: number[]): number[] {
    this.smashables.forEachNear(x, y, radius, (prop) => {
      if (this.broken.has(prop.index) || lift < prop.floor || lift >= prop.clearance) return;
      if (distanceToSegment(x, y, prop).distance >= radius + prop.radius) return;
      this.broken.add(prop.index);
      out.push(prop.index);
    });
    return out;
  }

  hitsProp(x: number, y: number, radius: number): boolean {
    for (const prop of this.smashables.at(x, y)) {
      if (prop.floor > 0) continue;
      if (distanceToSegment(x, y, prop).distance < radius + prop.radius) return true;
    }
    return false;
  }

  private addWall = (a: Vec2, b: Vec2, top?: number): void => {
    this.walls.addSegment({ ax: a[0], ay: a[1], bx: b[0], by: b[1], halfWidth: 0, top });
  };

  private addAdSlot(slot: AdSlot): void {
    if (slot.kind === "wall") return;
    const frame = AD_FRAMES[slot.kind];
    const face = AD_FACES[slot.kind];
    const index = adSlotProp(slot.id);
    const clearance = face.elevation + face.height;
    const nx = Math.cos(slot.heading);
    const ny = Math.sin(slot.heading);
    const at = (along: number, depth: number): [number, number] => [
      slot.position[0] - nx * depth - ny * along,
      slot.position[1] - ny * depth + nx * along,
    ];
    for (const along of frame.legs) {
      const [x, y] = at(along, frame.setback);
      this.addSmashable({
        index,
        ax: x,
        ay: y,
        bx: x,
        by: y,
        radius: frame.legRadius,
        floor: 0,
        clearance,
      });
    }
    const [ax, ay] = at(-face.width / 2, AD_PANEL_DEPTH / 2);
    const [bx, by] = at(face.width / 2, AD_PANEL_DEPTH / 2);
    const floor = face.elevation - CAB_HEIGHT;
    this.addSmashable({ index, ax, ay, bx, by, radius: AD_PANEL_DEPTH / 2, floor, clearance });
  }

  private footprintIndex(): SpatialGrid<Footprint> {
    if (this.footprintGrid) return this.footprintGrid;
    const grid = new SpatialGrid<Footprint>();
    const footprints = this.buildingPolygons.map(makeFootprint);
    for (const footprint of footprints) {
      grid.add(footprint, footprint.minX, footprint.minY, footprint.maxX, footprint.maxY);
    }
    for (const footprint of footprints) {
      footprint.exits = footprint.edges.filter((edge) => !isShared(grid, footprint, edge));
    }
    this.footprintGrid = grid;
    return grid;
  }

  private footprintAt(x: number, y: number): Footprint | undefined {
    for (const footprint of this.footprintIndex().at(x, y)) {
      if (x < footprint.minX || x > footprint.maxX || y < footprint.minY || y > footprint.maxY) {
        continue;
      }
      if (pointInPolygon(x, y, footprint.polygon)) return footprint;
    }
    return undefined;
  }

  private waterAt(x: number, y: number): WaterBody | undefined {
    let found: WaterBody | undefined;
    for (const w of this.water) {
      if (x < w.minX || x > w.maxX || y < w.minY || y > w.maxY) continue;
      if (!pointInPolygon(x, y, w.polygon)) continue;
      if (w.deep) return w;
      found ??= w;
    }
    return found;
  }

  private addProp(prop: Prop, index: number): void {
    const [x, y] = prop.position;
    if (prop.kind === "blockade") {
      forEachEdge(blockadeCorners(prop), this.addWall);
      return;
    }
    if (prop.kind === "ramp") {
      const reach = Math.hypot(prop.length, prop.width) / 2;
      this.ramps.add(
        {
          cx: x,
          cy: y,
          cos: Math.cos(prop.heading),
          sin: Math.sin(prop.heading),
          halfLength: prop.length / 2,
          halfWidth: prop.width / 2,
          height: prop.height,
          slope: prop.height / prop.length,
          bump: prop.style === "bump",
        },
        x - reach,
        y - reach,
        x + reach,
        y + reach,
      );
      return;
    }
    // Cones and warning signs stand at approaches/junction mouths by construction, so the
    // junction keepout that hides scattered props must not hide them.
    if (prop.kind !== "cone" && prop.kind !== "bump_sign" && prop.kind !== "road_end_sign") {
      for (const [kx, ky, kr] of this.junctionKeepouts.at(x, y)) {
        if (Math.hypot(x - kx, y - ky) < kr) return;
      }
    }
    this.activeSmashables.add(index);
    this.addSmashable({
      index,
      ax: x,
      ay: y,
      bx: x,
      by: y,
      radius: SMASHABLE_RADIUS[prop.kind],
      floor: 0,
      clearance: SMASH_CLEARANCE,
    });
  }

  private addSmashable(smashable: Smashable): void {
    const { ax, ay, bx, by } = smashable;
    const reach = smashable.radius + MAX_CAR_RADIUS;
    this.smashables.add(
      smashable,
      Math.min(ax, bx) - reach,
      Math.min(ay, by) - reach,
      Math.max(ax, bx) + reach,
      Math.max(ay, by) + reach,
    );
  }
}

const groundScratch: Ground = { height: 0, gx: 0, gy: 0, onDeck: false };

/** Launches a cab upward and forward for the Rocket Vault superpower. */
export function applyVaultImpulse(car: CarState, spec: CarSpec): void {
  const fx = Math.cos(car.heading);
  const fy = Math.sin(car.heading);
  const forward = car.vx * fx + car.vy * fy;
  const lateral = -car.vx * fy + car.vy * fx;
  const cap = spec.maxSpeed * ITEMS.vault.maxLaunchSpeedFactor;
  const nextForward = Math.min(
    cap,
    Math.max(forward + ITEMS.vault.forwardBoost, ITEMS.vault.forwardBoost),
  );
  car.vx = nextForward * fx - lateral * fy;
  car.vy = nextForward * fy + lateral * fx;
  car.vz = Math.max(car.vz, ITEMS.vault.vz);
  car.airborne = true;
  car.airTime = Math.max(car.airTime, TICK_DT);
}

export function stepCar(
  car: CarState,
  input: DriveInput,
  spec: CarSpec,
  world: CollisionWorld,
  dt: number,
): StepResult {
  const fx = Math.cos(car.heading);
  const fy = Math.sin(car.heading);
  let forward = car.vx * fx + car.vy * fy;
  let lateral = -car.vx * fy + car.vy * fx;
  const grounded = !car.airborne;
  const freshHandbrake = input.handbrake && !car.prevHandbrake;
  car.prevHandbrake = input.handbrake;
  const wasBoosting = car.boosting;
  car.boosting = burnsNitro(car, input);
  if (!car.boosting) {
    car.nitro = Math.min(1, car.nitro + NITRO.regenPerSecond * (input.nitroRegenFactor ?? 1) * dt);
    if (grounded && input.drafting) {
      car.nitro = Math.min(
        1,
        car.nitro + SLIPSTREAM.nitroPerSecond * (input.driftNitroFactor ?? 1) * dt,
      );
    }
  }
  let stuntStarted: AirStuntKind | null = null;
  let stuntCompleted: AirStuntKind | null = null;
  let stuntLanding: StuntLandingTier = 0;
  let stuntSloppy = false;
  let stuntsLanded = 0;

  let driftDir: -1 | 0 | 1 = car.driftDir ?? 0;
  let driftCounter = car.driftCounter ?? 0;
  let driftNeutral = car.driftNeutral ?? 0;
  let exitedByNitro = false;

  if (grounded) {
    const ground = world.groundAt(car.x, car.y, car.z, groundScratch);
    const slope = ground.gx * fx + ground.gy * fy;
    const coasting =
      input.throttle === 0 &&
      !input.pinball &&
      !input.soapy &&
      !input.spinning &&
      !input.bashing &&
      !car.boosting;
    const draftPull =
      input.drafting && (input.draftCharge ?? 0) > 0 && input.throttle > 0
        ? 1 + SLIPSTREAM.draftSpeedBonus * Math.min(1, input.draftCharge!)
        : 1;
    const cap =
      spec.maxSpeed * clamp(1 - slope * SLOPE_SPEED_LOSS, MIN_SPEED_CAP, MAX_OVERSPEED) * draftPull;
    let brakeHold = input.throttle < 0 ? Math.max(0, (car.brakeHold ?? 0) - dt) : 0;
    const throttleResult = applyThrottle(forward, input, spec, cap, dt, brakeHold);
    forward = throttleResult.forward;
    brakeHold = throttleResult.brakeHold;
    if (throttleResult.clampedZero) lateral = 0;
    car.brakeHold = brakeHold;
    const limit = car.boosting ? Math.max(cap, spec.maxSpeed * MAX_OVERSPEED) : cap;
    if (car.boosting) {
      forward = Math.max(forward, Math.min(limit, forward + spec.nitroThrust * dt));
      car.nitro = Math.max(0, car.nitro - dt / NITRO.burnSeconds);
      car.boosting = car.nitro > 0;
    }
    if (forward > limit) forward = limit + (forward - limit) * Math.exp(-OVERSPEED_DECAY * dt);
    const slopeDelta = GRAVITY * SLOPE_GRAVITY * slope * dt;
    if (!coasting) {
      forward -= slopeDelta;
    } else if (forward !== 0 && Math.sign(slopeDelta) === Math.sign(forward)) {
      forward = Math.abs(forward) <= Math.abs(slopeDelta) ? 0 : forward - slopeDelta;
    }

    const canDriftMode =
      !input.spinning &&
      !input.inStopZone &&
      !input.bashing &&
      forward >= DRIFT_MIN_SPEED &&
      input.throttle >= 0;
    if (canDriftMode && input.handbrake && Math.abs(input.steer) >= NFS_DRIFT.entrySteerMin) {
      const wanted = Math.sign(input.steer) as -1 | 1;
      if (driftDir !== wanted) {
        driftDir = wanted;
        driftCounter = 0;
        driftNeutral = 0;
        const speed = Math.hypot(forward, lateral);
        const targetLat =
          -driftDir * Math.max(Math.abs(lateral), Math.min(NFS_DRIFT.entrySlipMin, speed * 0.45));
        if (Math.sign(lateral) !== -driftDir || Math.abs(lateral) < Math.abs(targetLat)) {
          lateral = targetLat;
          forward = Math.sqrt(Math.max(0, speed * speed - lateral * lateral));
        }
      }
    }

    if (driftDir !== 0) {
      const nitroSnap = car.boosting && !wasBoosting && !input.handbrake;
      const liftedThrottle = input.throttle === 0 && !input.handbrake;
      if (!canDriftMode || liftedThrottle || nitroSnap) {
        if (nitroSnap) exitedByNitro = true;
        driftDir = 0;
        driftCounter = 0;
        driftNeutral = 0;
      } else if (!input.handbrake) {
        const steerInto = input.steer * driftDir;
        if (steerInto <= NFS_DRIFT.counterSteerThreshold) {
          driftCounter += dt;
        } else {
          driftCounter = Math.max(0, driftCounter - dt * NFS_DRIFT.counterDecayRate);
        }
        if (Math.abs(input.steer) <= NFS_DRIFT.neutralSteerBand) {
          driftNeutral += dt;
        } else {
          driftNeutral = Math.max(0, driftNeutral - dt * NFS_DRIFT.neutralDecayRate);
        }
        if (
          driftCounter >= NFS_DRIFT.counterExitSeconds ||
          driftNeutral >= NFS_DRIFT.neutralExitSeconds
        ) {
          driftDir = 0;
          driftCounter = 0;
          driftNeutral = 0;
        }
      }
    }

    if (driftDir !== 0) {
      const steerInto = input.steer * driftDir;
      const grip = spec.driftGrip * NFS_DRIFT.gripFactor;
      const gripped = lateral * (1 - Math.exp(-grip * dt));
      lateral -= gripped;
      forward += Math.sign(forward) * Math.abs(gripped) * DRIFT_SPEED_RETENTION;
      const slipRatio =
        steerInto >= 0
          ? NFS_DRIFT.slipRatioNeutral +
            steerInto * (NFS_DRIFT.slipRatioIn - NFS_DRIFT.slipRatioNeutral)
          : NFS_DRIFT.slipRatioNeutral +
            steerInto * (NFS_DRIFT.slipRatioNeutral - NFS_DRIFT.slipRatioCounter);
      const targetLat =
        -driftDir * Math.max(DRIFT_LATERAL_SPEED + NFS_DRIFT.slipFloorMargin, forward * slipRatio);
      lateral += (targetLat - lateral) * (1 - Math.exp(-NFS_DRIFT.slipBlend * dt));
    } else {
      const sliding = car.drifting && Math.abs(input.steer) > 0.3;
      const grip = input.bashing
        ? spec.driftGrip * 0.2
        : input.handbrake
          ? spec.driftGrip
          : sliding
            ? spec.driftGrip * 1.3
            : spec.grip;
      const gripped = lateral * (1 - Math.exp(-grip * dt));
      lateral -= gripped;
      forward += Math.sign(forward) * Math.abs(gripped) * DRIFT_SPEED_RETENTION;
      if (exitedByNitro) lateral *= Math.exp(-spec.grip * 3 * dt);
    }

    forward = clamp(
      forward,
      -spec.reverseSpeed * MAX_OVERSPEED,
      Math.max(cap, spec.maxSpeed) * MAX_OVERSPEED,
    );
    if (coasting) {
      const decel = COAST_DECEL * dt;
      forward = Math.abs(forward) <= decel ? 0 : forward - Math.sign(forward) * decel;
      if (Math.abs(lateral) <= decel) lateral = 0;
      if (Math.abs(forward) < AUTO_HOLD_SPEED && Math.abs(lateral) < AUTO_HOLD_SPEED) {
        forward = 0;
        lateral = 0;
      }
    }

    const steerAuthority = Math.min(Math.abs(forward) / 8, 1) * Math.sign(forward);
    if (driftDir !== 0) {
      const steerInto = input.steer * driftDir;
      const intoMax = input.handbrake ? NFS_DRIFT.handbrakeTurnFactor : NFS_DRIFT.steerInTurnFactor;
      const turnFactor =
        steerInto >= 0
          ? NFS_DRIFT.neutralTurnFactor + steerInto * (intoMax - NFS_DRIFT.neutralTurnFactor)
          : NFS_DRIFT.neutralTurnFactor +
            steerInto * (NFS_DRIFT.neutralTurnFactor - NFS_DRIFT.counterTurnFactor);
      car.heading += driftDir * turnFactor * spec.turnRate * steerAuthority * dt;
    } else {
      const handbrakeBoost = input.handbrake ? 1.2 : 1;
      car.heading += input.steer * spec.turnRate * steerAuthority * handbrakeBoost * dt;
    }
  } else {
    car.brakeHold = 0;
    driftDir = 0;
    driftCounter = 0;
    driftNeutral = 0;
    car.heading += input.steer * spec.turnRate * 0.25 * dt;
    if (car.boosting) {
      const airLimit = spec.maxSpeed * MAX_OVERSPEED;
      forward = Math.max(
        forward,
        Math.min(airLimit, forward + spec.nitroThrust * AIR_NITRO.thrustFactor * dt),
      );
      car.nitro = Math.max(0, car.nitro - (dt * AIR_NITRO.burnFactor) / NITRO.burnSeconds);
      car.boosting = car.nitro > 0;
    }
    if (!car.stunt && freshHandbrake && !input.spinning && !input.tubeExpress) {
      const clearanceGround = world.groundAt(car.x, car.y, car.z, groundScratch);
      const hasHeight =
        car.z - clearanceGround.height >= AIR_STUNT.minClearance || car.vz >= AIR_STUNT.minLaunchVz;
      if (hasHeight) {
        const kind = pickAirStunt(input);
        const count = car.stuntCount ?? 0;
        const scale = count === 0 ? 1 : AIR_STUNT.chainImpulseScale;
        car.stunt = kind;
        car.stuntProgress = 0;
        stuntStarted = kind;
        const impulseCap = Math.max(forward, spec.maxSpeed * AIR_STUNT.maxImpulseCap);
        if (kind === "rollLeft" || kind === "rollRight") {
          const dir = kind === "rollLeft" ? 1 : -1;
          lateral += dir * AIR_STUNT.dodgeImpulse * scale;
          forward = Math.min(impulseCap, forward + AIR_STUNT.forwardImpulse * 0.25 * scale);
        } else {
          forward = Math.min(impulseCap, forward + AIR_STUNT.forwardImpulse * scale);
        }
        if (count === 0) {
          car.vz = Math.min(AIR_STUNT.maxPopVz, Math.max(car.vz, 0) + AIR_STUNT.popVz);
        }
      }
    }
    if (car.stunt) {
      const nextProgress = (car.stuntProgress ?? 0) + dt / AIR_STUNT.durationSeconds;
      if (nextProgress >= 1) {
        stuntCompleted = car.stunt;
        car.stuntCount = (car.stuntCount ?? 0) + 1;
        car.stunt = undefined;
        car.stuntProgress = 0;
      } else {
        car.stuntProgress = nextProgress;
      }
    }
  }

  car.vx = forward * fx - lateral * fy;
  car.vy = forward * fy + lateral * fx;
  car.drifting =
    !exitedByNitro &&
    grounded &&
    Math.abs(lateral) > DRIFT_LATERAL_SPEED &&
    Math.abs(forward) > DRIFT_MIN_SPEED;

  const previousX = car.x;
  const previousY = car.y;
  car.x += car.vx * dt;
  car.y += car.vy * dt;
  let hitWall = world.resolveShore(car, previousX, previousY, spec.radius, input.pinball);
  const beforeWallsX = car.x;
  const beforeWallsY = car.y;
  hitWall = world.resolveWalls(car, spec.radius, previousX, previousY, input.pinball) || hitWall;
  if (world.isBlocked(car.x, car.y, spec.radius * 0.5, car.z)) {
    car.x = previousX;
    car.y = previousY;
    const bounce = input.pinball ? -PINBALL_EFFECT.wallRestitution : -0.2;
    car.vx *= bounce;
    car.vy *= bounce;
    hitWall = true;
  }
  clampToBounds(car, world.bounds, spec.radius, input.pinball);
  if (car.x !== beforeWallsX || car.y !== beforeWallsY) {
    hitWall = world.resolveShore(car, previousX, previousY, spec.radius, input.pinball) || hitWall;
  }
  if (hitWall && input.pinball) {
    const speed = Math.hypot(car.vx, car.vy);
    if (speed > 1e-3) {
      const target = clamp(
        speed,
        PINBALL_EFFECT.minBounceSpeed,
        spec.maxSpeed * PINBALL_EFFECT.maxBounceSpeedFactor,
      );
      const scale = target / speed;
      car.vx *= scale;
      car.vy *= scale;
      car.heading = Math.atan2(car.vy, car.vx);
    }
    car.nitro = Math.min(1, car.nitro + PINBALL_EFFECT.nitroRefill);
  }

  const ground = world.groundAt(car.x, car.y, car.z, groundScratch);
  const nitroGlide = car.airborne && car.boosting ? AIR_NITRO.gravityFactor : 1;
  const gravity = AIR_GRAVITY * (input.gravityFactor ?? 1) * nitroGlide;
  let launched = false;
  let landed = false;
  let airTime = 0;
  if (car.airborne) {
    car.airTime += dt;
    car.vz -= gravity * dt;
    car.z += car.vz * dt;
    if (car.z <= ground.height) {
      landed = true;
      airTime = car.airTime;
      const landingOnWater = world.isSubmerged(car.x, car.y, ground.height);
      if (!landingOnWater) {
        let completed = car.stuntCount ?? 0;
        let inProgress = car.stunt !== undefined;
        const progress = car.stuntProgress ?? 0;
        if (inProgress && progress >= AIR_STUNT.cleanGrace) {
          stuntCompleted = car.stunt!;
          completed += 1;
          inProgress = false;
        }
        if (inProgress) {
          stuntSloppy = true;
          car.vx *= AIR_STUNT.sloppySpeedFactor;
          car.vy *= AIR_STUNT.sloppySpeedFactor;
        } else if (completed > 0) {
          stuntsLanded = completed;
          stuntLanding = completed >= 2 ? 2 : 1;
          const hx = Math.cos(car.heading);
          const hy = Math.sin(car.heading);
          const curForward = car.vx * hx + car.vy * hy;
          const curLateral = (-car.vx * hy + car.vy * hx) * AIR_STUNT.landingLateralDamp;
          const addSpeed =
            stuntLanding === 2 ? AIR_STUNT.landingSpeedTier2 : AIR_STUNT.landingSpeedTier1;
          const cap =
            spec.maxSpeed *
            (stuntLanding === 2 ? AIR_STUNT.landingCapTier2 : AIR_STUNT.landingCapTier1);
          const addNitro =
            (stuntLanding === 2 ? AIR_STUNT.landingNitroTier2 : AIR_STUNT.landingNitroTier1) *
            (input.driftNitroFactor ?? 1);
          const nextForward = Math.max(
            curForward,
            Math.min(cap, Math.max(0, curForward) + addSpeed),
          );
          car.vx = nextForward * hx - curLateral * hy;
          car.vy = nextForward * hy + curLateral * hx;
          car.nitro = Math.min(1, car.nitro + addNitro);
        }
      }
      settle(car, ground);
    }
  } else {
    const ballistic = car.z + car.vz * dt - 0.5 * gravity * dt * dt;
    const nextVz = car.vz - gravity * dt;
    const slopeVz = ground.gx * car.vx + ground.gy * car.vy;
    if (
      ballistic > ground.height + LAUNCH_GAP ||
      (!hitWall && (nextVz - slopeVz) * dt > LAUNCH_GAP)
    ) {
      launched = true;
      car.airborne = true;
      car.airTime = dt;
      car.z = Math.max(ballistic, ground.height);
      car.vz = nextVz;
    } else {
      settle(car, ground);
    }
  }

  const smashed: number[] = [];
  world.smashAt(car.x, car.y, car.z - ground.height, spec.radius, smashed);
  if (smashed.length > 0) {
    car.vx *= SMASH_SLOWDOWN;
    car.vy *= SMASH_SLOWDOWN;
  }

  if (!car.airborne && world.isWading(car.x, car.y, car.z)) {
    const drag = Math.exp(-SHALLOW_WATER_DRAG * dt);
    car.vx *= drag;
    car.vy *= drag;
  }
  const splashed = !car.airborne && world.isSubmerged(car.x, car.y, car.z);
  if (hitWall || splashed || car.airborne || input.spinning) {
    driftDir = 0;
    driftCounter = 0;
    driftNeutral = 0;
  }
  car.driftDir = driftDir;
  car.driftCounter = driftCounter;
  car.driftNeutral = driftNeutral;

  let driftBoost: DriftBoostTier = 0;
  if (hitWall || splashed || car.airborne || input.spinning) {
    car.driftCharge = 0;
  } else if (car.drifting && forward >= DRIFT_MIN_SPEED) {
    let chargeFactor = input.driftChargeFactor ?? 1;
    if (driftDir !== 0) {
      const steerInto = input.steer * driftDir;
      const nfsRate =
        steerInto > 0.1
          ? NFS_DRIFT.chargeRateIn
          : steerInto < -0.1
            ? NFS_DRIFT.chargeRateCounter
            : NFS_DRIFT.chargeRateNeutral;
      chargeFactor *= nfsRate;
    }
    car.driftCharge += dt * chargeFactor;
  } else if (car.driftCharge > 0) {
    const tier = driftBoostTier(car.driftCharge);
    car.driftCharge = 0;
    if (tier > 0 && !input.handbrake && input.throttle >= 0 && !input.inStopZone) {
      const hx = Math.cos(car.heading);
      const hy = Math.sin(car.heading);
      const curForward = car.vx * hx + car.vy * hy;
      const curLateral = -car.vx * hy + car.vy * hx;
      if (curForward > 0) {
        const addSpeed = tier === 2 ? DRIFT_BOOST.tier2Speed : DRIFT_BOOST.tier1Speed;
        const cap = spec.maxSpeed * (tier === 2 ? DRIFT_BOOST.tier2Cap : DRIFT_BOOST.tier1Cap);
        const addNitro =
          (tier === 2 ? DRIFT_BOOST.tier2Nitro : DRIFT_BOOST.tier1Nitro) *
          (input.driftNitroFactor ?? 1);
        const nextForward = Math.max(curForward, Math.min(cap, curForward + addSpeed));
        car.vx = nextForward * hx - curLateral * hy;
        car.vy = nextForward * hy + curLateral * hx;
        car.nitro = Math.min(1, car.nitro + addNitro);
        driftBoost = tier;
      }
    }
  }
  return {
    hitWall,
    splashed,
    launched,
    landed,
    airTime,
    smashed,
    driftBoost,
    stuntStarted,
    stuntCompleted,
    stuntLanding,
    stuntSloppy,
    stuntsLanded,
  };
}

function settle(car: CarState, ground: Ground): void {
  car.z = ground.height;
  car.vz = ground.gx * car.vx + ground.gy * car.vy;
  car.airborne = false;
  car.airTime = 0;
  car.stunt = undefined;
  car.stuntProgress = 0;
  car.stuntCount = 0;
}

function applyThrottle(
  forward: number,
  input: DriveInput,
  spec: CarSpec,
  cap: number,
  dt: number,
  brakeHold: number,
): { forward: number; brakeHold: number; clampedZero: boolean } {
  let v = forward;
  let hold = brakeHold;
  let clampedZero = false;
  const zoneBrake = input.inStopZone ? STOP_ZONE.brakeMultiplier : 1;
  const braking =
    spec.braking * zoneBrake * Math.min(BRAKE_MAX_MULTIPLIER, 1 + Math.abs(v) / BRAKE_SPEED_SCALE);
  if (input.throttle > 0) {
    v =
      v < 0
        ? Math.min(spec.acceleration * input.throttle * dt, v + braking * input.throttle * dt)
        : Math.max(v, Math.min(cap, v + spec.acceleration * input.throttle * dt));
  } else if (input.throttle < 0) {
    if (v > 0) {
      const next = v + braking * input.throttle * dt;
      if (input.inStopZone && next <= 0) {
        v = 0;
        hold = STOP_ZONE.antiReverseHoldSeconds;
        clampedZero = true;
      } else {
        v = Math.max(spec.acceleration * 0.6 * input.throttle * dt, next);
      }
    } else if (hold > 0) {
      v = 0;
      clampedZero = true;
    } else {
      v += spec.acceleration * 0.6 * input.throttle * dt;
    }
  } else {
    v *= Math.exp(-0.5 * dt);
  }
  if (input.handbrake) {
    const drag = input.inStopZone ? STOP_ZONE.handbrakeDrag : 0.9;
    v *= Math.exp(-drag * dt);
  }
  return { forward: Math.max(-spec.reverseSpeed, v), brakeHold: hold, clampedZero };
}

function burnsNitro(car: CarState, input: DriveInput): boolean {
  if (!input.nitro || input.throttle < 0 || car.nitro <= 0) return false;
  return car.boosting || car.nitro >= NITRO.igniteMin;
}

export type CarBody = Pick<CarState, "x" | "y" | "heading">;

export interface BodyShape {
  radius: number;
  halfWidth?: number;
}

export type ContactBody = BodyShape & Pick<CarSpec, "mass">;

export interface CarContact {
  nx: number;
  ny: number;
  overlap: number;
  x: number;
  y: number;
}

interface Axis {
  x: number;
  y: number;
  dx: number;
  dy: number;
}

function halfWidthOf(shape: BodyShape): number {
  return shape.halfWidth ?? shape.radius * CAR_WIDTH_SHARE;
}

function carAxis(car: CarBody, shape: BodyShape): Axis {
  const reach = shape.radius - halfWidthOf(shape);
  const hx = Math.cos(car.heading) * reach;
  const hy = Math.sin(car.heading) * reach;
  return { x: car.x - hx, y: car.y - hy, dx: 2 * hx, dy: 2 * hy };
}

function closestOnAxes(a: Axis, b: Axis): { s: number; t: number } {
  const rx = a.x - b.x;
  const ry = a.y - b.y;
  const aa = a.dx * a.dx + a.dy * a.dy;
  const ee = b.dx * b.dx + b.dy * b.dy;
  const f = b.dx * rx + b.dy * ry;
  if (aa <= 1e-12) return { s: 0, t: ee <= 1e-12 ? 0 : clamp(f / ee, 0, 1) };
  const c = a.dx * rx + a.dy * ry;
  if (ee <= 1e-12) return { s: clamp(-c / aa, 0, 1), t: 0 };
  const ab = a.dx * b.dx + a.dy * b.dy;
  const denominator = aa * ee - ab * ab;
  if (denominator <= 1e-12) {
    const from = -c / aa;
    const to = from + ab / aa;
    const low = Math.max(0, Math.min(from, to));
    const high = Math.min(1, Math.max(from, to));
    if (low <= high) {
      const s = (low + high) / 2;
      return { s, t: clamp((ab * s + f) / ee, 0, 1) };
    }
  }
  const s = denominator > 1e-12 ? clamp((ab * f - c * ee) / denominator, 0, 1) : 0;
  const t = (ab * s + f) / ee;
  if (t < 0) return { s: clamp(-c / aa, 0, 1), t: 0 };
  if (t > 1) return { s: clamp((ab - c) / aa, 0, 1), t: 1 };
  return { s, t };
}

function capsuleAxesGap(
  a: CarBody,
  aShape: BodyShape,
  b: CarBody,
  bShape: BodyShape,
): { px: number; py: number; qx: number; qy: number; gap: number } {
  const aAxis = carAxis(a, aShape);
  const bAxis = carAxis(b, bShape);
  const { s, t } = closestOnAxes(aAxis, bAxis);
  const px = aAxis.x + aAxis.dx * s;
  const py = aAxis.y + aAxis.dy * s;
  const qx = bAxis.x + bAxis.dx * t;
  const qy = bAxis.y + bAxis.dy * t;
  return { px, py, qx, qy, gap: Math.hypot(qx - px, qy - py) };
}

export function carContact(
  a: CarBody,
  aShape: BodyShape,
  b: CarBody,
  bShape: BodyShape,
  slack = 0,
): CarContact | null {
  const reach = aShape.radius + bShape.radius + slack;
  if (Math.abs(b.x - a.x) >= reach || Math.abs(b.y - a.y) >= reach) return null;
  const aWidth = halfWidthOf(aShape);
  const bWidth = halfWidthOf(bShape);
  const { px, py, qx, qy, gap } = capsuleAxesGap(a, aShape, b, bShape);
  if (gap >= aWidth + bWidth + slack) return null;
  if (gap < 1e-6) {
    const centres = Math.hypot(b.x - a.x, b.y - a.y);
    const nx = centres > 1e-6 ? (b.x - a.x) / centres : 1;
    const ny = centres > 1e-6 ? (b.y - a.y) / centres : 0;
    return {
      nx,
      ny,
      overlap: aShape.radius + bShape.radius - centres,
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
    };
  }
  const nx = (qx - px) / gap;
  const ny = (qy - py) / gap;
  return {
    nx,
    ny,
    overlap: aWidth + bWidth - gap,
    x: (px + nx * aWidth + qx - nx * bWidth) / 2,
    y: (py + ny * aWidth + qy - ny * bWidth) / 2,
  };
}

export interface SweptCarPose {
  x0: number;
  y0: number;
  z0: number;
  heading0: number;
  x1: number;
  y1: number;
  z1: number;
  heading1: number;
}

export interface SweptCarContact extends CarContact {
  u: number;
  aAt: CarBody & { z: number };
  bAt: CarBody & { z: number };
}

const INV_PHI = (Math.sqrt(5) - 1) / 2;
const SWEPT_MIN_ITERS = 14;
const SWEPT_TOI_ITERS = 10;

function poseAt(seg: SweptCarPose, u: number): CarBody & { z: number } {
  return {
    x: seg.x0 + (seg.x1 - seg.x0) * u,
    y: seg.y0 + (seg.y1 - seg.y0) * u,
    z: seg.z0 + (seg.z1 - seg.z0) * u,
    heading: seg.heading0 + wrapAngle(seg.heading1 - seg.heading0) * u,
  };
}

function zOverlapInterval(
  a: SweptCarPose,
  b: SweptCarPose,
  zClearance: number,
): [number, number] | null {
  const dz0 = b.z0 - a.z0;
  const ddz = b.z1 - a.z1 - dz0;
  if (Math.abs(ddz) <= 1e-9) {
    return Math.abs(dz0) <= zClearance ? [0, 1] : null;
  }
  const t1 = (-zClearance - dz0) / ddz;
  const t2 = (zClearance - dz0) / ddz;
  const lo = Math.max(0, Math.min(t1, t2));
  const hi = Math.min(1, Math.max(t1, t2));
  return lo <= hi ? [lo, hi] : null;
}

function bisectFirstContact(
  a: SweptCarPose,
  aShape: BodyShape,
  b: SweptCarPose,
  bShape: BodyShape,
  slack: number,
  loStart: number,
  hiStart: number,
  hiContact: CarContact,
): SweptCarContact {
  let lo = loStart;
  let hi = hiStart;
  let hit = hiContact;
  for (let i = 0; i < SWEPT_TOI_ITERS; i++) {
    const mid = (lo + hi) / 2;
    const contact = carContact(poseAt(a, mid), aShape, poseAt(b, mid), bShape, slack);
    if (contact) {
      hi = mid;
      hit = contact;
    } else {
      lo = mid;
    }
  }
  return { ...hit, u: hi, aAt: poseAt(a, hi), bAt: poseAt(b, hi) };
}

export function sweptCarContact(
  a: SweptCarPose,
  aShape: BodyShape,
  b: SweptCarPose,
  bShape: BodyShape,
  slack = 0,
  zClearance = VERTICAL_CLEARANCE,
): SweptCarContact | null {
  const zInterval = zOverlapInterval(a, b, zClearance);
  if (!zInterval) return null;
  const [zLo, zHi] = zInterval;
  const aLo = poseAt(a, zLo);
  const aHi = poseAt(a, zHi);
  const bLo = poseAt(b, zLo);
  const bHi = poseAt(b, zHi);
  const reach = aShape.radius + bShape.radius + slack;
  if (
    Math.max(aLo.x, aHi.x) + reach <= Math.min(bLo.x, bHi.x) ||
    Math.max(bLo.x, bHi.x) + reach <= Math.min(aLo.x, aHi.x) ||
    Math.max(aLo.y, aHi.y) + reach <= Math.min(bLo.y, bHi.y) ||
    Math.max(bLo.y, bHi.y) + reach <= Math.min(aLo.y, aHi.y)
  ) {
    return null;
  }
  const rx0 = bLo.x - aLo.x;
  const ry0 = bLo.y - aLo.y;
  const dvx = bHi.x - aHi.x - rx0;
  const dvy = bHi.y - aHi.y - ry0;
  const vv = dvx * dvx + dvy * dvy;
  const s = vv > 1e-12 ? clamp(-(rx0 * dvx + ry0 * dvy) / vv, 0, 1) : 0;
  const minDx = rx0 + dvx * s;
  const minDy = ry0 + dvy * s;
  if (minDx * minDx + minDy * minDy >= reach * reach) return null;

  const cLo = carContact(aLo, aShape, bLo, bShape, slack);
  if (cLo) return { ...cLo, u: zLo, aAt: aLo, bAt: bLo };
  if (zHi - zLo <= 1e-9) return null;

  const cHi = carContact(aHi, aShape, bHi, bShape, slack);
  if (cHi) return bisectFirstContact(a, aShape, b, bShape, slack, zLo, zHi, cHi);

  const gapAt = (u: number) => capsuleAxesGap(poseAt(a, u), aShape, poseAt(b, u), bShape).gap;
  let lo = zLo;
  let hi = zHi;
  let x1 = hi - INV_PHI * (hi - lo);
  let x2 = lo + INV_PHI * (hi - lo);
  let f1 = gapAt(x1);
  let f2 = gapAt(x2);
  for (let i = 0; i < SWEPT_MIN_ITERS; i++) {
    if (f1 < f2) {
      hi = x2;
      x2 = x1;
      f2 = f1;
      x1 = hi - INV_PHI * (hi - lo);
      f1 = gapAt(x1);
    } else {
      lo = x1;
      x1 = x2;
      f1 = f2;
      x2 = lo + INV_PHI * (hi - lo);
      f2 = gapAt(x2);
    }
  }
  const uMin = (lo + hi) / 2;
  const cMin = carContact(poseAt(a, uMin), aShape, poseAt(b, uMin), bShape, slack);
  if (!cMin) return null;
  return bisectFirstContact(a, aShape, b, bShape, slack, zLo, uMin, cMin);
}

type CarMotion = CarBody & Pick<CarState, "vx" | "vy">;

interface CarTouch extends CarContact {
  rewind: number;
}

const TOUCH_STEPS = 8;

function rewound(car: CarMotion, seconds: number): CarBody {
  return { x: car.x - car.vx * seconds, y: car.y - car.vy * seconds, heading: car.heading };
}

export function firstCarContact(
  a: CarMotion,
  aShape: BodyShape,
  b: CarMotion,
  bShape: BodyShape,
  dt = TICK_DT,
): CarTouch | null {
  const now = carContact(a, aShape, b, bShape);
  if (!now) return null;
  const touchAt = (seconds: number) =>
    carContact(rewound(a, seconds), aShape, rewound(b, seconds), bShape);
  if (!(dt > 0) || touchAt(dt)) return { ...now, rewind: 0 };
  let touch: CarTouch = { ...now, rewind: 0 };
  let apart = dt;
  for (let i = 0; i < TOUCH_STEPS; i++) {
    const middle = (apart + touch.rewind) / 2;
    const contact = touchAt(middle);
    if (contact) touch = { ...contact, rewind: middle };
    else apart = middle;
  }
  return touch;
}

export function resolveCarPair(
  a: CarState,
  aSpec: ContactBody,
  b: CarState,
  bSpec: ContactBody,
  dt = TICK_DT,
): boolean {
  if (Math.abs(a.z - b.z) > 1.2) return false;
  const touch = firstCarContact(a, aSpec, b, bSpec, dt);
  if (!touch) return false;
  const { rewind } = touch;
  travel(a, -rewind);
  travel(b, -rewind);
  bounce(a, aSpec.mass, b, bSpec.mass, touch);
  travel(a, rewind);
  travel(b, rewind);
  const rest = rewind > 0 ? carContact(a, aSpec, b, bSpec) : touch;
  if (rest) separateCars(a, aSpec.mass, b, bSpec.mass, rest);
  return true;
}

export function resolveSweptCarPair(
  a: CarState,
  aPose: SweptCarPose,
  aSpec: ContactBody,
  b: CarState,
  bPose: SweptCarPose,
  bSpec: ContactBody,
  dt = TICK_DT,
  zClearance = VERTICAL_CLEARANCE,
): SweptCarContact | null {
  const touch = sweptCarContact(aPose, aSpec, bPose, bSpec, 0, zClearance);
  if (!touch) return null;
  if (touch.u === 0) {
    const endContact = carContact(a, aSpec, b, bSpec);
    if (endContact) {
      bounce(a, aSpec.mass, b, bSpec.mass, endContact);
      separateCars(a, aSpec.mass, b, bSpec.mass, endContact);
      return {
        ...endContact,
        u: 0,
        aAt: { x: a.x, y: a.y, z: a.z, heading: a.heading },
        bAt: { x: b.x, y: b.y, z: b.z, heading: b.heading },
      };
    }
  }
  a.x = touch.aAt.x;
  a.y = touch.aAt.y;
  b.x = touch.bAt.x;
  b.y = touch.bAt.y;
  bounce(a, aSpec.mass, b, bSpec.mass, touch);
  const rem = (1 - touch.u) * dt;
  travel(a, rem);
  travel(b, rem);
  const rest = carContact(a, aSpec, b, bSpec);
  if (rest) separateCars(a, aSpec.mass, b, bSpec.mass, rest);
  return touch;
}

function separateCars(
  a: CarState,
  aMass: number,
  b: CarState,
  bMass: number,
  contact: CarContact,
): void {
  const total = aMass + bMass;
  a.x -= contact.nx * contact.overlap * (bMass / total);
  a.y -= contact.ny * contact.overlap * (bMass / total);
  b.x += contact.nx * contact.overlap * (aMass / total);
  b.y += contact.ny * contact.overlap * (aMass / total);
}

function travel(car: CarState, seconds: number): void {
  car.x += car.vx * seconds;
  car.y += car.vy * seconds;
}

function bounce(
  a: CarState,
  aMass: number,
  b: CarState,
  bMass: number,
  { nx, ny }: CarContact,
): void {
  const relative = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (relative >= 0) return;
  const impulse = (-(1 + WALL_RESTITUTION) * relative) / (1 / aMass + 1 / bMass);
  a.vx -= (impulse / aMass) * nx;
  a.vy -= (impulse / aMass) * ny;
  b.vx += (impulse / bMass) * nx;
  b.vy += (impulse / bMass) * ny;
}

export function flungVelocity(
  before: Pick<CarState, "vx" | "vy">,
  after: Pick<CarState, "vx" | "vy">,
): { vx: number; vy: number } {
  const dvx = after.vx - before.vx;
  const dvy = after.vy - before.vy;
  const factor = TRAFFIC_FLING.base + TRAFFIC_FLING.perKick * Math.hypot(dvx, dvy);
  const vx = before.vx + dvx * factor;
  const vy = before.vy + dvy * factor;
  const speed = Math.hypot(vx, vy);
  const scale = speed > TRAFFIC_FLING.maxSpeed ? TRAFFIC_FLING.maxSpeed / speed : 1;
  return { vx: vx * scale, vy: vy * scale };
}

export function bridgeSpans(
  bridges: readonly Road[],
  heightAt: HeightAt,
  underRoads: readonly Road[] = [],
): BridgeSpan[] {
  const joints = new Map<string, number>();
  const pieces = bridges.flatMap((road) => straightPieces(road, heightAt, joints));
  const pieceOf = new Map(pieces.map((piece) => [piece.road, piece]));
  const split = new Set(
    bridges.filter((road) => pieces.filter((piece) => piece.source === road).length > 1),
  );
  const spans = crossings(pieces.map(({ road }) => road)).flatMap((group) => {
    const span = spanOf(group, heightAt, joints, underRoads);
    if (!span) return [];
    const spanPieces = group.map((road) => pieceOf.get(road)!);
    const roads = [...new Set(spanPieces.map(({ source }) => source))];
    return [{ ...span, pieces: spanPieces, roads }];
  });
  return spans.map((span, i) => {
    const bent = span.roads.filter((road) => split.has(road));
    const quads = spans
      .filter((other, j) => j !== i && bent.some((road) => other.roads.includes(road)))
      .flatMap(deckQuads);
    if (quads.length === 0) return span;
    return { ...span, rails: span.rails.flatMap((rail) => outside(rail, quads)) };
  });
}

function straightPieces(
  road: Road,
  heightAt: HeightAt,
  joints: Map<string, number>,
): BridgePiece[] {
  const { points } = road;
  const breaks = [0];
  for (let k = 2; k < points.length; k++) {
    const from = breaks.at(-1)!;
    const start = points[from]!;
    const [ux, uy] = unit(start, points[k]!);
    const offsets = points
      .slice(from, k + 1)
      .map((p) => (p[1] - start[1]) * ux - (p[0] - start[0]) * uy);
    if (Math.max(...offsets) - Math.min(...offsets) > road.width && k - 1 > from) {
      breaks.push(k - 1);
    }
  }
  breaks.push(points.length - 1);
  if (breaks.length === 2) return [{ road, source: road }];

  const along = [0];
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1]!, points[i]!];
    along.push(along[i - 1]! + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const bankAt = (end: Vec2, inner: Vec2): number => {
    const [ox, oy] = unit(inner, end);
    let top = -Infinity;
    for (let d = 0; d <= BRIDGE.abutment; d += BRIDGE.station / 2) {
      top = Math.max(top, heightAt(end[0] + ox * d, end[1] + oy * d));
    }
    return top;
  };
  const first = bankAt(points[0]!, points[1]!);
  const last = bankAt(points.at(-1)!, points.at(-2)!);
  const half = road.width / 2 + BRIDGE.footway;
  return breaks.slice(1).map((to, n): BridgePiece => {
    const from = breaks[n]!;
    const line = points.slice(from, to + 1);
    const [ux, uy] = unit(line[0]!, line.at(-1)!);
    const joint = (k: number, index: number, sign: number): void => {
      const p: Vec2 = [line[k]![0] + ux * half * sign, line[k]![1] + uy * half * sign];
      joints.set(`${p[0]},${p[1]}`, first + ((last - first) * along[index]!) / along.at(-1)!);
      line[k] = p;
    };
    if (from > 0) joint(0, from, -1);
    if (to < points.length - 1) joint(line.length - 1, to, 1);
    return { road: { ...road, points: line }, source: road };
  });
}

function crossings(bridges: readonly Road[]): Road[][] {
  const parent = bridges.map((_, i) => i);
  const root = (i: number): number => (parent[i] === i ? i : (parent[i] = root(parent[i]!)));
  for (let i = 0; i < bridges.length; i++) {
    for (let j = i + 1; j < bridges.length; j++) {
      if (sameCrossing(bridges[i]!, bridges[j]!)) parent[root(i)] = root(j);
    }
  }
  const groups = new Map<number, Road[]>();
  bridges.forEach((road, i) => {
    const list = groups.get(root(i));
    if (list) list.push(road);
    else groups.set(root(i), [road]);
  });
  return [...groups.values()];
}

function sameCrossing(a: Road, b: Road): boolean {
  if (a.cantilever || b.cantilever) return false;
  const ends = (road: Road): Vec2[] => [road.points[0]!, road.points.at(-1)!];
  if (ends(a).some((p) => ends(b).some((q) => p[0] === q[0] && p[1] === q[1]))) return true;
  const [ua, ub] = [a, b].map((road) => unit(road.points[0]!, road.points.at(-1)!));
  if (Math.abs(ua![0] * ub![0] + ua![1] * ub![1]) < BRIDGE.parallel) return false;
  const reach = (a.width + b.width) / 2 + BRIDGE.pairGap;
  return (
    a.points.some((p) => distanceToLine(p, b.points) < reach) ||
    b.points.some((p) => distanceToLine(p, a.points) < reach)
  );
}

const MIN_UNDERPASS_DECK = 7.4;
const MAX_UNDERPASS_GRADE = 0.085;
const UNDERPASS_ENVELOPE_SLOPE = 0.055;
const UNDERPASS_END_MARGIN = 22;

function crossingRoadUnder(mid: Vec2, axis: Vec2, underRoads: readonly Road[]): boolean {
  const [ux, uy] = axis;
  for (const road of underRoads) {
    const reach = road.width / 2 + 2.5;
    for (let i = 1; i < road.points.length; i++) {
      const a = road.points[i - 1]!;
      const b = road.points[i]!;
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const lenSq = dx * dx + dy * dy;
      if (lenSq < 1e-6) continue;
      const len = Math.sqrt(lenSq);
      if (Math.abs((ux * dx + uy * dy) / len) >= 0.85) continue;
      const t = Math.max(0, Math.min(1, ((mid[0] - a[0]) * dx + (mid[1] - a[1]) * dy) / lenSq));
      const px = a[0] + dx * t;
      const py = a[1] + dy * t;
      if (Math.hypot(mid[0] - px, mid[1] - py) < reach) return true;
    }
  }
  return false;
}

interface BridgeApproach {
  dir: Vec2;
  length: number;
  halfWidth: number;
}

function findBridgeApproach(
  end: Vec2,
  outward: Vec2,
  bankHalf: number,
  underRoads: readonly Road[],
): BridgeApproach | null {
  if (underRoads.length === 0) return null;
  let best: { road: Road; seq: Vec2[]; d0: Vec2; dot: number } | null = null;
  for (const road of underRoads) {
    const pts = road.points;
    if (pts.length < 2) continue;
    for (let idx = 0; idx < pts.length; idx++) {
      const p = pts[idx]!;
      if (Math.hypot(p[0] - end[0], p[1] - end[1]) > 2) continue;
      const branches: Vec2[][] = [];
      if (idx + 1 < pts.length) branches.push(pts.slice(idx));
      if (idx > 0) branches.push(pts.slice(0, idx + 1).reverse());
      for (const seq of branches) {
        const d0 = unit(seq[0]!, seq[1]!);
        const dot = d0[0] * outward[0] + d0[1] * outward[1];
        if (dot <= 0.35) continue;
        if (!best || dot > best.dot) best = { road, seq, d0, dot };
      }
    }
  }
  if (!best) return null;

  const { road, seq } = best;
  let distToJunction = 0;
  let maxOtherHalf = 0;
  let hasJunction = false;
  const dists: number[] = [0];
  for (let i = 1; i < seq.length; i++) {
    const prev = seq[i - 1]!;
    const curr = seq[i]!;
    const accum = dists[i - 1]! + Math.hypot(curr[0] - prev[0], curr[1] - prev[1]);
    dists.push(accum);
    for (const other of underRoads) {
      if (other === road) continue;
      if (other.points.some((op) => Math.hypot(op[0] - curr[0], op[1] - curr[1]) <= 0.5)) {
        hasJunction = true;
        maxOtherHalf = Math.max(maxOtherHalf, other.width / 2);
      }
    }
    if (hasJunction) {
      distToJunction = accum;
      break;
    }
  }

  const rawClear = hasJunction ? distToJunction - (maxOtherHalf + 1.5) : BRIDGE.abutment;
  const minSkew = bankHalf * Math.abs(outward[0] * best.d0[1] - outward[1] * best.d0[0]) + 1.5;
  const clearLen = hasJunction
    ? Math.min(
        BRIDGE.abutment,
        Math.max(Math.min(distToJunction - 1, Math.max(4, minSkew)), rawClear),
      )
    : BRIDGE.abutment;
  if (clearLen <= 0.5) return null;

  // Locate point along seq at clearLen to obtain the net approach direction.
  let tipPt: Vec2 | undefined;
  for (let i = 1; i < dists.length; i++) {
    if (dists[i]! >= clearLen) {
      const a = seq[i - 1]!;
      const b = seq[i]!;
      const span = dists[i]! - dists[i - 1]! || 1;
      const t = (clearLen - dists[i - 1]!) / span;
      tipPt = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      break;
    }
  }
  if (!tipPt) {
    const tailDir = unit(seq.at(-2)!, seq.at(-1)!);
    const rem = clearLen - (dists.at(-1) ?? 0);
    tipPt = [seq.at(-1)![0] + tailDir[0] * rem, seq.at(-1)![1] + tailDir[1] * rem];
  }
  const approachDir = unit(seq[0]!, tipPt);
  return {
    dir: approachDir,
    length: clearLen,
    halfWidth: road.width / 2 + BRIDGE.footway,
  };
}

function abutmentClearance(
  bank: Pick<BridgeStation, "left" | "right">,
  dir: Vec2,
  maxLen: number,
  underRoads: readonly Road[],
): number {
  if (underRoads.length === 0) return maxLen;
  const mid: Vec2 = [(bank.left[0] + bank.right[0]) / 2, (bank.left[1] + bank.right[1]) / 2];
  const probes: Vec2[] = [bank.left, mid, bank.right];
  for (let d = 1; d <= maxLen; d += 0.5) {
    for (const p of probes) {
      const px = p[0] + dir[0] * d;
      const py = p[1] + dir[1] * d;
      for (const road of underRoads) {
        const reach = road.width / 2 + 0.6;
        for (let i = 1; i < road.points.length; i++) {
          const a = road.points[i - 1]!;
          const b = road.points[i]!;
          const dx = b[0] - a[0];
          const dy = b[1] - a[1];
          const segLen = Math.hypot(dx, dy);
          if (segLen < 1e-6) continue;
          const dot = (dx / segLen) * dir[0] + (dy / segLen) * dir[1];
          if (Math.abs(dot) >= 0.85) continue;
          if (
            distanceToSegment(px, py, { ax: a[0], ay: a[1], bx: b[0], by: b[1] }).distance < reach
          ) {
            return Math.max(2, d - 0.5);
          }
        }
      }
    }
  }
  return maxLen;
}

function spanOf(
  group: readonly Road[],
  heightAt: HeightAt,
  joints: ReadonlyMap<string, number>,
  underRoads: readonly Road[],
): Omit<BridgeSpan, "roads" | "pieces"> | null {
  const [ux, uy] = axisOf(group);
  if (ux === 0 && uy === 0) return null;
  const from = group[0]!.points[0]!;
  const along = (p: Vec2): number => (p[0] - from[0]) * ux + (p[1] - from[1]) * uy;
  const across = (p: Vec2): number => (p[1] - from[1]) * ux - (p[0] - from[0]) * uy;
  const point = (s: number, offset: number): Vec2 => [
    from[0] + ux * s - uy * offset,
    from[1] + uy * s + ux * offset,
  ];
  const all = group.flatMap((road) => road.points);
  const start = Math.min(...all.map(along));
  const length = Math.max(...all.map(along)) - start;
  const sideOf = (p: Vec2): number => Math.sign(along(p) - start - length / 2);
  const cantileverRoad = group.find((road) => road.cantilever);
  const cantileverSide: -1 | 1 | 0 = cantileverRoad
    ? (sideOf(
        cantileverRoad.cantilever === "start"
          ? cantileverRoad.points[0]!
          : cantileverRoad.points.at(-1)!,
      ) as -1 | 1 | 0)
    : 0;
  const count = Math.max(1, Math.ceil(length / BRIDGE.station));
  const extentAt = (s: number): [number, number] => {
    let lo = Infinity;
    let hi = -Infinity;
    for (const road of group) {
      const half = road.width / 2 + BRIDGE.footway;
      const offset = offsetAlong(road.points, s, along, across);
      lo = Math.min(lo, offset - half);
      hi = Math.max(hi, offset + half);
    }
    return [lo, hi];
  };
  const extents: [number, number][] = [];
  for (let k = 0; k <= count; k++) extents.push(extentAt(start + (length * k) / count));

  const groupEnds = outerEnds(group);
  const outer = groupEnds.filter(({ end }) => !joints.has(`${end[0]},${end[1]}`));
  const endHalfAt = (s: number): number => {
    const [lo, hi] = extentAt(s);
    return (hi - lo) / 2;
  };
  const approaches = new Map<number, BridgeApproach>();
  for (const side of [-1, 1] as const) {
    const hit = outer.find(({ end }) => Math.sign(along(end) - start - length / 2) === side);
    if (!hit) continue;
    const approach = findBridgeApproach(
      hit.end,
      hit.outward,
      endHalfAt(along(hit.end)),
      underRoads,
    );
    if (approach) approaches.set(side, approach);
  }

  const bankOf = (side: number): number => {
    let top = -Infinity;
    for (const { end } of groupEnds) {
      const joint = joints.get(`${end[0]},${end[1]}`);
      if (joint === undefined || Math.sign(along(end) - start - length / 2) !== side) continue;
      top = Math.max(top, joint);
    }
    const approach = approaches.get(side);
    for (const { end, outward } of outer) {
      if (Math.sign(along(end) - start - length / 2) !== side) continue;
      const dir = approach ? approach.dir : outward;
      const reach = approach ? approach.length : BRIDGE.abutment;
      for (let d = 0; d <= reach; d += BRIDGE.station / 2) {
        top = Math.max(top, heightAt(end[0] + dir[0] * d, end[1] + dir[1] * d));
      }
    }
    return top;
  };
  let bankA: number;
  let bankB: number;
  if (cantileverSide !== 0) {
    const anchored = bankOf(-cantileverSide);
    if (!Number.isFinite(anchored)) return null;
    const tipHeight = cantileverRoad?.cantileverHeight ?? anchored + Math.min(2, length * 0.04);
    bankA = cantileverSide === -1 ? tipHeight : anchored;
    bankB = cantileverSide === 1 ? tipHeight : anchored;
  } else {
    bankA = bankOf(-1);
    bankB = bankOf(1);
    if (!Number.isFinite(bankA) || !Number.isFinite(bankB)) return null;
  }
  const rise = cantileverSide !== 0 ? 0 : Math.min(BRIDGE.maxRise, length * BRIDGE.riseRatio);
  const heightAlong = (s: number): number => {
    const t = Math.min(1, Math.max(0, (s - start) / length));
    return bankA + (bankB - bankA) * t + rise * 4 * t * (1 - t);
  };

  const baseHeights = extents.map((_, k) => heightAlong(start + (length * k) / count));
  if (underRoads.length > 0 && length > UNDERPASS_END_MARGIN * 2 && count >= 2) {
    const need = new Float64Array(count + 1);
    let anyNeed = false;
    for (let k = 1; k < count; k++) {
      const s = start + (length * k) / count;
      const dA = s - start;
      const dB = start + length - s;
      if (dA < UNDERPASS_END_MARGIN || dB < UNDERPASS_END_MARGIN) continue;
      const [lo, hi] = extents[k]!;
      const left = point(s, hi);
      const right = point(s, lo);
      const mid: Vec2 = [(left[0] + right[0]) / 2, (left[1] + right[1]) / 2];
      if (!crossingRoadUnder(mid, [ux, uy], underRoads)) continue;
      const ground = Math.max(heightAt(...left), heightAt(...mid), heightAt(...right));
      const rawNeed = Math.max(0, ground + MIN_UNDERPASS_DECK - baseHeights[k]!);
      if (rawNeed <= 0) continue;
      need[k] = Math.min(rawNeed, Math.min(dA, dB) * MAX_UNDERPASS_GRADE);
      if (need[k]! > 0) anyNeed = true;
    }
    if (anyNeed) {
      const ds = length / count;
      let lift = Float64Array.from(need);
      for (let k = 1; k < count; k++) {
        lift[k] = Math.max(lift[k]!, lift[k - 1]! - ds * UNDERPASS_ENVELOPE_SLOPE);
      }
      for (let k = count - 1; k >= 1; k--) {
        lift[k] = Math.max(lift[k]!, lift[k + 1]! - ds * UNDERPASS_ENVELOPE_SLOPE);
      }
      for (let k = 1; k < count; k++) {
        const s = start + (length * k) / count;
        lift[k] = Math.min(lift[k]!, Math.min(s - start, start + length - s) * MAX_UNDERPASS_GRADE);
      }
      lift[0] = 0;
      lift[count] = 0;
      for (let pass = 0; pass < 4; pass++) {
        const next = Float64Array.from(lift);
        for (let k = 1; k < count; k++) {
          next[k] = Math.max(need[k]!, 0.25 * lift[k - 1]! + 0.5 * lift[k]! + 0.25 * lift[k + 1]!);
        }
        next[0] = 0;
        next[count] = 0;
        lift = next;
      }
      for (let k = 1; k < count; k++) baseHeights[k] = baseHeights[k]! + lift[k]!;
    }
  }

  const stations = extents.map(([lo, hi], k): BridgeStation => {
    const s = start + (length * k) / count;
    return { left: point(s, hi), right: point(s, lo), height: baseHeights[k]! };
  });
  const ends = [
    { side: -1, bank: stations[0]! },
    { side: 1, bank: stations.at(-1)! },
  ];
  const isPedestrian = group.every((road) => road.kind === "pedestrian");
  const abutments = ends
    .filter(({ side }) => side !== cantileverSide && outer.some(({ end }) => sideOf(end) === side))
    .map(({ side, bank: { left, right, height } }): [BridgeStation, BridgeStation] => {
      const [ox, oy] = unit(right, left);
      const approach = approaches.get(side);
      if (approach) {
        const bankMid: Vec2 = [(left[0] + right[0]) / 2, (left[1] + right[1]) / 2];
        const tipMid: Vec2 = [
          bankMid[0] + approach.dir[0] * approach.length,
          bankMid[1] + approach.dir[1] * approach.length,
        ];
        let px = -approach.dir[1];
        let py = approach.dir[0];
        if (px * ox + py * oy < 0) {
          px = -px;
          py = -py;
        }
        const tipLeft: Vec2 = [
          tipMid[0] + px * approach.halfWidth,
          tipMid[1] + py * approach.halfWidth,
        ];
        const tipRight: Vec2 = [
          tipMid[0] - px * approach.halfWidth,
          tipMid[1] - py * approach.halfWidth,
        ];
        return [
          { left, right, height },
          { left: tipLeft, right: tipRight, height: lowestAcross(tipLeft, tipRight, heightAt) },
        ];
      }
      let abutLen = abutmentClearance(
        { left, right },
        [ux * side, uy * side],
        BRIDGE.abutment,
        underRoads,
      );
      if (cantileverSide !== 0) abutLen = Math.min(abutLen, 5);
      const flare = isPedestrian ? 0 : BRIDGE.flare;
      const reach = (p: Vec2, splay: number): Vec2 => [
        p[0] + ux * side * abutLen + ox * splay,
        p[1] + uy * side * abutLen + oy * splay,
      ];
      const tipLeft = reach(left, flare);
      const tipRight = reach(right, -flare);
      return [
        { left, right, height },
        { left: tipLeft, right: tipRight, height: lowestAcross(tipLeft, tipRight, heightAt) },
      ];
    });
  const lines: BridgeStation[][] = [stations, ...abutments];
  const endEdges = ends
    .filter(({ side }) => side !== cantileverSide && !outer.some(({ end }) => sideOf(end) === side))
    .map(({ bank }) => ({ points: [bank.left, bank.right], heights: [bank.height, bank.height] }));
  const open = group.every((road) => road.parapets === false);
  const rails = open
    ? []
    : [
        ...lines.flatMap((line) =>
          (["left", "right"] as const).map((key) => ({
            points: line.map((station) => station[key]),
            heights: line.map((station) => station.height),
          })),
        ),
        ...endEdges,
      ].flatMap((rail) => guarded(rail, heightAt));
  return {
    axis: [ux, uy],
    stations,
    abutments,
    rails,
    ...(cantileverSide !== 0 ? { cantilever: cantileverSide } : {}),
  };
}

function offsetAlong(
  points: readonly Vec2[],
  s: number,
  along: (p: Vec2) => number,
  across: (p: Vec2) => number,
): number {
  for (let i = 1; i < points.length; i++) {
    const [sa, sb] = [along(points[i - 1]!), along(points[i]!)];
    if (sa === sb || (s - sa) * (s - sb) > 0) continue;
    return (
      across(points[i - 1]!) +
      ((across(points[i]!) - across(points[i - 1]!)) * (s - sa)) / (sb - sa)
    );
  }
  const nearest = points.reduce((best, p) =>
    Math.abs(along(p) - s) < Math.abs(along(best) - s) ? p : best,
  );
  return across(nearest);
}

function axisOf(group: readonly Road[]): Vec2 {
  const [rx, ry] = unit(group[0]!.points[0]!, group[0]!.points.at(-1)!);
  let sx = 0;
  let sy = 0;
  for (const road of group) {
    for (let i = 1; i < road.points.length; i++) {
      const dx = road.points[i]![0] - road.points[i - 1]![0];
      const dy = road.points[i]![1] - road.points[i - 1]![1];
      const sign = dx * rx + dy * ry < 0 ? -1 : 1;
      sx += dx * sign;
      sy += dy * sign;
    }
  }
  const length = Math.hypot(sx, sy);
  return length > 0 ? [sx / length, sy / length] : [0, 0];
}

function outerEnds(group: readonly Road[]): { end: Vec2; outward: Vec2 }[] {
  const key = (p: Vec2): string => `${p[0]},${p[1]}`;
  const uses = new Map<string, number>();
  for (const road of group) {
    for (const p of [road.points[0]!, road.points.at(-1)!])
      uses.set(key(p), (uses.get(key(p)) ?? 0) + 1);
  }
  return group.flatMap((road) => {
    const pairs: [Vec2, Vec2][] = [
      [road.points[0]!, road.points[1]!],
      [road.points.at(-1)!, road.points.at(-2)!],
    ];
    return pairs
      .filter(([end, inner]) => inner && uses.get(key(end)) === 1)
      .map(([end, inner]) => ({
        end,
        outward: unit(inner, end),
      }));
  });
}

function guarded(rail: BridgeRail, heightAt: HeightAt): BridgeRail[] {
  const high = rail.points.map((p, i) => rail.heights[i]! - heightAt(...p) > BRIDGE.railDrop);
  const runs: BridgeRail[] = [];
  let current: BridgeRail | null = null;
  for (let i = 0; i < rail.points.length; i++) {
    const keep = high[i] || high[i - 1] || high[i + 1];
    if (!keep) {
      current = null;
      continue;
    }
    if (!current) runs.push((current = { points: [], heights: [] }));
    current.points.push(rail.points[i]!);
    current.heights.push(rail.heights[i]!);
  }
  return runs.filter((run) => run.points.length > 1);
}

function deckQuads(span: BridgeSpan): Vec2[][] {
  const lines = [span.stations, ...span.abutments];
  return lines.flatMap((line) =>
    line.slice(1).map((b, k) => [line[k]!.left, line[k]!.right, b.right, b.left]),
  );
}

const CLIP_MARGIN = 1e-3;

function insideInterval(a: Vec2, b: Vec2, quad: readonly Vec2[]): [number, number] | null {
  let area = 0;
  quad.forEach((p, i) => {
    const q = quad[(i + 1) % quad.length]!;
    area += p[0] * q[1] - q[0] * p[1];
  });
  if (Math.abs(area) < CLIP_MARGIN) return null;
  const turn = Math.sign(area);
  let enter = 0;
  let leave = 1;
  for (let i = 0; i < quad.length; i++) {
    const p = quad[i]!;
    const q = quad[(i + 1) % quad.length]!;
    const length = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (length === 0) continue;
    const nx = (-(q[1] - p[1]) * turn) / length;
    const ny = ((q[0] - p[0]) * turn) / length;
    const depth = nx * (a[0] - p[0]) + ny * (a[1] - p[1]) - CLIP_MARGIN;
    const rate = nx * (b[0] - a[0]) + ny * (b[1] - a[1]);
    if (rate === 0) {
      if (depth <= 0) return null;
    } else if (rate > 0) enter = Math.max(enter, -depth / rate);
    else leave = Math.min(leave, -depth / rate);
  }
  return enter < leave ? [enter, leave] : null;
}

function outside(rail: BridgeRail, quads: readonly Vec2[][]): BridgeRail[] {
  const runs: BridgeRail[] = [];
  let current: BridgeRail | null = null;
  for (let k = 0; k + 1 < rail.points.length; k++) {
    const a = rail.points[k]!;
    const b = rail.points[k + 1]!;
    const cuts = quads
      .map((quad) => insideInterval(a, b, quad))
      .filter((cut): cut is [number, number] => cut !== null)
      .sort((x, y) => x[0] - y[0]);
    const kept: [number, number][] = [];
    let cursor = 0;
    for (const [enter, leave] of cuts) {
      if (enter > cursor) kept.push([cursor, enter]);
      cursor = Math.max(cursor, leave);
    }
    if (cursor < 1) kept.push([cursor, 1]);
    if (kept[0]?.[0] !== 0) current = null;
    for (const [from, to] of kept) {
      if (!current) runs.push((current = { points: [], heights: [] }));
      for (const t of current.points.length > 0 ? [to] : [from, to]) {
        current.points.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
        current.heights.push(rail.heights[k]! + (rail.heights[k + 1]! - rail.heights[k]!) * t);
      }
      if (to < 1) current = null;
    }
  }
  return runs.filter((run) => run.points.length > 1);
}

function railsOf(span: BridgeSpan): Deck[] {
  return span.rails.flatMap((rail) =>
    rail.points.slice(1).map((b, k): Deck => {
      const a = rail.points[k]!;
      return {
        ax: a[0],
        ay: a[1],
        bx: b[0],
        by: b[1],
        halfWidth: 0,
        ha: rail.heights[k]!,
        hb: rail.heights[k + 1]!,
      };
    }),
  );
}

function lowestAcross(a: Vec2, b: Vec2, heightAt: HeightAt): number {
  const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (BRIDGE.station / 2)));
  return Math.min(
    ...Array.from({ length: steps + 1 }, (_, k) =>
      heightAt(a[0] + ((b[0] - a[0]) * k) / steps, a[1] + ((b[1] - a[1]) * k) / steps),
    ),
  );
}

function unit(a: Vec2, b: Vec2): Vec2 {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
}

function distanceToLine(p: Vec2, line: readonly Vec2[]): number {
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1]!;
    const [bx, by] = line[i]!;
    best = Math.min(best, distanceToSegment(p[0], p[1], { ax, ay, bx, by }).distance);
  }
  return best;
}

function bounceOffWall(car: CarState, nx: number, ny: number, pinball: boolean): void {
  const vn = car.vx * nx + car.vy * ny;
  if (vn >= 0) return;
  const restitution = pinball ? PINBALL_EFFECT.wallRestitution : WALL_RESTITUTION;
  const friction = pinball ? 0 : WALL_FRICTION;
  const vt = car.vy * nx - car.vx * ny;
  const scraped = Math.sign(vt) * Math.max(0, Math.abs(vt) + friction * vn);
  car.vx = -restitution * vn * nx - scraped * ny;
  car.vy = -restitution * vn * ny + scraped * nx;
}

function pushOff(car: CarState, wall: Segment, radius: number, pinball = false): boolean {
  const { distance, cx, cy } = distanceToSegment(car.x, car.y, wall);
  const gap = distance - wall.halfWidth;
  if (gap >= radius) return false;
  let nx: number;
  let ny: number;
  if (distance > 1e-6) {
    nx = (car.x - cx) / distance;
    ny = (car.y - cy) / distance;
  } else {
    const len = Math.hypot(wall.bx - wall.ax, wall.by - wall.ay) || 1;
    nx = -(wall.by - wall.ay) / len;
    ny = (wall.bx - wall.ax) / len;
  }
  car.x += nx * (radius - gap);
  car.y += ny * (radius - gap);
  bounceOffWall(car, nx, ny, pinball);
  return true;
}

function clampToBounds(
  car: CarState,
  bounds: CityData["bounds"],
  radius: number,
  pinball = false,
): void {
  const restitution = pinball ? PINBALL_EFFECT.wallRestitution : WALL_RESTITUTION;
  const clampAxis = (value: number, min: number, max: number, velocity: "vx" | "vy"): number => {
    if (value < min + radius) {
      car[velocity] = Math.abs(car[velocity]) * restitution;
      return min + radius;
    }
    if (value > max - radius) {
      car[velocity] = -Math.abs(car[velocity]) * restitution;
      return max - radius;
    }
    return value;
  };
  car.x = clampAxis(car.x, bounds.minX, bounds.maxX, "vx");
  car.y = clampAxis(car.y, bounds.minY, bounds.maxY, "vy");
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

function forEachEdge(polygon: Vec2[], visit: (a: Vec2, b: Vec2) => void): void {
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i]!;
    const b = polygon[(i + 1) % polygon.length]!;
    if (a[0] !== b[0] || a[1] !== b[1]) visit(a, b);
  }
}

function polygonArea(polygon: Vec2[]): number {
  let twice = 0;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    twice += polygon[j]![0] * polygon[i]![1] - polygon[i]![0] * polygon[j]![1];
  }
  return twice / 2;
}

export function pointInPolygon(x: number, y: number, polygon: Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i]!;
    const [xj, yj] = polygon[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function bridgeClearance(
  footprint: readonly Vec2[],
  drivableDecks: SpatialGrid<Deck>,
): number | undefined {
  if (footprint.length < 3) return undefined;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let cx = 0;
  let cy = 0;
  for (const [x, y] of footprint) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    cx += x;
    cy += y;
  }
  cx /= footprint.length;
  cy /= footprint.length;
  const radius = Math.hypot(maxX - minX, maxY - minY) / 2 + 16;
  const candidates = drivableDecks.near((minX + maxX) / 2, (minY + maxY) / 2, radius);
  if (candidates.size === 0) return undefined;

  let minDeckH = Infinity;
  const checkPoint = (px: number, py: number, deck: Deck): boolean => {
    const hit = distanceToSegment(px, py, deck);
    if (hit.distance <= deck.halfWidth) {
      minDeckH = Math.min(minDeckH, deck.ha + (deck.hb - deck.ha) * hit.t);
      return true;
    }
    return false;
  };

  for (const deck of candidates) {
    let hits = checkPoint(cx, cy, deck);
    for (let i = 0; i < footprint.length; i++) {
      const a = footprint[i]!;
      const b = footprint[(i + 1) % footprint.length]!;
      if (checkPoint(a[0], a[1], deck)) hits = true;
      if (checkPoint((a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5, deck)) hits = true;
    }
    if (
      pointInPolygon(deck.ax, deck.ay, footprint as Vec2[]) ||
      pointInPolygon(deck.bx, deck.by, footprint as Vec2[]) ||
      pointInPolygon((deck.ax + deck.bx) * 0.5, (deck.ay + deck.by) * 0.5, footprint as Vec2[])
    ) {
      minDeckH = Math.min(minDeckH, deck.ha, deck.hb);
      hits = true;
    }
    if (!hits) {
      for (let i = 0; i < footprint.length; i++) {
        const a = footprint[i]!;
        const b = footprint[(i + 1) % footprint.length]!;
        if (properlyCrosses(a[0], a[1], b[0], b[1], deck)) {
          minDeckH = Math.min(minDeckH, deck.ha, deck.hb);
          break;
        }
      }
    }
  }
  return Number.isFinite(minDeckH) ? minDeckH : undefined;
}

function makeFootprint(polygon: Vec2[]): Footprint {
  const edges: Segment[] = [];
  forEachEdge(polygon, (a, b) => {
    edges.push({ ax: a[0], ay: a[1], bx: b[0], by: b[1], halfWidth: 0 });
  });
  const xs = polygon.map((p) => p[0]);
  const ys = polygon.map((p) => p[1]);
  return {
    polygon,
    edges,
    exits: edges,
    outward: Math.sign(polygonArea(polygon)),
    minX: Math.min(...xs),
    minY: Math.min(...ys),
    maxX: Math.max(...xs),
    maxY: Math.max(...ys),
  };
}

function properlyCrosses(ax: number, ay: number, bx: number, by: number, edge: Segment): boolean {
  const ex = bx - ax;
  const ey = by - ay;
  const fx = edge.bx - edge.ax;
  const fy = edge.by - edge.ay;
  const o1 = ex * (edge.ay - ay) - ey * (edge.ax - ax);
  const o2 = ex * (edge.by - ay) - ey * (edge.bx - ax);
  const o3 = fx * (ay - edge.ay) - fy * (ax - edge.ax);
  const o4 = fx * (by - edge.ay) - fy * (bx - edge.ax);
  return o1 * o2 < 0 && o3 * o4 < 0;
}

function isShared(grid: SpatialGrid<Footprint>, own: Footprint, edge: Segment): boolean {
  return SHARE_SAMPLES.some((t) => {
    const x = edge.ax + (edge.bx - edge.ax) * t;
    const y = edge.ay + (edge.by - edge.ay) * t;
    let shared = false;
    grid.forEachNear(x, y, SHARE_TOLERANCE, (other) => {
      if (other === own || shared) return;
      if (x < other.minX - SHARE_TOLERANCE || x > other.maxX + SHARE_TOLERANCE) return;
      if (y < other.minY - SHARE_TOLERANCE || y > other.maxY + SHARE_TOLERANCE) return;
      shared =
        pointInPolygon(x, y, other.polygon) ||
        other.edges.some((e) => distanceToSegment(x, y, e).distance <= SHARE_TOLERANCE);
    });
    return shared;
  });
}

function distanceToSegment(
  x: number,
  y: number,
  s: Pick<Segment, "ax" | "ay" | "bx" | "by">,
): { distance: number; cx: number; cy: number; t: number } {
  const dx = s.bx - s.ax;
  const dy = s.by - s.ay;
  const lengthSq = dx * dx + dy * dy;
  const t =
    lengthSq === 0 ? 0 : Math.max(0, Math.min(1, ((x - s.ax) * dx + (y - s.ay) * dy) / lengthSq));
  const cx = s.ax + t * dx;
  const cy = s.ay + t * dy;
  return { distance: Math.hypot(x - cx, y - cy), cx, cy, t };
}
