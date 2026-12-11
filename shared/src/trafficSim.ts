import { CHAOS_ORB_CONFIG } from "./chaosOrb.ts";
import {
  ITEMS,
  TRAFFIC_CONTACT_BODY,
  TRAFFIC_FLING,
  TRAFFIC_METRES_PER_CAR,
  type TrafficRoadKind,
} from "./constants.ts";
import {
  createCarState,
  DECK_STEP,
  flungVelocity,
  resolveCarPair,
  speedOf,
  type CarState,
  type CollisionWorld,
  type ContactBody,
} from "./physics.ts";
import type { TrafficView } from "./protocol.ts";
import { MAX_TRAFFIC_RADIUS, trafficBodies } from "./traffic.ts";
import { polylineLength, type LaneEntry, type RoadNetwork } from "./roadNetwork.ts";

export const TRAFFIC_MIN_SPEED = 8;
export const TRAFFIC_MAX_SPEED = 14;
export const TRAFFIC_BODY = TRAFFIC_CONTACT_BODY.heavy;
export const TRAFFIC_SPACING = {
  stop: 8,
  follow: 0.6,
  spawn: 18,
  outOfSight: 150,
  patience: 4,
  giveUp: 12,
  creep: 1,
  cabLateral: 1.8,
  cabReach: 60,
} as const;
export const TRAFFIC_SLOWING = {
  probe: 8,
  freeGrade: 0.03,
  climb: 3,
  climbFloor: 0.55,
  crest: 4,
  crestFloor: 0.65,
  turnLook: 18,
  turnFloor: 0.45,
} as const;
export const TRAFFIC_KNOCK = {
  minKick: TRAFFIC_CONTACT_BODY.minKick,
  spin: 1.4,
  maxSpin: 14,
  hop: 0.5,
  hopSquare: 0.012,
  maxHop: 12,
  gravity: 22,
  bounce: 0.35,
  settle: 1.5,
  friction: 1.2,
  grip: 6,
  spinDamping: 2,
  slide: 1.2,
  rest: 1.5,
  steer: 2.5,
  lookahead: 5,
  recoverSpeed: 8,
  recoverAcceleration: 5,
  rejoin: 0.8,
  rejoinHeading: 0.3,
} as const;
const MAX_LANE_OFFSET = 2;
const ACCELERATION = 2.5;
const BRAKING = 7;
const SPAWN_TRIES = 40;
const MAX_LANE_HOPS = 64;
const LOOKAHEAD = 5;
const YAW_RATE = 1.5;
const CRAWL = 0.15;
const CATCH_UP = 0.8;
const RESYNC = 15;
const TURN_WEIGHT = 0.25;
const JUNCTION_MEMORY = 4;
const STUB_LENGTH = 30;

export const carsOn = (laneLength: number, kind: TrafficRoadKind): number =>
  laneLength / TRAFFIC_METRES_PER_CAR[kind];

export function trafficCount(targetCars: number, maxCars: number): number {
  return Math.min(maxCars, Math.ceil(targetCars));
}

export interface Positioned {
  x: number;
  y: number;
}

export interface EscortSource extends Positioned {
  heading: number;
}

interface EscortShift {
  ox: number;
  oy: number;
  yielding: boolean;
}

const NO_SHIFT: EscortShift = { ox: 0, oy: 0, yielding: false };

export interface Kinematic extends Positioned {
  vx: number;
  vy: number;
}

export interface Knock {
  time: number;
  spin: number;
  lift: number;
  rise: number;
  sliding: boolean;
}

export interface TrafficCar {
  id: number;
  lane: number;
  forward: boolean;
  along: number;
  cruise: number;
  speed: number;
  waited: number;
  next: LaneEntry | null;
  recent: string[];
  knock: Knock | null;
  state: CarState;
}

interface Spot {
  x: number;
  y: number;
  z: number;
  heading: number;
}

interface Path {
  starts: number[];
  length: number;
}

function stretch(car: TrafficCar): number {
  return trafficBodies(car.id).heavy.radius - TRAFFIC_BODY.radius;
}

function withinReach(car: TrafficCar, cab: Positioned): boolean {
  return (
    Math.abs(cab.x - car.state.x) <= TRAFFIC_SPACING.cabReach &&
    Math.abs(cab.y - car.state.y) <= TRAFFIC_SPACING.cabReach
  );
}

interface Leader {
  gap: number;
  speed: number;
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

function angleTo(a: number, b: number): number {
  return Math.atan2(Math.sin(b - a), Math.cos(b - a));
}

function turnBetween(a: number, b: number): number {
  return Math.abs(angleTo(a, b));
}

export class Traffic {
  readonly cars: TrafficCar[] = [];
  private readonly paths: Path[];
  private readonly laneStarts: number[] = [];
  private readonly totalCars: number;
  private readonly baseCount: number;
  private nextId: number;
  private speedScale = 1;

  constructor(
    private readonly network: RoadNetwork,
    maxCars: number,
    private readonly random: () => number,
    private readonly world: Pick<CollisionWorld, "groundHeight" | "terrainHeight" | "resolveWalls">,
    avoid: readonly Positioned[] = [],
  ) {
    let total = 0;
    this.paths = network.lanes.map((lane, index) => {
      const starts = [0];
      for (let i = 1; i < lane.points.length; i++) {
        const [ax, ay] = lane.points[i - 1]!;
        const [bx, by] = lane.points[i]!;
        starts.push(starts[i - 1]! + Math.hypot(bx - ax, by - ay));
      }
      const length = starts[starts.length - 1]!;
      this.laneStarts.push(total);
      if (this.connected(index)) total += carsOn(length, lane.kind);
      return { starts, length };
    });
    this.totalCars = total;
    if (total === 0) {
      this.baseCount = 0;
      this.nextId = 0;
      return;
    }
    const count = trafficCount(total, maxCars);
    for (let id = 0; id < count; id++) this.cars.push(this.spawn(id, avoid));
    this.baseCount = this.cars.length;
    this.nextId = count;
  }

  setDensityScale(
    scale: number,
    maxExtra: number = CHAOS_ORB_CONFIG.rushHourMaxExtraCars,
    focus: readonly Positioned[] = [],
  ): void {
    if (this.totalCars === 0) return;
    const target = Math.min(
      this.baseCount + maxExtra,
      Math.max(this.baseCount, Math.round(this.baseCount * scale)),
    );
    while (this.cars.length < target) {
      this.cars.push(
        focus.length > 0 ? this.spawnNear(this.nextId++, focus) : this.spawn(this.nextId++),
      );
    }
    while (this.cars.length > target) {
      const idx = this.cars.findIndex(
        (car, index) => index >= this.baseCount && car.knock === null,
      );
      if (idx !== -1) this.cars.splice(idx, 1);
      else if (this.cars.length > this.baseCount) this.cars.pop();
      else break;
    }
  }

  setSpeedScale(scale: number): void {
    this.speedScale = Math.max(0.25, scale);
  }

  pulseTremor(
    focus: readonly Positioned[],
    radius: number,
    hopSpeed: number,
    lateralJolt: number,
  ): number {
    let hopped = 0;
    for (const car of this.cars) {
      if ((car.knock?.lift ?? 0) > 0.1) continue;
      if (
        focus.length > 0 &&
        !focus.some((p) => Math.hypot(car.state.x - p.x, car.state.y - p.y) <= radius)
      ) {
        continue;
      }
      const knock = car.knock ?? { time: 0, spin: 0, lift: 0, rise: 0, sliding: true };
      knock.time = 0;
      knock.sliding = true;
      knock.rise = Math.max(knock.rise, hopSpeed * (0.75 + this.random() * 0.5));
      knock.spin = clamp(
        knock.spin + (this.random() - 0.5) * 3.5,
        -TRAFFIC_KNOCK.maxSpin,
        TRAFFIC_KNOCK.maxSpin,
      );
      const angle = this.random() * Math.PI * 2;
      const jolt = lateralJolt * (0.5 + this.random() * 0.5);
      car.state.vx += Math.cos(angle) * jolt;
      car.state.vy += Math.sin(angle) * jolt;
      car.knock = knock;
      hopped++;
    }
    return hopped;
  }

  step(dt: number, cabs: readonly Kinematic[] = [], escorts: readonly EscortSource[] = []): void {
    const groups = this.groupByLane();
    const shifts = new Map<TrafficCar, EscortShift>();
    for (const car of this.cars) {
      if (car.knock) {
        this.tumble(car, car.knock, dt, cabs);
        continue;
      }
      const shift = escorts.length > 0 ? this.escortShift(car, escorts) : NO_SHIFT;
      if (shift.yielding) shifts.set(car, shift);
      car.speed = this.nextSpeed(car, groups, cabs, dt);
      if (shift.yielding) {
        car.speed *= Math.exp(-3 * dt);
        car.waited = 0;
      } else {
        car.waited = car.speed > TRAFFIC_SPACING.creep ? 0 : car.waited + dt;
        if (car.waited > TRAFFIC_SPACING.giveUp) this.drop(car, cabs);
      }
    }
    for (const car of this.cars) {
      if (car.knock) continue;
      car.along += car.speed * dt;
      for (let hop = 0; hop < MAX_LANE_HOPS && car.along >= this.paths[car.lane]!.length; hop++) {
        car.along -= this.paths[car.lane]!.length;
        if (!car.next) {
          this.drop(car, cabs);
          break;
        }
        this.enter(car, car.next);
      }
      if (!car.knock) this.steer(car, dt, shifts.get(car) ?? NO_SHIFT);
    }
    this.jostle();
  }

  hit(car: TrafficCar, other: CarState, body: ContactBody, flingMultiplier = 1): boolean {
    if ((car.knock?.lift ?? 0) > TRAFFIC_CONTACT_BODY.airborne) return false;
    const own = trafficBodies(car.id);
    const reach = body.radius + own.knocked.radius + 0.01;
    if (Math.abs(car.state.x - other.x) > reach || Math.abs(car.state.y - other.y) > reach) {
      return false;
    }
    const trial = { ...car.state };
    const pushed = { ...other };
    if (!resolveCarPair(pushed, body, trial, own.knocked)) return false;
    const kick = Math.hypot(trial.vx - car.state.vx, trial.vy - car.state.vy);
    if (kick < TRAFFIC_KNOCK.minKick) {
      if (flingMultiplier > 1) {
        this.flingOutward(car, other.x, other.y, 16);
        Object.assign(other, pushed);
        return true;
      }
      if (car.knock) {
        Object.assign(car.state, { x: trial.x, y: trial.y, vx: trial.vx, vy: trial.vy });
        Object.assign(other, pushed);
      } else {
        resolveCarPair(other, body, { ...car.state }, own.heavy);
      }
      return true;
    }
    this.knock(car, trial, other);
    if (flingMultiplier > 1) {
      const vx = car.state.vx * flingMultiplier;
      const vy = car.state.vy * flingMultiplier;
      const speed = Math.hypot(vx, vy);
      const maxSpeed = TRAFFIC_FLING.maxSpeed * flingMultiplier;
      const cap = speed > maxSpeed ? maxSpeed / speed : 1;
      car.state.vx = vx * cap;
      car.state.vy = vy * cap;
    }
    Object.assign(other, pushed);
    return true;
  }

  flingOutward(car: TrafficCar, fromX: number, fromY: number, speed: number): void {
    const { state } = car;
    const dx = state.x - fromX;
    const dy = state.y - fromY;
    const length = Math.hypot(dx, dy) || 1;
    const nx = dx / length;
    const ny = dy / length;
    state.vx = nx * speed;
    state.vy = ny * speed;
    const knock = car.knock ?? { time: 0, spin: 0, lift: 0, rise: 0, sliding: true };
    knock.time = 0;
    knock.sliding = true;
    const forward = nx * Math.cos(state.heading) + ny * Math.sin(state.heading);
    const side = -nx * Math.sin(state.heading) + ny * Math.cos(state.heading);
    knock.spin = clamp(
      knock.spin - forward * side * speed * TRAFFIC_KNOCK.spin,
      -TRAFFIC_KNOCK.maxSpin,
      TRAFFIC_KNOCK.maxSpin,
    );
    knock.rise = Math.max(
      knock.rise,
      Math.min(
        TRAFFIC_KNOCK.maxHop,
        TRAFFIC_KNOCK.hop * speed + TRAFFIC_KNOCK.hopSquare * speed * speed,
      ),
    );
    car.knock = knock;
  }

  isOnBridge(car: TrafficCar): boolean {
    return this.network.lanes[car.lane]!.bridge;
  }

  snapshot(): TrafficView[] {
    return this.cars.map((car) => ({
      id: car.id,
      x: car.state.x,
      y: car.state.y,
      heading: car.state.heading,
      lift: car.knock?.lift ?? 0,
      knocked: car.knock !== null,
      deck: this.isOnBridge(car),
    }));
  }

  private knock(car: TrafficCar, after: CarState, from: CarState): void {
    const { state } = car;
    const distance = Math.hypot(state.x - from.x, state.y - from.y) || 1;
    const nx = (state.x - from.x) / distance;
    const ny = (state.y - from.y) / distance;
    const kick = Math.hypot(after.vx - state.vx, after.vy - state.vy);
    const factor = TRAFFIC_FLING.base + TRAFFIC_FLING.perKick * kick;
    const applied = kick * factor;
    const forward = nx * Math.cos(state.heading) + ny * Math.sin(state.heading);
    const side = -nx * Math.sin(state.heading) + ny * Math.cos(state.heading);
    const spin = -forward * side * applied * TRAFFIC_KNOCK.spin;
    const flung = flungVelocity(state, after);
    state.x = after.x;
    state.y = after.y;
    state.vx = flung.vx;
    state.vy = flung.vy;
    const knock = car.knock ?? { time: 0, spin: 0, lift: 0, rise: 0, sliding: true };
    knock.time = 0;
    knock.sliding = true;
    knock.spin = clamp(knock.spin + spin, -TRAFFIC_KNOCK.maxSpin, TRAFFIC_KNOCK.maxSpin);
    const hop = TRAFFIC_KNOCK.hop * kick + TRAFFIC_KNOCK.hopSquare * kick * kick;
    knock.rise = Math.max(knock.rise, Math.min(TRAFFIC_KNOCK.maxHop, hop));
    car.knock = knock;
  }

  private tumble(car: TrafficCar, knock: Knock, dt: number, cabs: readonly Positioned[]): void {
    const { state } = car;
    knock.time += dt;
    knock.rise -= TRAFFIC_KNOCK.gravity * dt;
    knock.lift += knock.rise * dt;
    if (knock.lift <= 0) {
      knock.lift = 0;
      knock.rise = knock.rise < -TRAFFIC_KNOCK.settle ? -knock.rise * TRAFFIC_KNOCK.bounce : 0;
    }
    if (knock.sliding) this.slide(car, knock, dt);
    else this.recover(car, dt);
    state.x += state.vx * dt;
    state.y += state.vy * dt;
    this.world.resolveWalls(state, TRAFFIC_BODY.radius);
    state.z = this.world.groundHeight(state.x, state.y, state.z + DECK_STEP);
    if (knock.time > TRAFFIC_SPACING.giveUp) this.drop(car, cabs);
  }

  private slide(car: TrafficCar, knock: Knock, dt: number): void {
    const { state } = car;
    state.heading += knock.spin * dt;
    const grounded = knock.lift === 0;
    if (grounded) {
      const speed = speedOf(state);
      const slowed = Math.max(
        0,
        speed * Math.exp(-TRAFFIC_KNOCK.friction * dt) - TRAFFIC_KNOCK.grip * dt,
      );
      const scale = speed > 0 ? slowed / speed : 0;
      state.vx *= scale;
      state.vy *= scale;
      knock.spin *= Math.exp(-TRAFFIC_KNOCK.spinDamping * dt);
    }
    const resting = grounded && knock.rise === 0 && speedOf(state) < TRAFFIC_KNOCK.rest;
    if (!resting && knock.time < TRAFFIC_KNOCK.slide) return;
    knock.sliding = false;
    knock.spin = 0;
    car.speed = speedOf(state);
  }

  private recover(car: TrafficCar, dt: number): void {
    const { state } = car;
    const along = this.directedAlong(car.lane, car.forward, state.x, state.y).along;
    const target = this.ahead(car, TRAFFIC_KNOCK.lookahead, along);
    const turn = angleTo(state.heading, Math.atan2(target.y - state.y, target.x - state.x));
    const step = TRAFFIC_KNOCK.steer * dt;
    state.heading += clamp(turn, -step, step);
    car.speed = Math.min(
      TRAFFIC_KNOCK.recoverSpeed,
      car.speed + TRAFFIC_KNOCK.recoverAcceleration * dt,
    );
    state.vx = Math.cos(state.heading) * car.speed;
    state.vy = Math.sin(state.heading) * car.speed;
    const lane = this.ahead(car, 0, along);
    const off = Math.hypot(lane.x - state.x, lane.y - state.y);
    if (off > TRAFFIC_KNOCK.rejoin) return;
    if (turnBetween(state.heading, lane.heading) > TRAFFIC_KNOCK.rejoinHeading) return;
    car.along = along;
    car.knock = null;
    car.waited = 0;
  }

  private directedAlong(
    laneIndex: number,
    forward: boolean,
    x: number,
    y: number,
  ): { along: number; distance: number } {
    const { points } = this.network.lanes[laneIndex]!;
    const { starts, length } = this.paths[laneIndex]!;
    let best = { distance: Infinity, along: 0 };
    for (let i = 1; i < points.length; i++) {
      const [ax, ay] = points[i - 1]!;
      const [bx, by] = points[i]!;
      const span = starts[i]! - starts[i - 1]!;
      const t =
        span > 0 ? clamp(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / span ** 2, 0, 1) : 0;
      const distance = Math.hypot(ax + (bx - ax) * t - x, ay + (by - ay) * t - y);
      if (distance < best.distance) best = { distance, along: starts[i - 1]! + span * t };
    }
    return { distance: best.distance, along: forward ? best.along : length - best.along };
  }

  private jostle(): void {
    for (const car of this.cars) {
      if (!car.knock) continue;
      const body = trafficBodies(car.id).knocked;
      const reach = body.radius + MAX_TRAFFIC_RADIUS;
      for (const other of this.cars) {
        if (other === car) continue;
        if (Math.abs(other.state.x - car.state.x) >= reach) continue;
        if (Math.abs(other.state.y - car.state.y) >= reach) continue;
        if (!other.knock) this.hit(other, car.state, body);
        else if (other.id > car.id)
          resolveCarPair(car.state, body, other.state, trafficBodies(other.id).knocked);
      }
    }
  }

  private spawn(id: number, avoid: readonly Positioned[] = []): TrafficCar {
    const cruise = TRAFFIC_MIN_SPEED + this.random() * (TRAFFIC_MAX_SPEED - TRAFFIC_MIN_SPEED);
    const car: TrafficCar = {
      id,
      lane: 0,
      forward: true,
      along: 0,
      cruise,
      speed: cruise,
      waited: 0,
      next: null,
      recent: [],
      knock: null,
      state: createCarState([0, 0]),
    };
    this.drop(car, avoid);
    return car;
  }

  private spawnNear(id: number, focus: readonly Positioned[]): TrafficCar {
    const cruise = TRAFFIC_MIN_SPEED + this.random() * (TRAFFIC_MAX_SPEED - TRAFFIC_MIN_SPEED);
    const car: TrafficCar = {
      id,
      lane: 0,
      forward: true,
      along: 0,
      cruise,
      speed: cruise,
      waited: 0,
      next: null,
      recent: [],
      knock: null,
      state: createCarState([0, 0]),
    };
    const nearbyLanes: number[] = [];
    for (let index = 0; index < this.network.lanes.length; index++) {
      if (!this.connected(index)) continue;
      const lane = this.network.lanes[index]!;
      const mid = lane.points[Math.floor(lane.points.length / 2)]!;
      const start = lane.points[0]!;
      const end = lane.points[lane.points.length - 1]!;
      const close = focus.some(
        (cab) =>
          Math.hypot(mid[0] - cab.x, mid[1] - cab.y) <= 220 ||
          Math.hypot(start[0] - cab.x, start[1] - cab.y) <= 220 ||
          Math.hypot(end[0] - cab.x, end[1] - cab.y) <= 220,
      );
      if (close) nearbyLanes.push(index);
    }
    if (nearbyLanes.length > 0) {
      for (let attempt = 0; attempt < SPAWN_TRIES; attempt++) {
        const laneIndex = nearbyLanes[Math.floor(this.random() * nearbyLanes.length)]!;
        const lane = this.network.lanes[laneIndex]!;
        car.lane = laneIndex;
        car.forward = lane.oneway || this.random() < 0.5;
        car.along = this.random() * this.paths[laneIndex]!.length;
        this.place(car);
        const clearance = this.clearance(car, focus);
        if (!this.crowded(car) && clearance >= 30 && clearance <= 215) {
          this.settle(car);
          car.speed = car.cruise * 0.75;
          this.place(car);
          return car;
        }
      }
    }
    this.drop(car, focus);
    car.speed = car.cruise * 0.75;
    this.place(car);
    return car;
  }

  private drop(car: TrafficCar, cabs: readonly Positioned[]): void {
    let best = { score: -Infinity, lane: 0, forward: true, along: 0 };
    for (let attempt = 0; attempt < SPAWN_TRIES; attempt++) {
      const distance = this.random() * this.totalCars;
      car.lane = this.laneAt(distance);
      const lane = this.network.lanes[car.lane]!;
      car.forward = lane.oneway || this.random() < 0.5;
      const from = (distance - this.laneStarts[car.lane]!) * TRAFFIC_METRES_PER_CAR[lane.kind];
      car.along = car.forward ? from : this.paths[car.lane]!.length - from;
      this.place(car);
      const clearance = this.clearance(car, cabs);
      const crowded = this.crowded(car);
      if (!crowded && clearance >= TRAFFIC_SPACING.outOfSight) return this.settle(car);
      const score = Math.min(clearance, TRAFFIC_SPACING.outOfSight) - (crowded ? 1e6 : 0);
      if (score > best.score)
        best = { score, lane: car.lane, forward: car.forward, along: car.along };
    }
    Object.assign(car, { lane: best.lane, forward: best.forward, along: best.along });
    this.settle(car);
  }

  private settle(car: TrafficCar): void {
    car.recent = [];
    car.next = this.pickExit(car);
    car.speed = 0;
    car.waited = 0;
    car.knock = null;
    this.place(car);
  }

  private connected(lane: number): boolean {
    return (
      this.network.exitsFrom(lane, "end").length > 0 ||
      this.network.exitsFrom(lane, "start").length > 0
    );
  }

  private laneAt(distance: number): number {
    let low = 0;
    let high = this.laneStarts.length - 1;
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      if (this.laneStarts[middle]! <= distance) low = middle;
      else high = middle - 1;
    }
    return low;
  }

  private clearance(car: TrafficCar, cabs: readonly Positioned[]): number {
    let nearest = Infinity;
    for (const cab of cabs) {
      nearest = Math.min(nearest, Math.hypot(cab.x - car.state.x, cab.y - car.state.y));
    }
    return nearest;
  }

  private crowded(car: TrafficCar): boolean {
    return this.cars.some(
      (other) =>
        other !== car &&
        Math.hypot(other.state.x - car.state.x, other.state.y - car.state.y) <
          TRAFFIC_SPACING.spawn,
    );
  }

  private enter(car: TrafficCar, entry: LaneEntry): void {
    car.recent = [this.destination(entry), ...car.recent].slice(0, JUNCTION_MEMORY);
    car.lane = entry.lane;
    car.forward = entry.forward;
    car.next = this.pickExit(car);
  }

  private pickExit(car: TrafficCar): LaneEntry | null {
    const open = this.onwardExits(car.lane, car.forward);
    const fresh = open.filter((exit) => !car.recent.includes(this.destination(exit)));
    const roomy = (exits: LaneEntry[]) => exits.filter((exit) => !this.isStub(exit));
    const choices =
      [roomy(fresh), roomy(open), fresh, open].find((exits) => exits.length > 0) ?? [];
    if (choices.length === 0) {
      return this.network.lanes[car.lane]!.oneway
        ? null
        : { lane: car.lane, forward: !car.forward };
    }
    const arrival = this.spotOn(car.lane, car.forward, this.paths[car.lane]!.length).heading;
    const weighted = choices.map((exit) => {
      const turn = angleTo(arrival, this.spotOn(exit.lane, exit.forward, 0).heading);
      return { exit, weight: ((1 + Math.cos(turn)) ** 2 + TURN_WEIGHT) * this.appeal(exit.lane) };
    });
    let pick = this.random() * weighted.reduce((sum, { weight }) => sum + weight, 0);
    for (const { exit, weight } of weighted) {
      pick -= weight;
      if (pick <= 0) return exit;
    }
    return weighted[weighted.length - 1]!.exit;
  }

  private appeal(lane: number): number {
    return 1 / TRAFFIC_METRES_PER_CAR[this.network.lanes[lane]!.kind];
  }

  private onwardExits(lane: number, forward: boolean): LaneEntry[] {
    return this.network
      .exitsFrom(lane, forward ? "end" : "start")
      .filter((exit) => exit.lane !== lane || exit.forward === forward);
  }

  private isStub({ lane, forward }: LaneEntry): boolean {
    const { points } = this.network.lanes[lane]!;
    return polylineLength(points) < STUB_LENGTH && this.onwardExits(lane, forward).length === 0;
  }

  private destination({ lane, forward }: LaneEntry): string {
    const { points } = this.network.lanes[lane]!;
    return String(forward ? points[points.length - 1] : points[0]);
  }

  private groupByLane(): Map<number, TrafficCar[]> {
    const groups = new Map<number, TrafficCar[]>();
    for (const car of this.cars) {
      const key = car.lane * 2 + (car.forward ? 1 : 0);
      const group = groups.get(key);
      if (group) group.push(car);
      else groups.set(key, [car]);
    }
    return groups;
  }

  private nearestAhead(
    car: TrafficCar,
    groups: Map<number, TrafficCar[]>,
    cabs: readonly Kinematic[],
  ): Leader {
    let nearest: Leader = { gap: Infinity, speed: 0 };
    const own = stretch(car);
    const consider = (gap: number, speed: number): void => {
      if (gap - own < nearest.gap) nearest = { gap: gap - own, speed };
    };
    for (const other of groups.get(car.lane * 2 + (car.forward ? 1 : 0)) ?? []) {
      if (other !== car && other.along > car.along)
        consider(other.along - car.along - stretch(other), other.speed);
    }
    for (const cab of cabs) {
      if (!withinReach(car, cab)) continue;
      const along = this.cabAlong(car.lane, car.forward, cab);
      if (along !== null && along > car.along) consider(along - car.along, this.cabSpeed(car, cab));
    }
    if (!car.next || car.waited > TRAFFIC_SPACING.patience) return nearest;
    const remaining = this.paths[car.lane]!.length - car.along;
    for (const other of groups.get(car.next.lane * 2 + (car.next.forward ? 1 : 0)) ?? []) {
      if (other !== car) consider(remaining + other.along - stretch(other), other.speed);
    }
    for (const cab of cabs) {
      if (!withinReach(car, cab)) continue;
      const along = this.cabAlong(car.next.lane, car.next.forward, cab);
      if (along !== null) consider(remaining + along, this.cabSpeed(car, cab));
    }
    return nearest;
  }

  private cabAlong(laneIndex: number, forward: boolean, cab: Positioned): number | null {
    const { along } = this.directedAlong(laneIndex, forward, cab.x, cab.y);
    const { length } = this.paths[laneIndex]!;
    if (along <= 0 || along >= length) return null;
    const line = this.spotOn(laneIndex, forward, along);
    const lateral = Math.abs(
      -Math.sin(line.heading) * (cab.x - line.x) + Math.cos(line.heading) * (cab.y - line.y),
    );
    return lateral <= TRAFFIC_SPACING.cabLateral ? along : null;
  }

  private cabSpeed(car: TrafficCar, cab: Kinematic): number {
    return Math.max(0, cab.vx * Math.cos(car.state.heading) + cab.vy * Math.sin(car.state.heading));
  }

  private nextSpeed(
    car: TrafficCar,
    groups: Map<number, TrafficCar[]>,
    cabs: readonly Kinematic[],
    dt: number,
  ): number {
    const { probe, freeGrade, climb, climbFloor, crest, crestFloor, turnLook, turnFloor } =
      TRAFFIC_SLOWING;
    const here = this.ahead(car, 0);
    const near = this.ahead(car, probe);
    const far = this.ahead(car, probe * 2);
    const bend = this.ahead(car, turnLook);
    const grade = (near.z - here.z) / probe;
    const nextGrade = (far.z - near.z) / probe;
    const climbing = clamp(1 - (grade - freeGrade) * climb, climbFloor, 1);
    const cresting = clamp(1 - (grade - nextGrade) * crest, crestFloor, 1);
    const turning = Math.max(
      turnFloor,
      1 - (turnBetween(here.heading, bend.heading) / Math.PI) * 1.1,
    );
    const leader = this.nearestAhead(car, groups, this.speedScale > 1.2 ? [] : cabs);
    if (leader.gap < TRAFFIC_SPACING.stop) return 0;
    const target = Math.min(
      car.cruise * this.speedScale * climbing * cresting * turning,
      leader.speed + (leader.gap - TRAFFIC_SPACING.stop) * TRAFFIC_SPACING.follow,
    );
    if (target < car.speed) return Math.max(target, car.speed - BRAKING * dt);
    return Math.min(target, car.speed + ACCELERATION * Math.max(1, this.speedScale) * dt);
  }

  private ahead(car: TrafficCar, distance: number, from = car.along): Spot {
    const along = from + distance;
    const length = this.paths[car.lane]!.length;
    if (along <= length || !car.next) return this.spotOn(car.lane, car.forward, along);
    return this.spotOn(car.next.lane, car.next.forward, along - length);
  }

  private spotOn(laneIndex: number, forward: boolean, along: number): Spot {
    const lane = this.network.lanes[laneIndex]!;
    const { starts, length } = this.paths[laneIndex]!;
    const fromStart = clamp(forward ? along : length - along, 0, length);
    let segment = 0;
    while (segment < starts.length - 2 && starts[segment + 1]! < fromStart) segment++;
    const a = lane.points[segment]!;
    const b = lane.points[segment + 1]!;
    const span = starts[segment + 1]! - starts[segment]!;
    const t = span > 0 ? (fromStart - starts[segment]!) / span : 0;
    const sign = forward ? 1 : -1;
    const dx = (sign * (b[0] - a[0])) / (span || 1);
    const dy = (sign * (b[1] - a[1])) / (span || 1);
    const offset = Math.min(lane.width / 4, MAX_LANE_OFFSET);
    const x = a[0] + (b[0] - a[0]) * t - dy * offset;
    const y = a[1] + (b[1] - a[1]) * t + dx * offset;
    const z = lane.bridge
      ? this.world.groundHeight(x, y)
      : this.world.groundHeight(x, y, this.world.terrainHeight(x, y) + DECK_STEP);
    return { x, y, z, heading: Math.atan2(dy, dx) };
  }

  private escortShift(car: TrafficCar, escorts: readonly EscortSource[]): EscortShift {
    let bestDist = Infinity;
    let bestShift = NO_SHIFT;
    for (const escort of escorts) {
      const dx = car.state.x - escort.x;
      const dy = car.state.y - escort.y;
      const fx = Math.cos(escort.heading);
      const fy = Math.sin(escort.heading);
      const ahead = dx * fx + dy * fy;
      if (ahead < -6 || ahead > ITEMS.royalEscort.range) continue;
      const side = -dx * fy + dy * fx;
      if (Math.abs(side) > ITEMS.royalEscort.halfWidth) continue;
      const dist = Math.hypot(dx, dy);
      if (dist >= bestDist) continue;
      bestDist = dist;
      const sign = side >= 0 ? 1 : -1;
      const nx = -fy * sign;
      const ny = fx * sign;
      bestShift = {
        ox: nx * ITEMS.royalEscort.kerbShift,
        oy: ny * ITEMS.royalEscort.kerbShift,
        yielding: true,
      };
    }
    return bestShift;
  }

  private steer(car: TrafficCar, dt: number, shift: EscortShift = NO_SHIFT): void {
    const { state } = car;
    const here = this.ahead(car, 0);
    if (Math.hypot(here.x - state.x, here.y - state.y) > RESYNC) return this.place(car);
    const target = this.ahead(car, LOOKAHEAD);
    const tx = target.x + shift.ox;
    const ty = target.y + shift.oy;
    const gap = Math.hypot(tx - state.x, ty - state.y);
    const error = angleTo(state.heading, Math.atan2(ty - state.y, tx - state.x));
    const step = YAW_RATE * dt;
    state.heading = angleTo(0, state.heading + clamp(error, -step, step));
    const pace = Math.max(0, car.speed + (gap - LOOKAHEAD) * CATCH_UP);
    const speed = pace * Math.max(CRAWL, Math.cos(error));
    state.vx = Math.cos(state.heading) * speed;
    state.vy = Math.sin(state.heading) * speed;
    state.x += state.vx * dt;
    state.y += state.vy * dt;
    if (shift.yielding) {
      const gx = here.x + shift.ox - state.x;
      const gy = here.y + shift.oy - state.y;
      const dist = Math.hypot(gx, gy);
      const stepSide = Math.min(dist, ITEMS.royalEscort.sideSpeed * dt);
      if (dist > 1e-6) {
        state.x += (gx / dist) * stepSide;
        state.y += (gy / dist) * stepSide;
      }
      this.world.resolveWalls(state, TRAFFIC_BODY.radius);
    }
    const lane = this.network.lanes[car.lane]!;
    state.z = lane.bridge
      ? this.world.groundHeight(state.x, state.y)
      : this.world.groundHeight(
          state.x,
          state.y,
          this.world.terrainHeight(state.x, state.y) + DECK_STEP,
        );
  }

  private place(car: TrafficCar): void {
    const spot = this.spotOn(car.lane, car.forward, car.along);
    car.state.x = spot.x;
    car.state.y = spot.y;
    car.state.z = spot.z;
    car.state.heading = spot.heading;
    car.state.vx = Math.cos(spot.heading) * car.speed;
    car.state.vy = Math.sin(spot.heading) * car.speed;
  }
}
