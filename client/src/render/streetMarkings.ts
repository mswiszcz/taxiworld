import type { Road, RoadKind, Vec2 } from "@taxiworld/shared";
import {
  cumulativeLengths,
  dedupe,
  distanceToSegment,
  hash2,
  offsetLine,
  pointAlong,
  sliceLine,
  tangentAt,
} from "./cityMath.ts";

export type MarkingColor = "white" | "yellow";

export interface MarkingStrip {
  points: Vec2[];
  width: number;
  color: MarkingColor;
  road: Road;
}

export interface Junction {
  point: Vec2;
  roads: Set<Road>;
  arms: number;
  clearance: number;
}

export const DASH_LENGTH = 3;
export const DASH_PERIOD = 6;
export const ZEBRA_LENGTH = 3;
export const ZEBRA_STRIPE = 0.6;
export const ZEBRA_PITCH = 1.1;
export const JUNCTION_MARGIN = 2;
export const ZEBRA_SPACING = 20;
const ZEBRA_CHANCE = 0.65;
const ZEBRA_MIN_ROAD = 14;
const ZEBRA_MAX_CURVE_DOT = 0.92;
const STOP_LINE_WIDTH = 0.45;
const STOP_LINE_OFFSET = 1.5;
const LANE_LINE_MIN_WIDTH = 10;
const CENTRE_WIDTH = 0.3;
const DOUBLE_GAP = 0.22;
const DOUBLE_WIDTH = 0.18;
const LANE_WIDTH = 3.5;
const MARKED: ReadonlySet<RoadKind> = new Set(["major", "minor"]);
const JOINING: ReadonlySet<RoadKind> = new Set(["major", "minor", "service"]);

const keyOf = (point: Vec2) => `${point[0]},${point[1]}`;

export function findJunctions(roads: readonly Road[]): Map<string, Junction> {
  const nodes = new Map<string, Junction>();
  for (const road of roads) {
    if (!JOINING.has(road.kind)) continue;
    const line = dedupe(road.points);
    line.forEach((point, i) => {
      const key = keyOf(point);
      const node = nodes.get(key) ?? { point, roads: new Set(), arms: 0, clearance: 0 };
      node.roads.add(road);
      node.arms += i === 0 || i === line.length - 1 ? 1 : 2;
      node.clearance = Math.max(node.clearance, road.width / 2);
      nodes.set(key, node);
    });
  }
  for (const [key, node] of nodes) if (node.roads.size < 2) nodes.delete(key);
  return nodes;
}

function zebraReach(junction: Junction): number {
  return junction.clearance + JUNCTION_MARGIN + ZEBRA_LENGTH;
}

export function hasZebra(junction: Junction): boolean {
  return junction.arms >= 3 && hash2(junction.point[0], junction.point[1], 41) < ZEBRA_CHANCE;
}

function landsOnOtherRoad(roads: readonly Road[], road: Road, point: Vec2): boolean {
  for (const other of roads) {
    if (other === road || !JOINING.has(other.kind) || other.bridge !== road.bridge) continue;
    const reach = other.width / 2 + ZEBRA_LENGTH;
    const line = dedupe(other.points);
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1]!;
      const b = line[i]!;
      if (
        point[0] < Math.min(a[0], b[0]) - reach ||
        point[0] > Math.max(a[0], b[0]) + reach ||
        point[1] < Math.min(a[1], b[1]) - reach ||
        point[1] > Math.max(a[1], b[1]) + reach
      ) {
        continue;
      }
      if (distanceToSegment(point[0], point[1], a, b) < reach) return true;
    }
  }
  return false;
}

export function roadMarkings(roads: readonly Road[]): MarkingStrip[] {
  const junctions = findJunctions(roads);
  const strips: MarkingStrip[] = [];
  const crossings: { point: Vec2; junction: Junction }[] = [];
  for (const road of roads) {
    if (!MARKED.has(road.kind)) continue;
    const line = dedupe(road.points);
    if (line.length < 2) continue;
    const lengths = cumulativeLengths(line);
    const total = lengths.at(-1)!;
    const stops: { s: number; junction: Junction }[] = [];
    line.forEach((point, i) => {
      const junction = junctions.get(keyOf(point));
      if (junction) stops.push({ s: lengths[i]!, junction });
    });
    const blocked = stops.map(({ s, junction }) => {
      const reach = zebraReach(junction) + 1;
      return [s - reach, s + reach] as [number, number];
    });
    for (const [from, to] of freeIntervals(total, blocked)) {
      strips.push(...lineMarkings(road, line, lengths, from, to));
    }
    for (const { s, junction } of stops) {
      if (!hasZebra(junction) || total < ZEBRA_MIN_ROAD) continue;
      for (const side of [-1, 1]) {
        const centre = s + side * (junction.clearance + JUNCTION_MARGIN + ZEBRA_LENGTH / 2);
        if (centre - ZEBRA_LENGTH / 2 < 0 || centre + ZEBRA_LENGTH / 2 > total) continue;
        const [tx0, ty0] = tangentAt(line, lengths, Math.max(0, centre - ZEBRA_LENGTH));
        const [tx1, ty1] = tangentAt(line, lengths, Math.min(total, centre + ZEBRA_LENGTH));
        if (tx0 * tx1 + ty0 * ty1 < ZEBRA_MAX_CURVE_DOT) continue;
        const point = pointAlong(line, lengths, centre);
        const crowded = crossings.some(
          (other) =>
            other.junction !== junction &&
            Math.hypot(other.point[0] - point[0], other.point[1] - point[1]) < ZEBRA_SPACING,
        );
        if (crowded || landsOnOtherRoad(roads, road, point)) continue;
        crossings.push({ point, junction });
        strips.push(...zebra(road, line, lengths, centre));
        const stopS = centre + side * (ZEBRA_LENGTH / 2 + STOP_LINE_OFFSET);
        if (stopS >= 0 && stopS <= total) {
          strips.push(stopLine(road, line, lengths, stopS, side));
        }
      }
    }
  }
  return strips;
}

export function freeIntervals(
  total: number,
  blocked: readonly [number, number][],
): [number, number][] {
  const sorted = [...blocked].sort((a, b) => a[0] - b[0]);
  const free: [number, number][] = [];
  let cursor = 0;
  for (const [start, end] of sorted) {
    if (start > cursor) free.push([cursor, Math.min(start, total)]);
    cursor = Math.max(cursor, end);
  }
  if (cursor < total) free.push([cursor, total]);
  return free.filter(([a, b]) => b - a >= DASH_LENGTH);
}

function lineMarkings(
  road: Road,
  line: Vec2[],
  lengths: number[],
  from: number,
  to: number,
): MarkingStrip[] {
  if (road.oneway) {
    const lanes = Math.max(1, Math.round(road.width / LANE_WIDTH));
    return Array.from({ length: lanes - 1 }, (_, k) =>
      dashes(road, offsetLine(line, road.width * ((k + 1) / lanes - 0.5)), lengths, from, to),
    ).flat();
  }
  if (road.kind === "major") {
    const strips: MarkingStrip[] = [-1, 1].map((side) => ({
      points: sliceLine(offsetLine(line, side * DOUBLE_GAP), lengths, from, to),
      width: DOUBLE_WIDTH,
      color: "yellow" as const,
      road,
    }));
    if (road.width >= LANE_LINE_MIN_WIDTH) {
      for (const side of [-1, 1]) {
        strips.push(...dashes(road, offsetLine(line, (side * road.width) / 4), lengths, from, to));
      }
    }
    return strips;
  }
  return dashes(road, line, lengths, from, to);
}

function dashes(
  road: Road,
  line: Vec2[],
  lengths: number[],
  from: number,
  to: number,
): MarkingStrip[] {
  const span = to - from;
  const count = Math.floor((span + DASH_PERIOD - DASH_LENGTH) / DASH_PERIOD);
  const start = from + (span - (count * DASH_PERIOD - (DASH_PERIOD - DASH_LENGTH))) / 2;
  return Array.from({ length: count }, (_, i) => {
    const s = start + i * DASH_PERIOD;
    return {
      points: sliceLine(line, lengths, s, s + DASH_LENGTH),
      width: CENTRE_WIDTH,
      color: "white" as const,
      road,
    };
  });
}

function zebra(road: Road, line: Vec2[], lengths: number[], s: number): MarkingStrip[] {
  const [cx, cy] = pointAlong(line, lengths, s);
  const [tx, ty] = tangentAt(line, lengths, s);
  const count = Math.max(1, Math.floor((road.width - 1) / ZEBRA_PITCH));
  const half = ZEBRA_LENGTH / 2;
  return Array.from({ length: count }, (_, i) => {
    const offset = (i - (count - 1) / 2) * ZEBRA_PITCH;
    const ox = cx - ty * offset;
    const oy = cy + tx * offset;
    return {
      points: [
        [ox - tx * half, oy - ty * half],
        [ox + tx * half, oy + ty * half],
      ] as Vec2[],
      width: ZEBRA_STRIPE,
      color: "white" as const,
      road,
    };
  });
}

function stopLine(
  road: Road,
  line: Vec2[],
  lengths: number[],
  s: number,
  side: number,
): MarkingStrip {
  const [cx, cy] = pointAlong(line, lengths, s);
  const [tx, ty] = tangentAt(line, lengths, s);
  const half = road.width / 2 - 0.3;
  const from = road.oneway ? -half : side < 0 ? 0.25 : -half;
  const to = road.oneway ? half : side < 0 ? half : -0.25;
  return {
    points: [
      [cx - ty * from, cy + tx * from],
      [cx - ty * to, cy + tx * to],
    ],
    width: STOP_LINE_WIDTH,
    color: "white",
    road,
  };
}
