import type { BlockadeProp, CityData, Road, Vec2 } from "./city.ts";
import { TRAFFIC_METRES_PER_CAR, type TrafficRoadKind } from "./constants.ts";
import { blockadeSpan, segmentsCross } from "./perimeter.ts";

const isTrafficKind = (kind: string): kind is TrafficRoadKind =>
  Object.hasOwn(TRAFFIC_METRES_PER_CAR, kind);
export const JOIN_DISTANCE = 2;
const MIN_CUT_LANE = 25;
const MIN_NETWORK_SHARE = 0.1;

export interface Lane {
  kind: TrafficRoadKind;
  points: Vec2[];
  width: number;
  bridge: boolean;
  oneway: boolean;
}

export interface LaneEntry {
  lane: number;
  forward: boolean;
}

export type LaneEnd = "start" | "end";

export interface Stretch {
  path: readonly Vec2[];
  roadWidth: number;
  ends: readonly [BlockadeProp, BlockadeProp];
}

export function distanceToPolyline(x: number, y: number, points: readonly Vec2[]): number {
  let best = Infinity;
  for (let i = 1; i < points.length; i++) {
    best = Math.min(best, distanceToSegment(x, y, points[i - 1]!, points[i]!));
  }
  return best;
}

function distanceToSegment(x: number, y: number, a: Vec2, b: Vec2): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lengthSq = dx * dx + dy * dy;
  const t =
    lengthSq === 0 ? 0 : Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / lengthSq));
  return Math.hypot(x - (a[0] + t * dx), y - (a[1] + t * dy));
}

function withoutRepeatedPoints(points: Vec2[]): Vec2[] {
  return points.filter((p, i) => {
    const previous = points[i - 1];
    return !previous || Math.hypot(p[0] - previous[0], p[1] - previous[1]) > 0.01;
  });
}

function clipToBounds(points: Vec2[], bounds: CityData["bounds"]): Vec2[][] {
  const inside = (x: number, y: number): boolean =>
    x >= bounds.minX && x <= bounds.maxX && y >= bounds.minY && y <= bounds.maxY;
  const pieces: Vec2[][] = [];
  let piece = points.slice(0, 1);
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    if (inside((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)) {
      piece.push(b);
    } else {
      if (piece.length >= 2) pieces.push(piece);
      piece = [b];
    }
  }
  if (piece.length >= 2) pieces.push(piece);
  return pieces;
}

function cutAtBlockades(points: Vec2[], spans: [Vec2, Vec2][]): Vec2[][] {
  const pieces: Vec2[][] = [];
  let piece = points.slice(0, 1);
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    if (spans.some(([c, d]) => segmentsCross(a, b, c, d))) {
      pieces.push(piece);
      piece = [b];
    } else {
      piece.push(b);
    }
  }
  pieces.push(piece);
  if (pieces.length === 1) return pieces;
  return pieces.filter((cut) => polylineLength(cut) >= MIN_CUT_LANE);
}

export function polylineLength(points: Vec2[]): number {
  let length = 0;
  for (let i = 1; i < points.length; i++) {
    length += Math.hypot(points[i]![0] - points[i - 1]![0], points[i]![1] - points[i - 1]![1]);
  }
  return length;
}

const MAJOR_ROAD_SPAWN_TOLERANCE = 1;

export function mainStreetSpawns(points: readonly Vec2[], roads: readonly Road[]): Vec2[] {
  const majors: {
    points: readonly Vec2[];
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
  }[] = [];
  for (const road of roads) {
    if (road.kind !== "major" || road.deadEnd || road.cantilever || road.points.length < 2) {
      continue;
    }
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const [x, y] of road.points) {
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
    majors.push({
      points: road.points,
      minX: minX - MAJOR_ROAD_SPAWN_TOLERANCE,
      minY: minY - MAJOR_ROAD_SPAWN_TOLERANCE,
      maxX: maxX + MAJOR_ROAD_SPAWN_TOLERANCE,
      maxY: maxY + MAJOR_ROAD_SPAWN_TOLERANCE,
    });
  }
  if (majors.length === 0) return [...points];
  const onMajor = points.filter(([x, y]) =>
    majors.some(
      (road) =>
        x >= road.minX &&
        x <= road.maxX &&
        y >= road.minY &&
        y <= road.maxY &&
        distanceToPolyline(x, y, road.points) <= MAJOR_ROAD_SPAWN_TOLERANCE,
    ),
  );
  return onMajor.length > 0 ? onMajor : [...points];
}

export function headingAlongNearestRoad(roads: Road[], position: Vec2): number {
  let best = Infinity;
  let heading = 0;
  for (const road of roads) {
    if (road.kind === "pedestrian") continue;
    for (let i = 1; i < road.points.length; i++) {
      const a = road.points[i - 1]!;
      const b = road.points[i]!;
      const distance = distanceToSegment(position[0], position[1], a, b);
      if (distance < best && (a[0] !== b[0] || a[1] !== b[1])) {
        best = distance;
        heading = Math.atan2(b[1] - a[1], b[0] - a[0]);
      }
    }
  }
  return heading;
}

function facing(point: Vec2, blockade: BlockadeProp): number {
  const [x, y] = blockade.position;
  return Math.sign(
    (point[0] - x) * Math.cos(blockade.heading) + (point[1] - y) * Math.sin(blockade.heading),
  );
}

function onInnerSide(point: Vec2, end: BlockadeProp, other: BlockadeProp): boolean {
  const side = facing(point, end);
  return side !== 0 && side === facing(other.position, end);
}

export function insideStretch(point: Vec2, { path, roadWidth, ends: [a, b] }: Stretch): boolean {
  return (
    onInnerSide(point, a, b) &&
    onInnerSide(point, b, a) &&
    distanceToPolyline(point[0], point[1], path) < roadWidth / 2
  );
}

function pointKey(p: Vec2): string {
  return `${Math.round(p[0] / JOIN_DISTANCE)},${Math.round(p[1] / JOIN_DISTANCE)}`;
}

function splitAtJunctions(lanes: Lane[]): Lane[] {
  const sharing = new Map<string, Set<number>>();
  lanes.forEach((lane, index) => {
    for (const point of lane.points) {
      const key = pointKey(point);
      sharing.set(key, (sharing.get(key) ?? new Set()).add(index));
    }
  });
  return lanes.flatMap((lane) => {
    const pieces: Lane[] = [];
    let start = 0;
    for (let i = 1; i < lane.points.length - 1; i++) {
      if (sharing.get(pointKey(lane.points[i]!))!.size < 2) continue;
      pieces.push({ ...lane, points: lane.points.slice(start, i + 1) });
      start = i;
    }
    pieces.push({ ...lane, points: lane.points.slice(start) });
    return pieces;
  });
}

function stateOf({ lane, forward }: LaneEntry): number {
  return lane * 2 + (forward ? 1 : 0);
}

function stronglyConnected(moves: number[][]): number[] {
  const order: number[] = [];
  const seen = new Array<boolean>(moves.length).fill(false);
  for (let root = 0; root < moves.length; root++) {
    if (seen[root]) continue;
    seen[root] = true;
    const stack: [number, number][] = [[root, 0]];
    while (stack.length > 0) {
      const top = stack[stack.length - 1]!;
      const next = moves[top[0]]![top[1]++];
      if (next === undefined) {
        order.push(top[0]);
        stack.pop();
      } else if (!seen[next]) {
        seen[next] = true;
        stack.push([next, 0]);
      }
    }
  }
  const reverse: number[][] = moves.map(() => []);
  moves.forEach((targets, state) => targets.forEach((target) => reverse[target]!.push(state)));
  const group = new Array<number>(moves.length).fill(-1);
  for (const root of order.reverse()) {
    if (group[root] !== -1) continue;
    group[root] = root;
    const stack = [root];
    while (stack.length > 0) {
      for (const previous of reverse[stack.pop()!]!) {
        if (group[previous] !== -1) continue;
        group[previous] = root;
        stack.push(previous);
      }
    }
  }
  return group;
}

export class RoadNetwork {
  readonly lanes: Lane[];
  private readonly exits = new Map<string, LaneEntry[]>();

  constructor(
    roads: Road[],
    blockades: readonly BlockadeProp[] = [],
    stretches: readonly Stretch[] = [],
    bounds?: CityData["bounds"],
  ) {
    const spans = blockades.map(blockadeSpan);
    const lanes = roads
      .filter((road): road is Road & { kind: TrafficRoadKind } => isTrafficKind(road.kind))
      .flatMap((road) =>
        (bounds
          ? cutAtBlockades(withoutRepeatedPoints(road.points), spans).flatMap((cut) =>
              clipToBounds(cut, bounds),
            )
          : cutAtBlockades(withoutRepeatedPoints(road.points), spans)
        ).map((points) => ({
          kind: road.kind,
          points,
          width: road.width,
          bridge: road.bridge,
          oneway: road.oneway ?? false,
        })),
      )
      .filter((lane) => lane.points.length >= 2);
    this.lanes = splitAtJunctions(lanes).filter(
      (lane) =>
        !lane.points.some((point) => stretches.some((stretch) => insideStretch(point, stretch))),
    );
    this.connectEndpoints();
    const drivable = this.drivableLanes();
    if (drivable.length === this.lanes.length) return;
    this.lanes = drivable;
    this.exits.clear();
    this.connectEndpoints();
  }

  exitsFrom(lane: number, end: LaneEnd): LaneEntry[] {
    return this.exits.get(`${lane}:${end}`) ?? [];
  }

  private drivableLanes(): Lane[] {
    const moves = this.lanes.flatMap((lane, index) =>
      [false, true].map((forward) => {
        if (lane.oneway && !forward) return [];
        const onward = this.exitsFrom(index, forward ? "end" : "start")
          .filter((exit) => exit.lane !== index || exit.forward === forward)
          .map((exit) => stateOf(exit));
        if (onward.length > 0 || lane.oneway) return onward;
        return [stateOf({ lane: index, forward: !forward })];
      }),
    );
    const group = stronglyConnected(moves);
    const length = new Map<number, number>();
    const cyclic = new Set<number>();
    moves.forEach((targets, state) => {
      const id = group[state]!;
      const lane = this.lanes[state >> 1]!;
      length.set(id, (length.get(id) ?? 0) + polylineLength(lane.points));
      if (targets.some((target) => group[target] === id)) cyclic.add(id);
    });
    const biggest = Math.max(...length.values());
    const trapped = (state: number) => {
      const id = group[state]!;
      return cyclic.has(id) && length.get(id)! < biggest * MIN_NETWORK_SHARE;
    };
    return this.lanes.filter(
      (lane, index) => !(trapped(index * 2 + 1) && (lane.oneway || trapped(index * 2))),
    );
  }

  private connectEndpoints(): void {
    const grid = new Map<string, { lane: number; end: LaneEnd; point: Vec2 }[]>();
    const cellOf = (p: Vec2) => [
      Math.floor(p[0] / JOIN_DISTANCE),
      Math.floor(p[1] / JOIN_DISTANCE),
    ];
    const endpoints = this.lanes.flatMap((lane, index) => [
      { lane: index, end: "start" as const, point: lane.points[0]! },
      { lane: index, end: "end" as const, point: lane.points[lane.points.length - 1]! },
    ]);
    for (const endpoint of endpoints) {
      const [cx, cy] = cellOf(endpoint.point);
      const key = `${cx},${cy}`;
      grid.set(key, [...(grid.get(key) ?? []), endpoint]);
    }
    for (const from of endpoints) {
      const [cx, cy] = cellOf(from.point);
      const entries: LaneEntry[] = [];
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          for (const to of grid.get(`${cx! + dx},${cy! + dy}`) ?? []) {
            if (to.lane === from.lane && to.end === from.end) continue;
            if (to.end === "end" && this.lanes[to.lane]!.oneway) continue;
            const gap = Math.hypot(to.point[0] - from.point[0], to.point[1] - from.point[1]);
            if (gap <= JOIN_DISTANCE) entries.push({ lane: to.lane, forward: to.end === "start" });
          }
        }
      }
      this.exits.set(`${from.lane}:${from.end}`, entries);
    }
  }
}
