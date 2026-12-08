import { Color } from "three";
import { pointInPolygon, type Vec2 } from "@taxiworld/shared";
import { SpatialGrid, direction, hash2 } from "../../cityMath.ts";
import { bayEdge, edgeLayout, wallU } from "../../facadeAtlas.ts";
import {
  KIND_SURFACE,
  STUCCO_STACK,
  WALL_SURFACE,
  type FacadeKind,
  type FacadeStyle,
} from "../../facades.ts";
import type { RoadIndex, SliceEnvelope } from "../envelope.ts";
import type { EdgeExposure } from "../exposure.ts";
import { frontageBays, type EdgeBays } from "../frontage.ts";
import { storeyBands, type SlicePlots } from "../plots.ts";
import { FLAT_UV, PLAIN, type Quad, type Span } from "../quads.ts";
import { gridUv } from "../storeys.ts";
import { LEDGE_RISE, type KeepOut } from "./ledges.ts";

export const PROJECTION_KINDS = ["bayWindow", "balcony"] as const;

export type ProjectionSet = "all" | "bays" | "none";
export type ProjectionKind = (typeof PROJECTION_KINDS)[number];

export type Feature = "bays" | "balcony" | "none";
export type Projection =
  (KeepOut & { kind: "bayWindow"; facade: [number, number] }) | (KeepOut & { kind: "balcony" });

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

const PROJECTION_DEPTH = 0.45;
const FIRST_FLOOR_REACH = 7.5;

const FEATURES: Partial<Record<FacadeKind, readonly Feature[]>> = {
  townhouse: ["bays", "none"],
  brick: ["bays", "none"],
  stucco: ["balcony", "bays", "none"],
};
const BAKED_BALCONY: readonly Feature[] = ["bays", "none"];
const KERB_GAP = 0.2;
const SAMPLE = 0.25;
const RUN = 2;
const BAY_STOREYS = 2;
const BAY_MARGIN = 0.1;
const BALCONY_MARGIN = 0.4;
const MIN_BALCONY = 3;
const SLAB = 0.15;
const RAIL = 0.85;
const RAIL_THICKNESS = 0.05;
const RAIL_SHADE = 0.9;
const SOFFIT_SHADE = 0.62;
const TOP_SHADE = 0.85;
const BAY_PARITY = 32;
const FIT = 1e-6;

export function planProjections(frame: ProjectionFrame, set: ProjectionSet): ProjectionPlan {
  const { slice, style, plots } = frame;
  const features = style.windows === STUCCO_STACK ? BAKED_BALCONY : FEATURES[style.kind];
  const none = { projections: [], recent: [...frame.recent] };
  if (set === "none" || slice.owner !== "city" || !features) return none;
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
    if (feature === "balcony" && set === "all" && storeys > 0) return balconies(frame, owner, low);
    return [];
  });
  return { projections, recent: recent.slice(-RUN) };
}

function street({ slice }: ProjectionFrame, edge: number): boolean {
  const { kind, street: fronted } = slice.edges[edge]!;
  return kind === "open" && fronted;
}

function outline(from: number, to: number, length: number, splayed: boolean): [number, number][] {
  const splay = splayed ? PROJECTION_DEPTH / length : 0;
  return [
    [from, 0],
    [from + splay, PROJECTION_DEPTH],
    [to - splay, PROJECTION_DEPTH],
    [to, 0],
  ];
}

function clear(
  frame: ProjectionFrame,
  edge: number,
  [from, to]: Span,
  [low, high]: Span,
  splayed: boolean,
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
  const corners = outline(from, to, length, splayed);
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
      roads.near(x, y, KERB_GAP) ||
      [...footprints.near(x, y, 0)].some((other) => other !== own && pointInPolygon(x, y, other))
    );
  });
  return open && kept && !blocked;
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
  const parity =
    whole.length % 2 === 1 ? ((whole.length - 1) / 2) % 2 : Math.floor(owner.seed * BAY_PARITY) % 2;
  return whole.flatMap(([edge, start, end], j): Projection[] => {
    if (j % 2 !== parity) return [];
    const inset = (end - start) * BAY_MARGIN;
    const [from, to] = [start + inset, end - inset];
    if (!clear(frame, edge, [from, to], [low, high], true)) return [];
    const facade = facades[edge]!;
    return [{ kind: "bayWindow", edge, from, to, low, high, facade }];
  });
}

function balconies(frame: ProjectionFrame, owner: Owner, low: number): Projection[] {
  const { exposure } = frame;
  const high = low + SLAB + RAIL;
  return owner.spans.flatMap((open, edge) => {
    if (!street(frame, edge)) return [];
    const { length } = exposure[edge]!;
    const inset = BALCONY_MARGIN / length;
    return open.flatMap(([start, end]): Projection[] => {
      const [from, to] = [start + inset, end - inset];
      if ((to - from) * length < MIN_BALCONY || !clear(frame, edge, [from, to], [low, high], false))
        return [];
      return [{ kind: "balcony", edge, from, to, low, high }];
    });
  });
}

export function projectionQuads(
  { ring, grid, owner }: Pick<SliceEnvelope, "ring" | "grid" | "owner">,
  style: FacadeStyle,
  projections: readonly Projection[],
): Record<ProjectionKind, Quad[]> {
  const trim = new Color(style.trim);
  const wall = new Color(style.wall);
  const bands = storeyBands(style, owner, grid);
  const drawn: Record<ProjectionKind, Quad[]> = { bayWindow: [], balcony: [] };
  for (const projection of projections) {
    const { edge, from, to } = projection;
    const [a, b] = [ring[edge]!, ring[(edge + 1) % ring.length]!];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const [dx, dy] = direction(a, b);
    const point = (t: number, out: number): Vec2 => [
      a[0] + dx * t * length + dy * out,
      a[1] + dy * t * length - dx * out,
    ];
    const layout = edgeLayout(ring, edge);
    const u = (t: number) => wallU(layout, t);
    if (projection.kind === "bayWindow") {
      const { low, high, facade } = projection;
      const corners = outline(from, to, length, true).map(([t, out]) => ({
        at: point(t, out),
        u: u(t),
      }));
      const heights = [
        low,
        ...bands.flatMap(({ from, to }) => [from, to]).filter((h) => h > low && h < high),
        high,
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
            color: wall.clone().multiplyScalar(band?.shade ?? 1),
            facade,
            surface: KIND_SURFACE[style.kind],
          };
        });
      });
      const plan = corners.map(({ at }) => at);
      drawn.bayWindow.push(
        ...faces,
        flat(plan, high, true, trim.clone().multiplyScalar(TOP_SHADE)),
        flat(plan, low, false, wall.clone().multiplyScalar(SOFFIT_SHADE)),
      );
      continue;
    }
    const { low } = projection;
    const slab = box(point, from, to, 0, PROJECTION_DEPTH, low, low + SLAB, trim, "slab");
    const rail = box(
      point,
      from,
      to,
      PROJECTION_DEPTH - RAIL_THICKNESS,
      PROJECTION_DEPTH,
      low + SLAB,
      low + SLAB + RAIL,
      trim.clone().multiplyScalar(RAIL_SHADE),
      "rail",
    );
    drawn.balcony.push(...slab, ...rail);
  }
  return drawn;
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
  from: number,
  to: number,
  inner: number,
  outer: number,
  low: number,
  high: number,
  color: Color,
  part: "slab" | "rail",
): Quad[] {
  const sides: [Vec2, Vec2][] = [
    [point(from, inner), point(from, outer)],
    [point(from, outer), point(to, outer)],
    [point(to, outer), point(to, inner)],
    ...(part === "rail" ? [[point(to, inner), point(from, inner)] as [Vec2, Vec2]] : []),
  ];
  const plan = [point(from, inner), point(to, inner), point(to, outer), point(from, outer)];
  return [
    ...sides.map(([p, q]): Quad => ({
      ...upright(p, q, low, high),
      uv: FLAT_UV,
      color,
      facade: PLAIN,
      surface: WALL_SURFACE.plain,
    })),
    flat(plan, high, true, color.clone().multiplyScalar(TOP_SHADE)),
    ...(part === "slab"
      ? [flat(plan, low, false, color.clone().multiplyScalar(SOFFIT_SHADE))]
      : []),
  ];
}
