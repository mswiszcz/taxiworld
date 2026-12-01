import {
  blockadeSpan,
  segmentsCross,
  type BlockadeProp,
  type Road,
  type RoadKind,
  type Vec2,
} from "@taxiworld/shared";

export const TRAFFIC_ROAD_KINDS: ReadonlySet<RoadKind> = new Set(["major", "minor"]);
export const JOIN_DISTANCE = 2;
const MIN_CUT_LANE = 25;

export interface Lane {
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

export function distanceToPolyline(x: number, y: number, points: Vec2[]): number {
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

export class RoadNetwork {
  readonly lanes: Lane[];
  private readonly exits = new Map<string, LaneEntry[]>();

  constructor(roads: Road[], blockades: readonly BlockadeProp[] = []) {
    const spans = blockades.map(blockadeSpan);
    this.lanes = roads
      .filter((road) => TRAFFIC_ROAD_KINDS.has(road.kind))
      .flatMap((road) =>
        cutAtBlockades(withoutRepeatedPoints(road.points), spans).map((points) => ({
          points,
          width: road.width,
          bridge: road.bridge,
          oneway: road.oneway ?? false,
        })),
      )
      .filter((lane) => lane.points.length >= 2);
    this.connectEndpoints();
  }

  exitsFrom(lane: number, end: LaneEnd): LaneEntry[] {
    return this.exits.get(`${lane}:${end}`) ?? [];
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
