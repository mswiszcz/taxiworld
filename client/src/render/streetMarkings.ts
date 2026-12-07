import type { Road, RoadKind, Vec2 } from "@taxiworld/shared";
import {
  SpatialGrid,
  cumulativeLengths,
  dedupe,
  direction,
  distanceToSegment,
  hash2,
  offsetLine,
  pointAlong,
  sliceLine,
  tangentAt,
} from "./cityMath.ts";
import type { DecalPlacement } from "./decalLayout.ts";
import {
  boxHatch,
  dropBlockedManholes,
  kerbDecals,
  laneArrows,
  turnsFor,
  zebraDecals,
  type Clear,
  type RoadLine,
} from "./streetDecals.ts";

export type MarkingColor = "white" | "yellow";

export interface MarkingStrip {
  points: Vec2[];
  width: number;
  color: MarkingColor;
  road: Road;
}

export interface ZebraCrossing {
  centre: Vec2;
  tangent: Vec2;
  kerbs: readonly [low: number, high: number];
  bridge: boolean;
}

export interface MarkingLayout {
  strips: MarkingStrip[];
  decals: DecalPlacement[];
  crossings: ZebraCrossing[];
}

export interface Junction {
  point: Vec2;
  roads: Set<Road>;
  arms: number;
  clearance: number;
}

export const DASH_LENGTH = 4.5;
export const DASH_PERIOD = 9;
export const ZEBRA_LENGTH = 3;
export const ZEBRA_STRIPE = 0.6;
export const ZEBRA_PITCH = 1.1;
export const JUNCTION_MARGIN = 2;
export const ZEBRA_SPACING = 20;
const ZEBRA_CHANCE = 0.8;
const ZEBRA_MIN_ROAD = 9;
const ZEBRA_MAX_CURVE_DOT = 0.92;
const STOP_LINE_WIDTH = 0.45;
const STOP_LINE_OFFSET = 1.5;
const LANE_LINE_MIN_WIDTH = 10;
const CENTRE_WIDTH = 0.4;
const DOUBLE_GAP = 0.3;
const DOUBLE_WIDTH = 0.25;
const LANE_WIDTH = 3.5;
const MARKED: ReadonlySet<RoadKind> = new Set(["major", "minor"]);
const JOINING: ReadonlySet<RoadKind> = new Set(["major", "minor", "service"]);
const ROAD_RANK: Record<RoadKind, number> = { pedestrian: 0, service: 1, minor: 2, major: 3 };

interface JoiningSeg {
  road: Road;
  roadIdx: number;
  rank: number;
  bridge: boolean;
  a: Vec2;
  b: Vec2;
  half: number;
}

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

export interface OutgoingArm {
  road: Road;
  ux: number;
  uy: number;
  length: number;
  half: number;
  angle: number;
  inbound: boolean;
  path: Vec2[];
}

export function outgoingArms(junction: Junction): OutgoingArm[] {
  const arms: OutgoingArm[] = [];
  const [jx, jy] = junction.point;
  for (const road of junction.roads) {
    const line = dedupe(road.points);
    const half = road.width / 2;
    line.forEach((vertex, i) => {
      if (vertex[0] !== jx || vertex[1] !== jy) return;
      for (const [nb, leaving, path] of [
        [line[i - 1], false, line.slice(0, i + 1).reverse()],
        [line[i + 1], true, line.slice(i)],
      ] as const) {
        if (!nb) continue;
        const length = Math.hypot(nb[0] - jx, nb[1] - jy);
        if (length < 1e-6) continue;
        const [ux, uy] = direction(junction.point, nb);
        const inbound = !(road.oneway && leaving);
        arms.push({ road, ux, uy, length, half, angle: Math.atan2(uy, ux), inbound, path });
      }
    });
  }
  return arms.sort((a, b) => a.angle - b.angle);
}

export function isContinuation(junction: Junction): boolean {
  if (junction.arms !== 2 || junction.roads.size !== 2) return false;
  const arms = outgoingArms(junction);
  if (arms.length !== 2) return false;
  return arms[0]!.ux * arms[1]!.ux + arms[0]!.uy * arms[1]!.uy <= -0.82;
}

export function isTrueCrossing(junction: Junction): boolean {
  if (junction.arms < 3) return false;
  const arms = outgoingArms(junction);
  for (let i = 0; i < arms.length; i++) {
    for (let j = i + 1; j < arms.length; j++) {
      if (Math.abs(arms[i]!.ux * arms[j]!.ux + arms[i]!.uy * arms[j]!.uy) < 0.78) return true;
    }
  }
  return false;
}

function zebraReach(junction: Junction): number {
  return junction.clearance + JUNCTION_MARGIN + ZEBRA_LENGTH;
}

export function hasZebra(junction: Junction): boolean {
  return isTrueCrossing(junction) && hash2(junction.point[0], junction.point[1], 41) < ZEBRA_CHANCE;
}

function buildJoiningGrid(roads: readonly Road[]): SpatialGrid<JoiningSeg> {
  const grid = new SpatialGrid<JoiningSeg>(32);
  roads.forEach((road, roadIdx) => {
    if (!JOINING.has(road.kind)) return;
    const rank = ROAD_RANK[road.kind];
    const half = road.width / 2;
    const line = dedupe(road.points);
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1]!;
      const b = line[i]!;
      grid.insertBox(
        Math.min(a[0], b[0]) - half,
        Math.min(a[1], b[1]) - half,
        Math.max(a[0], b[0]) + half,
        Math.max(a[1], b[1]) + half,
        { road, roadIdx, rank, bridge: road.bridge, a, b, half },
      );
    }
  });
  return grid;
}

function landsOnOtherRoad(
  segGrid: SpatialGrid<JoiningSeg>,
  road: Road,
  point: Vec2,
  extra = ZEBRA_LENGTH,
  exclude?: Road,
): boolean {
  for (const seg of segGrid.near(point[0], point[1], extra + 2)) {
    if (seg.road === road || seg.road === exclude || seg.bridge !== road.bridge) continue;
    if (distanceToSegment(point[0], point[1], seg.a, seg.b) < seg.half + extra) return true;
  }
  return false;
}

interface ParallelSibling {
  road: Road;
  dot: number;
  offset: number;
}

function findParallelSibling(
  segGrid: SpatialGrid<JoiningSeg>,
  road: Road,
  point: Vec2,
  tx: number,
  ty: number,
): ParallelSibling | undefined {
  if (!road.oneway) return undefined;
  let best: (ParallelSibling & { dist: number }) | undefined;
  for (const seg of segGrid.near(point[0], point[1], road.width + 8)) {
    if (
      seg.road === road ||
      !seg.road.oneway ||
      !MARKED.has(seg.road.kind) ||
      seg.bridge !== road.bridge
    ) {
      continue;
    }
    const dx = seg.b[0] - seg.a[0];
    const dy = seg.b[1] - seg.a[1];
    const len2 = dx * dx + dy * dy;
    if (len2 < 1e-6) continue;
    const len = Math.sqrt(len2);
    const sx = dx / len;
    const sy = dy / len;
    const dot = tx * sx + ty * sy;
    if (Math.abs(dot) < 0.88) continue;
    const u = Math.max(
      0,
      Math.min(1, ((point[0] - seg.a[0]) * dx + (point[1] - seg.a[1]) * dy) / len2),
    );
    const cx = seg.a[0] + dx * u;
    const cy = seg.a[1] + dy * u;
    const alongDiff = Math.abs((cx - point[0]) * tx + (cy - point[1]) * ty);
    if (alongDiff > 3.5) continue;
    const dist = Math.hypot(cx - point[0], cy - point[1]);
    const gap = dist - road.width / 2 - seg.road.width / 2;
    if (dist > 1.0 && gap <= 4.5 && (!best || dist < best.dist)) {
      const offset = -(cx - point[0]) * ty + (cy - point[1]) * tx;
      best = { road: seg.road, dot, offset, dist };
    }
  }
  return best ? { road: best.road, dot: best.dot, offset: best.offset } : undefined;
}

function polylineLength(points: readonly Vec2[]): number {
  let sum = 0;
  for (let i = 1; i < points.length; i++) {
    sum += Math.hypot(points[i]![0] - points[i - 1]![0], points[i]![1] - points[i - 1]![1]);
  }
  return sum;
}

function clipStripToOwnRoad(
  strip: MarkingStrip,
  roadIdx: number,
  segGrid: SpatialGrid<JoiningSeg>,
): MarkingStrip[] {
  const myRank = ROAD_RANK[strip.road.kind];
  const sampled: Vec2[] = [];
  const line = dedupe(strip.points);
  if (line.length < 2) return [];
  sampled.push(line[0]!);
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1]!;
    const [bx, by] = line[i]!;
    const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 2));
    for (let k = 1; k <= steps; k++) {
      const t = k / steps;
      sampled.push([ax + (bx - ax) * t, ay + (by - ay) * t]);
    }
  }
  const onOther = (p: Vec2): boolean => {
    for (const seg of segGrid.near(p[0], p[1], 1)) {
      if (seg.road === strip.road || seg.bridge !== strip.road.bridge) continue;
      if (seg.rank < myRank || (seg.rank === myRank && seg.roadIdx > roadIdx)) continue;
      if (distanceToSegment(p[0], p[1], seg.a, seg.b) < seg.half - 0.15) return true;
    }
    return false;
  };
  const kept: MarkingStrip[] = [];
  let run: Vec2[] = [];
  const flush = (): void => {
    if (run.length >= 2 && polylineLength(run) >= 1.5) {
      kept.push({ ...strip, points: run });
    }
    run = [];
  };
  for (const p of sampled) {
    if (onOther(p)) flush();
    else run.push(p);
  }
  flush();
  return kept;
}

function junctionArrows(
  frame: RoadLine,
  s: number,
  junction: Junction,
  clear: Clear,
): DecalPlacement[] {
  const exits = outgoingArms(junction).map((arm): Vec2 => [arm.ux, arm.uy]);
  const [tx, ty] = tangentAt(frame.line, frame.lengths, s);
  return ([-1, 1] as const).flatMap((side) => {
    const travel: Vec2 = [-side * tx, -side * ty];
    return laneArrows(frame, s, junction.clearance, side, turnsFor(travel, exits), clear);
  });
}

function crossingHatch(junction: Junction): DecalPlacement[] {
  const arms = outgoingArms(junction).map(({ road, ux, uy }) => ({
    road,
    heading: [ux, uy] as Vec2,
  }));
  return arms.some(({ road }) => road.bridge) ? [] : boxHatch(junction.point, arms);
}

export function roadMarkings(roads: readonly Road[]): MarkingLayout {
  const junctions = findJunctions(roads);
  const segGrid = buildJoiningGrid(roads);
  const strips: MarkingStrip[] = [];
  const decals: DecalPlacement[] = [];
  const crossings: { point: Vec2; junction: Junction; zebra: ZebraCrossing }[] = [];
  roads.forEach((road, roadIdx) => {
    if (!MARKED.has(road.kind)) return;
    const line = dedupe(road.points);
    if (line.length < 2) return;
    const lengths = cumulativeLengths(line);
    const total = lengths.at(-1)!;
    const frame: RoadLine = { road, line, lengths };
    const clearOfRoads: Clear = (point) => !landsOnOtherRoad(segGrid, road, point, 0.5);
    const stops: { s: number; junction: Junction }[] = [];
    line.forEach((point, i) => {
      const junction = junctions.get(keyOf(point));
      if (junction && !isContinuation(junction)) stops.push({ s: lengths[i]!, junction });
    });
    const blocked = stops.map(({ s, junction }) => {
      const reach = hasZebra(junction)
        ? zebraReach(junction) + STOP_LINE_OFFSET + 2.5
        : zebraReach(junction) + 1;
      return [s - reach, s + reach] as [number, number];
    });
    for (const [from, to] of freeIntervals(total, blocked)) {
      for (const strip of lineMarkings(road, line, lengths, from, to)) {
        strips.push(...clipStripToOwnRoad(strip, roadIdx, segGrid));
      }
      decals.push(...kerbDecals(frame, from, to, clearOfRoads));
    }
    for (const { s, junction } of stops) {
      decals.push(...junctionArrows(frame, s, junction, clearOfRoads));
    }
    for (const { s, junction } of stops) {
      if (!hasZebra(junction) || total < ZEBRA_MIN_ROAD || (road.oneway && road.width < 5)) {
        continue;
      }
      for (const side of [-1, 1]) {
        const centre = s + side * (junction.clearance + JUNCTION_MARGIN + ZEBRA_LENGTH / 2);
        if (centre - ZEBRA_LENGTH / 2 < 0 || centre + ZEBRA_LENGTH / 2 > total) continue;
        const [tx0, ty0] = tangentAt(line, lengths, Math.max(0, centre - ZEBRA_LENGTH));
        const [tx1, ty1] = tangentAt(line, lengths, Math.min(total, centre + ZEBRA_LENGTH));
        if (tx0 * tx1 + ty0 * ty1 < ZEBRA_MAX_CURVE_DOT) continue;
        const point = pointAlong(line, lengths, centre);
        const [tx, ty] = tangentAt(line, lengths, centre);
        const sib = findParallelSibling(segGrid, road, point, tx, ty);
        const vMin = sib
          ? Math.min(-road.width / 2, sib.offset - sib.road.width / 2)
          : -road.width / 2;
        const vMax = sib
          ? Math.max(road.width / 2, sib.offset + sib.road.width / 2)
          : road.width / 2;
        const midOff = (vMin + vMax) / 2;
        const checkPt: Vec2 = [point[0] - ty * midOff, point[1] + tx * midOff];
        const edgeLo = vMin + 0.5;
        const edgeHi = vMax - 0.5;
        const crowded = crossings.some(
          (other) =>
            other.junction !== junction &&
            Math.hypot(other.point[0] - checkPt[0], other.point[1] - checkPt[1]) < ZEBRA_SPACING,
        );
        const exclude = sib?.road;
        const fore = pointAlong(line, lengths, centre - ZEBRA_LENGTH / 2);
        const aft = pointAlong(line, lengths, centre + ZEBRA_LENGTH / 2);
        const hitsOther =
          landsOnOtherRoad(segGrid, road, checkPt, ZEBRA_LENGTH, exclude) ||
          landsOnOtherRoad(
            segGrid,
            road,
            [fore[0] - ty * midOff, fore[1] + tx * midOff],
            0.5,
            exclude,
          ) ||
          landsOnOtherRoad(
            segGrid,
            road,
            [aft[0] - ty * midOff, aft[1] + tx * midOff],
            0.5,
            exclude,
          ) ||
          landsOnOtherRoad(
            segGrid,
            road,
            [point[0] - ty * edgeLo, point[1] + tx * edgeLo],
            0.5,
            exclude,
          ) ||
          landsOnOtherRoad(
            segGrid,
            road,
            [point[0] - ty * edgeHi, point[1] + tx * edgeHi],
            0.5,
            exclude,
          );
        if (crowded || hitsOther) continue;
        crossings.push({
          point: checkPt,
          junction,
          zebra: { centre: point, tangent: [tx, ty], kerbs: [vMin, vMax], bridge: road.bridge },
        });
        const { strips: zStrips, spanMin, spanMax } = zebraSpan(road, point, tx, ty, vMin, vMax);
        strips.push(...zStrips);
        const clearOfOthers: Clear = (p) => !landsOnOtherRoad(segGrid, road, p, 0.5, exclude);
        decals.push(...zebraDecals(frame, centre, side as -1 | 1, vMin, vMax, clearOfOthers));

        const emitStop = (
          atS: number,
          stopSide: number,
          rangeMin: number,
          rangeMax: number,
          fullWidth: boolean,
        ) => {
          if (atS < 0 || atS > total) return;
          const stop = stopLine(road, line, lengths, atS, stopSide, rangeMin, rangeMax, fullWidth);
          if (!stop) return;
          const stopPt = pointAlong(line, lengths, atS);
          const stopCheck: Vec2 = [
            stopPt[0] - ty * ((rangeMin + rangeMax) / 2),
            stopPt[1] + tx * ((rangeMin + rangeMax) / 2),
          ];
          if (
            !landsOnOtherRoad(segGrid, road, stopCheck, 0.5, exclude) &&
            !landsOnOtherRoad(segGrid, road, stop.points[0]!, 0.5, exclude) &&
            !landsOnOtherRoad(segGrid, road, stop.points[1]!, 0.5, exclude)
          ) {
            strips.push(stop);
          }
        };

        const stopOffset = ZEBRA_LENGTH / 2 + STOP_LINE_OFFSET;
        const stopS = centre + side * stopOffset;
        const roadApproaching = !road.oneway || side < 0;
        const sibApproaching = sib
          ? !sib.road.oneway || (sib.dot > 0 ? side < 0 : side > 0)
          : false;
        if (!sib) {
          if (roadApproaching) emitStop(stopS, side, spanMin, spanMax, Boolean(road.oneway));
        } else if (roadApproaching && sibApproaching) {
          emitStop(stopS, side, spanMin, spanMax, Boolean(road.oneway) && Boolean(sib.road.oneway));
        } else {
          if (roadApproaching) {
            emitStop(
              stopS,
              side,
              Math.max(-road.width / 2 + 0.3, spanMin),
              Math.min(road.width / 2 - 0.3, spanMax),
              Boolean(road.oneway),
            );
          }
          if (sibApproaching) {
            emitStop(
              stopS,
              side,
              Math.max(sib.offset - sib.road.width / 2 + 0.3, spanMin),
              Math.min(sib.offset + sib.road.width / 2 - 0.3, spanMax),
              Boolean(sib.road.oneway),
            );
          }
        }
      }
    }
  });
  for (const junction of junctions.values()) decals.push(...crossingHatch(junction));
  return {
    strips,
    decals: dropBlockedManholes(decals, strips),
    crossings: crossings.map(({ zebra }) => zebra),
  };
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

function zebraSpan(
  road: Road,
  [cx, cy]: Vec2,
  tx: number,
  ty: number,
  vMin: number,
  vMax: number,
): { strips: MarkingStrip[]; spanMin: number; spanMax: number } {
  const usable = Math.max(0, vMax - vMin - 1);
  const count = Math.max(1, Math.floor(usable / ZEBRA_PITCH));
  const mid = (vMin + vMax) / 2;
  const half = ZEBRA_LENGTH / 2;
  const spanHalf = ((count - 1) * ZEBRA_PITCH) / 2 + ZEBRA_STRIPE / 2;
  const strips = Array.from({ length: count }, (_, i) => {
    const offset = mid + (i - (count - 1) / 2) * ZEBRA_PITCH;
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
  return { strips, spanMin: mid - spanHalf, spanMax: mid + spanHalf };
}

function stopLine(
  road: Road,
  line: Vec2[],
  lengths: number[],
  s: number,
  side: number,
  clampMin: number,
  clampMax: number,
  fullWidth = Boolean(road.oneway),
): MarkingStrip | undefined {
  const [cx, cy] = pointAlong(line, lengths, s);
  const [tx, ty] = tangentAt(line, lengths, s);
  const half = road.width / 2 - 0.3;
  const rawFrom = fullWidth ? -Infinity : side < 0 ? 0.25 : -half;
  const rawTo = fullWidth ? Infinity : side < 0 ? half : -0.25;
  const from = Math.max(rawFrom, clampMin);
  const to = Math.min(rawTo, clampMax);
  if (to - from < 0.8) return undefined;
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
