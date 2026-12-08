import { Color } from "three";
import type { Vec2 } from "@taxiworld/shared";
import { BAY_METRES, BAY_WINDOWS } from "../../facadeAtlas.ts";
import { ATLAS_ROWS, STUCCO_STACK, WALL_SURFACE, type FacadeStyle } from "../../facades.ts";
import { edgeU, frontageBays, type EdgeBays } from "../frontage.ts";
import { FLAT_UV, PLAIN, type Quad, type Span } from "../quads.ts";
import { PORTICO } from "./streetTrims.ts";
import {
  FIT,
  SOFFIT_SHADE,
  TOP_SHADE,
  bayParity,
  clear,
  flat,
  roll,
  street,
  upright,
  type Owner,
  type Projection,
  type ProjectionFrame,
  type Railing,
} from "./projections.ts";
export type Layout = "run" | "stack" | "balconette" | "upper" | "slab";
interface LayoutRule {
  floors: (first: number, top: number) => number[];
  depths: readonly number[];
  reach: "window" | "bay" | "run";
}
const BALCONY_DEPTHS = [1.2, 1, 0.8] as const;
const BALCONETTE_DEPTHS = [0.6, 0.45] as const;
const span = (from: number, to: number) =>
  Array.from({ length: Math.max(0, to - from + 1) }, (_, k) => from + k);
export const LAYOUTS: Record<Layout, LayoutRule> = {
  run: { floors: (first) => [first], depths: BALCONY_DEPTHS, reach: "run" },
  stack: { floors: (first, top) => span(first, top), depths: BALCONY_DEPTHS, reach: "bay" },
  balconette: { floors: (first) => [first], depths: BALCONETTE_DEPTHS, reach: "window" },
  upper: { floors: (first) => [first + 1], depths: BALCONETTE_DEPTHS, reach: "window" },
  slab: { floors: (first, top) => span(first + 1, top), depths: BALCONY_DEPTHS, reach: "run" },
};
const BALCONY_KERB_GAP = 1;
const WINDOW_MARGIN = 0.12;
const END_GAP = 0.16;
const JOINT_GAP = 1;
const MIN_BALCONY = 3;
const SLAB = 0.2;
const RAIL = 0.85;
const RAIL_THICKNESS = 0.05;
const BALUSTER = 0.03;
const BALUSTER_STEP = 0.35;
const PARAPET_THICKNESS = 0.1;
const BRACKET_INSET = 0.08;
const BRACKET_WIDTH = 0.14;
const BRACKET_DROP = 0.45;
const BRACKET_THICKNESS = 0.16;
const BRACKET_REACH = 0.6;
const IRON = new Color("#2C3034");
const PAIR_SALT = 952;
function wholeBay(bays: EdgeBays, [from, to]: Span): boolean {
  const [u0, u1] = [edgeU(bays, from), edgeU(bays, to)];
  const snapped = BAY_METRES * Math.round(u0 / BAY_METRES);
  return Math.abs(u1 - u0 - BAY_METRES) < 1e-3 && Math.abs(u0 - snapped) < 1e-3;
}

function windowRow(style: FacadeStyle, floor: number, first: number): number {
  return style.windows === STUCCO_STACK && floor > first ? ATLAS_ROWS.classical : style.windows;
}

function railing(style: FacadeStyle): Railing {
  return style.kind === "office" ? "solid" : "iron";
}

export function balconies(
  frame: ProjectionFrame,
  owner: Owner,
  layout: Layout,
  floor: number,
  first: number,
  low: number,
): Projection[] {
  const { slice, style, exposure } = frame;
  const { depths, reach } = LAYOUTS[layout];
  const frontage = frame.frontage ?? frontageBays(slice.ring, slice.edges, style.windows, exposure);
  const high = low + SLAB + RAIL;
  const windows = BAY_WINDOWS[windowRow(style, floor, first)] ?? [];
  const n = slice.ring.length;
  const eligible = owner.spans.map((open, edge): Span[] =>
    street(frame, edge)
      ? frontage[edge]!.bays.filter(
          (bay) =>
            wholeBay(frontage[edge]!, bay) &&
            open.some(([start, end]) => start <= bay[0] + FIT && bay[1] <= end + FIT),
        )
      : [],
  );
  const count = eligible.reduce((sum, bays) => sum + bays.length, 0);
  const parity = bayParity(count, owner);
  const paired = roll(owner, PAIR_SALT) < 0.5;
  let index = 0;
  return eligible.flatMap((bays, edge): Projection[] => {
    const { length } = frontage[edge]!;
    const gap = END_GAP / length;
    const pieces: Span[] =
      reach === "run"
        ? runsOf(bays).map(([from, to]): Span => [from + gap, to - gap])
        : bays.flatMap((bay): Span[] => {
            const k = index++;
            if (windows.length === 0 || (reach === "bay" && k % 2 !== parity)) return [];
            const width = bay[1] - bay[0];
            const margin = WINDOW_MARGIN / length;
            const openings = windows.map(([c, half]): Span => [
              bay[0] + (width * (c - half)) / BAY_METRES - margin,
              bay[0] + (width * (c + half)) / BAY_METRES + margin,
            ]);
            const groups =
              reach === "bay" || paired
                ? [[openings[0]![0], openings.at(-1)![1]] as Span]
                : openings;
            return groups.map(([from, to]): Span => [
              Math.max(from, bay[0] + gap),
              Math.min(to, bay[1] - gap),
            ]);
          });
    const door = floor === first && !style.shops ? porticoSpan(frontage[edge]!, style) : undefined;
    const cutBefore = slice.edges[(edge - 1 + n) % n]!.kind === "cut";
    const cutAfter = slice.edges[(edge + 1) % n]!.kind === "cut";
    const rail = railing(style);
    const braced = rail === "iron" && !(floor === first && style.shops);
    const under = braced ? low - BRACKET_DROP : low;
    const inset = BRACKET_INSET / length;
    return pieces.flatMap(([from, to]): Projection[] => {
      if (reach === "run" && (to - from) * length < MIN_BALCONY - FIT) return [];
      if (cutBefore && from * length < JOINT_GAP) return [];
      if (cutAfter && (1 - to) * length < JOINT_GAP) return [];
      if (door && door[0] < to && door[1] > from) return [];
      const depth = depths.find((reach) =>
        clear(frame, edge, [from, to], [under, high], false, reach, BALCONY_KERB_GAP),
      );
      if (depth === undefined) return [];
      const joints = bays.map(([start]) => start).filter((t) => t > from + FIT && t < to - FIT);
      const brackets = braced ? [from + inset, ...joints, to - inset] : [];
      return [{ kind: "balcony", edge, from, to, low, high, depth, railing: rail, brackets }];
    });
  });
}

function runsOf(bays: readonly Span[]): Span[] {
  return bays.reduce<Span[]>((runs, [from, to]) => {
    const last = runs.at(-1);
    if (last && Math.abs(last[1] - from) < FIT) return [...runs.slice(0, -1), [last[0], to]];
    return [...runs, [from, to]];
  }, []);
}

function porticoSpan({ bays, length }: EdgeBays, style: FacadeStyle): Span | undefined {
  const bay = bays[Math.floor(bays.length / 2)];
  const centre = BAY_WINDOWS[style.windows]?.[0]?.[0];
  if (!bay || centre === undefined) return undefined;
  const t = bay[0] + ((bay[1] - bay[0]) * centre) / BAY_METRES;
  return [t - PORTICO.half / length, t + PORTICO.half / length];
}

type Face = "start" | "front" | "end" | "back" | "top" | "bottom";

const BAR_FACES: readonly Face[] = ["start", "front", "end", "top", "bottom"];
const RAIL_FACES: readonly Face[] = ["front", "top", "bottom"];
const RETURN_FACES: readonly Face[] = ["start", "end", "top"];
const POST_FACES: readonly Face[] = ["start", "end"];
const BALUSTER_FACES: readonly Face[] = ["front"];
const PANEL_FACES: readonly Face[] = ["start", "front", "end", "top"];
const SIDE_FACES: readonly Face[] = ["start", "end", "top"];

export function balconyQuads(
  point: (t: number, out: number) => Vec2,
  { from, to, low, depth, railing, brackets }: Extract<Projection, { kind: "balcony" }>,
  length: number,
  trim: Color,
  wall: Color,
): Quad[] {
  const deck = low + SLAB;
  const top = deck + RAIL;
  const slab = box(point, [from, to], [0, depth], [low, deck], trim, BAR_FACES);
  if (railing === "iron") {
    const bar = RAIL_THICKNESS / length;
    const rail = top - RAIL_THICKNESS;
    const back = depth - RAIL_THICKNESS;
    const count = Math.max(1, Math.round(((to - from) * length) / BALUSTER_STEP));
    const half = BALUSTER / length / 2;
    const front = Array.from({ length: count + 1 }, (_, k) => {
      const t = Math.min(to - half, Math.max(from + half, from + ((to - from) * k) / count));
      return box(
        point,
        [t - half, t + half],
        [back, back + BALUSTER],
        [deck, rail],
        IRON,
        BALUSTER_FACES,
      );
    });
    const posts = Math.max(1, Math.round(back / BALUSTER_STEP));
    const sides = [from, to - bar].flatMap((t) => [
      ...box(point, [t, t + bar], [0, back], [rail, top], IRON, RETURN_FACES),
      ...Array.from({ length: posts - 1 }, (_, k) => {
        const out = (back * (k + 1)) / posts;
        return box(
          point,
          [t, t + bar],
          [out - BALUSTER / 2, out + BALUSTER / 2],
          [deck, rail],
          IRON,
          POST_FACES,
        );
      }).flat(),
    ]);
    return [
      ...slab,
      ...box(point, [from, to], [back, depth], [rail, top], IRON, RAIL_FACES),
      ...sides,
      ...front.flat(),
      ...brackets.flatMap((t) => bracket(point, t, length, depth, low, trim)),
    ];
  }
  const side = PARAPET_THICKNESS / length;
  return [
    ...slab,
    ...box(point, [from, to], [depth - PARAPET_THICKNESS, depth], [deck, top], wall, PANEL_FACES),
    ...[from, to - side].flatMap((t) =>
      box(point, [t, t + side], [0, depth - PARAPET_THICKNESS], [deck, top], wall, SIDE_FACES),
    ),
  ];
}

function bracket(
  point: (t: number, out: number) => Vec2,
  t: number,
  length: number,
  depth: number,
  low: number,
  trim: Color,
): Quad[] {
  const half = BRACKET_WIDTH / length / 2;
  const reach = depth * BRACKET_REACH;
  const wallLow = low - BRACKET_DROP;
  const at = (along: number, out: number, h: number): [number, number, number] => {
    const [x, y] = point(along, out);
    return [x, h, -y];
  };
  const [a, b] = [point(0, 0), point(1, 0)];
  const along: [number, number, number] = [b[0] - a[0], 0, a[1] - b[1]];
  const [t0, t1] = [t - half, t + half];
  const side = (s: number) => [
    at(s, 0, wallLow),
    at(s, reach, low - BRACKET_THICKNESS),
    at(s, reach, low),
    at(s, 0, wallLow + BRACKET_THICKNESS),
  ];
  const faces: [[number, number, number][], [number, number, number]][] = [
    [side(t0), [-along[0], 0, -along[2]]],
    [side(t1), along],
    [
      [
        at(t0, 0, wallLow),
        at(t1, 0, wallLow),
        at(t1, reach, low - BRACKET_THICKNESS),
        at(t0, reach, low - BRACKET_THICKNESS),
      ],
      [0, -1, 0],
    ],
    [
      [
        at(t0, 0, wallLow + BRACKET_THICKNESS),
        at(t1, 0, wallLow + BRACKET_THICKNESS),
        at(t1, reach, low),
        at(t0, reach, low),
      ],
      [0, 1, 0],
    ],
  ];
  return faces.map(([corners, normal]): Quad => ({
    corners: facing(corners, normal),
    uv: FLAT_UV,
    color: trim.clone().multiplyScalar(normal[1] < 0 ? SOFFIT_SHADE : 1),
    facade: PLAIN,
    surface: WALL_SURFACE.plain,
  }));
}

function facing(
  corners: [number, number, number][],
  [nx, ny, nz]: [number, number, number],
): [number, number, number][] {
  const [p, q, r] = corners as [
    [number, number, number],
    [number, number, number],
    [number, number, number],
  ];
  const u = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
  const v = [r[0] - p[0], r[1] - p[1], r[2] - p[2]];
  const dot =
    (u[1]! * v[2]! - u[2]! * v[1]!) * nx +
    (u[2]! * v[0]! - u[0]! * v[2]!) * ny +
    (u[0]! * v[1]! - u[1]! * v[0]!) * nz;
  return dot >= 0 ? corners : [...corners].reverse();
}

function box(
  point: (t: number, out: number) => Vec2,
  [from, to]: Span,
  [inner, outer]: Span,
  [low, high]: Span,
  color: Color,
  faces: readonly Face[],
): Quad[] {
  const sides: Record<Face, [Vec2, Vec2] | undefined> = {
    start: [point(from, inner), point(from, outer)],
    front: [point(from, outer), point(to, outer)],
    end: [point(to, outer), point(to, inner)],
    back: [point(to, inner), point(from, inner)],
    top: undefined,
    bottom: undefined,
  };
  const plan = [point(from, inner), point(to, inner), point(to, outer), point(from, outer)];
  return faces.map((face): Quad => {
    const side = sides[face];
    if (face === "top") return flat(plan, high, true, color.clone().multiplyScalar(TOP_SHADE));
    if (face === "bottom")
      return flat(plan, low, false, color.clone().multiplyScalar(SOFFIT_SHADE));
    return {
      ...upright(side![0], side![1], low, high),
      uv: FLAT_UV,
      color,
      facade: PLAIN,
      surface: WALL_SURFACE.plain,
    };
  });
}
