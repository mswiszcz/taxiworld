import {
  BAND_WIDTH,
  CHAT_GAP,
  FIGURE_SCALE,
  FIGURE_WIDTH,
  GROUP_HALF_WIDTH,
  MEMBER_GAP,
  hash01,
  leashed,
  type CrowdSpot,
  type CrowdSpots,
  type Lane,
  type Point,
} from "./crowd.ts";
import { CLIP_STRIDE, gaitClip, nextGait, type Gait } from "./crowdMotion.ts";
import { MOVING_SPEED, impactSeconds, type Mover } from "./crowdMood.ts";
import { ZEBRA_LENGTH } from "./streetMarkings.ts";

export type WalkPhase = "walk" | "pause" | "wait" | "cross";

export interface Walker {
  readonly spot: CrowdSpot;
  readonly radius: number;
  readonly pace: number;
  lane: Lane;
  phase: WalkPhase;
  s: number;
  shift: number;
  dir: 1 | -1;
  target: number;
  timer: number;
  leg: number;
  heading: boolean;
  crossAt: number;
  across: number;
  goal: number;
  speed: number;
  rate: number;
  clock: number;
  stuck: number;
  travelled: number;
  cycles: number[];
  gait: Gait;
  gaitHeld: number;
  intent: number;
  stepping: number;
  hold: number;
  check: number;
  hurry: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
}

export interface Placement extends Point {
  yaw: number;
}

export const JAYWALK_SHARE = 1 / 40;
export const RUN_SHARE = 0.1;
const BODY_RADIUS = (FIGURE_WIDTH * FIGURE_SCALE) / 2;
const DISC_GAP = 0.1;
const STUCK_SECONDS = 3;
const CAR_CLEARANCE = 25;
const CLEAR_SECONDS = 6;
const LOOK_WAIT = 1.5;
const LOOK_WAIT_SPAN = 2;
export const HURRY_SPEED = 2.4;
const HURRY_FACTOR = 2;
const CROSS_CHECK_SECONDS = 0.25;
const CROSS_WARNING_SECONDS = 2;
const GIVE_UP_SECONDS = 30;
const QUEUE_LIMIT = 2;
const KERB_TOLERANCE = 0.05;

const PACES: Readonly<Record<Gait, readonly [number, number]>> = {
  stroll: [0.7, 0.9],
  walk: [1.15, 1.45],
  brisk: [1.65, 1.95],
  run: [3.2, 4],
};
const SINGLE_STROLL = 0.35;
const SINGLE_WALK = 0.7;
const GROUP_STROLL = 0.45;
const WOBBLE = 0.06;
const WOBBLE_RATE = 0.9;
const ACCELERATION = 3;
const SIDESTEP_SHARE = 0.6;
const SIDESTEP_MIN = 0.8;
const LOOK_MIN = 1;
const LOOK_SECONDS = 1.2;
const FOLLOW_GAP = 0.5;
const ONCOMING_SPEED = 0.2;
const STALL_SHARE = 0.25;
const PAUSE_CHANCE = 0.3;
const CROSS_CHANCE = 0.08;
const TURN_CHANCE = 0.25;
const PAUSE_MIN = 1;
const PAUSE_SPAN = 3;
const LEG_MIN = 4;
const LEG_SPAN = 16;
const ZEBRA_KEEPOUT = 6;
const HUDDLE_DEPTH = (CHAT_GAP * Math.sqrt(3)) / 2;
const HUDDLE_FACING = 0.2;
const ZEBRA_SPREAD = ZEBRA_LENGTH - 2 * GROUP_HALF_WIDTH;
export const RECULL_DISTANCE = 8;
export const MAX_FRAME = 0.1;
const GAIT_RATE = 6;
const CELL = 8;
const BUCKETS = 1024;
const WIDEST = discRadius(3);
const FASTEST = HURRY_SPEED * HURRY_FACTOR;
const MAX_STEP = Math.hypot(FASTEST, SIDESTEP_SHARE * FASTEST) * MAX_FRAME;

export function paceBand(spotId: number, size: number): Gait {
  const roll = hash01(spotId * 31 + 13);
  if (size > 1) return roll < GROUP_STROLL ? "stroll" : "walk";
  if (roll < RUN_SHARE) return "run";
  return roll < SINGLE_STROLL ? "stroll" : roll < SINGLE_WALK ? "walk" : "brisk";
}

export function paceOf(spotId: number, size: number): number {
  const [low, high] = PACES[paceBand(spotId, size)];
  return low + hash01(spotId * 31 + 14) * (high - low);
}

function discRadius(size: number): number {
  const span =
    size === 2
      ? Math.max(MEMBER_GAP, CHAT_GAP) / 2
      : size === 3
        ? Math.max(MEMBER_GAP, CHAT_GAP / Math.sqrt(3))
        : 0;
  return span + BODY_RADIUS;
}

export class Walkers {
  readonly active: Walker[] = [];
  private readonly byId = new Map<number, Walker>();
  private readonly centre: Point = { x: 0, y: 0 };
  private readonly probe: Point = { x: 0, y: 0 };
  private readonly found: Walker[] = [];
  private readonly heads = new Int32Array(BUCKETS);
  private links = new Int32Array(0);
  private lastX = Infinity;
  private lastY = Infinity;
  private blocker: Walker | undefined;
  private blockLateral = 0;
  private blockAlong = 0;
  private blockNeed = 0;
  private aheadX = 0;
  private aheadY = 0;

  constructor(
    private readonly crowd: CrowdSpots,
    private readonly radius: number,
    private readonly limit: number,
    private readonly leashRate: number,
  ) {}

  update(x: number, y: number, frame: number, threats: readonly Mover[]): void {
    const dt = Math.min(frame, MAX_FRAME);
    if (Math.hypot(x - this.lastX, y - this.lastY) >= RECULL_DISTANCE) this.recull(x, y);
    else this.index();
    for (const walker of this.active) {
      walker.clock += dt;
      const fromX = walker.x;
      const fromY = walker.y;
      if (walker.hold > 0) walker.hold -= dt;
      else this.step(walker, dt, threats);
      this.locate(walker);
      const moved = Math.hypot(walker.x - fromX, walker.y - fromY);
      walker.travelled += moved;
      const { members } = walker.spot;
      for (let k = 0; k < members.length; k++) {
        walker.cycles[k]! += moved / CLIP_STRIDE[gaitClip(walker.gait, members[k]!)];
      }
      const blend = Math.min(1, GAIT_RATE * dt);
      if (dt > 0) {
        walker.vx = (walker.x - fromX) / dt;
        walker.vy = (walker.y - fromY) / dt;
        walker.rate += (moved / dt - walker.rate) * blend;
      }
      walker.gaitHeld += dt;
      const gait = moved > 0 ? nextGait(walker.gait, walker.gaitHeld, walker.intent) : walker.gait;
      if (gait !== walker.gait) {
        walker.gait = gait;
        walker.gaitHeld = 0;
      }
      walker.stepping += ((moved > 0 ? 1 : 0) - walker.stepping) * blend;
    }
  }

  hold(walker: Walker, seconds: number): void {
    walker.hold = Math.max(walker.hold, seconds);
  }

  place(walker: Walker, member: number, out: Placement): Placement {
    const { lane } = walker;
    const size = walker.spot.members.length;
    const lateral = (member - (size - 1) / 2) * MEMBER_GAP;
    const seg = this.crowd.segment(lane.segment);
    if (walker.phase === "cross" || walker.phase === "wait") {
      this.crowd.point(lane.segment, walker.s + lateral, this.offset(walker), out);
      out.yaw = Math.atan2(-lane.side * seg.tx, lane.side * seg.ty);
      return out;
    }
    const chat = 1 - walker.stepping;
    const huddle = size === 3 ? chat : 0;
    const depth = (lateral === 0 ? -2 : 1) * (HUDDLE_DEPTH / 3) * huddle;
    const along =
      size === 2
        ? walker.s + (member - 0.5) * (MEMBER_GAP + (CHAT_GAP - MEMBER_GAP) * chat)
        : size === 3
          ? walker.s + (member - 1) * (MEMBER_GAP + (CHAT_GAP / 2 - MEMBER_GAP) * huddle)
          : walker.s;
    this.crowd.point(lane.segment, along, this.offset(walker) + lane.side * depth, out);
    const toward = walker.phase === "pause" && lateral !== 0 ? -Math.sign(lateral) : walker.dir;
    out.yaw = Math.atan2(toward * seg.ty, toward * seg.tx);
    if (walker.phase !== "pause" || huddle < HUDDLE_FACING) return out;
    const centre = this.crowd.point(lane.segment, walker.s, this.offset(walker), this.centre);
    out.yaw = Math.atan2(centre.y - out.y, centre.x - out.x);
    return out;
  }

  private offset(walker: Walker): number {
    const { side, out } = walker.lane;
    return walker.phase === "cross" ? walker.across : side * out + walker.shift;
  }

  private locate(walker: Walker): void {
    this.crowd.point(walker.lane.segment, walker.s, this.offset(walker), walker);
  }

  private recull(x: number, y: number): void {
    const previousX = this.lastX;
    const previousY = this.lastY;
    this.lastX = x;
    this.lastY = y;
    const spots = this.crowd.near(x, y, this.radius, this.limit);
    const keep = new Set<number>();
    const fresh: CrowdSpot[] = [];
    this.active.length = 0;
    for (const spot of spots) {
      keep.add(spot.id);
      const walker = this.byId.get(spot.id);
      if (walker) this.active.push(walker);
      else if (Math.hypot(spot.x - previousX, spot.y - previousY) > this.radius) fresh.push(spot);
    }
    for (const id of this.byId.keys()) if (!keep.has(id)) this.byId.delete(id);
    if (this.links.length < spots.length) this.links = new Int32Array(spots.length);
    this.index();
    for (const spot of fresh) {
      const walker = this.spawn(spot);
      if (!walker || !this.roomy(walker)) continue;
      this.byId.set(spot.id, walker);
      this.insert(this.active.push(walker) - 1);
    }
  }

  private index(): void {
    this.heads.fill(-1);
    for (let i = 0; i < this.active.length; i++) this.insert(i);
  }

  private insert(i: number): void {
    const walker = this.active[i]!;
    const bucket = cellBucket(Math.floor(walker.x / CELL), Math.floor(walker.y / CELL));
    this.links[i] = this.heads[bucket]!;
    this.heads[bucket] = i;
  }

  private nearby(x: number, y: number, reach: number): Walker[] {
    const found = this.found;
    found.length = 0;
    const x1 = Math.floor((x + reach) / CELL);
    const y1 = Math.floor((y + reach) / CELL);
    for (let cx = Math.floor((x - reach) / CELL); cx <= x1; cx++) {
      for (let cy = Math.floor((y - reach) / CELL); cy <= y1; cy++) {
        for (let i = this.heads[cellBucket(cx, cy)]!; i >= 0; i = this.links[i]!) {
          found.push(this.active[i]!);
        }
      }
    }
    return found;
  }

  private roomy(walker: Walker): boolean {
    for (const other of this.nearby(
      walker.x,
      walker.y,
      walker.radius + WIDEST + DISC_GAP + MAX_STEP,
    )) {
      const need = walker.radius + other.radius + DISC_GAP;
      if (Math.hypot(other.x - walker.x, other.y - walker.y) < need) return false;
    }
    return true;
  }

  private clear(walker: Walker, x: number, y: number): boolean {
    for (const other of this.nearby(x, y, walker.radius + WIDEST + DISC_GAP + MAX_STEP)) {
      if (other === walker) continue;
      const need = walker.radius + other.radius + DISC_GAP;
      const after = Math.hypot(other.x - x, other.y - y);
      if (after >= need) continue;
      if (after < Math.hypot(other.x - walker.x, other.y - walker.y)) return false;
    }
    return true;
  }

  private spawn(spot: CrowdSpot): Walker | undefined {
    const lane = this.crowd.lane(spot.segment, spot.side, spot.band, spot.s);
    if (!lane) return undefined;
    const tethered = leashed(spot.id, this.leashRate);
    const size = spot.members.length;
    return {
      spot,
      radius: discRadius(size),
      pace: paceOf(spot.id, size),
      lane,
      phase: "pause",
      s: spot.s,
      shift: 0,
      dir: tethered || hash01(spot.id + 11) < 0.5 ? 1 : -1,
      target: spot.s,
      timer: tethered ? Infinity : hash01(spot.id + 12) * PAUSE_SPAN,
      leg: 0,
      heading: false,
      crossAt: 0,
      across: 0,
      goal: 0,
      speed: 0,
      rate: 0,
      clock: 0,
      stuck: 0,
      travelled: 0,
      cycles: spot.members.map(() => 0),
      gait: "walk",
      gaitHeld: 0,
      intent: 0,
      stepping: 0,
      hold: 0,
      check: 0,
      hurry: false,
      x: spot.x,
      y: spot.y,
      vx: 0,
      vy: 0,
    };
  }

  private step(walker: Walker, dt: number, threats: readonly Mover[]): void {
    switch (walker.phase) {
      case "walk":
        this.stroll(walker, dt);
        return;
      case "pause":
        walker.timer -= dt;
        if (walker.timer <= 0) this.plan(walker);
        return;
      case "wait":
        if (this.makeWay(walker, dt)) return;
        walker.timer += dt;
        if (
          walker.timer >= LOOK_WAIT + this.random(walker, 7) * LOOK_WAIT_SPAN &&
          !this.carNear(walker, threats) &&
          this.crossingClear(walker)
        ) {
          walker.across = this.offset(walker);
          walker.goal = this.kerbGoal(walker);
          walker.phase = "cross";
          walker.shift = 0;
          walker.stuck = 0;
          walker.check = 0;
          walker.hurry = false;
          return;
        }
        if (walker.timer < GIVE_UP_SECONDS) return;
        walker.heading = false;
        walker.dir = walker.dir === 1 ? -1 : 1;
        this.plan(walker);
        return;
      case "cross": {
        walker.check -= dt;
        if (walker.check <= 0) {
          walker.check = CROSS_CHECK_SECONDS;
          walker.hurry = this.carComing(walker, threats);
        }
        this.crossStep(walker, dt, HURRY_SPEED * (walker.hurry ? HURRY_FACTOR : 1));
        return;
      }
    }
  }

  private stroll(walker: Walker, dt: number): void {
    const remaining = walker.target - walker.s;
    const sign = remaining < 0 ? -1 : 1;
    let wanted = walker.pace * (1 + WOBBLE * Math.sin(walker.clock * WOBBLE_RATE + walker.spot.id));
    const { segment, side, out } = walker.lane;
    const nearest = this.kerbBand(segment, side, walker.s);
    const kerb = this.crowd.laneOut(segment, nearest < 0 ? walker.lane.band : nearest);
    const kerbside = walker.heading ? side * (kerb - out) : 0;
    let aside = kerbside;
    let queued = false;
    const seg = this.crowd.segment(segment);
    if (this.findBlocker(walker, sign * seg.tx, sign * seg.ty, walker.speed)) {
      const blocker = this.blocker!;
      queued = walker.heading && (blocker.heading || blocker.phase === "cross");
      const passing = queued ? undefined : this.passingShift(walker, sign);
      if (passing !== undefined) aside = passing;
      else if (this.blockAlong < this.blockNeed + FOLLOW_GAP) {
        wanted = Math.min(wanted, Math.max(0, this.blockerSpeed()));
      }
    }
    walker.intent = wanted;
    const change = Math.max(-ACCELERATION * dt, Math.min(ACCELERATION * dt, wanted - walker.speed));
    walker.speed = Math.max(0, walker.speed + change);
    const along = sign * Math.min(walker.speed * dt, Math.abs(remaining));
    const reach = Math.max(SIDESTEP_MIN, SIDESTEP_SHARE * walker.pace) * dt;
    const sideways = Math.max(-reach, Math.min(reach, aside - walker.shift));
    const fromX = walker.x;
    const fromY = walker.y;
    if (!this.move(walker, along, sideways) && !this.move(walker, along, 0)) {
      this.move(walker, 0, sideways);
    }
    const moved = Math.hypot(walker.x - fromX, walker.y - fromY);
    const stalled = moved < STALL_SHARE * walker.pace * dt;
    walker.stuck = stalled ? walker.stuck + dt : 0;
    walker.timer = stalled && queued ? walker.timer + dt : 0;
    if (walker.timer >= GIVE_UP_SECONDS || (walker.stuck >= STUCK_SECONDS && !queued)) {
      this.turnBack(walker);
      return;
    }
    if (walker.s !== walker.target) return;
    if (walker.heading && Math.abs(kerbside - walker.shift) > KERB_TOLERANCE) return;
    if (walker.heading) {
      walker.phase = "wait";
      walker.timer = 0;
      walker.speed = 0;
    } else {
      this.plan(walker);
    }
  }

  private crossStep(walker: Walker, dt: number, speed: number): void {
    const { segment, side } = walker.lane;
    const seg = this.crowd.segment(segment);
    const room = GROUP_HALF_WIDTH - (walker.radius - BODY_RADIUS);
    walker.intent = speed;
    let aside = walker.crossAt;
    if (this.findBlocker(walker, side * seg.ty, -side * seg.tx, speed)) {
      const blocked = walker.s + side * this.blockLateral;
      const turn = side * (this.blockerSpeed() < -ONCOMING_SPEED ? -1 : 1);
      const preferred = blocked + turn * this.blockNeed;
      const other = blocked - turn * this.blockNeed;
      if (Math.abs(preferred - walker.crossAt) <= room) aside = preferred;
      else if (Math.abs(other - walker.crossAt) <= room) aside = other;
      else aside = walker.s;
    }
    const forward = Math.min(speed * dt, side * (walker.across - walker.goal));
    const reach = Math.max(SIDESTEP_MIN, SIDESTEP_SHARE * speed) * dt;
    const sideways = Math.max(-reach, Math.min(reach, aside - walker.s));
    const before = walker.across;
    if (!this.moveAcross(walker, forward, sideways) && !this.moveAcross(walker, forward, 0)) {
      this.moveAcross(walker, 0, sideways);
    }
    walker.stuck = walker.across !== before ? 0 : walker.stuck + dt;
    if (walker.across === walker.goal) this.arrive(walker);
    else if (walker.stuck >= STUCK_SECONDS) this.turnAcross(walker);
  }

  private moveAcross(walker: Walker, forward: number, sideways: number): boolean {
    if (forward === 0 && sideways === 0) return false;
    const across = walker.across - walker.lane.side * forward;
    const s = walker.s + sideways;
    const at = this.crowd.point(walker.lane.segment, s, across, this.probe);
    if (!this.clear(walker, at.x, at.y)) return false;
    walker.across = across;
    walker.s = s;
    walker.x = at.x;
    walker.y = at.y;
    return true;
  }

  private move(walker: Walker, along: number, sideways: number): boolean {
    if (along === 0 && sideways === 0) return false;
    const s = walker.s + along;
    const shift = walker.shift + sideways;
    const { segment, side, out } = walker.lane;
    const offset = side * out + shift;
    if (shift !== 0 && !this.walkable(walker.lane, offset, s)) return false;
    const at = this.crowd.point(segment, s, offset, this.probe);
    if (!this.clear(walker, at.x, at.y)) return false;
    walker.s = s;
    walker.shift = shift;
    walker.x = at.x;
    walker.y = at.y;
    return true;
  }

  private walkable(lane: Lane, offset: number, s: number): boolean {
    const band = (lane.side * offset - this.crowd.laneOut(lane.segment, 0)) / BAND_WIDTH;
    if (band < 0 || band > this.crowd.bands - 1) return false;
    const low = Math.floor(band);
    const high = Math.ceil(band);
    if (!this.crowd.lane(lane.segment, lane.side, low, s)) return false;
    return high === low || this.crowd.lane(lane.segment, lane.side, high, s) !== undefined;
  }

  private findBlocker(walker: Walker, ax: number, ay: number, speed: number): boolean {
    const look = LOOK_MIN + speed * LOOK_SECONDS;
    this.aheadX = ax;
    this.aheadY = ay;
    this.blocker = undefined;
    const reach = walker.radius + WIDEST + DISC_GAP + MAX_STEP + look;
    for (const other of this.nearby(walker.x, walker.y, reach)) {
      if (other === walker) continue;
      const dx = other.x - walker.x;
      const dy = other.y - walker.y;
      const along = dx * ax + dy * ay;
      const lateral = dy * ax - dx * ay;
      const need = walker.radius + other.radius + DISC_GAP;
      if (along <= 0 || along > need + look || Math.abs(lateral) >= need) continue;
      if (this.blocker && along >= this.blockAlong) continue;
      this.blocker = other;
      this.blockAlong = along;
      this.blockLateral = lateral;
      this.blockNeed = need;
    }
    return this.blocker !== undefined;
  }

  private blockerSpeed(): number {
    const other = this.blocker!;
    return other.vx * this.aheadX + other.vy * this.aheadY;
  }

  private passingShift(walker: Walker, sign: number): number | undefined {
    const home = walker.lane.side * walker.lane.out;
    const blockerOffset = home + walker.shift + sign * this.blockLateral;
    const oncoming = this.blockerSpeed() < -ONCOMING_SPEED;
    const side = oncoming ? -sign : sign;
    const preferred = blockerOffset + side * this.blockNeed;
    if (this.walkable(walker.lane, preferred, walker.s)) return preferred - home;
    const other = blockerOffset - side * this.blockNeed;
    return this.walkable(walker.lane, other, walker.s) ? other - home : undefined;
  }

  private turnBack(walker: Walker): void {
    walker.stuck = 0;
    walker.heading = false;
    walker.dir = walker.dir === 1 ? -1 : 1;
    walker.target = clamp(walker.s + walker.dir * LEG_MIN, walker.lane.from, walker.lane.to);
    walker.phase = "walk";
    if (Math.abs(walker.target - walker.s) < 0.5) this.plan(walker);
  }

  private crossingClear(walker: Walker): boolean {
    const { segment, side } = walker.lane;
    const kerb = this.crowd.laneOut(segment, 0);
    const landing = this.crowd.point(segment, walker.s, -side * kerb, this.probe);
    const reach = walker.radius + WIDEST + DISC_GAP;
    for (const other of this.nearby(landing.x, landing.y, reach)) {
      if (other === walker) continue;
      const need = walker.radius + other.radius + DISC_GAP;
      if (Math.hypot(other.x - landing.x, other.y - landing.y) < need) return false;
    }
    const middle = this.crowd.point(segment, walker.s, 0, this.probe);
    for (const other of this.nearby(middle.x, middle.y, kerb + reach)) {
      if (other.phase !== "cross" || other.lane.segment !== segment || other.lane.side === side) {
        continue;
      }
      if (Math.abs(other.s - walker.s) < walker.radius + other.radius + DISC_GAP) return false;
    }
    return true;
  }

  private makeWay(walker: Walker, dt: number): boolean {
    const { segment, side } = walker.lane;
    const reach = walker.radius + WIDEST + DISC_GAP;
    let incoming = false;
    for (const other of this.nearby(walker.x, walker.y, reach + this.crowd.laneOut(segment, 0))) {
      if (other.phase !== "cross" || other.lane.segment !== segment || other.lane.side !== -side) {
        continue;
      }
      if (Math.abs(other.s - walker.s) < walker.radius + other.radius + DISC_GAP) incoming = true;
    }
    if (!incoming) return false;
    this.move(walker, 0, side * Math.max(SIDESTEP_MIN, SIDESTEP_SHARE * walker.pace) * dt);
    return true;
  }

  private turnAcross(walker: Walker): void {
    walker.lane = this.oppositeLane(walker);
    walker.goal = this.kerbGoal(walker);
    walker.stuck = 0;
  }

  private kerbBand(segment: number, side: 1 | -1, s: number, from = 0): number {
    for (let band = from; band < this.crowd.bands; band++) {
      if (this.crowd.lane(segment, side, band, s)) return band;
    }
    return -1;
  }

  private kerbGoal(walker: Walker): number {
    return -walker.lane.side * this.crowd.laneOut(walker.lane.segment, 0);
  }

  private arrive(walker: Walker): void {
    const { segment, side } = walker.lane;
    const band = Math.round((Math.abs(walker.goal) - this.crowd.laneOut(segment, 0)) / BAND_WIDTH);
    const next = this.kerbBand(segment, side === 1 ? -1 : 1, walker.s, band);
    if (next < 0 || next === band) this.land(walker);
    else walker.goal = -side * this.crowd.laneOut(segment, next);
  }

  private oppositeLane(walker: Walker): Lane {
    const { segment, side, band } = walker.lane;
    const opposite = side === 1 ? -1 : 1;
    return (
      this.crowd.lane(segment, opposite, band, walker.s) ??
      this.crowd.lane(segment, opposite, band, walker.crossAt)!
    );
  }

  private land(walker: Walker): void {
    walker.lane = this.oppositeLane(walker);
    walker.shift = walker.across - walker.lane.side * walker.lane.out;
    walker.heading = false;
    this.plan(walker);
  }

  private carNear(walker: Walker, threats: readonly Mover[]): boolean {
    const { segment, out } = walker.lane;
    for (const offset of [-out, 0, out]) {
      const at = this.crowd.point(segment, walker.crossAt, offset, this.centre);
      for (const car of threats) {
        if (Math.hypot(car.vx, car.vy) < MOVING_SPEED) continue;
        if (Math.hypot(car.x - at.x, car.y - at.y) < CAR_CLEARANCE) return true;
        if (impactSeconds(at.x, at.y, car) < CLEAR_SECONDS) return true;
      }
    }
    return false;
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
    walker.stuck = 0;
    const roll = this.random(walker, 0);
    const stops = roll < PAUSE_CHANCE;
    if (stops && walker.spot.members.length > 1) {
      walker.phase = "pause";
      walker.speed = 0;
      walker.timer = PAUSE_MIN + this.random(walker, 1) * PAUSE_SPAN;
      return;
    }
    if (!stops && roll < PAUSE_CHANCE + CROSS_CHANCE && this.headForCrossing(walker)) return;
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
    const zebra = this.nearestZebra(walker);
    if (this.queueNear(walker, zebra, () => ZEBRA_LENGTH).length >= QUEUE_LIMIT) return false;
    const atZebra = this.queueSlot(walker, this.atZebra(walker, zebra), zebra);
    if (atZebra === undefined) return false;
    const jaywalk = this.random(walker, 4) < JAYWALK_SHARE ? this.midBlock(walker) : undefined;
    const crossAt = jaywalk === undefined ? atZebra : this.queueSlot(walker, jaywalk);
    if (crossAt === undefined) return false;
    walker.crossAt = crossAt;
    walker.target = crossAt;
    walker.heading = true;
    walker.phase = "walk";
    walker.dir = crossAt > walker.s ? 1 : crossAt < walker.s ? -1 : walker.dir;
    return true;
  }

  private queueSlot(walker: Walker, crossAt: number, zebra?: number): number | undefined {
    const queue = this.queueNear(walker, crossAt, () => ZEBRA_LENGTH);
    const slots = [crossAt];
    for (const other of queue) {
      const gap = walker.radius + other.radius + DISC_GAP;
      const toward = walker.s < other.crossAt ? -1 : 1;
      slots.push(other.crossAt + toward * gap, other.crossAt - toward * gap);
    }
    return slots.find(
      (slot) =>
        (zebra === undefined || Math.abs(slot - zebra) <= ZEBRA_LENGTH / 2) &&
        this.crowd.crossable(walker.lane, slot) &&
        this.queueNear(walker, slot, (other) => walker.radius + other.radius + DISC_GAP).length ===
          0,
    );
  }

  private queueNear(walker: Walker, s: number, reach: (other: Walker) => number): Walker[] {
    const { segment, side } = walker.lane;
    return this.active.filter(
      (other) =>
        other !== walker &&
        other.heading &&
        other.lane.segment === segment &&
        other.lane.side === side &&
        Math.abs(other.crossAt - s) < reach(other),
    );
  }

  private midBlock(walker: Walker): number | undefined {
    const { from, to, crossings } = walker.lane;
    const s = from + GROUP_HALF_WIDTH + this.random(walker, 5) * (to - from - 2 * GROUP_HALF_WIDTH);
    if (crossings.some((zebra) => Math.abs(zebra - s) < ZEBRA_KEEPOUT)) return undefined;
    return this.crowd.crossable(walker.lane, s) ? s : undefined;
  }

  private nearestZebra(walker: Walker): number {
    const { crossings } = walker.lane;
    let zebra = crossings[0]!;
    for (const crossing of crossings) {
      if (Math.abs(crossing - walker.s) < Math.abs(zebra - walker.s)) zebra = crossing;
    }
    return zebra;
  }

  private atZebra(walker: Walker, zebra: number): number {
    const spread = zebra + (this.random(walker, 6) - 0.5) * ZEBRA_SPREAD;
    return this.crowd.crossable(walker.lane, spread) ? spread : zebra;
  }
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

function cellBucket(cx: number, cy: number): number {
  return (Math.imul(cx, 73_856_093) ^ Math.imul(cy, 19_349_663)) & (BUCKETS - 1);
}
