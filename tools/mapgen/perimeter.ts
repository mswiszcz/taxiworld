import {
  PERIMETER_INSET,
  blockadeSpan,
  isBlockade,
  pointInPolygon,
  segmentsCross,
  type BlockadeProp,
  type CityData,
  type Road,
  type Vec2,
} from "@taxiworld/shared";
import { round1, type Rect } from "./geometry.ts";
import type { Sourced } from "./props.ts";

export const PAVEMENT = 1.5;
export const ROAD_STOP = 6;
const MAX_SPAN_STRETCH = 2.5;
const MERGE_GAP = 1;
const WATER_STEP = 1;
export const BANK_MARGIN = 8;
const MIN_RUN = 1;
const MIN_STOP_GAP = 0.5;

export interface Side {
  start: Vec2;
  end: Vec2;
  heading: number;
}

export interface Crossing {
  road: number;
  segment: number;
  t: number;
  side: number;
  along: number;
  halfSpan: number;
}

export interface Perimeter {
  roads: Sourced<Road>[];
  blockades: BlockadeProp[];
  lines: Vec2[][];
}

type Interval = [from: number, to: number];

export function innerRect(bounds: Rect): Rect {
  return {
    minX: bounds.minX + PERIMETER_INSET,
    minY: bounds.minY + PERIMETER_INSET,
    maxX: bounds.maxX - PERIMETER_INSET,
    maxY: bounds.maxY - PERIMETER_INSET,
  };
}

export function perimeterSides(rect: Rect): Side[] {
  return [
    { start: [rect.minX, rect.minY], end: [rect.maxX, rect.minY], heading: Math.PI / 2 },
    { start: [rect.maxX, rect.minY], end: [rect.maxX, rect.maxY], heading: Math.PI },
    { start: [rect.maxX, rect.maxY], end: [rect.minX, rect.maxY], heading: -Math.PI / 2 },
    { start: [rect.minX, rect.maxY], end: [rect.minX, rect.minY], heading: 0 },
  ];
}

const sideLength = (side: Side): number =>
  Math.hypot(side.end[0] - side.start[0], side.end[1] - side.start[1]);

const pointAlong = (side: Side, along: number): Vec2 => {
  const length = sideLength(side);
  return [
    side.start[0] + ((side.end[0] - side.start[0]) * along) / length,
    side.start[1] + ((side.end[1] - side.start[1]) * along) / length,
  ];
};

const inward = (side: Side, [x, y]: Vec2): number =>
  (x - side.start[0]) * Math.cos(side.heading) + (y - side.start[1]) * Math.sin(side.heading);

export function findCrossings(roads: readonly Road[], rect: Rect): Crossing[] {
  const sides = perimeterSides(rect);
  const crossings: Crossing[] = [];
  roads.forEach((road, r) => {
    for (let i = 1; i < road.points.length; i++) {
      const a = road.points[i - 1]!;
      const b = road.points[i]!;
      sides.forEach((side, s) => {
        const fa = inward(side, a);
        const fb = inward(side, b);
        if (fa >= 0 === fb >= 0) return;
        const t = fa / (fa - fb);
        const point: Vec2 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
        const length = sideLength(side);
        const dx = (side.end[0] - side.start[0]) / length;
        const dy = (side.end[1] - side.start[1]) / length;
        const along = (point[0] - side.start[0]) * dx + (point[1] - side.start[1]) * dy;
        if (along < 0 || along > length) return;
        const segment = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const sin = Math.abs(((b[0] - a[0]) * dy - (b[1] - a[1]) * dx) / segment);
        const halfSpan = (road.width / 2 + PAVEMENT) / Math.max(sin, 1 / MAX_SPAN_STRETCH);
        crossings.push({ road: r, segment: i, t, side: s, along, halfSpan });
      });
    }
  });
  return crossings;
}

export function mergeIntervals(intervals: readonly Interval[], gap = MERGE_GAP): Interval[] {
  const merged: Interval[] = [];
  for (const [from, to] of [...intervals].sort((a, b) => a[0] - b[0])) {
    const last = merged.at(-1);
    if (last && from <= last[1] + gap) last[1] = Math.max(last[1], to);
    else merged.push([from, to]);
  }
  return merged;
}

export function placeBlockades(crossings: readonly Crossing[], rect: Rect): BlockadeProp[] {
  return perimeterSides(rect).flatMap((side, s) => {
    const length = sideLength(side);
    const spans = crossings
      .filter((crossing) => crossing.side === s)
      .map(({ along, halfSpan }): Interval => [
        Math.max(0, along - halfSpan),
        Math.min(length, along + halfSpan),
      ]);
    return mergeIntervals(spans).map(([from, to]): BlockadeProp => {
      const [x, y] = pointAlong(side, (from + to) / 2);
      return {
        kind: "blockade",
        position: [round1(x), round1(y)],
        heading: Math.round(side.heading * 1000) / 1000,
        width: round1(to - from),
      };
    });
  });
}

export function insertRoadStops(road: Road, crossings: readonly Crossing[]): Road {
  const stops = new Map<number, number[]>();
  for (const { segment, t } of crossings) {
    const a = road.points[segment - 1]!;
    const b = road.points[segment]!;
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const list = stops.get(segment) ?? [];
    for (const offset of [-ROAD_STOP, ROAD_STOP]) {
      const stop = t + offset / length;
      if (stop * length > MIN_STOP_GAP && (1 - stop) * length > MIN_STOP_GAP) list.push(stop);
    }
    stops.set(segment, list);
  }
  const points: Vec2[] = [road.points[0]!];
  for (let i = 1; i < road.points.length; i++) {
    const a = road.points[i - 1]!;
    const b = road.points[i]!;
    for (const t of [...(stops.get(i) ?? [])].sort((x, y) => x - y)) {
      points.push([round1(a[0] + (b[0] - a[0]) * t), round1(a[1] + (b[1] - a[1]) * t)]);
    }
    points.push(b);
  }
  return { ...road, points };
}

function wetIntervals(side: Side, water: readonly Vec2[][]): Interval[] {
  const length = sideLength(side);
  const wet: Interval[] = [];
  for (let along = 0; along <= length; along += WATER_STEP) {
    const [x, y] = pointAlong(side, along);
    if (water.some((polygon) => pointInPolygon(x, y, polygon))) {
      wet.push([along - BANK_MARGIN, along + BANK_MARGIN]);
    }
  }
  return mergeIntervals(wet, 0);
}

function complement(gaps: readonly Interval[], length: number): Interval[] {
  const runs: Interval[] = [];
  let cursor = 0;
  for (const [from, to] of mergeIntervals(gaps, 0)) {
    if (from > cursor) runs.push([cursor, Math.min(from, length)]);
    cursor = Math.max(cursor, to);
  }
  if (cursor < length) runs.push([cursor, length]);
  return runs.filter(([from, to]) => to - from >= MIN_RUN);
}

export function perimeterLines(
  rect: Rect,
  blockades: readonly BlockadeProp[],
  water: readonly Vec2[][],
): Vec2[][] {
  const lines: Vec2[][] = [];
  const sides = perimeterSides(rect);
  sides.forEach((side) => {
    const length = sideLength(side);
    const along = (p: Vec2): number =>
      ((p[0] - side.start[0]) * (side.end[0] - side.start[0]) +
        (p[1] - side.start[1]) * (side.end[1] - side.start[1])) /
      length;
    const closed = blockades
      .filter((blockade) => Math.abs(blockade.heading - side.heading) < 1e-3)
      .map((blockade): Interval => {
        const [a, b] = blockadeSpan(blockade).map(along) as [number, number];
        return [Math.min(a, b), Math.max(a, b)];
      });
    for (const [from, to] of complement([...closed, ...wetIntervals(side, water)], length)) {
      const start = pointAlong(side, from);
      const end = pointAlong(side, to);
      const line: Vec2[] = [
        [round1(start[0]), round1(start[1])],
        [round1(end[0]), round1(end[1])],
      ];
      const previous = lines.at(-1);
      const joins =
        previous &&
        from === 0 &&
        previous.at(-1)![0] === line[0]![0] &&
        previous.at(-1)![1] === line[0]![1];
      if (joins) previous.push(line[1]!);
      else lines.push(line);
    }
  });
  const first = lines[0];
  const last = lines.at(-1);
  if (first && last && first !== last) {
    const [fx, fy] = first[0]!;
    const [lx, ly] = last.at(-1)!;
    if (fx === lx && fy === ly) {
      lines.pop();
      lines[0] = [...last, ...first.slice(1)];
    }
  }
  return lines;
}

export function buildPerimeter(
  bounds: Rect,
  roads: readonly Sourced<Road>[],
  water: readonly Vec2[][],
): Perimeter {
  const rect = innerRect(bounds);
  const crossings = findCrossings(
    roads.map((road) => road.item),
    rect,
  );
  const blockades = placeBlockades(crossings, rect);
  return {
    roads: roads.map((road, r) => ({
      ...road,
      item: insertRoadStops(
        road.item,
        crossings.filter((crossing) => crossing.road === r),
      ),
    })),
    blockades,
    lines: perimeterLines(rect, blockades, water),
  };
}

export function uncoveredCrossings(city: Pick<CityData, "roads" | "props" | "bounds">): Vec2[] {
  const spans = city.props.filter(isBlockade).map(blockadeSpan);
  const rect = innerRect(city.bounds);
  return findCrossings(city.roads, rect).flatMap(({ road, segment, t }) => {
    const a = city.roads[road]!.points[segment - 1]!;
    const b = city.roads[road]!.points[segment]!;
    if (spans.some(([c, d]) => segmentsCross(a, b, c, d))) return [];
    return [[round1(a[0] + (b[0] - a[0]) * t), round1(a[1] + (b[1] - a[1]) * t)] as Vec2];
  });
}
