import { BOT_ROAD_KINDS, type Road, type RoadKind, type Vec2 } from "@taxiworld/shared";
import {
  closestPointOnSegment,
  dedupeConsecutive,
  round1,
  roundPoints,
  simplify,
} from "./geometry.ts";

const keyOf = (point: Vec2): string => `${point[0]},${point[1]}`;
const samePoint = (a: Vec2, b: Vec2): boolean => a[0] === b[0] && a[1] === b[1];

export function sharedNodes(lines: readonly Vec2[][]): Set<string> {
  const seen = new Set<string>();
  const shared = new Set<string>();
  for (const line of lines) {
    for (const key of new Set(line.map(keyOf))) {
      if (seen.has(key)) shared.add(key);
      seen.add(key);
    }
  }
  return shared;
}

export function simplifyKeeping(
  points: Vec2[],
  tolerance: number,
  pinned: ReadonlySet<string>,
): Vec2[] {
  const result: Vec2[] = [points[0]!];
  let start = 0;
  for (let i = 1; i < points.length; i++) {
    if (i < points.length - 1 && !pinned.has(keyOf(points[i]!))) continue;
    result.push(...simplify(points.slice(start, i + 1), tolerance).slice(1));
    start = i;
  }
  return result;
}

interface Chain<T> {
  source: T;
  points: Vec2[];
}

const sameRoad = (a: Road, b: Road): boolean =>
  a.kind === b.kind &&
  a.width === b.width &&
  a.bridge === b.bridge &&
  a.oneway === b.oneway &&
  a.name === b.name;

export function mergeContinuations<T extends { item: Road }>(roads: readonly T[]): T[] {
  const incidence = new Map<string, number>();
  const ends = new Map<string, Chain<T>[]>();
  const chains = roads.map((source) => ({ source, points: source.item.points }));
  for (const chain of chains) {
    chain.points.forEach((point, i) => {
      const key = keyOf(point);
      const end = i === 0 || i === chain.points.length - 1;
      incidence.set(key, (incidence.get(key) ?? 0) + (end ? 1 : 2));
      if (end) ends.set(key, [...(ends.get(key) ?? []), chain]);
    });
  }
  const used = new Set<Chain<T>>();
  const partner = (road: Road, point: Vec2): Chain<T> | undefined => {
    const key = keyOf(point);
    if (incidence.get(key) !== 2) return undefined;
    const other = ends.get(key)!.find((candidate) => !used.has(candidate));
    return other && sameRoad(road, other.source.item) ? other : undefined;
  };
  const merged: T[] = [];
  for (const chain of chains) {
    if (used.has(chain)) continue;
    used.add(chain);
    const road = chain.source.item;
    let points = chain.points;
    for (let other = partner(road, points.at(-1)!); other;) {
      const forward = samePoint(other.points[0]!, points.at(-1)!);
      if (!forward && road.oneway) break;
      used.add(other);
      points = [...points, ...(forward ? other.points : [...other.points].reverse()).slice(1)];
      other = partner(road, points.at(-1)!);
    }
    for (let other = partner(road, points[0]!); other;) {
      const backward = samePoint(other.points.at(-1)!, points[0]!);
      if (!backward && road.oneway) break;
      used.add(other);
      points = [...(backward ? other.points : [...other.points].reverse()), ...points.slice(1)];
      other = partner(road, points[0]!);
    }
    merged.push({ ...chain.source, item: { ...chain.source.item, points } });
  }
  return merged;
}

const SNAP_VERTEX = 0.5;

interface Landing {
  road: Road;
  segment: number;
  point: Vec2;
  distance: number;
}

function landing(point: Vec2, road: Road, roads: readonly Road[]): Landing | undefined {
  let best: Landing | undefined;
  for (const other of roads) {
    if (other === road || other.bridge !== road.bridge) continue;
    for (let i = 1; i < other.points.length; i++) {
      const closest = closestPointOnSegment(point, other.points[i - 1]!, other.points[i]!);
      const distance = Math.hypot(closest[0] - point[0], closest[1] - point[1]);
      if (distance < other.width / 2 && (!best || distance < best.distance)) {
        best = { road: other, segment: i, point: closest, distance };
      }
    }
  }
  return best;
}

function nodeOn({ road, segment, point }: Landing): Vec2 {
  const near = [road.points[segment - 1]!, road.points[segment]!].find(
    (vertex) => Math.hypot(vertex[0] - point[0], vertex[1] - point[1]) < SNAP_VERTEX,
  );
  if (near) return near;
  const node: Vec2 = [round1(point[0]), round1(point[1])];
  road.points.splice(segment, 0, node);
  return node;
}

export function snapDanglingEnds<T extends { item: Road }>(roads: readonly T[]): T[] {
  const copies = roads.map((road) => ({
    ...road,
    item: { ...road.item, points: [...road.item.points] },
  }));
  const items = copies.map((road) => road.item);
  const uses = new Map<string, number>();
  for (const road of items) {
    for (const key of new Set(road.points.map(keyOf))) uses.set(key, (uses.get(key) ?? 0) + 1);
  }
  for (const road of items) {
    for (const index of [0, road.points.length - 1]) {
      const end = road.points[index]!;
      if (uses.get(keyOf(end))! > 1) continue;
      const target = landing(end, road, items);
      if (!target) continue;
      const node = nodeOn(target);
      road.points[index] = node;
      uses.set(keyOf(node), (uses.get(keyOf(node)) ?? 1) + 1);
    }
  }
  return copies;
}

const CUT_KINDS: ReadonlySet<RoadKind> = new Set(["minor", "service", "pedestrian"]);
const CUT_STEP = 0.5;
const MIN_PIECE = 1;
const ON_ROAD = 1;

const gap = (a: Vec2, b: Vec2): number => Math.hypot(b[0] - a[0], b[1] - a[1]);
const lengthOf = (points: readonly Vec2[]): number =>
  points.slice(1).reduce((sum, point, i) => sum + gap(points[i]!, point), 0);

function pointAt(points: readonly Vec2[], at: number): { point: Vec2; segment: number } {
  let travelled = 0;
  for (let i = 1; i < points.length; i++) {
    const length = gap(points[i - 1]!, points[i]!);
    if (travelled + length >= at && length > 0) {
      const t = (at - travelled) / length;
      const [a, b] = [points[i - 1]!, points[i]!];
      return { point: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], segment: i };
    }
    travelled += length;
  }
  return { point: points.at(-1)!, segment: points.length - 1 };
}

function slicePolyline(points: readonly Vec2[], from: number, to: number): Vec2[] {
  const start = pointAt(points, from);
  const end = pointAt(points, to);
  return dedupeConsecutive(
    roundPoints([start.point, ...points.slice(start.segment, end.segment), end.point]),
  );
}

function insideRuns(points: readonly Vec2[], inside: (point: Vec2) => boolean): [number, number][] {
  const total = lengthOf(points);
  const runs: [number, number][] = [];
  let open: number | null = null;
  let last = 0;
  for (let at = 0; at <= total; at += CUT_STEP) {
    if (inside(pointAt(points, at).point)) {
      open ??= at;
      last = at;
    } else if (open !== null) {
      runs.push([open, last]);
      open = null;
    }
  }
  if (open !== null) runs.push([open, last]);
  return runs;
}

export function cutAtFootprints<T extends { item: Road }>(
  roads: readonly T[],
  inside: (point: Vec2) => boolean,
  minRun: number,
): T[] {
  return roads.flatMap((road) => {
    const { item } = road;
    if (item.bridge || !CUT_KINDS.has(item.kind)) return [road];
    const cuts = insideRuns(item.points, inside).filter(([from, to]) => to - from >= minRun);
    if (cuts.length === 0) return [road];
    const marks = [0, ...cuts.flat(), lengthOf(item.points)];
    const pieces: T[] = [];
    for (let k = 0; k < marks.length; k += 2) {
      const points = slicePolyline(item.points, marks[k]!, marks[k + 1]!);
      if (points.length >= 2 && lengthOf(points) >= MIN_PIECE) {
        pieces.push({ ...road, item: { ...item, points } });
      }
    }
    return pieces;
  });
}

export function dropStubs<T extends { item: Road }>(roads: readonly T[], maxLength: number): T[] {
  const drivable = roads.filter((road) => BOT_ROAD_KINDS.has(road.item.kind));
  const parent = drivable.map((_, i) => i);
  const root = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]!]!;
    return i;
  };
  const owner = new Map<string, number>();
  drivable.forEach((road, i) => {
    for (const point of road.item.points) {
      const other = owner.get(keyOf(point));
      if (other === undefined) owner.set(keyOf(point), i);
      else parent[root(i)] = root(other);
    }
  });
  const components = new Map<number, { length: number; cuttable: boolean }>();
  drivable.forEach((road, i) => {
    const component = components.get(root(i)) ?? { length: 0, cuttable: true };
    component.length += lengthOf(road.item.points);
    component.cuttable &&= !road.item.bridge && CUT_KINDS.has(road.item.kind);
    components.set(root(i), component);
  });
  const main = Math.max(...[...components.values()].map((c) => c.length));
  const stubs = new Set(
    drivable.filter((_, i) => {
      const { length, cuttable } = components.get(root(i))!;
      return cuttable && length < Math.min(main, maxLength);
    }),
  );
  return roads.filter((road) => !stubs.has(road));
}

interface Link {
  to: number;
  cost: number;
}

export function createRunCheck(
  roads: readonly Road[],
  isClear: (a: Vec2, b: Vec2) => boolean,
  run: number,
): (point: Vec2) => boolean {
  const ids = new Map<string, number>();
  const nodes: Vec2[] = [];
  const links: Link[][] = [];
  const nodeOf = (point: Vec2): number => {
    let id = ids.get(keyOf(point));
    if (id === undefined) {
      id = nodes.length;
      ids.set(keyOf(point), id);
      nodes.push(point);
      links.push([]);
    }
    return id;
  };
  const edges: [number, number][] = [];
  for (const road of roads) {
    if (!BOT_ROAD_KINDS.has(road.kind)) continue;
    for (let i = 1; i < road.points.length; i++) {
      const a = nodeOf(road.points[i - 1]!);
      const b = nodeOf(road.points[i]!);
      if (a === b || !isClear(nodes[a]!, nodes[b]!)) continue;
      const cost = gap(nodes[a]!, nodes[b]!);
      links[a]!.push({ to: b, cost });
      links[b]!.push({ to: a, cost });
      edges.push([a, b]);
    }
  }
  const reaches = (start: number, startCost: number, back: number): boolean => {
    const cost = new Map([[start, startCost]]);
    const open = [start];
    while (open.length > 0) {
      open.sort((x, y) => cost.get(y)! - cost.get(x)!);
      const node = open.pop()!;
      const here = cost.get(node)!;
      if (here >= run) return true;
      for (const { to, cost: step } of links[node]!) {
        if (node === start && to === back) continue;
        if (here + step < (cost.get(to) ?? Infinity)) {
          cost.set(to, here + step);
          open.push(to);
        }
      }
    }
    return false;
  };
  return (point) => {
    let best: { a: number; b: number; along: number; length: number } | undefined;
    let bestDistance = ON_ROAD;
    for (const [a, b] of edges) {
      const closest = closestPointOnSegment(point, nodes[a]!, nodes[b]!);
      const distance = gap(point, closest);
      if (distance <= bestDistance) {
        bestDistance = distance;
        best = { a, b, along: gap(nodes[a]!, closest), length: gap(nodes[a]!, nodes[b]!) };
      }
    }
    if (!best) return false;
    return reaches(best.a, best.along, best.b) && reaches(best.b, best.length - best.along, best.a);
  };
}
