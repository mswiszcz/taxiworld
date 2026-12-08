import { pointInPolygon, type Area, type Vec2 } from "@taxiworld/shared";
import { distanceToSegment, offsetRing, signedArea } from "./cityMath.ts";
import { FIGURE_SCALE, MEMBER_GAP, hash01, type CrowdMember } from "./crowd.ts";
import type { Gait } from "./crowdMotion.ts";
import type { ScatterItem, ScatterKind } from "./scatter.ts";

export type ParkActivity = "bench" | "lawn" | "chat" | "idle" | "play" | "stroll" | "jog";

export interface ParkSite {
  isFree(x: number, y: number): boolean;
  isObstructed(x: number, y: number): boolean;
  onRoad(x: number, y: number): boolean;
}

export interface ParkOptions {
  lawnSpacing: number;
  lawnKeep: number;
  benchKeep: number;
  strollGap: number;
  cell: number;
}

export interface ParkPerson extends CrowdMember {
  activity: ParkActivity;
  x: number;
  y: number;
  yaw: number;
  lift: number;
  gait: Gait | undefined;
  cycles: number;
}

interface Route {
  xs: Float64Array;
  ys: Float64Array;
  closed: boolean;
}

interface Stroll {
  person: ParkPerson;
  route: Route;
  start: number;
  speed: number;
  lane: number;
  stride: number;
}

interface Park {
  ring: Vec2[];
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  strolls: Stroll[] | undefined;
}

export const SIT_SEAT = 0.6;
export const BENCH_SEAT = 0.54;
export const LOOP_INSET = 8.5;
const LAWN_MARGIN = LOOP_INSET + 2.5;
const LAWN_JITTER = 0.5;
const BENCH_BACK = -0.25;
const BENCH_PLACES = [-0.55, 0.55] as const;
const SEAT_SPREAD = 0.75;
const PLAY_KINDS: Partial<Record<ScatterKind, number>> = {
  play_slide: 4.2,
  play_swing: 4,
  play_seesaw: 3.4,
};
const ROUTE_STEP = 1;
const MIN_ROUTE = 12;
const TURN_EASE = 2;
const STROLL_LANE = 0.6;
const JOG_LANE = 1.2;
const JOG_SHARE = 0.18;
const PAIR_SHARE = 0.35;
const PACES: Record<"stroll" | "walk" | "run", readonly [number, number]> = {
  stroll: [0.7, 0.9],
  walk: [1.15, 1.4],
  run: [2.8, 3.6],
};
const STRIDES: Record<"stroll" | "walk" | "run", number> = {
  stroll: 0.8 * FIGURE_SCALE,
  walk: FIGURE_SCALE,
  run: 2.1 * FIGURE_SCALE,
};
const DEFAULTS: ParkOptions = {
  lawnSpacing: 11,
  lawnKeep: 0.3,
  benchKeep: 0.7,
  strollGap: 22,
  cell: 64,
};
const RECULL_DISTANCE = 8;
const SOURCES = { lawn: 0, bench: 1, play: 2, stroll: 3 } as const;

function personId(source: keyof typeof SOURCES, seed: number, slot: number): number {
  return -(((seed >>> 0) * 8 + slot) * 4 + SOURCES[source] + 1);
}

function member(id: number): CrowdMember {
  return {
    id,
    variant: Math.floor(hash01(id * 7 + 1) * (1 << 16)),
    look: Math.floor(hash01(id * 13 + 2) * 1024),
    phase: hash01(id * 3 + 5) * Math.PI * 2,
  };
}

function person(
  id: number,
  activity: ParkActivity,
  x: number,
  y: number,
  yaw: number,
  lift = 0,
): ParkPerson {
  return { ...member(id), activity, x, y, yaw, lift, gait: undefined, cycles: 0 };
}

function edgeDistance(x: number, y: number, ring: readonly Vec2[]): number {
  let best = Infinity;
  for (let i = 0; i < ring.length; i++) {
    best = Math.min(best, distanceToSegment(x, y, ring[i]!, ring[(i + 1) % ring.length]!));
  }
  return best;
}

export class ParkCrowd {
  readonly options: ParkOptions;
  private readonly parks: Park[] = [];
  private readonly grid = new Map<string, number[]>();
  private readonly props = new Map<string, ScatterItem[]>();
  private readonly statics = new Map<string, ParkPerson[]>();
  private readonly found: { person: ParkPerson; distance: number }[] = [];
  private readonly chosen: ParkPerson[] = [];
  private readonly resting: ParkPerson[] = [];
  private readonly walking: Stroll[] = [];
  private lastX = Infinity;
  private lastY = Infinity;
  private lastRadius = 0;

  constructor(
    areas: readonly Area[],
    items: readonly ScatterItem[],
    private readonly site: ParkSite,
    options: Partial<ParkOptions> = {},
  ) {
    this.options = { ...DEFAULTS, ...options };
    const { cell } = this.options;
    for (const area of areas) {
      if (area.kind !== "park" || area.polygon.length < 3) continue;
      const ring = signedArea(area.polygon) < 0 ? [...area.polygon].reverse() : area.polygon;
      const xs = ring.map((p) => p[0]);
      const ys = ring.map((p) => p[1]);
      const index =
        this.parks.push({
          ring,
          minX: Math.min(...xs),
          minY: Math.min(...ys),
          maxX: Math.max(...xs),
          maxY: Math.max(...ys),
          strolls: undefined,
        }) - 1;
      const park = this.parks[index]!;
      for (let cx = Math.floor(park.minX / cell); cx <= Math.floor(park.maxX / cell); cx++) {
        for (let cy = Math.floor(park.minY / cell); cy <= Math.floor(park.maxY / cell); cy++) {
          const key = `${cx},${cy}`;
          const list = this.grid.get(key);
          if (list) list.push(index);
          else this.grid.set(key, [index]);
        }
      }
    }
    for (const item of items) {
      if (item.kind !== "bench" && PLAY_KINDS[item.kind] === undefined) continue;
      const [x, y] = item.position;
      if (this.parkAt(x, y) < 0) continue;
      const key = `${Math.floor(x / cell)},${Math.floor(y / cell)}`;
      const list = this.props.get(key);
      if (list) list.push(item);
      else this.props.set(key, [item]);
    }
  }

  parkAt(x: number, y: number): number {
    const { cell } = this.options;
    for (const index of this.grid.get(`${Math.floor(x / cell)},${Math.floor(y / cell)}`) ?? []) {
      if (pointInPolygon(x, y, this.parks[index]!.ring)) return index;
    }
    return -1;
  }

  near(x: number, y: number, radius: number, limit: number, time: number): ParkPerson[] {
    if (
      radius !== this.lastRadius ||
      Math.hypot(x - this.lastX, y - this.lastY) >= RECULL_DISTANCE
    ) {
      this.recull(x, y, radius);
    }
    const found = this.found;
    found.length = 0;
    for (const resting of this.resting) this.offer(resting, x, y, radius);
    for (const stroll of this.walking) {
      this.locate(stroll, time);
      this.offer(stroll.person, x, y, radius);
    }
    found.sort((a, b) => a.distance - b.distance);
    const chosen = this.chosen;
    chosen.length = 0;
    for (let i = 0; i < found.length && chosen.length < limit; i++) chosen.push(found[i]!.person);
    return chosen;
  }

  private recull(x: number, y: number, radius: number): void {
    this.lastX = x;
    this.lastY = y;
    this.lastRadius = radius;
    const { cell } = this.options;
    const reach = radius + RECULL_DISTANCE;
    const parks = new Set<number>();
    this.resting.length = 0;
    for (let cx = Math.floor((x - reach) / cell); cx <= Math.floor((x + reach) / cell); cx++) {
      for (let cy = Math.floor((y - reach) / cell); cy <= Math.floor((y + reach) / cell); cy++) {
        for (const index of this.grid.get(`${cx},${cy}`) ?? []) parks.add(index);
        for (const resting of this.cellPeople(cx, cy)) {
          if (Math.hypot(resting.x - x, resting.y - y) <= reach) this.resting.push(resting);
        }
      }
    }
    this.walking.length = 0;
    for (const index of parks) this.walking.push(...this.strollsOf(index));
  }

  private offer(person: ParkPerson, x: number, y: number, radius: number): void {
    const distance = Math.hypot(person.x - x, person.y - y);
    if (distance <= radius) this.found.push({ person, distance });
  }

  private standable(x: number, y: number): boolean {
    return this.site.isFree(x, y) && !this.site.isObstructed(x, y) && !this.site.onRoad(x, y);
  }

  private cellPeople(cx: number, cy: number): ParkPerson[] {
    const key = `${cx},${cy}`;
    let people = this.statics.get(key);
    if (!people) {
      people = [...this.lawn(cx, cy), ...this.atProps(this.props.get(key) ?? [])];
      this.statics.set(key, people);
    }
    return people;
  }

  private lawn(cx: number, cy: number): ParkPerson[] {
    const { cell, lawnSpacing, lawnKeep } = this.options;
    const people: ParkPerson[] = [];
    const parks = this.grid.get(`${cx},${cy}`) ?? [];
    if (parks.length === 0) return people;
    const i0 = Math.ceil((cx * cell) / lawnSpacing);
    const j0 = Math.ceil((cy * cell) / lawnSpacing);
    for (let i = i0; i * lawnSpacing < (cx + 1) * cell; i++) {
      for (let j = j0; j * lawnSpacing < (cy + 1) * cell; j++) {
        const seed = Math.imul(i, 73_856_093) ^ Math.imul(j, 19_349_663);
        if (hash01(seed) >= lawnKeep) continue;
        const x = (i + (hash01(seed + 1) - 0.5) * LAWN_JITTER) * lawnSpacing;
        const y = (j + (hash01(seed + 2) - 0.5) * LAWN_JITTER) * lawnSpacing;
        const park = parks.find((index) => pointInPolygon(x, y, this.parks[index]!.ring));
        if (park === undefined || edgeDistance(x, y, this.parks[park]!.ring) < LAWN_MARGIN) {
          continue;
        }
        const group = this.lawnGroup(seed, x, y);
        if (group.every((p) => this.standable(p.x, p.y))) people.push(...group);
      }
    }
    return people;
  }

  private lawnGroup(seed: number, x: number, y: number): ParkPerson[] {
    const roll = hash01(seed + 3);
    const yaw = hash01(seed + 4) * Math.PI * 2;
    const id = (k: number) => personId("lawn", seed, k);
    if (roll < 0.45) {
      const size = 1 + Math.floor(hash01(seed + 5) * 3);
      return Array.from({ length: size }, (_, k) => {
        const side = (k - (size - 1) / 2) * SEAT_SPREAD;
        return person(
          id(k),
          "lawn",
          x - Math.sin(yaw) * side,
          y + Math.cos(yaw) * side,
          yaw,
          -SIT_SEAT,
        );
      });
    }
    if (roll < 0.85) {
      const size = 2 + Math.floor(hash01(seed + 5) * 3);
      const ring = (MEMBER_GAP * 0.7) / (2 * Math.sin(Math.PI / size));
      return Array.from({ length: size }, (_, k) => {
        const angle = yaw + (k / size) * Math.PI * 2;
        return person(
          id(k),
          "chat",
          x + Math.cos(angle) * ring,
          y + Math.sin(angle) * ring,
          angle + Math.PI,
        );
      });
    }
    return [person(id(0), "idle", x, y, yaw)];
  }

  private atProps(items: readonly ScatterItem[]): ParkPerson[] {
    const people: ParkPerson[] = [];
    for (const item of items) {
      const [x, y] = item.position;
      const seed = Math.floor(x * 92_821) ^ Math.floor(y * 68_917);
      if (item.kind === "bench") {
        if (hash01(seed) >= this.options.benchKeep) continue;
        const fx = Math.cos(item.heading);
        const fy = Math.sin(item.heading);
        const places = hash01(seed + 1) < 0.5 ? BENCH_PLACES : [BENCH_PLACES[seed & 1]!];
        places.forEach((along, k) => {
          people.push(
            person(
              personId("bench", seed, k),
              "bench",
              x + fx * BENCH_BACK + fy * along,
              y + fy * BENCH_BACK - fx * along,
              item.heading,
              BENCH_SEAT - SIT_SEAT,
            ),
          );
        });
        continue;
      }
      const reach = PLAY_KINDS[item.kind]!;
      const count = 2 + Math.floor(hash01(seed + 2) * 2);
      for (let k = 0; k < count; k++) {
        const angle = hash01(seed + 3) * Math.PI * 2 + (k * Math.PI * 2) / count;
        const px = x + Math.cos(angle) * reach;
        const py = y + Math.sin(angle) * reach;
        if (this.standable(px, py))
          people.push(person(personId("play", seed, k), "play", px, py, angle + Math.PI));
      }
    }
    return people;
  }

  private strollsOf(index: number): Stroll[] {
    const park = this.parks[index]!;
    park.strolls ??= this.routes(park).flatMap((route, r) => this.strollers(route, index, r));
    return park.strolls;
  }

  private routes(park: Park): Route[] {
    const loop = offsetRing(park.ring, -LOOP_INSET);
    const samples: Vec2[] = [];
    for (let i = 0; i < loop.length; i++) {
      const [ax, ay] = loop[i]!;
      const [bx, by] = loop[(i + 1) % loop.length]!;
      const steps = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / ROUTE_STEP));
      for (let k = 0; k < steps; k++)
        samples.push([ax + ((bx - ax) * k) / steps, ay + ((by - ay) * k) / steps]);
    }
    const free = samples.map(([x, y]) => this.walkable(park, x, y));
    const start = free.indexOf(false);
    if (start < 0) return samples.length * ROUTE_STEP >= MIN_ROUTE ? [route(samples, true)] : [];
    const routes: Route[] = [];
    let run: Vec2[] = [];
    for (let k = 1; k <= samples.length; k++) {
      const at = (start + k) % samples.length;
      if (free[at]) {
        run.push(samples[at]!);
        continue;
      }
      if (run.length * ROUTE_STEP >= MIN_ROUTE) routes.push(route(run, false));
      run = [];
    }
    return routes;
  }

  private walkable(park: Park, x: number, y: number): boolean {
    if (!pointInPolygon(x, y, park.ring)) return false;
    if (edgeDistance(x, y, park.ring) < LOOP_INSET - 1) return false;
    return this.standable(x, y);
  }

  private strollers(route: Route, park: number, index: number): Stroll[] {
    const length = route.xs.length * ROUTE_STEP;
    const count = Math.max(1, Math.floor(length / this.options.strollGap));
    const strolls: Stroll[] = [];
    for (let k = 0; k < count; k++) {
      const seed = (park * 4096 + index) * 1024 + k;
      const jog = hash01(seed) < JOG_SHARE;
      const band = jog ? "run" : hash01(seed + 1) < 0.5 ? "stroll" : "walk";
      const [low, high] = PACES[band];
      const speed = (low + hash01(seed + 2) * (high - low)) * (hash01(seed + 3) < 0.5 ? 1 : -1);
      const size = !jog && hash01(seed + 4) < PAIR_SHARE ? 2 : 1;
      for (let m = 0; m < size; m++) {
        strolls.push({
          person: {
            ...person(personId("stroll", seed, m), jog ? "jog" : "stroll", 0, 0, 0),
            gait: band,
          },
          route,
          start: ((k + 0.5) / count) * length,
          speed,
          lane: (jog ? JOG_LANE : STROLL_LANE) + m * MEMBER_GAP,
          stride: STRIDES[band],
        });
      }
    }
    return strolls;
  }

  private locate(stroll: Stroll, time: number): void {
    const { route, person, speed } = stroll;
    const count = route.xs.length;
    const length = (route.closed ? count : count - 1) * ROUTE_STEP;
    const travelled = stroll.start + speed * time;
    let s: number;
    let dir = Math.sign(speed);
    if (route.closed) s = ((travelled % length) + length) % length;
    else {
      const period = 2 * length;
      const u = ((travelled % period) + period) % period;
      s = u <= length ? u : period - u;
      if (u > length) dir = -dir;
    }
    const f = s / ROUTE_STEP;
    const i = Math.min(Math.floor(f), route.closed ? count - 1 : count - 2);
    const j = route.closed ? (i + 1) % count : i + 1;
    const t = f - i;
    const tx = (route.xs[j]! - route.xs[i]!) * dir;
    const ty = (route.ys[j]! - route.ys[i]!) * dir;
    const norm = Math.hypot(tx, ty) || 1;
    const ease = route.closed ? 1 : Math.min(1, s / TURN_EASE, (length - s) / TURN_EASE);
    const lane = stroll.lane * ease;
    person.x = route.xs[i]! + (route.xs[j]! - route.xs[i]!) * t + (ty / norm) * lane;
    person.y = route.ys[i]! + (route.ys[j]! - route.ys[i]!) * t - (tx / norm) * lane;
    person.yaw = Math.atan2(ty, tx);
    person.cycles = Math.abs(travelled) / stroll.stride;
  }
}

function route(points: readonly Vec2[], closed: boolean): Route {
  return {
    xs: Float64Array.from(points, (p) => p[0]),
    ys: Float64Array.from(points, (p) => p[1]),
    closed,
  };
}
