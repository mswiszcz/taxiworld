import type { AdSlot, CityData, Prop, Road, SmashableKind, Vec2 } from "./city.ts";
import { blockadeCorners } from "./perimeter.ts";
import type { CarSpec } from "./roster.ts";
import { TerrainSampler, type SurfacePoint } from "./terrain.ts";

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
  dashCooldown: number;
  hopCooldown: number;
  nitro: number;
}

export interface DriveInput {
  throttle: number;
  steer: number;
  handbrake: boolean;
  hop: boolean;
  dash: boolean;
}

export interface StepResult {
  hitWall: boolean;
  splashed: boolean;
  launched: boolean;
  landed: boolean;
  airTime: number;
  smashed: number[];
}

export interface Ground extends SurfacePoint {
  onDeck: boolean;
}

export type WorldSource = Pick<CityData, "bounds" | "buildings" | "areas" | "roads"> &
  Partial<Pick<CityData, "terrain" | "props" | "perimeter" | "adSlots">>;

interface Segment {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  halfWidth: number;
}

interface Deck extends Segment {
  ha: number;
  hb: number;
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
}

interface Smashable {
  index: number;
  x: number;
  y: number;
  radius: number;
}

const CELL_SIZE = 32;
const GRAVITY = 22;
const HOP_VELOCITY = 8;
const DASH_COOLDOWN = 0.5;
export const NITRO = { dashCost: 1 / 3, regenPerSecond: 0.05, tipRefill: 0.15 } as const;
export const HOP_COOLDOWN = 1;
const WALL_RESTITUTION = 0.3;
const WALL_FRICTION = 0.85;
const DRIFT_LATERAL_SPEED = 4;
const DRIFT_MIN_SPEED = 8;
const DRIFT_SPEED_RETENTION = 0.5;
const SLOPE_GRAVITY = 0.7;
const SLOPE_SPEED_LOSS = 1.5;
const MIN_SPEED_CAP = 0.5;
const MAX_OVERSPEED = 1.25;
const OVERSPEED_DECAY = 1.2;
const LAUNCH_GAP = 0.08;
export const DECK_STEP = 1;
const ABUTMENT_LENGTH = 16;
const SMASH_SLOWDOWN = 0.85;
const SMASH_CLEARANCE = 1.5;
const MAX_CAR_RADIUS = 2.5;

export const SMASHABLE_RADIUS: Record<SmashableKind, number> = {
  stall: 1.6,
  bin: 0.5,
  bollard: 0.3,
};

export const IDLE_INPUT: DriveInput = {
  throttle: 0,
  steer: 0,
  handbrake: false,
  hop: false,
  dash: false,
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
    dashCooldown: 0,
    hopCooldown: 0,
    nitro: 1,
  };
}

export function speedOf(car: CarState): number {
  return Math.hypot(car.vx, car.vy);
}

class SpatialGrid<T> {
  private cells = new Map<string, T[]>();

  add(item: T, minX: number, minY: number, maxX: number, maxY: number): void {
    for (let cx = Math.floor(minX / CELL_SIZE); cx <= Math.floor(maxX / CELL_SIZE); cx++) {
      for (let cy = Math.floor(minY / CELL_SIZE); cy <= Math.floor(maxY / CELL_SIZE); cy++) {
        const key = `${cx},${cy}`;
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
    return this.cells.get(`${Math.floor(x / CELL_SIZE)},${Math.floor(y / CELL_SIZE)}`) ?? [];
  }

  near(x: number, y: number, radius: number): Set<T> {
    const found = new Set<T>();
    const minCx = Math.floor((x - radius) / CELL_SIZE);
    const maxCx = Math.floor((x + radius) / CELL_SIZE);
    const minCy = Math.floor((y - radius) / CELL_SIZE);
    const maxCy = Math.floor((y + radius) / CELL_SIZE);
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cy = minCy; cy <= maxCy; cy++) {
        for (const item of this.cells.get(`${cx},${cy}`) ?? []) found.add(item);
      }
    }
    return found;
  }
}

interface WaterBody {
  polygon: Vec2[];
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export class CollisionWorld {
  readonly bounds: CityData["bounds"];
  readonly terrain: TerrainSampler;
  private walls = new SpatialGrid<Segment>();
  private decks = new SpatialGrid<Deck>();
  private ramps = new SpatialGrid<Ramp>();
  private smashables = new SpatialGrid<Smashable>();
  private water: WaterBody[] = [];
  private broken = new Set<number>();
  private scratch: Ground = { height: 0, gx: 0, gy: 0, onDeck: false };

  constructor(city: WorldSource) {
    this.bounds = city.bounds;
    this.terrain = city.terrain ? TerrainSampler.fromCity(city.terrain) : TerrainSampler.flat();
    for (const building of city.buildings) forEachEdge(building.footprint, this.addWall);
    for (const line of city.perimeter ?? []) {
      for (let i = 1; i < line.length; i++) this.addWall(line[i - 1]!, line[i]!);
    }
    for (const deck of buildDecks(
      city.roads.filter((r) => r.bridge),
      this.terrain,
    )) {
      this.decks.addSegment(deck);
    }
    for (const area of city.areas.filter((a) => a.kind === "water")) {
      const xs = area.polygon.map((p) => p[0]);
      const ys = area.polygon.map((p) => p[1]);
      this.water.push({
        polygon: area.polygon,
        minX: Math.min(...xs),
        minY: Math.min(...ys),
        maxX: Math.max(...xs),
        maxY: Math.max(...ys),
      });
    }
    (city.props ?? []).forEach((prop, index) => this.addProp(prop, index));
    for (const slot of city.adSlots ?? []) this.addAdSlot(slot);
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

  terrainHeight(x: number, y: number): number {
    return this.terrain.heightAt(x, y);
  }

  groundHeight(x: number, y: number, fromZ = Infinity): number {
    return this.groundAt(x, y, fromZ, this.scratch).height;
  }

  groundAt(
    x: number,
    y: number,
    fromZ = Infinity,
    out: Ground = { height: 0, gx: 0, gy: 0, onDeck: false },
  ): Ground {
    this.terrain.sample(x, y, out);
    out.onDeck = false;
    for (const ramp of this.ramps.at(x, y)) {
      const dx = x - ramp.cx;
      const dy = y - ramp.cy;
      const u = dx * ramp.cos + dy * ramp.sin;
      const v = -dx * ramp.sin + dy * ramp.cos;
      if (Math.abs(u) > ramp.halfLength || Math.abs(v) > ramp.halfWidth) continue;
      out.height += (u + ramp.halfLength) * ramp.slope;
      out.gx += ramp.cos * ramp.slope;
      out.gy += ramp.sin * ramp.slope;
      break;
    }
    for (const deck of this.decks.at(x, y)) {
      const { distance, t } = distanceToSegment(x, y, deck);
      if (distance > deck.halfWidth) continue;
      const height = deck.ha + (deck.hb - deck.ha) * t;
      if (height > fromZ + DECK_STEP || height < out.height) continue;
      const dx = deck.bx - deck.ax;
      const dy = deck.by - deck.ay;
      const grade = (deck.hb - deck.ha) / (dx * dx + dy * dy || 1);
      out.height = height;
      out.gx = dx * grade;
      out.gy = dy * grade;
      out.onDeck = true;
    }
    return out;
  }

  isInWater(x: number, y: number): boolean {
    if (!this.inWaterArea(x, y)) return false;
    for (const deck of this.decks.at(x, y)) {
      if (distanceToSegment(x, y, deck).distance <= deck.halfWidth) return false;
    }
    return true;
  }

  isSubmerged(x: number, y: number, z: number): boolean {
    return this.inWaterArea(x, y) && !this.groundAt(x, y, z, this.scratch).onDeck;
  }

  isBlocked(x: number, y: number, radius: number): boolean {
    for (const wall of this.walls.near(x, y, radius)) {
      if (distanceToSegment(x, y, wall).distance - wall.halfWidth < radius) return true;
    }
    return false;
  }

  resolveWalls(car: CarState, radius: number): boolean {
    let hit = false;
    for (const wall of this.walls.near(car.x, car.y, radius)) {
      const { distance, cx, cy } = distanceToSegment(car.x, car.y, wall);
      const gap = distance - wall.halfWidth;
      if (gap >= radius) continue;
      hit = true;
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
      const vn = car.vx * nx + car.vy * ny;
      if (vn < 0) {
        car.vx -= (1 + WALL_RESTITUTION) * vn * nx;
        car.vy -= (1 + WALL_RESTITUTION) * vn * ny;
        car.vx *= WALL_FRICTION;
        car.vy *= WALL_FRICTION;
      }
    }
    return hit;
  }

  smashAt(x: number, y: number, radius: number, out: number[]): number[] {
    for (const prop of this.smashables.at(x, y)) {
      if (this.broken.has(prop.index)) continue;
      if (Math.hypot(x - prop.x, y - prop.y) >= radius + prop.radius) continue;
      this.broken.add(prop.index);
      out.push(prop.index);
    }
    return out;
  }

  private addWall = (a: Vec2, b: Vec2): void => {
    this.walls.addSegment({ ax: a[0], ay: a[1], bx: b[0], by: b[1], halfWidth: 0 });
  };

  private addAdSlot(slot: AdSlot): void {
    const [x, y] = slot.position;
    const nx = Math.cos(slot.heading);
    const ny = Math.sin(slot.heading);
    const leg = (lx: number, ly: number, radius: number): void => {
      this.walls.addSegment({ ax: lx, ay: ly, bx: lx, by: ly, halfWidth: radius });
    };
    if (slot.kind === "billboard") {
      const cx = x - nx * 0.4;
      const cy = y - ny * 0.4;
      leg(cx - ny * 4.5, cy + nx * 4.5, 0.3);
      leg(cx + ny * 4.5, cy - nx * 4.5, 0.3);
    } else if (slot.kind === "post") {
      leg(x, y, 0.12);
    }
  }

  private inWaterArea(x: number, y: number): boolean {
    return this.water.some(
      (w) =>
        x >= w.minX && x <= w.maxX && y >= w.minY && y <= w.maxY && pointInPolygon(x, y, w.polygon),
    );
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
        },
        x - reach,
        y - reach,
        x + reach,
        y + reach,
      );
      return;
    }
    const radius = SMASHABLE_RADIUS[prop.kind];
    const reach = radius + MAX_CAR_RADIUS;
    this.smashables.add({ index, x, y, radius }, x - reach, y - reach, x + reach, y + reach);
  }
}

const groundScratch: Ground = { height: 0, gx: 0, gy: 0, onDeck: false };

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
  car.dashCooldown = Math.max(0, car.dashCooldown - dt);
  car.hopCooldown = Math.max(0, car.hopCooldown - dt);
  car.nitro = Math.min(1, car.nitro + NITRO.regenPerSecond * dt);

  if (grounded) {
    const ground = world.groundAt(car.x, car.y, car.z, groundScratch);
    const slope = ground.gx * fx + ground.gy * fy;
    const cap = spec.maxSpeed * clamp(1 - slope * SLOPE_SPEED_LOSS, MIN_SPEED_CAP, MAX_OVERSPEED);
    forward = applyThrottle(forward, input, spec, cap, dt);
    forward -= GRAVITY * SLOPE_GRAVITY * slope * dt;
    const sliding = car.drifting && Math.abs(input.steer) > 0.3;
    const grip = input.handbrake ? spec.driftGrip : sliding ? spec.driftGrip * 1.3 : spec.grip;
    const gripped = lateral * (1 - Math.exp(-grip * dt));
    lateral -= gripped;
    forward += Math.sign(forward) * Math.abs(gripped) * DRIFT_SPEED_RETENTION;
    forward = clamp(
      forward,
      -spec.reverseSpeed * MAX_OVERSPEED,
      Math.max(cap, spec.maxSpeed) * MAX_OVERSPEED,
    );

    const steerAuthority = Math.min(Math.abs(forward) / 8, 1) * Math.sign(forward);
    const handbrakeBoost = input.handbrake ? 1.2 : 1;
    car.heading += input.steer * spec.turnRate * steerAuthority * handbrakeBoost * dt;

    if (
      input.dash &&
      car.dashCooldown === 0 &&
      car.nitro >= NITRO.dashCost - 1e-9 &&
      forward >= 0
    ) {
      forward = Math.min(forward + spec.dashImpulse, spec.maxSpeed * MAX_OVERSPEED);
      car.dashCooldown = DASH_COOLDOWN;
      car.nitro = Math.max(0, car.nitro - NITRO.dashCost);
    }
    if (input.hop && car.hopCooldown === 0) {
      car.vz += HOP_VELOCITY;
      car.airborne = true;
      car.airTime = 0;
      car.hopCooldown = HOP_COOLDOWN;
    }
  } else {
    car.heading += input.steer * spec.turnRate * 0.25 * dt;
  }

  car.vx = forward * fx - lateral * fy;
  car.vy = forward * fy + lateral * fx;
  car.drifting =
    grounded && Math.abs(lateral) > DRIFT_LATERAL_SPEED && Math.abs(forward) > DRIFT_MIN_SPEED;

  const previousX = car.x;
  const previousY = car.y;
  car.x += car.vx * dt;
  car.y += car.vy * dt;
  const hitWall = world.resolveWalls(car, spec.radius);
  if (world.isBlocked(car.x, car.y, spec.radius * 0.5)) {
    car.x = previousX;
    car.y = previousY;
    car.vx *= -0.2;
    car.vy *= -0.2;
  }
  clampToBounds(car, world.bounds, spec.radius);

  const ground = world.groundAt(car.x, car.y, car.z, groundScratch);
  let launched = false;
  let landed = false;
  let airTime = 0;
  if (car.airborne) {
    car.airTime += dt;
    car.vz -= GRAVITY * dt;
    car.z += car.vz * dt;
    if (car.z <= ground.height) {
      landed = true;
      airTime = car.airTime;
      settle(car, ground);
    }
  } else {
    const ballistic = car.z + car.vz * dt - 0.5 * GRAVITY * dt * dt;
    if (ballistic > ground.height + LAUNCH_GAP) {
      launched = true;
      car.airborne = true;
      car.airTime = dt;
      car.z = ballistic;
      car.vz -= GRAVITY * dt;
    } else {
      settle(car, ground);
    }
  }

  const smashed: number[] = [];
  if (car.z - ground.height < SMASH_CLEARANCE) {
    world.smashAt(car.x, car.y, spec.radius, smashed);
    if (smashed.length > 0) {
      car.vx *= SMASH_SLOWDOWN;
      car.vy *= SMASH_SLOWDOWN;
    }
  }

  const splashed = !car.airborne && world.isSubmerged(car.x, car.y, car.z);
  return { hitWall, splashed, launched, landed, airTime, smashed };
}

function settle(car: CarState, ground: Ground): void {
  car.z = ground.height;
  car.vz = ground.gx * car.vx + ground.gy * car.vy;
  car.airborne = false;
  car.airTime = 0;
}

function applyThrottle(
  forward: number,
  input: DriveInput,
  spec: CarSpec,
  cap: number,
  dt: number,
): number {
  let v = forward;
  if (input.throttle > 0) {
    v =
      v < 0
        ? Math.min(spec.acceleration * input.throttle * dt, v + spec.braking * input.throttle * dt)
        : Math.max(v, Math.min(cap, v + spec.acceleration * input.throttle * dt));
  } else if (input.throttle < 0) {
    v =
      v > 0
        ? Math.max(
            spec.acceleration * 0.6 * input.throttle * dt,
            v + spec.braking * input.throttle * dt,
          )
        : v + spec.acceleration * 0.6 * input.throttle * dt;
  } else {
    v *= Math.exp(-0.5 * dt);
  }
  if (input.handbrake) v *= Math.exp(-0.9 * dt);
  if (v > cap) v = cap + (v - cap) * Math.exp(-OVERSPEED_DECAY * dt);
  return Math.max(-spec.reverseSpeed, v);
}

export function resolveCarPair(
  a: CarState,
  aSpec: Pick<CarSpec, "radius" | "mass">,
  b: CarState,
  bSpec: Pick<CarSpec, "radius" | "mass">,
): boolean {
  if (Math.abs(a.z - b.z) > 1.2) return false;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const distance = Math.hypot(dx, dy);
  const minDistance = aSpec.radius + bSpec.radius;
  if (distance >= minDistance) return false;
  const nx = distance > 1e-6 ? dx / distance : 1;
  const ny = distance > 1e-6 ? dy / distance : 0;
  const overlap = minDistance - distance;
  const total = aSpec.mass + bSpec.mass;
  a.x -= nx * overlap * (bSpec.mass / total);
  a.y -= ny * overlap * (bSpec.mass / total);
  b.x += nx * overlap * (aSpec.mass / total);
  b.y += ny * overlap * (aSpec.mass / total);
  const relative = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (relative < 0) {
    const impulse = (-(1 + WALL_RESTITUTION) * relative) / (1 / aSpec.mass + 1 / bSpec.mass);
    a.vx -= (impulse / aSpec.mass) * nx;
    a.vy -= (impulse / aSpec.mass) * ny;
    b.vx += (impulse / bSpec.mass) * nx;
    b.vy += (impulse / bSpec.mass) * ny;
  }
  return true;
}

function buildDecks(bridges: Road[], terrain: TerrainSampler): Deck[] {
  const key = (p: Vec2): string => `${p[0]},${p[1]}`;
  const ends = new Map<string, number[]>();
  bridges.forEach((road, i) => {
    for (const p of [road.points[0]!, road.points[road.points.length - 1]!]) {
      const list = ends.get(key(p));
      if (list) list.push(i);
      else ends.set(key(p), [i]);
    }
  });

  const decks: Deck[] = [];
  const visited = new Set<number>();
  bridges.forEach((_, start) => {
    if (visited.has(start)) return;
    const component: number[] = [];
    const queue = [start];
    visited.add(start);
    while (queue.length > 0) {
      const i = queue.pop()!;
      component.push(i);
      const road = bridges[i]!;
      for (const p of [road.points[0]!, road.points[road.points.length - 1]!]) {
        for (const j of ends.get(key(p)) ?? []) {
          if (!visited.has(j)) {
            visited.add(j);
            queue.push(j);
          }
        }
      }
    }
    const chain = chainPoints(component.map((i) => bridges[i]!.points));
    if (chain) {
      const halfWidth = Math.max(...component.map((i) => bridges[i]!.width)) / 2 + 1;
      const head = abutment(chain[0]!, chain[1]!, halfWidth, terrain);
      const tail = abutment(chain[chain.length - 1]!, chain[chain.length - 2]!, halfWidth, terrain);
      decks.push(head, tail, ...deckSegments(chain, halfWidth, [head.ha, tail.ha]));
      return;
    }
    const abutments = new Map<string, Deck>();
    for (const i of component) {
      const { points, width } = bridges[i]!;
      const outer: [Vec2, Vec2][] = [
        [points[0]!, points[1]!],
        [points[points.length - 1]!, points[points.length - 2]!],
      ];
      for (const [end, inner] of outer) {
        if (ends.get(key(end))!.length > 1) continue;
        const deck = abutment(end, inner, width / 2 + 1, terrain);
        abutments.set(key(end), deck);
        decks.push(deck);
      }
    }
    const heights = [...abutments.values()].map((deck) => deck.ha);
    const fallback = heights.reduce((sum, h) => sum + h, 0) / Math.max(heights.length, 1);
    for (const i of component) {
      const { points, width } = bridges[i]!;
      const height = (p: Vec2): number => abutments.get(key(p))?.ha ?? fallback;
      decks.push(
        ...deckSegments(points, width / 2 + 1, [
          height(points[0]!),
          height(points[points.length - 1]!),
        ]),
      );
    }
  });
  return decks;
}

function abutment(end: Vec2, inner: Vec2, halfWidth: number, terrain: TerrainSampler): Deck {
  const length = Math.hypot(end[0] - inner[0], end[1] - inner[1]) || 1;
  const ux = (end[0] - inner[0]) / length;
  const uy = (end[1] - inner[1]) / length;
  let height = -Infinity;
  for (let d = 0; d <= ABUTMENT_LENGTH; d += ABUTMENT_LENGTH / 4) {
    height = Math.max(height, terrain.heightAt(end[0] + ux * d, end[1] + uy * d));
  }
  return {
    ax: end[0],
    ay: end[1],
    bx: end[0] + ux * ABUTMENT_LENGTH,
    by: end[1] + uy * ABUTMENT_LENGTH,
    halfWidth,
    ha: height,
    hb: height,
  };
}

function chainPoints(lines: Vec2[][]): Vec2[] | null {
  const remaining = [...lines];
  let chain = [...remaining.shift()!];
  const same = (a: Vec2, b: Vec2): boolean => a[0] === b[0] && a[1] === b[1];
  while (remaining.length > 0) {
    const head = chain[0]!;
    const tail = chain[chain.length - 1]!;
    const index = remaining.findIndex((line) =>
      [line[0]!, line[line.length - 1]!].some((p) => same(p, head) || same(p, tail)),
    );
    if (index === -1) return null;
    const line = remaining.splice(index, 1)[0]!;
    const first = line[0]!;
    const last = line[line.length - 1]!;
    if (same(first, tail)) chain = [...chain, ...line.slice(1)];
    else if (same(last, tail)) chain = [...chain, ...[...line].reverse().slice(1)];
    else if (same(last, head)) chain = [...line, ...chain.slice(1)];
    else chain = [...[...line].reverse(), ...chain.slice(1)];
  }
  const head = chain[0]!;
  const tail = chain[chain.length - 1]!;
  return same(head, tail) && chain.length > 2 ? null : chain;
}

function deckSegments(points: Vec2[], halfWidth: number, [start, end]: [number, number]): Deck[] {
  const lengths = [0];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    lengths.push(lengths[i - 1]! + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const total = lengths[lengths.length - 1]! || 1;
  const heightAt = (i: number): number => start + (end - start) * (lengths[i]! / total);
  const decks: Deck[] = [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    decks.push({
      ax: a[0],
      ay: a[1],
      bx: b[0],
      by: b[1],
      halfWidth,
      ha: heightAt(i - 1),
      hb: heightAt(i),
    });
  }
  return decks;
}

function clampToBounds(car: CarState, bounds: CityData["bounds"], radius: number): void {
  const clampAxis = (value: number, min: number, max: number, velocity: "vx" | "vy"): number => {
    if (value < min + radius) {
      car[velocity] = Math.abs(car[velocity]) * WALL_RESTITUTION;
      return min + radius;
    }
    if (value > max - radius) {
      car[velocity] = -Math.abs(car[velocity]) * WALL_RESTITUTION;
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

export function pointInPolygon(x: number, y: number, polygon: Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i]!;
    const [xj, yj] = polygon[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function distanceToSegment(
  x: number,
  y: number,
  s: Segment,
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
