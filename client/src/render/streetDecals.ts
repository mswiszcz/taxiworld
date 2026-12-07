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
const TEXT_ALONG = 5.1;
const TEXT_INSET = 2;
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

export function zebraDecals(
  frame: RoadLine,
  centreS: number,
  side: -1 | 1,
  vMin: number,
  vMax: number,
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
  const textS = centreS + side * (ZIGZAG_FROM + TEXT_ALONG);
  if (road.oneway || road.width < TEXT_MIN_WIDTH || textS < 0 || textS > total) return placements;
  const at = frameAt(frame, textS);
  for (const kerb of kerbs) {
    const centre = shifted(at.point, left(at.tangent), kerb - Math.sign(kerb) * TEXT_INSET);
    const facing = shifted([0, 0], left(at.tangent), -Math.sign(kerb));
    if (clear(centre)) placements.push(decal("lookRight", centre, facing, "white", road));
  }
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

const MANHOLE_RADIUS = DECALS.manhole.width / 2;

function distanceToPolyline(point: Vec2, points: readonly Vec2[]): number {
  let nearest = Infinity;
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1]!;
    const [bx, by] = points[i]!;
    const dx = bx - ax;
    const dy = by - ay;
    const length2 = dx * dx + dy * dy;
    const t =
      length2 === 0
        ? 0
        : Math.max(0, Math.min(1, ((point[0] - ax) * dx + (point[1] - ay) * dy) / length2));
    nearest = Math.min(nearest, Math.hypot(point[0] - ax - dx * t, point[1] - ay - dy * t));
  }
  return nearest;
}

interface Paint {
  points: readonly Vec2[];
  half: number;
}

function footprint({ kind, centre, up }: DecalPlacement): Paint {
  const { width, height } = DECALS[kind];
  return {
    points: [shifted(centre, up, -height / 2), shifted(centre, up, height / 2)],
    half: width / 2,
  };
}

const LANE_PAINT: ReadonlySet<DecalKind> = new Set(["arrow", "arrowTurn"]);

const PAINT_CELL = 8;

export function dropBlockedManholes(
  decals: readonly DecalPlacement[],
  strips: readonly MarkedStrip[],
): DecalPlacement[] {
  const grid = new SpatialGrid<Paint>(PAINT_CELL);
  const paints: Paint[] = [
    ...strips.map(({ points, width }) => ({ points, half: width / 2 })),
    ...decals.filter(({ kind }) => LANE_PAINT.has(kind)).map(footprint),
  ];
  for (const paint of paints) {
    const xs = paint.points.map(([x]) => x);
    const ys = paint.points.map(([, y]) => y);
    const reach = paint.half + MANHOLE_RADIUS;
    grid.insertBox(
      Math.min(...xs) - reach,
      Math.min(...ys) - reach,
      Math.max(...xs) + reach,
      Math.max(...ys) + reach,
      paint,
    );
  }
  return decals.filter(
    ({ kind, centre }) =>
      kind !== "manhole" ||
      [...grid.near(centre[0], centre[1], 0)].every(
        ({ points, half }) => distanceToPolyline(centre, points) > half + MANHOLE_RADIUS,
      ),
  );
}
