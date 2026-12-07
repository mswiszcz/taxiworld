import {
  GROUP_HALF_WIDTH,
  MEMBER_GAP,
  hash01,
  leashed,
  type CrowdSpot,
  type CrowdSpots,
  type Lane,
  type Point,
} from "./crowd.ts";
import { impactSeconds, type Mover } from "./crowdMood.ts";
import { ZEBRA_LENGTH } from "./streetMarkings.ts";

export type WalkPhase = "walk" | "pause" | "wait" | "cross";

export interface Walker {
  readonly spot: CrowdSpot;
  lane: Lane;
  phase: WalkPhase;
  s: number;
  dir: 1 | -1;
  target: number;
  timer: number;
  leg: number;
  heading: boolean;
  crossAt: number;
  progress: number;
  speed: number;
  travelled: number;
  gait: number;
  hold: number;
  check: number;
  hurry: boolean;
  x: number;
  y: number;
}

export interface Placement extends Point {
  yaw: number;
}

export const JAYWALK_SHARE = 1 / 20;
const CAR_CLEARANCE = 14;
export const HURRY_SPEED = 2.4;
const HURRY_FACTOR = 2;
const CROSS_CHECK_SECONDS = 0.25;
const CROSS_WARNING_SECONDS = 2;
const GIVE_UP_SECONDS = 12;

const WALK_SPEED = 1.1;
const WALK_SPREAD = 0.5;
const PAUSE_CHANCE = 0.3;
const CROSS_CHANCE = 0.15;
const TURN_CHANCE = 0.25;
const PAUSE_MIN = 1;
const PAUSE_SPAN = 3;
const LEG_MIN = 4;
const LEG_SPAN = 16;
const ZEBRA_KEEPOUT = 6;
const HUDDLE_DEPTH = (MEMBER_GAP * Math.sqrt(3)) / 2;
const HUDDLE_FACING = 0.2;
const ZEBRA_SPREAD = ZEBRA_LENGTH - 2 * GROUP_HALF_WIDTH;
const RECULL_DISTANCE = 8;
const GAIT_RATE = 6;

export class Walkers {
  readonly active: Walker[] = [];
  private readonly byId = new Map<number, Walker>();
  private readonly centre: Point = { x: 0, y: 0 };
  private lastX = Infinity;
  private lastY = Infinity;

  constructor(
    private readonly crowd: CrowdSpots,
    private readonly radius: number,
    private readonly limit: number,
    private readonly leashRate: number,
  ) {}

  update(x: number, y: number, dt: number, threats: readonly Mover[]): void {
    if (Math.hypot(x - this.lastX, y - this.lastY) >= RECULL_DISTANCE) this.recull(x, y);
    for (const walker of this.active) {
      let moved = 0;
      if (walker.hold > 0) walker.hold -= dt;
      else moved = this.step(walker, dt, threats);
      walker.travelled += moved;
      const target = moved > 0 ? 1 : 0;
      walker.gait += (target - walker.gait) * Math.min(1, GAIT_RATE * dt);
      this.crowd.point(walker.lane.segment, walker.s, this.offset(walker), walker);
    }
  }

  hold(walker: Walker, seconds: number): void {
    walker.hold = Math.max(walker.hold, seconds);
  }

  place(walker: Walker, member: number, out: Placement): Placement {
    const { lane } = walker;
    const lateral = (member - (walker.spot.members.length - 1) / 2) * MEMBER_GAP;
    const seg = this.crowd.segment(lane.segment);
    if (walker.phase === "cross" || walker.phase === "wait") {
      const at = walker.phase === "cross" ? walker.crossAt : walker.s;
      this.crowd.point(lane.segment, at + lateral, this.offset(walker), out);
      out.yaw = Math.atan2(-lane.side * seg.tx, lane.side * seg.ty);
      return out;
    }
    const huddle = walker.spot.members.length === 3 ? 1 - walker.gait : 0;
    const depth = (lateral === 0 ? -2 : 1) * (HUDDLE_DEPTH / 3) * huddle;
    const along = walker.s + lateral * (1 - huddle / 2);
    this.crowd.point(lane.segment, along, lane.side * (lane.out + depth), out);
    const toward = walker.phase === "pause" && lateral !== 0 ? -Math.sign(lateral) : walker.dir;
    out.yaw = Math.atan2(toward * seg.ty, toward * seg.tx);
    if (walker.phase !== "pause" || huddle < HUDDLE_FACING) return out;
    const centre = this.crowd.point(lane.segment, walker.s, lane.side * lane.out, this.centre);
    out.yaw = Math.atan2(centre.y - out.y, centre.x - out.x);
    return out;
  }

  private offset(walker: Walker): number {
    const { side, out } = walker.lane;
    return walker.phase === "cross" ? side * (out - walker.progress) : side * out;
  }

  private recull(x: number, y: number): void {
    this.lastX = x;
    this.lastY = y;
    const spots = this.crowd.near(x, y, this.radius, this.limit);
    const keep = new Set<number>();
    this.active.length = 0;
    for (const spot of spots) {
      keep.add(spot.id);
      let walker = this.byId.get(spot.id);
      if (!walker) {
        walker = this.spawn(spot);
        if (!walker) continue;
        this.byId.set(spot.id, walker);
      }
      this.active.push(walker);
    }
    for (const id of this.byId.keys()) if (!keep.has(id)) this.byId.delete(id);
  }

  private spawn(spot: CrowdSpot): Walker | undefined {
    const lane = this.crowd.lane(spot.segment, spot.side, spot.band, spot.s);
    if (!lane) return undefined;
    const tethered = leashed(spot.id, this.leashRate);
    return {
      spot,
      lane,
      phase: "pause",
      s: spot.s,
      dir: tethered || hash01(spot.id + 11) < 0.5 ? 1 : -1,
      target: spot.s,
      timer: tethered ? Infinity : hash01(spot.id + 12) * PAUSE_SPAN,
      leg: 0,
      heading: false,
      crossAt: 0,
      progress: 0,
      speed: WALK_SPEED + hash01(spot.id + 13) * WALK_SPREAD,
      travelled: 0,
      gait: 0,
      hold: 0,
      check: 0,
      hurry: false,
      x: spot.x,
      y: spot.y,
    };
  }

  private step(walker: Walker, dt: number, threats: readonly Mover[]): number {
    switch (walker.phase) {
      case "walk": {
        const remaining = walker.target - walker.s;
        const stride = walker.speed * dt;
        if (Math.abs(remaining) > stride) {
          walker.s += Math.sign(remaining) * stride;
          return stride;
        }
        walker.s = walker.target;
        if (walker.heading) {
          walker.phase = "wait";
          walker.timer = 0;
        } else {
          this.plan(walker);
        }
        return Math.abs(remaining);
      }
      case "pause":
        walker.timer -= dt;
        if (walker.timer <= 0) this.plan(walker);
        return 0;
      case "wait":
        if (!this.carNear(walker, threats)) {
          walker.phase = "cross";
          walker.progress = 0;
          walker.check = 0;
          walker.hurry = false;
          return 0;
        }
        walker.timer += dt;
        if (walker.timer < GIVE_UP_SECONDS) return 0;
        walker.heading = false;
        walker.dir = walker.dir === 1 ? -1 : 1;
        this.plan(walker);
        return 0;
      case "cross": {
        walker.check -= dt;
        if (walker.check <= 0) {
          walker.check = CROSS_CHECK_SECONDS;
          walker.hurry = this.carComing(walker, threats);
        }
        const width = 2 * walker.lane.out;
        const speed = HURRY_SPEED * (walker.hurry ? HURRY_FACTOR : 1);
        const stride = Math.min(speed * dt, width - walker.progress);
        walker.progress += stride;
        if (walker.progress >= width) this.land(walker);
        return stride;
      }
    }
  }

  private land(walker: Walker): void {
    const { segment, side, band } = walker.lane;
    walker.lane = this.crowd.lane(segment, side === 1 ? -1 : 1, band, walker.crossAt)!;
    walker.s = walker.crossAt;
    walker.heading = false;
    this.plan(walker);
  }

  private carNear(walker: Walker, threats: readonly Mover[]): boolean {
    const centre = this.crowd.point(walker.lane.segment, walker.crossAt, 0, this.centre);
    return threats.some((car) => Math.hypot(car.x - centre.x, car.y - centre.y) < CAR_CLEARANCE);
  }

  private carComing(walker: Walker, threats: readonly Mover[]): boolean {
    const at = this.crowd.point(
      walker.lane.segment,
      walker.crossAt,
      this.offset(walker),
      this.centre,
    );
    return threats.some((car) => impactSeconds(at.x, at.y, car) < CROSS_WARNING_SECONDS);
  }

  private random(walker: Walker, salt: number): number {
    return hash01(walker.spot.id * 31 + walker.leg * 1_000_003 + salt);
  }

  private plan(walker: Walker): void {
    walker.leg += 1;
    const roll = this.random(walker, 0);
    if (roll < PAUSE_CHANCE) {
      walker.phase = "pause";
      walker.timer = PAUSE_MIN + this.random(walker, 1) * PAUSE_SPAN;
      return;
    }
    if (roll < PAUSE_CHANCE + CROSS_CHANCE && this.headForCrossing(walker)) return;
    const { from, to } = walker.lane;
    if (this.random(walker, 2) < TURN_CHANCE) walker.dir = walker.dir === 1 ? -1 : 1;
    const distance = LEG_MIN + this.random(walker, 3) * LEG_SPAN;
    let target = clamp(walker.s + walker.dir * distance, from, to);
    if (Math.abs(target - walker.s) < 0.5) {
      walker.dir = walker.dir === 1 ? -1 : 1;
      target = clamp(walker.s + walker.dir * distance, from, to);
    }
    walker.phase = "walk";
    walker.target = target;
  }

  private headForCrossing(walker: Walker): boolean {
    const { crossings } = walker.lane;
    if (crossings.length === 0) return false;
    const crossAt =
      this.random(walker, 4) < JAYWALK_SHARE
        ? (this.midBlock(walker) ?? this.atZebra(walker))
        : this.atZebra(walker);
    walker.crossAt = crossAt;
    walker.target = crossAt;
    walker.heading = true;
    walker.phase = "walk";
    walker.dir = crossAt > walker.s ? 1 : crossAt < walker.s ? -1 : walker.dir;
    return true;
  }

  private midBlock(walker: Walker): number | undefined {
    const { from, to, crossings } = walker.lane;
    const s = from + GROUP_HALF_WIDTH + this.random(walker, 5) * (to - from - 2 * GROUP_HALF_WIDTH);
    if (crossings.some((zebra) => Math.abs(zebra - s) < ZEBRA_KEEPOUT)) return undefined;
    return this.crowd.crossable(walker.lane, s) ? s : undefined;
  }

  private atZebra(walker: Walker): number {
    const { crossings } = walker.lane;
    let zebra = crossings[0]!;
    for (const crossing of crossings) {
      if (Math.abs(crossing - walker.s) < Math.abs(zebra - walker.s)) zebra = crossing;
    }
    const spread = zebra + (this.random(walker, 6) - 0.5) * ZEBRA_SPREAD;
    return this.crowd.crossable(walker.lane, spread) ? spread : zebra;
  }
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}
