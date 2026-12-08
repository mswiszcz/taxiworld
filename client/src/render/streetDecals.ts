import type { Road, Vec2 } from "@taxiworld/shared";
import { SpatialGrid, hash2, pointAlong, tangentAt } from "./cityMath.ts";
import type { DecalKind, DecalPlacement, DecalRoad, DecalTint } from "./decalLayout.ts";
import { DECALS } from "./decalLayout.ts";

export interface MarkedStrip {
  points: readonly Vec2[];
  width: number;
}

export interface RoadLine {
  road: Road;
  line: readonly Vec2[];
  lengths: readonly number[];
}

export type Clear = (point: Vec2) => boolean;

export interface Turns {
  left: boolean;
  right: boolean;
}

const LANE_WIDTH = 3.5;
const ARROW_MIN_WIDTH = 6;
const ARROW_REACH = 16;
const ZIGZAG_FROM = 3.4;
const ZIGZAG_PIECES = 2;
const KERB_INSET = 0.45;
const TEXT_MIN_WIDTH = 7;
const TEXT_GAP = 0.15;
const TEXT_STRIPE_SHIFT = 0.75;
const ARROW_GAP = 2;
const TACTILE_INSET = 0.25;
const MANHOLE_GAP = 30;
const MANHOLE_SPREAD = 30;
const MANHOLE_LANE = 0.35;
const GULLY_GAP = 20;
const GULLY_INSET = 0.35;
const GULLY_JITTER = 2;
const END_MARGIN = 2;
const HATCH_MIN_WIDTH = 7;
const HATCH_OPPOSITE_DOT = 0.9;
const HATCH_MAX_DOT = 0.35;
const HATCH_EDGE = 1;

const left = ([x, y]: Vec2): Vec2 => [-y, x];

const shifted = ([x, y]: Vec2, [dx, dy]: Vec2, by: number): Vec2 => [x + dx * by, y + dy * by];

const decal = (
  kind: DecalKind,
  centre: Vec2,
  up: Vec2,
  tint: DecalTint,
  road: DecalRoad,
  mirror?: true,
): DecalPlacement => ({ kind, centre, up, tint, road, ...(mirror && { mirror }) });

function frameAt({ line, lengths }: RoadLine, s: number): { point: Vec2; tangent: Vec2 } {
  return { point: pointAlong(line, lengths, s), tangent: tangentAt(line, lengths, s) };
}

function laneOffsets(road: Road): number[] {
  const half = road.width / 2;
  if (road.oneway) {
    const lanes = Math.max(1, Math.round(road.width / LANE_WIDTH));
    return Array.from({ length: lanes }, (_, k) => -half + ((k + 0.5) * road.width) / lanes);
  }
  const lanes = Math.max(1, Math.round(half / LANE_WIDTH));
  return Array.from({ length: lanes }, (_, k) => ((k + 0.5) * half) / lanes);
}

const TURN_SIN = 0.5;
const BACK_DOT = -0.35;

export function turnsFor(travel: Vec2, exits: readonly Vec2[]): Turns {
  const turn = (sign: number) =>
    exits.some(
      (exit) =>
        sign * (travel[0] * exit[1] - travel[1] * exit[0]) > TURN_SIN &&
        travel[0] * exit[0] + travel[1] * exit[1] > BACK_DOT,
    );
  return { left: turn(1), right: turn(-1) };
}

export function laneArrows(
  frame: RoadLine,
  junctionS: number,
  clearance: number,
  side: -1 | 1,
  turns: Turns,
  clear: Clear,
): DecalPlacement[] {
  const { road } = frame;
  const approaching = !road.oneway || side < 0;
  const s = junctionS + side * (clearance + ARROW_REACH);
  if (!approaching || road.width < ARROW_MIN_WIDTH || s < 0 || s > frame.lengths.at(-1)!) return [];
  const { point, tangent } = frameAt(frame, s);
  const travel: Vec2 = [-side * tangent[0], -side * tangent[1]];
  const offsets = laneOffsets(road).sort((a, b) => a - b);
  return offsets.flatMap((offset, k) => {
    const centre = shifted(point, left(travel), offset);
    if (!clear(centre)) return [];
    const turnsLeft = offsets.length > 1 && k === offsets.length - 1 && turns.left;
    const turnsRight = offsets.length > 1 && k === 0 && turns.right;
    if (turnsLeft) return [decal("arrowTurn", centre, travel, "white", road)];
    if (turnsRight) return [decal("arrowTurn", centre, travel, "white", road, true)];
    return [decal("arrow", centre, travel, "white", road)];
  });
}

export type KerbFlows = readonly [low: 1 | -1, high: 1 | -1];

export function lookShift(vMin: number, vMax: number, flows: KerbFlows | undefined): number {
  return flows && vMax - vMin >= TEXT_MIN_WIDTH ? TEXT_STRIPE_SHIFT : 0;
}

export function zigzagClearance(zebraCentre: number): number {
  return zebraCentre + ZIGZAG_FROM + ZIGZAG_PIECES * DECALS.zigzag.height + ARROW_GAP - ARROW_REACH;
}

export function zebraDecals(
  frame: RoadLine,
  centreS: number,
  side: -1 | 1,
  vMin: number,
  vMax: number,
  flows: KerbFlows | undefined,
  clear: Clear,
): DecalPlacement[] {
  const { road } = frame;
  const total = frame.lengths.at(-1)!;
  const { point, tangent } = frameAt(frame, centreS);
  const placements: DecalPlacement[] = [];
  const kerbs = [vMax, vMin];
  for (const kerb of kerbs) {
    const inward = Math.sign(-kerb);
    placements.push(
      decal(
        "tactile",
        shifted(point, left(tangent), kerb + inward * TACTILE_INSET),
        shifted([0, 0], left(tangent), inward),
        "none",
        road,
      ),
    );
  }
  const piece = DECALS.zigzag.height;
  const outward = (distance: number) => frameAt(frame, centreS + side * distance);
  for (let i = 0; i < ZIGZAG_PIECES; i++) {
    const distance = ZIGZAG_FROM + piece * (i + 0.5);
    const farEnd = centreS + side * (distance + piece / 2);
    if (farEnd < 0 || farEnd > total) break;
    const at = outward(distance);
    for (const kerb of kerbs) {
      const centre = shifted(at.point, left(at.tangent), kerb - Math.sign(kerb) * KERB_INSET);
      if (clear(centre)) placements.push(decal("zigzag", centre, at.tangent, "white", road));
    }
  }
  if (lookShift(vMin, vMax, flows) === 0) return placements;
  ([vMin, vMax] as const).forEach((kerb, i) => {
    const toKerb = i === 0 ? -1 : 1;
    const inset = TACTILE_INSET * 2 + TEXT_GAP + DECALS.lookRight.height / 2;
    const centre = shifted(point, left(tangent), kerb - toKerb * inset);
    const up = shifted([0, 0], left(tangent), -toKerb);
    const kind = flows![i]! * toKerb > 0 ? "lookRight" : "lookLeft";
    if (clear(centre)) placements.push(decal(kind, centre, up, "white", road));
  });
  return placements;
}

function jittered(
  from: number,
  to: number,
  gap: number,
  spread: number,
  salt: number,
  at: (s: number) => Vec2,
): number[] {
  const positions: number[] = [];
  const [startX, startY] = at(from);
  let s = from + END_MARGIN + spread * hash2(startX, startY, salt);
  while (s <= to - END_MARGIN) {
    positions.push(s);
    const [x, y] = at(s);
    s += gap + spread * hash2(x, y, salt + 1);
  }
  return positions;
}

export function kerbDecals(
  frame: RoadLine,
  from: number,
  to: number,
  clear: Clear,
): DecalPlacement[] {
  const { road } = frame;
  if (road.bridge || to - from < 2 * END_MARGIN) return [];
  const at = (s: number) => pointAlong(frame.line, frame.lengths, s);
  const placements: DecalPlacement[] = [];
  for (const s of jittered(from, to, MANHOLE_GAP, MANHOLE_SPREAD, 71, at)) {
    const { point, tangent } = frameAt(frame, s);
    const lane = hash2(point[0], point[1], 73) < 0.5 ? -1 : 1;
    const centre = shifted(point, left(tangent), lane * road.width * MANHOLE_LANE);
    if (clear(centre)) placements.push(decal("manhole", centre, tangent, "none", road));
  }
  for (const s of jittered(from, to, GULLY_GAP, GULLY_JITTER, 75, at)) {
    const { point, tangent } = frameAt(frame, s);
    for (const kerb of [-1, 1]) {
      const centre = shifted(point, left(tangent), kerb * (road.width / 2 - GULLY_INSET));
      if (clear(centre)) placements.push(decal("gully", centre, tangent, "none", road));
    }
  }
  return placements;
}

const dot = ([ax, ay]: Vec2, [bx, by]: Vec2) => ax * bx + ay * by;

function isBoxJunction(arms: readonly HatchArm[]): boolean {
  if (arms.length !== 4) return false;
  if (arms.some(({ road }) => road.kind !== "major" || road.width < HATCH_MIN_WIDTH)) return false;
  const [a, ...rest] = arms;
  const opposite = rest.findIndex((arm) => dot(a!.heading, arm.heading) < -HATCH_OPPOSITE_DOT);
  if (opposite < 0) return false;
  const [b, c] = rest.filter((_, i) => i !== opposite);
  return (
    dot(b!.heading, c!.heading) < -HATCH_OPPOSITE_DOT &&
    Math.abs(dot(a!.heading, b!.heading)) < HATCH_MAX_DOT
  );
}

export interface HatchArm {
  road: DecalRoad;
  heading: Vec2;
}

export function boxHatch(centre: Vec2, arms: readonly HatchArm[]): DecalPlacement[] {
  if (!isBoxJunction(arms)) return [];
  const a = arms[0]!;
  const reach = Math.min(
    ...arms.map(({ road, heading }) => {
      const along = Math.abs(dot(heading, a.heading));
      const across = Math.abs(heading[0] * a.heading[1] - heading[1] * a.heading[0]);
      return (road.width / 2 - HATCH_EDGE) / (along + across);
    }),
  );
  const side = 2 * reach;
  const tile = DECALS.hatch.width;
  const count = Math.floor(side / tile);
  const placements: DecalPlacement[] = [];
  for (let i = 0; i < count; i++) {
    for (let j = 0; j < count; j++) {
      const along = (i - (count - 1) / 2) * tile;
      const across = (j - (count - 1) / 2) * tile;
      const at = shifted(shifted(centre, a.heading, along), left(a.heading), across);
      placements.push(decal("hatch", at, a.heading, "yellow", a.road));
    }
  }
  return placements;
}

export interface PaintBox {
  centre: Vec2;
  axis: Vec2;
  along: number;
  across: number;
  tier: number;
}

export interface TieredStrip<S extends MarkedStrip> {
  strip: S;
  tier: number;
}

export const TIER = { ironwork: 0, line: 1, arrow: 2, zigzag: 3, stop: 4, crossing: 5 } as const;

const DECAL_TIER: Partial<Record<DecalKind, number>> = {
  manhole: TIER.ironwork,
  arrow: TIER.arrow,
  arrowTurn: TIER.arrow,
  zigzag: TIER.zigzag,
  hatch: TIER.stop,
  tactile: TIER.crossing,
  lookRight: TIER.crossing,
  lookLeft: TIER.crossing,
};

const PAINT_CELL = 8;
const PAINT_GAP = 0.1;
const LINE_TOUCH = -0.05;
const CLIP_STEP = 0.25;
const MIN_PIECE = 0.8;

function decalBox({ kind, centre, up }: DecalPlacement, tier: number): PaintBox {
  const { width, height } = DECALS[kind];
  return { centre, axis: up, along: height / 2, across: width / 2, tier };
}

function segmentBox(a: Vec2, b: Vec2, width: number, tier: number): PaintBox {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const axis: Vec2 = length > 0 ? [(b[0] - a[0]) / length, (b[1] - a[1]) / length] : [1, 0];
  const centre: Vec2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  return { centre, axis, along: length / 2, across: width / 2, tier };
}

const radiusOn = ({ axis, along, across }: PaintBox, [lx, ly]: Vec2) =>
  along * Math.abs(axis[0] * lx + axis[1] * ly) + across * Math.abs(axis[1] * lx - axis[0] * ly);

function boxesOverlap(a: PaintBox, b: PaintBox, gap: number): boolean {
  const dx = b.centre[0] - a.centre[0];
  const dy = b.centre[1] - a.centre[1];
  return [a.axis, left(a.axis), b.axis, left(b.axis)].every(
    (axis) => Math.abs(dx * axis[0] + dy * axis[1]) < radiusOn(a, axis) + radiusOn(b, axis) + gap,
  );
}

const reachOf = ({ along, across }: PaintBox) => along + across;

class PaintGrid {
  private readonly grid = new SpatialGrid<PaintBox>(PAINT_CELL);

  add(box: PaintBox): void {
    const reach = reachOf(box);
    const [x, y] = box.centre;
    this.grid.insertBox(x - reach, y - reach, x + reach, y + reach, box);
  }

  blocks(box: PaintBox, gap = PAINT_GAP): boolean {
    for (const other of this.grid.near(box.centre[0], box.centre[1], reachOf(box))) {
      if (other.tier > box.tier && boxesOverlap(other, box, gap)) return true;
    }
    return false;
  }
}

function sampled(points: readonly Vec2[]): Vec2[] {
  const out: Vec2[] = [points[0]!];
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1]!;
    const [bx, by] = points[i]!;
    const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / CLIP_STEP));
    for (let k = 1; k <= steps; k++)
      out.push([ax + ((bx - ax) * k) / steps, ay + ((by - ay) * k) / steps]);
  }
  return out;
}

function pieceLength(points: readonly Vec2[]): number {
  let sum = 0;
  for (let i = 1; i < points.length; i++) {
    sum += Math.hypot(points[i]![0] - points[i - 1]![0], points[i]![1] - points[i - 1]![1]);
  }
  return sum;
}

function clipStrip<S extends MarkedStrip>(strip: S, tier: number, paint: PaintGrid): S[] {
  if (strip.points.length < 2) return [];
  const touches = strip.points
    .slice(1)
    .some((b, i) => paint.blocks(segmentBox(strip.points[i]!, b, strip.width, tier), LINE_TOUCH));
  if (!touches) return [strip];
  if (tier > TIER.line) return [];
  const points = sampled(strip.points);
  const blocked = points.map((point, i) => {
    const next = points[Math.min(i + 1, points.length - 1)]!;
    const prev = points[Math.max(i - 1, 0)]!;
    const box = { ...segmentBox(prev, next, strip.width, tier), centre: point, along: 0 };
    return paint.blocks(box, LINE_TOUCH);
  });
  if (!blocked.some(Boolean)) return [strip];
  const pieces: S[] = [];
  let run: Vec2[] = [];
  const flush = () => {
    if (run.length >= 2 && pieceLength(run) >= MIN_PIECE) pieces.push({ ...strip, points: run });
    run = [];
  };
  points.forEach((point, i) => (blocked[i] ? flush() : run.push(point)));
  flush();
  return pieces;
}

export function resolveOverlaps<S extends MarkedStrip>(
  strips: readonly TieredStrip<S>[],
  decals: readonly DecalPlacement[],
  zones: readonly PaintBox[] = [],
): { strips: S[]; decals: DecalPlacement[] } {
  const paint = new PaintGrid();
  for (const zone of zones) paint.add(zone);
  const keptStrips = new Map<number, S[]>();
  const keptDecals = new Set<number>();
  const tiers = [...new Set([...strips.map(({ tier }) => tier), ...Object.values(DECAL_TIER)])];
  for (const tier of tiers.sort((a, b) => b - a)) {
    const placed: PaintBox[] = [];
    decals.forEach((placement, i) => {
      if (DECAL_TIER[placement.kind] !== tier) return;
      const box = decalBox(placement, tier);
      if (paint.blocks(box)) return;
      keptDecals.add(i);
      placed.push(box);
    });
    strips.forEach(({ strip, tier: stripTier }, i) => {
      if (stripTier !== tier) return;
      const pieces = clipStrip(strip, tier, paint);
      keptStrips.set(i, pieces);
      for (const piece of pieces) {
        for (let k = 1; k < piece.points.length; k++) {
          placed.push(segmentBox(piece.points[k - 1]!, piece.points[k]!, piece.width, tier));
        }
      }
    });
    for (const box of placed) paint.add(box);
  }
  return {
    strips: strips.flatMap((_, i) => keptStrips.get(i) ?? []),
    decals: decals.filter(({ kind }, i) => DECAL_TIER[kind] === undefined || keptDecals.has(i)),
  };
}
