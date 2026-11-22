import { pointInPolygon, type Area, type CityData, type Road, type Vec2 } from "@taxiworld/shared";
import {
  SpatialGrid,
  cumulativeLengths,
  distanceToSegment,
  hash2,
  offsetLine,
  pointAlong,
  ringCentroid,
  signedArea,
  tangentAt,
} from "../cityMath.ts";
import { loopRoute, type BallGameSpec, type Route, type SquirrelSpec } from "./behaviour.ts";
import type { FlockSpec } from "./flock.ts";

export interface FaunaSite {
  isFree(x: number, y: number, radius: number): boolean;
  isWater(x: number, y: number): boolean;
}

export type FaunaCity = Pick<CityData, "roads" | "areas" | "landmarks">;

export interface Percher {
  id: number;
  position: Vec2;
  heading: number;
  look: number;
}

export interface Walker {
  id: number;
  route: Route;
  speed: number;
  start: number;
}

export interface Paddler {
  id: number;
  kind: "duck" | "swan";
  centre: Vec2;
  axis: number;
  radii: Vec2;
  size: number;
  lag: number;
  water: number;
}

export interface Patrol {
  route: Route;
  riders: number;
  spacing: number;
  speed: number;
}

const PAVEMENT_KINDS = new Set<Road["kind"]>(["major", "minor", "pedestrian"]);
const QUIET_KINDS = new Set<Road["kind"]>(["minor", "service"]);
const ROAD_MARGIN = 0.6;
const LAKE_MIN_AREA = 1500;
const BALL_PARK_AREA = 2500;
const THROW = 13;
const HERO_PLAZA = "trafalgar-square";
const HERO_REACH = 50;
const SENTRY_LANDMARK = "horse-guards";
const SENTRY_ROAD = "Whitehall";
const PATROL_ROADS = ["The Mall", "Whitehall"] as const;

interface Segment {
  a: Vec2;
  b: Vec2;
  half: number;
}

export class RoadIndex {
  private readonly grid = new SpatialGrid<Segment>(32);

  constructor(roads: readonly Road[]) {
    for (const road of roads) {
      for (let i = 1; i < road.points.length; i++) {
        const a = road.points[i - 1]!;
        const b = road.points[i]!;
        const reach = road.width / 2 + 2;
        this.grid.insertBox(
          Math.min(a[0], b[0]) - reach,
          Math.min(a[1], b[1]) - reach,
          Math.max(a[0], b[0]) + reach,
          Math.max(a[1], b[1]) + reach,
          { a, b, half: road.width / 2 },
        );
      }
    }
  }

  onRoad(x: number, y: number, margin = ROAD_MARGIN): boolean {
    for (const segment of this.grid.near(x, y, 0)) {
      if (distanceToSegment(x, y, segment.a, segment.b) < segment.half + margin) return true;
    }
    return false;
  }
}

function pavementSpot(
  site: FaunaSite,
  roads: RoadIndex,
  x: number,
  y: number,
  radius: number,
): boolean {
  return site.isFree(x, y, radius) && !roads.onRoad(x, y);
}

function samplesAlong(road: Road, spacing: number): { s: number; point: Vec2; normal: Vec2 }[] {
  const lengths = cumulativeLengths(road.points);
  const total = lengths.at(-1) ?? 0;
  const samples = [];
  for (let s = spacing / 2; s < total; s += spacing) {
    const [tx, ty] = tangentAt(road.points, lengths, s);
    samples.push({ s, point: pointAlong(road.points, lengths, s), normal: [-ty, tx] as Vec2 });
  }
  return samples;
}

function insidePoint(polygon: Vec2[], seed: number, tries = 16): Vec2 | undefined {
  const xs = polygon.map((p) => p[0]);
  const ys = polygon.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  for (let i = 0; i < tries; i++) {
    const x = x0 + (x1 - x0) * hash2(seed, i, 501);
    const y = y0 + (y1 - y0) * hash2(seed, i, 502);
    if (pointInPolygon(x, y, polygon)) return [x, y];
  }
  return undefined;
}

function nearPolygon(point: Vec2, polygon: Vec2[]): boolean {
  if (pointInPolygon(point[0], point[1], polygon)) return true;
  const [cx, cy] = ringCentroid(polygon);
  return Math.hypot(point[0] - cx, point[1] - cy) < HERO_REACH;
}

export function pigeonFlocks(
  city: FaunaCity,
  site: FaunaSite,
  roads: RoadIndex,
  density: number,
): FlockSpec[] {
  const flocks: FlockSpec[] = [];
  const hero = city.landmarks.find((landmark) => landmark.id === HERO_PLAZA)?.position;
  const add = (
    home: Vec2,
    birds: number,
    spread: Vec2,
    axis: Vec2,
    inside: (p: Vec2) => boolean,
  ) => {
    const id = flocks.length;
    const spots: Vec2[] = [];
    for (let j = 0; j < birds * 3 && spots.length < birds; j++) {
      const u = (hash2(id, j, 511) - 0.5) * 2 * spread[0];
      const v = (hash2(id, j, 512) - 0.5) * 2 * spread[1];
      const spot: Vec2 = [home[0] + axis[0] * u - axis[1] * v, home[1] + axis[1] * u + axis[0] * v];
      if (inside(spot) && pavementSpot(site, roads, spot[0], spot[1], 0.2)) spots.push(spot);
    }
    if (spots.length >= 2) {
      flocks.push({
        id,
        home,
        spots,
        orbit: 7 + hash2(id, 0, 513) * 6,
        height: 7 + hash2(id, 0, 514) * 5,
      });
    }
  };

  city.areas.forEach((area, p) => {
    if (area.kind !== "plaza" || Math.abs(signedArea(area.polygon)) < 200) return;
    const isHero = hero !== undefined && nearPolygon(hero, area.polygon);
    if (!isHero && hash2(p, 0, 515) >= 0.55 * density) return;
    const count = isHero ? 3 : Math.abs(signedArea(area.polygon)) > 2500 ? 2 : 1;
    for (let k = 0; k < count; k++) {
      const home = insidePoint(area.polygon, p * 7 + k);
      if (!home || !pavementSpot(site, roads, home[0], home[1], 1)) continue;
      const birds = isHero ? 12 : 5 + Math.floor(hash2(p, k, 516) * 5);
      add(home, birds, [2.8, 2.8], [1, 0], (spot) =>
        pointInPolygon(spot[0], spot[1], area.polygon),
      );
    }
  });

  city.roads.forEach((road, r) => {
    if (!PAVEMENT_KINDS.has(road.kind) || road.bridge) return;
    for (const { s, point, normal } of samplesAlong(road, 140)) {
      if (hash2(r, s, 517) >= 0.3 * density) continue;
      const side = hash2(r, s, 518) < 0.5 ? 1 : -1;
      const offset = road.width / 2 + 2;
      const home: Vec2 = [
        point[0] + normal[0] * offset * side,
        point[1] + normal[1] * offset * side,
      ];
      if (!pavementSpot(site, roads, home[0], home[1], 0.6)) continue;
      const birds = 3 + Math.floor(hash2(r, s, 519) * 4);
      add(home, birds, [1.8, 0.45], [normal[1], -normal[0]], () => true);
    }
  });
  return flocks;
}

export function doorstepCats(
  city: FaunaCity,
  site: FaunaSite,
  roads: RoadIndex,
  density: number,
): Percher[] {
  const cats: Percher[] = [];
  city.roads.forEach((road, r) => {
    if (!PAVEMENT_KINDS.has(road.kind) || road.bridge) return;
    for (const { s, point, normal } of samplesAlong(road, 50)) {
      if (hash2(r, s, 521) >= 0.2 * density) continue;
      const side = hash2(r, s, 522) < 0.5 ? 1 : -1;
      const nx = normal[0] * side;
      const ny = normal[1] * side;
      let last: Vec2 | undefined;
      for (let d = road.width / 2 + 1.4; d < road.width / 2 + 9; d += 0.4) {
        const x = point[0] + nx * d;
        const y = point[1] + ny * d;
        if (!site.isFree(x, y, 0.35)) {
          if (last && !roads.onRoad(last[0], last[1])) {
            cats.push({
              id: cats.length,
              position: last,
              heading: Math.atan2(-ny, -nx),
              look: Math.floor(hash2(r, s, 523) * 1024),
            });
          }
          break;
        }
        if (site.isWater(x, y)) break;
        last = [x, y];
      }
    }
  });
  return cats;
}

function freeShare(route: Route, site: FaunaSite, step: number): number {
  const total = route.lengths.at(-1) ?? 0;
  let free = 0;
  let count = 0;
  for (let s = 0; s < total; s += step, count++) {
    const [x, y] = pointAlong(route.points, route.lengths, s);
    if (site.isFree(x, y, 0.3)) free++;
  }
  return count > 0 ? free / count : 0;
}

export function foxRoutes(city: FaunaCity, site: FaunaSite, density: number): Walker[] {
  const foxes: Walker[] = [];
  city.roads.forEach((road, r) => {
    if (!QUIET_KINDS.has(road.kind) || road.bridge || road.points.length < 2) return;
    if (hash2(r, 0, 531) >= 0.04 * density) return;
    const offset = road.width / 2 + 0.7;
    const route = loopRoute(road.points, (line) => offsetLine(line, offset));
    if ((route.lengths.at(-1) ?? 0) < 60 || freeShare(route, site, 5) < 0.8) return;
    foxes.push({
      id: foxes.length,
      route,
      speed: 2.2 + hash2(r, 0, 532) * 0.6,
      start: hash2(r, 0, 533) * 500,
    });
  });
  return foxes;
}

function endpointKey(point: Vec2): string {
  return `${Math.round(point[0] * 2)},${Math.round(point[1] * 2)}`;
}

export function chainNamed(
  roads: readonly Road[],
  name: string,
): { line: Vec2[]; width: number } | undefined {
  const pieces = roads.filter(
    (road) => road.name === name && road.kind === "major" && !road.bridge,
  );
  let best: Vec2[] = [];
  let width = 0;
  for (let start = 0; start < pieces.length; start++) {
    const used = new Set([start]);
    let line = [...pieces[start]!.points];
    for (let grown = true; grown;) {
      grown = false;
      for (let i = 0; i < pieces.length; i++) {
        if (used.has(i)) continue;
        const points = pieces[i]!.points;
        const head = endpointKey(line[0]!);
        const tail = endpointKey(line.at(-1)!);
        const first = endpointKey(points[0]!);
        const last = endpointKey(points.at(-1)!);
        if (first === tail) line = [...line, ...points.slice(1)];
        else if (last === tail) line = [...line, ...[...points].reverse().slice(1)];
        else if (last === head) line = [...points.slice(0, -1), ...line];
        else if (first === head) line = [...[...points].reverse().slice(0, -1), ...line];
        else continue;
        used.add(i);
        grown = true;
      }
    }
    const length = cumulativeLengths(line).at(-1) ?? 0;
    if (length > (cumulativeLengths(best).at(-1) ?? 0)) {
      best = line;
      width = pieces[start]!.width;
    }
  }
  return best.length >= 2 ? { line: best, width } : undefined;
}

export function cavalryPatrols(city: FaunaCity, riders: number): Patrol[] {
  const patrols: Patrol[] = [];
  for (const name of PATROL_ROADS) {
    const chain = chainNamed(city.roads, name);
    if (!chain || (cumulativeLengths(chain.line).at(-1) ?? 0) < 80) continue;
    const offset = chain.width / 2 - 1.6;
    patrols.push({
      route: loopRoute(chain.line, (line) => offsetLine(line, offset)),
      riders,
      spacing: 5.5,
      speed: 1.6,
    });
  }
  return patrols;
}

export function sentries(city: FaunaCity, site: FaunaSite): Percher[] {
  const landmark = city.landmarks.find((entry) => entry.id === SENTRY_LANDMARK)?.position;
  if (!landmark) return [];
  let best: { point: Vec2; along: Vec2; half: number; distance: number } | undefined;
  for (const road of city.roads) {
    if (road.name !== SENTRY_ROAD) continue;
    for (let i = 1; i < road.points.length; i++) {
      const a = road.points[i - 1]!;
      const b = road.points[i]!;
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const length2 = dx * dx + dy * dy || 1;
      const t = Math.max(
        0,
        Math.min(1, ((landmark[0] - a[0]) * dx + (landmark[1] - a[1]) * dy) / length2),
      );
      const point: Vec2 = [a[0] + dx * t, a[1] + dy * t];
      const distance = Math.hypot(landmark[0] - point[0], landmark[1] - point[1]);
      if (!best || distance < best.distance) {
        const length = Math.sqrt(length2);
        best = { point, along: [dx / length, dy / length], half: road.width / 2, distance };
      }
    }
  }
  if (!best || best.distance > 150 || best.distance < 1) return [];
  const nx = (landmark[0] - best.point[0]) / best.distance;
  const ny = (landmark[1] - best.point[1]) / best.distance;
  const posts: Percher[] = [];
  for (const side of [-1, 1]) {
    for (let d = best.half + 4; d >= best.half + 1.6; d -= 0.4) {
      const x = best.point[0] + nx * d + best.along[0] * side * 6;
      const y = best.point[1] + ny * d + best.along[1] * side * 6;
      if (!site.isFree(x, y, 1)) continue;
      posts.push({ id: posts.length, position: [x, y], heading: Math.atan2(-ny, -nx), look: 0 });
      break;
    }
  }
  return posts;
}

function inward(site: FaunaSite, point: Vec2, normal: Vec2): Vec2 | undefined {
  for (const side of [1, -1]) {
    if (site.isWater(point[0] + normal[0] * side * 3, point[1] + normal[1] * side * 3)) {
      return [normal[0] * side, normal[1] * side];
    }
  }
  return undefined;
}

function ellipseInWater(site: FaunaSite, centre: Vec2, axis: number, radii: Vec2): boolean {
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    const u = Math.cos(a) * (radii[0] + 1);
    const v = Math.sin(a) * (radii[1] + 1);
    const x = centre[0] + Math.cos(axis) * u - Math.sin(axis) * v;
    const y = centre[1] + Math.sin(axis) * u + Math.cos(axis) * v;
    if (!site.isWater(x, y)) return false;
  }
  return true;
}

export function waterBirds(areas: readonly Area[], site: FaunaSite, density: number): Paddler[] {
  const waters = areas
    .map((area, index) => ({ area, index, size: Math.abs(signedArea(area.polygon)) }))
    .filter(({ area }) => area.kind === "water")
    .sort((a, b) => b.size - a.size);
  const birds: Paddler[] = [];
  waters.forEach(({ area, index, size }, rank) => {
    const river = rank === 0;
    if (!river && size < LAKE_MIN_AREA) return;
    const spacing = river ? 55 : 18;
    const rate = (river ? 0.45 : 0.8) * density;
    const ring = area.polygon;
    let carried = 0;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]!;
      const b = ring[(i + 1) % ring.length]!;
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (length < 1e-6) continue;
      const along: Vec2 = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
      for (let s = spacing - carried; s < length; s += spacing) {
        const seed = hash2(a[0] + s, a[1], 541);
        if (seed >= rate) continue;
        const edge: Vec2 = [a[0] + along[0] * s, a[1] + along[1] * s];
        const normal = inward(site, edge, [-along[1], along[0]]);
        if (!normal) continue;
        const depth = 3.5 + hash2(a[0], a[1] + s, 542) * 3;
        const centre: Vec2 = [edge[0] + normal[0] * depth, edge[1] + normal[1] * depth];
        const axis = Math.atan2(along[1], along[0]);
        const radii: Vec2 = [3.5, 1.8];
        if (!ellipseInWater(site, centre, axis, radii)) continue;
        const swan = hash2(edge[0], edge[1], 543) < 0.22;
        const members = swan
          ? 1 + Math.floor(hash2(edge[0], edge[1], 544) * 2)
          : 1 + Math.floor(hash2(edge[0], edge[1], 545) * 4);
        for (let m = 0; m < members; m++) {
          birds.push({
            id: birds.length,
            kind: swan ? "swan" : "duck",
            centre,
            axis,
            radii,
            size: swan || m === 0 ? 1 : 0.55,
            lag: m * (swan ? 0.9 : 0.45) + hash2(edge[0], edge[1], 546) * Math.PI * 2,
            water: index,
          });
        }
      }
      carried = (carried + length) % spacing;
    }
  });
  return birds;
}

export function parkSquirrels(
  trees: readonly Vec2[],
  areas: readonly Area[],
  density: number,
): SquirrelSpec[] {
  const parks = areas.filter((area) => area.kind === "park").map((area) => area.polygon);
  const squirrels: SquirrelSpec[] = [];
  for (const tree of trees) {
    if (hash2(tree[0], tree[1], 551) >= 0.25 * density) continue;
    if (!parks.some((polygon) => pointInPolygon(tree[0], tree[1], polygon))) continue;
    squirrels.push({
      id: squirrels.length,
      tree,
      angle: hash2(tree[0], tree[1], 552) * Math.PI * 2,
      period: 12 + hash2(tree[0], tree[1], 553) * 6,
    });
  }
  return squirrels;
}

export function ballGames(
  areas: readonly Area[],
  site: FaunaSite,
  density: number,
): BallGameSpec[] {
  const games: BallGameSpec[] = [];
  areas.forEach((area, p) => {
    if (area.kind !== "park" || Math.abs(signedArea(area.polygon)) < BALL_PARK_AREA) return;
    if (hash2(p, 0, 561) >= 0.6 * density) return;
    const inside = ([x, y]: Vec2) => pointInPolygon(x, y, area.polygon) && site.isFree(x, y, 1.2);
    for (let tries = 0; tries < 12; tries++) {
      const from = insidePoint(area.polygon, p * 31 + tries);
      if (!from) continue;
      const angle = hash2(p, tries, 562) * Math.PI * 2;
      const to: Vec2 = [from[0] + Math.cos(angle) * THROW, from[1] + Math.sin(angle) * THROW];
      const mid: Vec2 = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
      if (!inside(from) || !inside(to) || !inside(mid)) continue;
      games.push({ id: games.length, from, to });
      return;
    }
  });
  return games;
}
