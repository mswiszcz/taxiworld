import type { Vec2 } from "@taxiworld/shared";
import { cumulativeLengths, pointAlong, tangentAt } from "../cityMath.ts";
import type { Mood, Mover } from "../crowdMood.ts";

export type Gait = "still" | "walk" | "run";

export interface CritterPose {
  x: number;
  y: number;
  lift: number;
  heading: number;
  pitch: number;
  gait: Gait;
}

export interface Flight {
  dx: number;
  dy: number;
  gait: Gait;
  age: number;
}

const STARTLE_RADIUS = 7;
const STARTLE_SPEED = 4;
export const FLEE_SECONDS = 4;

const RUN_SECONDS = 0.7;
const HOLD_SECONDS = 2.2;
const PATH_SPEED = 6;
const PATH_LOOKAHEAD = 1.3;
const PATH_WIDTH = 3;

function smooth(t: number): number {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
}

export function startles(x: number, y: number, cab: Mover | undefined): boolean {
  if (!cab) return false;
  const dx = x - cab.x;
  const dy = y - cab.y;
  const speed = Math.hypot(cab.vx, cab.vy);
  if (speed >= STARTLE_SPEED && Math.hypot(dx, dy) < STARTLE_RADIUS) return true;
  if (speed < PATH_SPEED) return false;
  const ahead = (dx * cab.vx + dy * cab.vy) / speed;
  const lateral = Math.abs(dx * cab.vy - dy * cab.vx) / speed;
  return ahead > 0 && ahead < speed * PATH_LOOKAHEAD && lateral < PATH_WIDTH;
}

export function fleeReach(age: number): number {
  if (age < RUN_SECONDS) return smooth(age / RUN_SECONDS);
  if (age < HOLD_SECONDS) return 1;
  return 1 - smooth((age - HOLD_SECONDS) / (FLEE_SECONDS - HOLD_SECONDS));
}

interface Escape {
  started: number;
  dirX: number;
  dirY: number;
}

export class Startles {
  private readonly escapes = new Map<number, Escape>();

  flee(
    id: number,
    x: number,
    y: number,
    cab: Mover | undefined,
    time: number,
    reach: number,
  ): Flight {
    let escape = this.escapes.get(id);
    if (escape && time - escape.started >= FLEE_SECONDS) {
      this.escapes.delete(id);
      escape = undefined;
    }
    if (!escape && cab && startles(x, y, cab)) {
      escape = { started: time, ...awayFrom(x, y, cab) };
      this.escapes.set(id, escape);
    }
    if (!escape) return { dx: 0, dy: 0, gait: "still", age: Infinity };
    const age = time - escape.started;
    const push = reach * fleeReach(age);
    const gait = age < RUN_SECONDS ? "run" : age < HOLD_SECONDS ? "still" : "walk";
    return { dx: escape.dirX * push, dy: escape.dirY * push, gait, age };
  }

  prune(time: number): void {
    for (const [id, escape] of this.escapes) {
      if (time - escape.started >= FLEE_SECONDS) this.escapes.delete(id);
    }
  }
}

function awayFrom(x: number, y: number, cab: Mover): { dirX: number; dirY: number } {
  const speed = Math.hypot(cab.vx, cab.vy);
  const side = Math.sign((x - cab.x) * cab.vy - (y - cab.y) * cab.vx) || 1;
  return { dirX: (cab.vy / speed) * side, dirY: (-cab.vx / speed) * side };
}

export interface Route {
  points: Vec2[];
  lengths: number[];
}

export function loopRoute(line: readonly Vec2[], offset: (line: readonly Vec2[]) => Vec2[]): Route {
  const points = [...offset(line), ...offset([...line].reverse())];
  points.push(points[0]!);
  return { points, lengths: cumulativeLengths(points) };
}

export function alongRoute(
  route: Route,
  distance: number,
): { x: number; y: number; heading: number } {
  const total = route.lengths.at(-1) ?? 0;
  const s = total > 0 ? ((distance % total) + total) % total : 0;
  const [x, y] = pointAlong(route.points, route.lengths, s);
  const [tx, ty] = tangentAt(route.points, route.lengths, s);
  return { x, y, heading: Math.atan2(ty, tx) };
}

export interface SquirrelSpec {
  id: number;
  tree: Vec2;
  angle: number;
  period: number;
}

export const CLIMB_HEIGHT = 2.4;
const TRUNK = 0.38;
const DART_AT = 7;
const CLIMB_AT = 7.6;
const PERCH_AT = 8.6;
const DESCEND_AT = 11.5;
const LEAVE_AT = 12.7;
const FORAGE_AT = 13.4;

function forage(spec: SquirrelSpec, time: number): Vec2 {
  const angle = spec.angle + 0.7 * Math.sin(time * 0.45 + spec.id);
  const radius = 1.9 + 0.5 * Math.sin(time * 0.9 + spec.id * 2);
  return [spec.tree[0] + Math.cos(angle) * radius, spec.tree[1] + Math.sin(angle) * radius];
}

function trunkSide(spec: SquirrelSpec, from: Vec2): Vec2 {
  const dx = from[0] - spec.tree[0];
  const dy = from[1] - spec.tree[1];
  const length = Math.hypot(dx, dy) || 1;
  return [spec.tree[0] + (dx / length) * TRUNK, spec.tree[1] + (dy / length) * TRUNK];
}

function cycleOf(spec: SquirrelSpec, offset: number, time: number): number {
  return (((time + offset) % spec.period) + spec.period) % spec.period;
}

export function squirrelPose(spec: SquirrelSpec, offset: number, time: number): CritterPose {
  const c = cycleOf(spec, offset, time);
  const dartStart = time - (c - DART_AT);
  const leaveEnd = time - (c - FORAGE_AT);
  const base = trunkSide(spec, forage(spec, dartStart));
  const toTrunk = Math.atan2(spec.tree[1] - base[1], spec.tree[0] - base[0]);
  if (c < DART_AT || c >= FORAGE_AT) {
    const [x, y] = forage(spec, time);
    const [nx, ny] = forage(spec, time + 0.05);
    const hopping = Math.sin(time * 0.9 + spec.id) > 0;
    return {
      x,
      y,
      lift: 0,
      heading: Math.atan2(ny - y, nx - x),
      pitch: 0,
      gait: hopping ? "walk" : "still",
    };
  }
  if (c < CLIMB_AT) {
    const from = forage(spec, dartStart);
    const f = smooth((c - DART_AT) / (CLIMB_AT - DART_AT));
    const x = from[0] + (base[0] - from[0]) * f;
    const y = from[1] + (base[1] - from[1]) * f;
    return { x, y, lift: 0, heading: toTrunk, pitch: 0, gait: "run" };
  }
  if (c < DESCEND_AT) {
    const f = smooth((c - CLIMB_AT) / (PERCH_AT - CLIMB_AT));
    return {
      x: base[0],
      y: base[1],
      lift: CLIMB_HEIGHT * f,
      heading: toTrunk,
      pitch: Math.PI / 2,
      gait: c < PERCH_AT ? "run" : "still",
    };
  }
  if (c < LEAVE_AT) {
    const f = smooth((c - DESCEND_AT) / (LEAVE_AT - DESCEND_AT));
    return {
      x: base[0],
      y: base[1],
      lift: CLIMB_HEIGHT * (1 - f),
      heading: toTrunk + Math.PI,
      pitch: -Math.PI / 2,
      gait: "run",
    };
  }
  const to = forage(spec, leaveEnd);
  const f = smooth((c - LEAVE_AT) / (FORAGE_AT - LEAVE_AT));
  return {
    x: base[0] + (to[0] - base[0]) * f,
    y: base[1] + (to[1] - base[1]) * f,
    lift: 0,
    heading: toTrunk + Math.PI,
    pitch: 0,
    gait: "run",
  };
}

export function squirrelStartled(spec: SquirrelSpec, offset: number, time: number): number {
  const c = cycleOf(spec, offset, time);
  if (c >= DART_AT && c < FORAGE_AT) return offset;
  return DART_AT - time;
}

export interface BallGameSpec {
  id: number;
  from: Vec2;
  to: Vec2;
}

export interface BallGamePose {
  dog: CritterPose;
  ball: { x: number; y: number; lift: number };
  carrying: boolean;
}

const THROW_SECONDS = 1.3;
const SPRINT = 6;
const RETURN = 3;
const WAIT_SECONDS = 1.4;
const THROW_HEIGHT = 3.5;
const MOUTH = 0.55;

export function ballCycle(spec: BallGameSpec): number {
  const distance = Math.hypot(spec.to[0] - spec.from[0], spec.to[1] - spec.from[1]);
  return Math.max(0.15 + distance / SPRINT, THROW_SECONDS + 0.3) + distance / RETURN + WAIT_SECONDS;
}

export function ballGame(spec: BallGameSpec, time: number): BallGamePose {
  const [ax, ay] = spec.from;
  const [bx, by] = spec.to;
  const distance = Math.hypot(bx - ax, by - ay);
  const cycle = ballCycle(spec);
  const t = (((time + spec.id * 1.7) % cycle) + cycle) % cycle;
  const out = Math.atan2(by - ay, bx - ax);
  const pick = Math.max(0.15 + distance / SPRINT, THROW_SECONDS + 0.3);
  const home = pick + distance / RETURN;
  const at = (f: number) => ({ x: ax + (bx - ax) * f, y: ay + (by - ay) * f });
  if (t < pick) {
    const run = Math.min(1, Math.max(0, (t - 0.15) / (distance / SPRINT)));
    const flight = Math.min(1, t / THROW_SECONDS);
    const landed = t - THROW_SECONDS;
    const lift =
      flight < 1
        ? 0.9 * (1 - flight) + THROW_HEIGHT * 4 * flight * (1 - flight)
        : 0.5 * Math.exp(-3 * landed) * Math.abs(Math.sin(8 * landed));
    return {
      dog: { ...at(run), lift: 0, heading: out, pitch: 0, gait: run < 1 ? "run" : "still" },
      ball: { ...at(flight), lift },
      carrying: false,
    };
  }
  const back = Math.min(1, (t - pick) / (home - pick));
  const dog = at(1 - back);
  const heading = t < home ? out + Math.PI : out;
  return {
    dog: { ...dog, lift: 0, heading, pitch: 0, gait: t < home ? "walk" : "still" },
    ball: {
      x: dog.x + Math.cos(heading) * MOUTH,
      y: dog.y + Math.sin(heading) * MOUTH,
      lift: t < home ? 0.45 : 0,
    },
    carrying: t < home,
  };
}

export interface LeashPose {
  forward: number;
  left: number;
  turn: number;
  sit: number;
  gait: Gait;
  sniff: number;
  wag: number;
}

const LEASH_PERIOD = 10;

export function leashPose(mood: Mood, phase: number, time: number): LeashPose {
  if (mood === "scatter")
    return { forward: 0, left: 1.1, turn: 0, sit: 0, gait: "run", sniff: 0, wag: 1 };
  if (mood !== "idle")
    return { forward: 0.3, left: 1.1, turn: 0, sit: 0, gait: "still", sniff: 0, wag: 1 };
  const c = (time + phase * LEASH_PERIOD) % LEASH_PERIOD;
  if (c < 4)
    return { forward: 0.25, left: 1.1, turn: 0, sit: 1, gait: "still", sniff: 0, wag: 0.3 };
  if (c < 7) {
    const s = (c - 4) * 1.4;
    return {
      forward: 0.25 + 0.35 * Math.sin(s),
      left: 1.1 + 0.25 * Math.sin(s * 0.7),
      turn: Math.PI / 2 + 0.6 * Math.cos(s),
      sit: 0,
      gait: "walk",
      sniff: 1,
      wag: 0.4,
    };
  }
  return { forward: 0.25, left: 1.1, turn: 0, sit: 0, gait: "still", sniff: 0, wag: 0.6 };
}

export function rearing(age: number): number {
  return age < 1.4 ? Math.sin((Math.PI * age) / 1.4) : 0;
}
