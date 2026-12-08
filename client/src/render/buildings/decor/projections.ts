import { Color, SRGBColorSpace } from "three";
import { pointInPolygon, type Vec2 } from "@taxiworld/shared";
import { SpatialGrid, direction, hash2 } from "../../cityMath.ts";
import { BAY_METRES, BAY_WINDOWS, bayEdge, edgeLayout, wallU } from "../../facadeAtlas.ts";
import {
  ATLAS_ROWS,
  KIND_SURFACE,
  STUCCO_STACK,
  WALL_SURFACE,
  roofSurface,
  type FacadeKind,
  type FacadeStyle,
} from "../../facades.ts";
import type { RoadIndex, SliceEnvelope } from "../envelope.ts";
import type { EdgeExposure } from "../exposure.ts";
import { edgeU, frontageBays, type EdgeBays } from "../frontage.ts";
import { storeyBands, type SlicePlots } from "../plots.ts";
import { FLAT_UV, PLAIN, overhangRing, type Quad, type Span } from "../quads.ts";
import { gridUv } from "../storeys.ts";
import { COURSE_DEPTH, LEDGE_RISE, type KeepOut, type ProjectingPart } from "./ledges.ts";
import { PORTICO } from "./streetTrims.ts";

export const PROJECTION_KINDS = ["bayWindow", "balcony"] as const;

export type ProjectionSet = "all" | "few" | "none";
export type ProjectionKind = (typeof PROJECTION_KINDS)[number];
export type Railing = "iron" | "solid";

export type Feature = "bays" | "balcony" | "none";
export type Projection =
  | (KeepOut & { kind: "bayWindow"; facade: [number, number] })
  | (KeepOut & { kind: "balcony"; depth: number; railing: Railing; brackets: number[] });

export interface ProjectionPlan {
  projections: Projection[];
  recent: Feature[];
}

export interface ProjectionFrame {
  slice: Pick<SliceEnvelope, "ring" | "edges" | "owner" | "grid" | "foot">;
  exposure: readonly EdgeExposure[];
  plots: SlicePlots;
  style: FacadeStyle;
  facades: readonly [number, number][];
  keepOuts: readonly KeepOut[];
  roads: Pick<RoadIndex, "near">;
  footprints: Pick<SpatialGrid<Vec2[]>, "near">;
  own: readonly Vec2[];
  recent: readonly Feature[];
  frontage?: readonly EdgeBays[];
}

interface Owner {
  spans: readonly Span[][];
  seed: number;
}

type Layout = "run" | "stack" | "balconette" | "upper" | "slab";

interface Scheme {
  features: readonly Feature[];
  balcony?: Layout;
  spare?: { layout: Layout; share: number };
}

interface LayoutRule {
  floors: (first: number, top: number) => number[];
  depths: readonly number[];
  reach: "window" | "bay" | "run";
}

const PROJECTION_DEPTH = 0.38;
export const BAY_ROOF_RISE = 0.3;
export const BAY_EAVES = 0.05;
export const BAY_TONE = 0.11;
const LEAD = "#5A6272";
const BALCONY_DEPTHS = [1.2, 1, 0.8] as const;
const BALCONETTE_DEPTHS = [0.6, 0.45] as const;
const FIRST_FLOOR_REACH = 7.5;

const TERRACE: Scheme = {
  features: ["bays", "none"],
  spare: { layout: "balconette", share: 0.35 },
};
const SCHEMES: Partial<Record<FacadeKind, Scheme>> = {
  townhouse: TERRACE,
  brick: TERRACE,
  stucco: { features: ["balcony", "bays", "none"], balcony: "run" },
  office: { features: ["balcony", "none"], balcony: "slab" },
};
const BAKED_BALCONY: Scheme = { features: ["bays", "none"], spare: { layout: "upper", share: 1 } };
const MANSION: Scheme = { features: ["balcony", "bays"], balcony: "stack" };
const span = (from: number, to: number) =>
  Array.from({ length: Math.max(0, to - from + 1) }, (_, k) => from + k);
const LAYOUTS: Record<Layout, LayoutRule> = {
  run: { floors: (first) => [first], depths: BALCONY_DEPTHS, reach: "run" },
  stack: { floors: (first, top) => span(first, top), depths: BALCONY_DEPTHS, reach: "bay" },
  balconette: { floors: (first) => [first], depths: BALCONETTE_DEPTHS, reach: "window" },
  upper: { floors: (first) => [first + 1], depths: BALCONETTE_DEPTHS, reach: "window" },
  slab: { floors: (first, top) => span(first + 1, top), depths: BALCONY_DEPTHS, reach: "run" },
};
const FEW_FLOORS = 2;
const KERB_GAP = 0.2;
const BALCONY_KERB_GAP = 1;
const SAMPLE = 0.25;
const RUN = 2;
const BAY_STOREYS = 2;
const BAY_MARGIN = 0.1;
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
const SOFFIT_SHADE = 0.62;
const TOP_SHADE = 0.85;
const BAY_PARITY = 32;
const SPARE_SALT = 951;
const PAIR_SALT = 952;
const TONE_SALT = 953;
const FIT = 1e-6;

function schemeOf(style: FacadeStyle): Scheme | undefined {
  if (style.windows === STUCCO_STACK) return BAKED_BALCONY;
  if (style.windows === ATLAS_ROWS.mansion) return MANSION;
  return SCHEMES[style.kind];
}

export function planProjections(frame: ProjectionFrame, set: ProjectionSet): ProjectionPlan {
  const { slice, style, plots } = frame;
  const scheme = schemeOf(style);
  const none = { projections: [], recent: [...frame.recent] };
  if (set === "none" || slice.owner !== "city" || !scheme) return none;
  const { features } = scheme;
  const { grid } = slice;
  const first = grid.ground > 0 ? 0 : 1;
  const line = (k: number) => grid.origin + grid.ground + k * grid.storey;
  if (line(first) - slice.foot > FIRST_FLOOR_REACH) return none;
  const owners: Owner[] =
    plots.plots.length > 0
      ? plots.plots
      : [
          {
            spans: slice.ring.map((): Span[] => [[0, 1]]),
            seed: hash2(slice.ring[0]![0], slice.ring[0]![1], 950),
          },
        ];
  const low = line(first) + LEDGE_RISE;
  const storeys = Math.min(BAY_STOREYS, grid.rows - first - 1);
  const run = features.length > 2 ? 1 : RUN;
  const recent = [...frame.recent];
  const projections = owners.flatMap((owner) => {
    const rolled = Math.floor(owner.seed * features.length);
    const repeats =
      recent.length >= run && recent.slice(-run).every((past) => past === features[rolled]);
    const feature = features[(rolled + (repeats ? 1 : 0)) % features.length]!;
    recent.push(feature);
    if (feature === "bays" && storeys > 0)
      return bayWindows(frame, owner, low, line(first + storeys));
    const spare = scheme.spare && roll(owner, SPARE_SALT) < scheme.spare.share;
    const layout =
      feature === "balcony"
        ? scheme.balcony
        : feature === "none" && spare
          ? scheme.spare?.layout
          : undefined;
    if (!layout) return [];
    const rule = LAYOUTS[layout];
    const floors = rule.floors(first, grid.rows - 2).filter((k) => k <= grid.rows - 2);
    return (set === "few" ? floors.slice(0, FEW_FLOORS) : floors).flatMap((floor) =>
      balconies(frame, owner, layout, floor, first, line(floor) + LEDGE_RISE),
    );
  });
  return { projections, recent: recent.slice(-RUN) };
}

function roll({ seed }: Owner, salt: number): number {
  return hash2(seed * 1e4, 0, salt);
}

function street({ slice }: ProjectionFrame, edge: number): boolean {
  const { kind, street: fronted } = slice.edges[edge]!;
  return kind === "open" && fronted;
}

function outline(
  from: number,
  to: number,
  length: number,
  splayed: boolean,
  depth = PROJECTION_DEPTH,
): [number, number][] {
  const splay = splayed ? depth / length : 0;
  return [
    [from, 0],
    [from + splay, depth],
    [to - splay, depth],
    [to, 0],
  ];
}

function clear(
  frame: ProjectionFrame,
  edge: number,
  [from, to]: Span,
  [low, high]: Span,
  splayed: boolean,
  depth = PROJECTION_DEPTH,
  kerb = KERB_GAP,
): boolean {
  const { slice, exposure, keepOuts, roads, footprints, own } = frame;
  const { stretches, length } = exposure[edge]!;
  const open = stretches
    .filter((stretch) => stretch.to > from + FIT && stretch.from < to - FIT)
    .every(({ contact }) => contact.kind === "street" || contact.kind === "nothing");
  const kept = keepOuts.every(
    (keep) =>
      keep.edge !== edge ||
      keep.to <= from ||
      keep.from >= to ||
      keep.high <= low ||
      keep.low >= high,
  );
  const ring = slice.ring;
  const [a, b] = [ring[edge]!, ring[(edge + 1) % ring.length]!];
  const [dx, dy] = direction(a, b);
  const corners = outline(from, to, length, splayed, depth);
  const samples = corners.slice(1).flatMap(([t1, out1], k) => {
    const [t0, out0] = corners[k]!;
    const steps = Math.max(2, Math.ceil(Math.hypot((t1 - t0) * length, out1 - out0) / SAMPLE));
    return Array.from({ length: steps }, (_, j): [number, number] => [
      t0 + ((t1 - t0) * (j + 1)) / steps,
      out0 + ((out1 - out0) * (j + 1)) / steps,
    ]).filter(([, out]) => out > 0);
  });
  const blocked = samples.some(([t, out]) => {
    const x = a[0] + dx * t * length + dy * out;
    const y = a[1] + dy * t * length - dx * out;
    return (
      roads.near(x, y, kerb) ||
      [...footprints.near(x, y, 0)].some((other) => other !== own && pointInPolygon(x, y, other))
    );
  });
  return open && kept && !blocked;
}

function bayParity(count: number, owner: Owner): number {
  return count % 2 === 1 ? ((count - 1) / 2) % 2 : Math.floor(owner.seed * BAY_PARITY) % 2;
}

function bayWindows(frame: ProjectionFrame, owner: Owner, low: number, high: number): Projection[] {
  const { exposure, facades, slice } = frame;
  const frontage = frame.frontage ?? frontageBays(slice.ring, slice.edges, undefined, exposure);
  const folded = frontage.map(({ run }) => run >= 0);
  const whole = owner.spans.flatMap((open, edge) => {
    if (!street(frame, edge) || folded[edge]) return [];
    const layout = edgeLayout(slice.ring, edge);
    return Array.from({ length: layout.bays }, (_, k): [number, number, number] => [
      edge,
      bayEdge(layout, k),
      bayEdge(layout, k + 1),
    ]).filter(([, from, to]) =>
      open.some(([start, end]) => start <= from + FIT && to <= end + FIT),
    );
  });
  const parity = bayParity(whole.length, owner);
  return whole.flatMap(([edge, start, end], j): Projection[] => {
    if (j % 2 !== parity) return [];
    const inset = (end - start) * BAY_MARGIN;
    const [from, to] = [start + inset, end - inset];
    if (!clear(frame, edge, [from, to], [low, high], true, PROJECTION_DEPTH + COURSE_DEPTH))
      return [];
    const facade = facades[edge]!;
    return [{ kind: "bayWindow", edge, from, to, low, high, facade }];
  });
}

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

function balconies(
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

export function bayParts(
  ring: readonly Vec2[],
  projections: readonly Projection[],
): ProjectingPart[] {
  return projections.flatMap((projection): ProjectingPart[] => {
    if (projection.kind !== "bayWindow") return [];
    const { edge, from, to, low, high } = projection;
    const frame = edgeFrame(ring, edge);
    const eaves = high + LEDGE_RISE;
    const plan = outline(from, to, frame.length, true);
    const [start, , , end] = roofBase(plan.map(([t, out]) => frame.point(t, out)));
    return [
      {
        edge,
        outline: plan,
        low,
        eaves,
        top: eaves + BAY_ROOF_RISE,
        reach: [frame.along(start!), frame.along(end!)],
      },
    ];
  });
}

export function bayTone(style: FacadeStyle, building: number): Color {
  const { r, g, b } = new Color(style.wall).getRGB(new Color(), SRGBColorSpace);
  const lighter =
    KIND_SURFACE[style.kind] !== WALL_SURFACE.brick &&
    hash2(building, 0, TONE_SALT) < 0.5 &&
    Math.max(r, g, b) * (1 + BAY_TONE) <= 1;
  const scale = lighter ? 1 + BAY_TONE : 1 - BAY_TONE;
  return new Color().setRGB(r * scale, g * scale, b * scale, SRGBColorSpace);
}

interface EdgeFrame {
  length: number;
  point: (t: number, out: number) => Vec2;
  along: (point: Vec2) => number;
}

function edgeFrame(ring: readonly Vec2[], edge: number): EdgeFrame {
  const [a, b] = [ring[edge]!, ring[(edge + 1) % ring.length]!];
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const [dx, dy] = direction(a, b);
  return {
    length,
    point: (t, out) => [a[0] + dx * t * length + dy * out, a[1] + dy * t * length - dx * out],
    along: ([x, y]) => ((x - a[0]) * dx + (y - a[1]) * dy) / length,
  };
}

function roofBase(plan: readonly Vec2[]): Vec2[] {
  return overhangRing(plan, [BAY_EAVES, BAY_EAVES, BAY_EAVES, 0]);
}

export function projectionQuads(
  { ring, grid, owner, building }: Pick<SliceEnvelope, "ring" | "grid" | "owner" | "building">,
  style: FacadeStyle,
  projections: readonly Projection[],
): Record<ProjectionKind, Quad[]> {
  const trim = new Color(style.trim);
  const wall = new Color(style.wall);
  const tone = bayTone(style, building);
  const bands = storeyBands(style, owner, grid);
  const drawn: Record<ProjectionKind, Quad[]> = { bayWindow: [], balcony: [] };
  for (const projection of projections) {
    const { edge, from, to } = projection;
    const { length, point } = edgeFrame(ring, edge);
    const layout = edgeLayout(ring, edge);
    const u = (t: number) => wallU(layout, t);
    if (projection.kind === "bayWindow") {
      const { low, high, facade } = projection;
      const eaves = high + LEDGE_RISE;
      const corners = outline(from, to, length, true).map(([t, out]) => ({
        at: point(t, out),
        u: u(t),
      }));
      const heights = [
        low,
        ...bands.flatMap(({ from, to }) => [from, to]).filter((h) => h > low && h < eaves),
        eaves,
      ].sort((p, q) => p - q);
      const faces = corners.slice(1).flatMap((q, k) => {
        const p = corners[k]!;
        return heights.slice(1).map((top, m): Quad => {
          const bottom = heights[m]!;
          const band = bands.find(({ from, to }) => from <= bottom && top <= to);
          return {
            ...upright(p.at, q.at, bottom, top),
            uv: [
              [p.u, gridUv(grid, bottom)],
              [q.u, gridUv(grid, bottom)],
              [q.u, gridUv(grid, top)],
              [p.u, gridUv(grid, top)],
            ],
            color: tone.clone().multiplyScalar(band?.shade ?? 1),
            facade,
            surface: KIND_SURFACE[style.kind],
          };
        });
      });
      const plan = corners.map(({ at }) => at);
      drawn.bayWindow.push(
        ...faces,
        flat(plan, low, false, tone.clone().multiplyScalar(SOFFIT_SHADE)),
        ...bayRoof(plan, eaves, style),
      );
      continue;
    }
    drawn.balcony.push(...balconyQuads(point, projection, length, trim, wall));
  }
  return drawn;
}

function bayRoof(plan: readonly Vec2[], eaves: number, style: FacadeStyle): Quad[] {
  const [start, left, right, end] = roofBase(plan) as [Vec2, Vec2, Vec2, Vec2];
  const [a, b] = [plan[0]!, plan[3]!];
  const [dx, dy] = direction(a, b);
  const onWall = ([x, y]: Vec2): Vec2 => {
    const t = (x - a[0]) * dx + (y - a[1]) * dy;
    return [a[0] + dx * t, a[1] + dy * t];
  };
  const ridge = eaves + BAY_ROOF_RISE;
  const slate = roofSurface(style.roof) === WALL_SURFACE.slate;
  const color = new Color(slate ? style.roof : LEAD);
  const facets: [Vec2, number][][] = [
    [
      [start, eaves],
      [left, eaves],
      [onWall(left), ridge],
    ],
    [
      [left, eaves],
      [right, eaves],
      [onWall(right), ridge],
      [onWall(left), ridge],
    ],
    [
      [right, eaves],
      [end, eaves],
      [onWall(right), ridge],
    ],
  ];
  return facets.map((facet): Quad => {
    const corners = facet.map(([[x, y], h]): [number, number, number] => [x, h, -y]);
    const ordered = facing(corners, [0, 1, 0]);
    return {
      corners: ordered,
      uv: ordered.map(([x, h, z]): [number, number] => {
        const [px, py] = [x - a[0], -z - a[1]];
        return [px * dx + py * dy, Math.hypot(px * dy - py * dx, h - eaves)];
      }),
      color,
      facade: PLAIN,
      surface: WALL_SURFACE.slate,
    };
  });
}

type Face = "start" | "front" | "end" | "back" | "top" | "bottom";

const BAR_FACES: readonly Face[] = ["start", "front", "end", "top", "bottom"];
const RAIL_FACES: readonly Face[] = ["front", "top", "bottom"];
const RETURN_FACES: readonly Face[] = ["start", "end", "top"];
const POST_FACES: readonly Face[] = ["start", "end"];
const BALUSTER_FACES: readonly Face[] = ["front"];
const PANEL_FACES: readonly Face[] = ["start", "front", "end", "top"];
const SIDE_FACES: readonly Face[] = ["start", "end", "top"];

function balconyQuads(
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

function upright(p: Vec2, q: Vec2, low: number, high: number): Pick<Quad, "corners"> {
  return {
    corners: [
      [p[0], low, -p[1]],
      [q[0], low, -q[1]],
      [q[0], high, -q[1]],
      [p[0], high, -p[1]],
    ],
  };
}

function flat(points: readonly Vec2[], h: number, up: boolean, color: Color): Quad {
  const area = points.reduce((sum, [x, y], k) => {
    const [nx, ny] = points[(k + 1) % points.length]!;
    return sum + x * ny - nx * y;
  }, 0);
  const ordered = area > 0 === up ? points : [...points].reverse();
  return {
    corners: ordered.map(([x, y]): [number, number, number] => [x, h, -y]),
    uv: FLAT_UV,
    color,
    facade: PLAIN,
    surface: WALL_SURFACE.plain,
  };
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
