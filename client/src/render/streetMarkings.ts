import {
  buildRoadLayout,
  type Road,
  type RoadKind,
  type RoadLayout,
  type RoadNodeArm,
  type RoadNodeLayout,
  type Vec2,
} from "@taxiworld/shared";
import {
  cumulativeLengths,
  dedupe,
  direction,
  hash2,
  offsetLine,
  pointAlong,
  sliceLine,
  tangentAt,
} from "./cityMath.ts";
import type { DecalPlacement } from "./decalLayout.ts";
import {
  TIER,
  boxHatch,
  kerbDecals,
  laneArrows,
  lookShift,
  resolveOverlaps,
  turnsFor,
  zebraDecals,
  zigzagClearance,
  type Clear,
  type KerbFlows,
  type PaintBox,
  type RoadLine,
  type TieredStrip,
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

export interface OutgoingArm {
  road: Road;
  ux: number;
  uy: number;
  length: number;
  half: number;
  angle: number;
  inbound: boolean;
  forward: boolean;
  path: Vec2[];
}

export const DASH_LENGTH = 4.5;
export const DASH_PERIOD = 9;
export const ZEBRA_LENGTH = 3;
export const ZEBRA_STRIPE = 0.6;
export const ZEBRA_PITCH = 1.1;
export const JUNCTION_MARGIN = 2;
export const ZEBRA_SPACING = 20;
const ZEBRA_CHANCE = 0.7;
const ZEBRA_MIN_USABLE = 18;
const ZEBRA_MAX_CURVE_DOT = 0.92;
const STOP_LINE_WIDTH = 0.45;
const STOP_LINE_OFFSET = 1.6;
const GIVE_WAY_WIDTH = 0.25;
const GIVE_WAY_SPACING = 0.3;
const GIVE_WAY_DASH = 0.6;
const GIVE_WAY_GAP = 0.3;
const GIVE_WAY_DEPTH = 2 * GIVE_WAY_WIDTH + GIVE_WAY_SPACING;
const JUNCTION_SETBACK = 0.35;
const THROUGH_DOT = -0.7;
const MAJOR_ARMS = 3;
const MAJOR_ARMS_AT_CROSSROADS = 2;
const CROSSROADS = 4;
const LANE_LINE_MIN_WIDTH = 10;
const CENTRE_WIDTH = 0.35;
const DOUBLE_GAP = 0.3;
const DOUBLE_WIDTH = 0.25;
const LANE_WIDTH = 3.5;
const MARKED: ReadonlySet<RoadKind> = new Set(["major", "minor"]);
const JOINING: ReadonlySet<RoadKind> = new Set(["major", "minor", "service"]);
const ROAD_RANK: Record<RoadKind, number> = { pedestrian: 0, service: 1, minor: 2, major: 3 };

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
        arms.push({
          road,
          ux,
          uy,
          length,
          half,
          angle: Math.atan2(uy, ux),
          inbound,
          forward: leaving,
          path,
        });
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

export function hasZebra(junction: Junction): boolean {
  return isTrueCrossing(junction) && hash2(junction.point[0], junction.point[1], 41) < ZEBRA_CHANCE;
}

export function signalised(arms: readonly Pick<OutgoingArm, "road">[]): boolean {
  const major = arms.filter((arm) => arm.road.kind === "major").length;
  return major >= MAJOR_ARMS || (arms.length >= CROSSROADS && major >= MAJOR_ARMS_AT_CROSSROADS);
}

type ArmLine = "stop" | "giveWay";

const armScore = (arm: RoadNodeArm) => ROAD_RANK[arm.road.kind] * 100 + arm.half;
const armDot = (a: RoadNodeArm, b: RoadNodeArm) => a.ux * b.ux + a.uy * b.uy;

function priorityArms(arms: readonly RoadNodeArm[]): ReadonlySet<RoadNodeArm> {
  let through: [RoadNodeArm, RoadNodeArm] | undefined;
  let best = -Infinity;
  arms.forEach((a, i) => {
    for (const b of arms.slice(i + 1)) {
      const score = Math.min(armScore(a), armScore(b));
      if (armDot(a, b) <= THROUGH_DOT && score > best) {
        through = [a, b];
        best = score;
      }
    }
  });
  if (through) {
    const floor = Math.min(...through.map((arm) => ROAD_RANK[arm.road.kind]));
    const rest = arms.filter((arm) => !through!.includes(arm));
    if (rest.every((arm) => ROAD_RANK[arm.road.kind] <= floor)) return new Set(through);
  }
  const lead = arms.reduce((a, b) => (armScore(b) > armScore(a) ? b : a));
  const partnerScore = (arm: RoadNodeArm) => ROAD_RANK[arm.road.kind] * 10 - armDot(lead, arm);
  const partner = arms
    .filter((arm) => arm !== lead)
    .reduce((a, b) => (partnerScore(b) > partnerScore(a) ? b : a));
  return new Set([lead, partner]);
}

function isTrueNodeCrossing(node: RoadNodeLayout): boolean {
  if (node.arms.length < 3) return false;
  for (let i = 0; i < node.arms.length; i++) {
    for (let j = i + 1; j < node.arms.length; j++) {
      if (Math.abs(armDot(node.arms[i]!, node.arms[j]!)) < 0.78) return true;
    }
  }
  return false;
}

function nodeArmLines(
  node: RoadNodeLayout,
  osmSignals: readonly Vec2[],
): { sig: boolean; lines: Map<RoadNodeArm, ArmLine> } {
  const lines = new Map<RoadNodeArm, ArmLine>();
  if (node.arms.length < 3 || !isTrueNodeCrossing(node)) return { sig: false, lines };
  const hasOsmSig = osmSignals.some(
    ([sx, sy]) => Math.hypot(sx - node.point[0], sy - node.point[1]) <= 6,
  );
  const sig = hasOsmSig || signalised(node.arms);
  const kind: ArmLine = sig ? "stop" : "giveWay";
  const priority = sig ? new Set<RoadNodeArm>() : priorityArms(node.arms);
  for (const arm of node.arms) {
    if (arm.inbound && !priority.has(arm)) lines.set(arm, kind);
  }
  return { sig, lines };
}

function dashedAcross(strip: MarkingStrip): MarkingStrip[] {
  const [a, b] = strip.points as [Vec2, Vec2];
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const count = Math.max(1, Math.round((length + GIVE_WAY_GAP) / (GIVE_WAY_DASH + GIVE_WAY_GAP)));
  const pitch = (length + GIVE_WAY_GAP) / count;
  const dash = pitch - GIVE_WAY_GAP;
  const at = (d: number): Vec2 => [
    a[0] + ((b[0] - a[0]) * d) / length,
    a[1] + ((b[1] - a[1]) * d) / length,
  ];
  return Array.from({ length: count }, (_, i) => ({
    ...strip,
    points: [at(i * pitch), at(i * pitch + dash)],
  }));
}

function edgeStopLine(
  road: Road,
  line: readonly Vec2[],
  lengths: readonly number[],
  s: number,
  side: -1 | 1,
  width: number,
): MarkingStrip | undefined {
  const [cx, cy] = pointAlong(line, lengths, s);
  const [tx, ty] = tangentAt(line, lengths, s);
  const half = road.width / 2 - 0.25;
  const from = road.oneway ? -half : side < 0 ? 0.2 : -half;
  const to = road.oneway ? half : side < 0 ? half : -0.2;
  if (to - from < 0.7) return undefined;
  return {
    points: [
      [cx - ty * from, cy + tx * from],
      [cx - ty * to, cy + tx * to],
    ],
    width,
    color: "white",
    road,
  };
}

function emitApproachLine(frame: RoadLine, s: number, side: -1 | 1, kind: ArmLine): MarkingStrip[] {
  const total = frame.lengths.at(-1)!;
  if (s < 0.1 || s > total - 0.1) return [];
  if (kind === "stop") {
    const strip = edgeStopLine(frame.road, frame.line, frame.lengths, s, side, STOP_LINE_WIDTH);
    return strip ? [strip] : [];
  }
  return [s, s + side * (GIVE_WAY_WIDTH + GIVE_WAY_SPACING)].flatMap((at) => {
    if (at < 0.1 || at > total - 0.1) return [];
    const strip = edgeStopLine(frame.road, frame.line, frame.lengths, at, side, GIVE_WAY_WIDTH);
    return strip ? dashedAcross(strip) : [];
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
  const usable = Math.max(0, vMax - vMin - 0.8);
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

export function freeIntervals(
  total: number,
  blocked: readonly [number, number][],
  minLen = DASH_LENGTH,
): [number, number][] {
  const sorted = [...blocked].sort((a, b) => a[0] - b[0]);
  const free: [number, number][] = [];
  let cursor = 0;
  for (const [start, end] of sorted) {
    if (start > cursor) free.push([cursor, Math.min(start, total)]);
    cursor = Math.max(cursor, end);
  }
  if (cursor < total) free.push([cursor, total]);
  return free.filter(([a, b]) => b - a >= minLen);
}

type Anchors = readonly [start: boolean, end: boolean];

function lineMarkings(
  road: Road,
  line: Vec2[],
  lengths: number[],
  from: number,
  to: number,
  anchors: Anchors,
): MarkingStrip[] {
  if (road.oneway) {
    const lanes = road.lanesForward ?? Math.max(1, Math.round(road.width / LANE_WIDTH));
    return Array.from({ length: lanes - 1 }, (_, k) =>
      dashes(
        road,
        offsetLine(line, road.width * ((k + 1) / lanes - 0.5)),
        lengths,
        from,
        to,
        anchors,
      ),
    ).flat();
  }
  if (road.kind === "major") {
    const strips: MarkingStrip[] = [-1, 1].map((side) => ({
      points: sliceLine(offsetLine(line, side * DOUBLE_GAP), lengths, from, to),
      width: DOUBLE_WIDTH,
      color: "yellow" as const,
      road,
    }));
    const totalLanes = (road.lanesForward ?? 1) + (road.lanesBackward ?? 1);
    if (road.width >= LANE_LINE_MIN_WIDTH || totalLanes >= 4) {
      for (const side of [-1, 1]) {
        strips.push(
          ...dashes(road, offsetLine(line, (side * road.width) / 4), lengths, from, to, anchors),
        );
      }
    }
    return strips;
  }
  if (road.deadEnd) return [];
  return dashes(road, line, lengths, from, to, anchors);
}

function dashLayout(
  from: number,
  to: number,
  [atStart, atEnd]: Anchors,
): { start: number; count: number; period: number } {
  const span = to - from;
  const gap = DASH_PERIOD - DASH_LENGTH;
  const fitted = Math.floor((span + gap) / DASH_PERIOD);
  const stretched = Math.round((span - DASH_LENGTH) / DASH_PERIOD) + 1;
  if (atStart && atEnd && stretched > 1) {
    return { start: from, count: stretched, period: (span - DASH_LENGTH) / (stretched - 1) };
  }
  const used = fitted * DASH_PERIOD - gap;
  if (atStart && !atEnd) return { start: from, count: fitted, period: DASH_PERIOD };
  if (atEnd && !atStart) return { start: to - used, count: fitted, period: DASH_PERIOD };
  return { start: from + (span - used) / 2, count: fitted, period: DASH_PERIOD };
}

function dashes(
  road: Road,
  line: Vec2[],
  lengths: number[],
  from: number,
  to: number,
  anchors: Anchors,
): MarkingStrip[] {
  if (to - from < DASH_LENGTH) return [];
  const { start, count, period } = dashLayout(from, to, anchors);
  return Array.from({ length: count }, (_, i) => {
    const s = start + i * period;
    return {
      points: sliceLine(line, lengths, s, s + DASH_LENGTH),
      width: CENTRE_WIDTH,
      color: "white" as const,
      road,
    };
  });
}

export function roadMarkings(
  roads: readonly Road[],
  providedLayout?: RoadLayout,
  signals: readonly Vec2[] = [],
): MarkingLayout {
  const layout = providedLayout ?? buildRoadLayout(roads);
  const strips: TieredStrip<MarkingStrip>[] = [];
  const paint = (tier: number, ...items: MarkingStrip[]) =>
    strips.push(...items.map((strip) => ({ strip, tier })));
  const zones: PaintBox[] = [];
  const decals: DecalPlacement[] = [];
  const crossings: ZebraCrossing[] = [];

  const nodeMeta = new Map<number, { sig: boolean; lines: Map<RoadNodeArm, ArmLine> }>();
  for (const node of layout.nodes) {
    nodeMeta.set(node.id, nodeArmLines(node, signals));
  }
  const bridgeEnds: Vec2[] = roads.flatMap((r) =>
    r.bridge && r.points.length >= 2 ? [r.points[0]!, r.points.at(-1)!] : [],
  );
  const nearBridge = (p: Vec2): boolean =>
    bridgeEnds.some((b) => Math.hypot(p[0] - b[0], p[1] - b[1]) <= 2.5);

  const alwaysClear: Clear = () => true;

  for (const edge of layout.edges) {
    const { road } = edge;
    if (!MARKED.has(road.kind)) continue;
    const fullRaw = dedupe(road.points);
    if (fullRaw.length < 2) continue;
    const rawLengths = cumulativeLengths(fullRaw);
    const edgeLine = sliceLine(fullRaw, rawLengths, edge.sOffset, edge.sOffset + edge.totalLength);
    if (edgeLine.length < 2) continue;
    const lengths = cumulativeLengths(edgeLine);
    const total = lengths.at(-1)!;
    const frame: RoadLine = { road, line: edgeLine, lengths };

    const minSpan = !road.oneway && road.kind === "major" ? 2.5 : DASH_LENGTH;
    const usableStart = edge.trimStart;
    const usableEnd = total - edge.trimEnd;
    if (usableEnd - usableStart < minSpan) continue;

    const blocked: [number, number][] = [];
    if (usableStart > 0) blocked.push([0, usableStart]);
    if (usableEnd < total) blocked.push([usableEnd, total]);

    const edgeCrossings: number[] = [];
    const emitZebraAt = (centreS: number, side: -1 | 1, addStopBehind: boolean): number => {
      if (
        centreS - ZEBRA_LENGTH / 2 < usableStart + 0.3 ||
        centreS + ZEBRA_LENGTH / 2 > usableEnd - 0.3
      ) {
        return 0;
      }
      const [tx0, ty0] = tangentAt(edgeLine, lengths, Math.max(0, centreS - ZEBRA_LENGTH));
      const [tx1, ty1] = tangentAt(edgeLine, lengths, Math.min(total, centreS + ZEBRA_LENGTH));
      if (tx0 * tx1 + ty0 * ty1 < ZEBRA_MAX_CURVE_DOT) return 0;

      const point = pointAlong(edgeLine, lengths, centreS);
      const [tx, ty] = tangentAt(edgeLine, lengths, centreS);
      if (
        crossings.some(
          (other) =>
            Math.hypot(other.centre[0] - point[0], other.centre[1] - point[1]) < ZEBRA_SPACING,
        )
      ) {
        return 0;
      }

      const vMin = -road.width / 2;
      const vMax = road.width / 2;
      const flows: KerbFlows = road.oneway ? [1, 1] : [-1, 1];
      const shift = lookShift(vMin, vMax, flows);
      const {
        strips: zStrips,
        spanMin,
        spanMax,
      } = zebraSpan(road, point, tx, ty, vMin + shift, vMax - shift);
      paint(TIER.crossing, ...zStrips);
      const zoneMid = (spanMin + spanMax) / 2;
      zones.push({
        centre: [point[0] - ty * zoneMid, point[1] + tx * zoneMid],
        axis: [tx, ty],
        along: ZEBRA_LENGTH / 2,
        across: (spanMax - spanMin) / 2,
        tier: TIER.crossing,
      });
      crossings.push({ centre: point, tangent: [tx, ty], kerbs: [vMin, vMax], bridge: false });
      edgeCrossings.push(centreS);

      decals.push(...zebraDecals(frame, centreS, side, vMin, vMax, flows, alwaysClear));

      if (addStopBehind && (!road.oneway || side < 0)) {
        const stopS = centreS + side * (ZEBRA_LENGTH / 2 + STOP_LINE_OFFSET);
        if (stopS >= usableStart + 0.3 && stopS <= usableEnd - 0.3) {
          const stop = edgeStopLine(road, edgeLine, lengths, stopS, side, STOP_LINE_WIDTH);
          if (stop) paint(TIER.stop, stop);
        }
      }
      return ZEBRA_LENGTH / 2 + STOP_LINE_OFFSET + STOP_LINE_WIDTH + 0.5;
    };

    const nodeU = layout.nodes[edge.u]!;
    const nodeV = layout.nodes[edge.v]!;
    const ends = [
      { node: nodeU, atStart: true, boundary: usableStart, side: 1 as const },
      { node: nodeV, atStart: false, boundary: usableEnd, side: -1 as const },
    ];

    for (const { node, atStart, boundary, side } of ends) {
      const meta = nodeMeta.get(node.id)!;
      const arm = node.arms.find((a) => a.edgeIndex === edge.edgeIndex && a.atStart === atStart);
      const lineKind = arm ? meta.lines.get(arm) : undefined;
      let endBlock = 0;

      if (lineKind && usableEnd - usableStart >= 6.0) {
        const lineS = boundary + side * JUNCTION_SETBACK;
        paint(TIER.stop, ...emitApproachLine(frame, lineS, side, lineKind));
        endBlock =
          JUNCTION_SETBACK + (lineKind === "stop" ? STOP_LINE_WIDTH : GIVE_WAY_DEPTH) + 0.5;
      }

      if (
        node.degree >= 3 &&
        usableEnd - usableStart >= ZEBRA_MIN_USABLE &&
        (meta.sig ||
          (road.kind === "major" &&
            node.arms.some((a) => a.road.kind === "major") &&
            hash2(node.point[0], node.point[1], 41) < ZEBRA_CHANCE))
      ) {
        const zCentre =
          boundary + side * (Math.max(endBlock, JUNCTION_SETBACK + 0.8) + ZEBRA_LENGTH / 2 + 0.6);
        const reach = emitZebraAt(zCentre, side, !lineKind);
        if (reach > 0) {
          endBlock = Math.max(endBlock, Math.abs(zCentre - boundary) + reach);
        }
      }

      if (endBlock > 0) {
        if (atStart) blocked.push([usableStart, Math.min(usableEnd, usableStart + endBlock)]);
        else blocked.push([Math.max(usableStart, usableEnd - endBlock), usableEnd]);
      }

      if (arm?.inbound && node.degree >= 3) {
        const exits = node.arms.map((a): Vec2 => [a.ux, a.uy]);
        const [tx, ty] = tangentAt(edgeLine, lengths, boundary);
        const travel: Vec2 = [-side * tx, -side * ty];
        const clearance = Math.max(
          endBlock,
          edgeCrossings.some((cs) => Math.abs(cs - boundary) < 12)
            ? zigzagClearance(Math.abs((edgeCrossings[0] ?? boundary) - boundary))
            : 4,
        );
        const arrowS = boundary + side * (clearance + 10);
        if (arrowS > usableStart + 4 && arrowS < usableEnd - 4) {
          decals.push(
            ...laneArrows(frame, boundary, clearance, side, turnsFor(travel, exits), alwaysClear),
          );
        }
      }
    }

    for (const rawS of road.crossings ?? []) {
      const localS = rawS - edge.sOffset;
      if (localS < usableStart + 10 || localS > usableEnd - 10) continue;
      if (edgeCrossings.some((existing) => Math.abs(existing - localS) < 16)) continue;
      const reach = emitZebraAt(localS, 1, true);
      if (reach > 0) {
        blocked.push([localS - reach, localS + reach]);
      }
    }

    for (const [from, to] of freeIntervals(total, blocked, minSpan)) {
      const extendStart =
        !road.oneway &&
        road.kind === "major" &&
        from <= usableStart + 0.5 &&
        nodeU.degree === 1 &&
        nearBridge(nodeU.point);
      const extendEnd =
        !road.oneway &&
        road.kind === "major" &&
        to >= usableEnd - 0.5 &&
        nodeV.degree === 1 &&
        nearBridge(nodeV.point);
      for (const strip of lineMarkings(road, edgeLine, lengths, from, to, [
        from <= usableStart + 1,
        to >= usableEnd - 1,
      ])) {
        if ((extendStart || extendEnd) && strip.color === "yellow" && strip.points.length >= 2) {
          const pts = strip.points.map((p): Vec2 => [p[0], p[1]]);
          if (extendStart) {
            const a = pts[0]!;
            const b = pts[1]!;
            const len = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1;
            pts[0] = [a[0] + ((a[0] - b[0]) / len) * 0.25, a[1] + ((a[1] - b[1]) / len) * 0.25];
          }
          if (extendEnd) {
            const a = pts.at(-1)!;
            const b = pts.at(-2)!;
            const len = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1;
            pts[pts.length - 1] = [
              a[0] + ((a[0] - b[0]) / len) * 0.25,
              a[1] + ((a[1] - b[1]) / len) * 0.25,
            ];
          }
          paint(TIER.line, { ...strip, points: pts });
        } else {
          paint(TIER.line, strip);
        }
      }
      decals.push(...kerbDecals(frame, from, to, alwaysClear));
    }
  }

  for (const node of layout.nodes) {
    if (node.degree !== 4) continue;
    const meta = nodeMeta.get(node.id)!;
    if (!meta.sig) continue;
    decals.push(
      ...boxHatch(
        node.point,
        node.arms.map(({ road, ux, uy }) => ({ road, heading: [ux, uy] as Vec2 })),
      ),
    );
  }

  for (const road of roads) {
    if (!road.bridge || !MARKED.has(road.kind)) continue;
    const line = dedupe(road.points);
    if (line.length < 2) continue;
    const lengths = cumulativeLengths(line);
    const total = lengths.at(-1)!;
    if (total < DASH_LENGTH) continue;
    for (const strip of lineMarkings(road, line, lengths, 0, total, [true, true])) {
      paint(TIER.line, strip);
    }
  }

  const resolved = resolveOverlaps(strips, decals, zones);
  return { ...resolved, crossings };
}
