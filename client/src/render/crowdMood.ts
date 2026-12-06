import { TELEPORT_DISTANCE } from "../net/interpolation.ts";
import { FIGURE_SCALE } from "./crowd.ts";

export type Mood = "idle" | "chat" | "walk" | "cheer" | "scatter" | "hail" | "leap";

export interface Mover {
  x: number;
  y: number;
  vx: number;
  vy: number;
  heading: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface Reaction {
  mood: Mood;
  age: number;
  dx: number;
  dy: number;
  lift: number;
  stride: number;
  remaining: number;
  facing: number | undefined;
}

export interface FigurePose {
  lift: number;
  armLeft: number;
  armRight: number;
  stride: number;
}

export interface CustomerCue {
  mood: Extract<Mood, "hail" | "idle">;
  facesCab: boolean;
  ring: boolean;
  marker: boolean;
}

export const CHEER_RADIUS = 35;
export const MOVING_SPEED = 0.5;
export const DODGE_LOOKAHEAD = 1.2;
export const LEAP_SECONDS = 0.5;
export const RECOVER_SECONDS = 0.6;
export const LEAP_MIN = 2;
export const LEAP_MAX = 4;
export const PERSON_WALL_RADIUS = 0.35 * FIGURE_SCALE;
export const STRIDE_CYCLE = 1.4;
export const LEG_SWING = 0.45;

export const CAR_HALF_LENGTH = 2.2;
export const CAR_HALF_WIDTH = 1;
const DANGER_MARGIN = 0.25;
const PUSH_MARGIN = 0.4;
const PUSH_HALF_LENGTH = CAR_HALF_LENGTH + PUSH_MARGIN;
const PUSH_HALF_WIDTH = CAR_HALF_WIDTH + PUSH_MARGIN;
export const PUSH_RADIUS = Math.hypot(PUSH_HALF_LENGTH, PUSH_HALF_WIDTH);
const PUSH_EXIT = 0.05;
const CLEAR_LATERAL = 3.4;
const SHORT_LEAPS = [4, 3, 2, 1];
const LEAP_HEIGHT = 1.1;
const LEAP_SPLIT = 0.6;
const RETURN_SPEED = 1.6;
const HOP_SECONDS = 0.5;
const HAIL_CYCLE = 1.6;
const WALK_BOB = 0.05;
const HAILING: CustomerCue = { mood: "hail", facesCab: true, ring: true, marker: true };
const STANDING: CustomerCue = { mood: "idle", facesCab: false, ring: false, marker: false };

export function customerCue(carrying: boolean): CustomerCue {
  return carrying ? STANDING : HAILING;
}

export function moodFor(x: number, y: number, cab: Mover, cheering: boolean): Mood {
  return cheering && Math.hypot(x - cab.x, y - cab.y) < CHEER_RADIUS ? "cheer" : "idle";
}

export function strideAngle(distance: number, gait: number): number {
  return LEG_SWING * gait * Math.sin((distance / STRIDE_CYCLE) * Math.PI * 2);
}

export function lookaheadSeconds(speed: number): number {
  return Math.max(DODGE_LOOKAHEAD, (3 + 0.15 * speed) / speed);
}

export function impactSeconds(x: number, y: number, car: Mover): number {
  const speed = Math.hypot(car.vx, car.vy);
  if (speed < MOVING_SPEED) return Infinity;
  const dx = x - car.x;
  const dy = y - car.y;
  const cos = Math.cos(car.heading);
  const sin = Math.sin(car.heading);
  const along = dx * cos + dy * sin;
  const across = dy * cos - dx * sin;
  const forward = car.vx * cos + car.vy * sin;
  const sideways = car.vy * cos - car.vx * sin;
  const nose = CAR_HALF_LENGTH + DANGER_MARGIN;
  const side = CAR_HALF_WIDTH + DANGER_MARGIN;
  let enter = 0;
  let exit = Infinity;
  for (const [offset, velocity, extent] of [
    [along, forward, nose],
    [across, sideways, side],
  ] as const) {
    if (Math.abs(velocity) < 1e-6) {
      if (Math.abs(offset) >= extent) return Infinity;
      continue;
    }
    const first = (offset - extent) / velocity;
    const last = (offset + extent) / velocity;
    enter = Math.max(enter, Math.min(first, last));
    exit = Math.min(exit, Math.max(first, last));
  }
  return enter < exit ? enter : Infinity;
}

export function carsNear(
  x: number,
  y: number,
  radius: number,
  cars: readonly Mover[],
  out: Mover[],
): Mover[] {
  out.length = 0;
  for (const car of cars) {
    const dx = car.x - x;
    const dy = car.y - y;
    if (dx * dx + dy * dy <= radius * radius) out.push(car);
  }
  return out;
}

export function escapeCars(x: number, y: number, cars: readonly Mover[], out: Point): Point {
  out.x = x;
  out.y = y;
  for (const car of cars) {
    const dx = out.x - car.x;
    const dy = out.y - car.y;
    if (dx * dx + dy * dy > PUSH_RADIUS * PUSH_RADIUS) continue;
    const cos = Math.cos(car.heading);
    const sin = Math.sin(car.heading);
    const along = dx * cos + dy * sin;
    const across = -dx * sin + dy * cos;
    if (Math.abs(along) >= PUSH_HALF_LENGTH || Math.abs(across) >= PUSH_HALF_WIDTH) continue;
    const alongSign = along < 0 ? -1 : 1;
    const acrossSign = across < 0 ? -1 : 1;
    const exitAlong = PUSH_HALF_LENGTH - Math.abs(along);
    const exitAcross = PUSH_HALF_WIDTH - Math.abs(across);
    let u = along;
    let v = across;
    if (exitAlong <= exitAcross) u = alongSign * (PUSH_HALF_LENGTH + PUSH_EXIT);
    else v = acrossSign * (PUSH_HALF_WIDTH + PUSH_EXIT);
    out.x = car.x + u * cos - v * sin;
    out.y = car.y + u * sin + v * cos;
  }
  return out;
}

export function trackMover(mover: Mover, x: number, y: number, dt: number): void {
  const dx = x - mover.x;
  const dy = y - mover.y;
  const teleported = Math.hypot(dx, dy) > TELEPORT_DISTANCE;
  if (dt > 0) {
    mover.vx = teleported ? 0 : dx / dt;
    mover.vy = teleported ? 0 : dy / dt;
  }
  mover.x = x;
  mover.y = y;
}

interface Leap {
  dirX: number;
  dirY: number;
  distance: number;
}

interface Dodge extends Leap {
  started: number;
  impact: number;
  fromX: number;
  fromY: number;
  back: number;
}

interface Threat {
  car: Mover;
  seconds: number;
}

function easeOut(t: number): number {
  return 1 - (1 - t) ** 3;
}

function dodgeSeconds(dodge: Dodge): number {
  return LEAP_SECONDS + RECOVER_SECONDS + dodge.back / RETURN_SPEED;
}

export class Reactions {
  private readonly dodges = new Map<number, Dodge>();

  constructor(private readonly isFree: (x: number, y: number) => boolean = () => true) {}

  react(
    id: number,
    x: number,
    y: number,
    cab: Mover,
    threats: readonly Mover[],
    time: number,
    cheering: boolean,
    out: Reaction = idleReaction(),
  ): Reaction {
    let dodge = this.dodges.get(id);
    if (dodge && time - dodge.started >= dodgeSeconds(dodge)) {
      this.dodges.delete(id);
      dodge = undefined;
    }
    if (dodge) this.pose(dodge, time - dodge.started, out);
    else rest(out, moodFor(x, y, cab, cheering));
    const threat = nearestThreat(x + out.dx, y + out.dy, threats);
    if (!threat) return out;
    if (dodge && out.mood !== "walk" && threat.seconds >= dodge.impact - (time - dodge.started)) {
      return out;
    }
    const next = this.dodge(id, x + out.dx, y + out.dy, out.dx, out.dy, threat, time);
    if (next) this.pose(next, 0, out);
    return out;
  }

  prune(time: number): void {
    for (const [id, dodge] of this.dodges) {
      if (time - dodge.started >= dodgeSeconds(dodge)) this.dodges.delete(id);
    }
  }

  private dodge(
    id: number,
    x: number,
    y: number,
    fromX: number,
    fromY: number,
    threat: Threat,
    time: number,
  ): Dodge | undefined {
    const { car } = threat;
    const speed = Math.hypot(car.vx, car.vy);
    const across = ((x - car.x) * car.vy - (y - car.y) * car.vx) / speed;
    const side = Math.sign(across) || (id % 2 === 0 ? 1 : -1);
    const wanted = Math.min(LEAP_MAX, Math.max(LEAP_MIN, CLEAR_LATERAL - Math.abs(across)));
    const leap = this.clearLeap(car, speed, side, across, x, y, wanted);
    if (!leap) return undefined;
    const { dirX, dirY, distance } = leap;
    const dodge: Dodge = {
      started: time,
      impact: threat.seconds,
      fromX,
      fromY,
      dirX,
      dirY,
      distance,
      back: Math.hypot(fromX + dirX * distance, fromY + dirY * distance),
    };
    this.dodges.set(id, dodge);
    return dodge;
  }

  private clearLeap(
    car: Mover,
    speed: number,
    side: number,
    across: number,
    x: number,
    y: number,
    wanted: number,
  ): Leap | undefined {
    const lateralX = car.vy / speed;
    const lateralY = -car.vx / speed;
    const awayDistances = [wanted, ...SHORT_LEAPS.filter((distance) => distance < wanted)];
    for (const distance of awayDistances) {
      const leap = this.clearOf(x, y, lateralX * side, lateralY * side, distance);
      if (leap) return leap;
    }
    if (LEAP_MAX - Math.abs(across) < PUSH_HALF_WIDTH) return undefined;
    return this.clearOf(x, y, -lateralX * side, -lateralY * side, LEAP_MAX);
  }

  private clearOf(
    x: number,
    y: number,
    dirX: number,
    dirY: number,
    distance: number,
  ): Leap | undefined {
    const midX = x + (dirX * distance) / 2;
    const midY = y + (dirY * distance) / 2;
    const landX = x + dirX * distance;
    const landY = y + dirY * distance;
    if (!this.isFree(midX, midY) || !this.isFree(landX, landY)) return undefined;
    return { dirX, dirY, distance };
  }

  private pose(dodge: Dodge, age: number, out: Reaction): void {
    const landX = dodge.fromX + dodge.dirX * dodge.distance;
    const landY = dodge.fromY + dodge.dirY * dodge.distance;
    out.age = age;
    out.remaining = dodgeSeconds(dodge) - age;
    if (age < LEAP_SECONDS) {
      const t = age / LEAP_SECONDS;
      const reach = dodge.distance * easeOut(t);
      out.mood = "scatter";
      out.dx = dodge.fromX + dodge.dirX * reach;
      out.dy = dodge.fromY + dodge.dirY * reach;
      out.lift = LEAP_HEIGHT * Math.sin(Math.PI * t);
      out.stride = LEAP_SPLIT;
      out.facing = Math.atan2(dodge.dirY, dodge.dirX);
      return;
    }
    out.lift = 0;
    if (age < LEAP_SECONDS + RECOVER_SECONDS) {
      out.mood = "scatter";
      out.dx = landX;
      out.dy = landY;
      out.stride = 0;
      out.facing = Math.atan2(dodge.dirY, dodge.dirX);
      return;
    }
    const walked = (age - LEAP_SECONDS - RECOVER_SECONDS) * RETURN_SPEED;
    const left = dodge.back > 0 ? Math.max(0, 1 - walked / dodge.back) : 0;
    out.mood = "walk";
    out.dx = landX * left;
    out.dy = landY * left;
    out.stride = strideAngle(walked, 1);
    out.facing = Math.atan2(-landY, -landX);
  }
}

function nearestThreat(x: number, y: number, threats: readonly Mover[]): Threat | undefined {
  let nearest: Threat | undefined;
  for (const car of threats) {
    const seconds = impactSeconds(x, y, car);
    const speed = Math.hypot(car.vx, car.vy);
    if (seconds < (nearest?.seconds ?? Infinity) && seconds <= lookaheadSeconds(speed)) {
      nearest = { car, seconds };
    }
  }
  return nearest;
}

export function idleReaction(): Reaction {
  return {
    mood: "idle",
    age: 0,
    dx: 0,
    dy: 0,
    lift: 0,
    stride: 0,
    remaining: 0,
    facing: undefined,
  };
}

function rest(out: Reaction, mood: Mood): void {
  out.mood = mood;
  out.age = 0;
  out.dx = 0;
  out.dy = 0;
  out.lift = 0;
  out.stride = 0;
  out.remaining = 0;
  out.facing = undefined;
}

function hop(cycle: number, height: number): number {
  return cycle < HOP_SECONDS ? Math.sin((Math.PI * cycle) / HOP_SECONDS) * height : 0;
}

export function facesCab(mood: Mood): boolean {
  return mood === "cheer";
}

export function figurePose(
  mood: Mood,
  time: number,
  phase: number,
  age = 0,
  out: FigurePose = { lift: 0, armLeft: 0, armRight: 0, stride: 0 },
  stride = 0,
): FigurePose {
  const t = time + phase;
  switch (mood) {
    case "cheer":
      return pose(
        out,
        Math.abs(Math.sin(t * 6)) * 0.3,
        2.7 + 0.25 * Math.sin(t * 12),
        2.7 + 0.25 * Math.sin(t * 12 + 1),
        0,
      );
    case "hail":
      return pose(out, hop(t % HAIL_CYCLE, 0.45), 0.15, 2.7 + 0.4 * Math.sin(t * 10), 0);
    case "scatter":
      return age < LEAP_SECONDS
        ? pose(out, 0, 2.5, 2.5, LEAP_SPLIT)
        : pose(out, 0, 0.7 + 0.15 * Math.sin(t * 14), 0.7 + 0.15 * Math.sin(t * 14 + 2), 0);
    case "leap":
      return pose(out, 0, 2.4, 2.4, LEAP_SPLIT);
    case "walk":
      return pose(out, (WALK_BOB * Math.abs(stride)) / LEG_SWING, 0.1, 0.1, stride);
    case "chat":
      return pose(
        out,
        0,
        0.1 + 0.04 * Math.sin(t * 1.1),
        0.12 + 0.55 * Math.max(0, Math.sin(t * 2.3)) * Math.max(0, Math.sin(t * 0.6)),
        0,
      );
    case "idle":
      return pose(out, 0, 0.08 + 0.05 * Math.sin(t * 1.3), 0.08, 0);
  }
}

function pose(
  out: FigurePose,
  lift: number,
  armLeft: number,
  armRight: number,
  stride: number,
): FigurePose {
  out.lift = lift;
  out.armLeft = armLeft;
  out.armRight = armRight;
  out.stride = stride;
  return out;
}
