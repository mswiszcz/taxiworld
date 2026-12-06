import { Color } from "three";
import { pointInPolygon, type Vec2 } from "@taxiworld/shared";
import { SpatialGrid, direction, hash2 } from "../../cityMath.ts";
import { BAY_METRES, wallSpan } from "../../facadeAtlas.ts";
import { KIND_SURFACE, WALL_SURFACE, type FacadeKind, type FacadeStyle } from "../../facades.ts";
import type { RoadIndex, SliceEnvelope } from "../envelope.ts";
import type { EdgeExposure } from "../exposure.ts";
import type { PlotLook, SlicePlots } from "../plots.ts";
import { FLAT_UV, PLAIN, type Quad, type Span } from "../quads.ts";
import { gridUv, type StoreyGrid } from "../storeys.ts";
import { LEDGE_RISE, type KeepOut } from "./ledges.ts";
import { windowed } from "./walls.ts";

export const PROJECTION_KINDS = ["bayWindow", "balcony"] as const;

export type ProjectionSet = "all" | "bays" | "none";
export type ProjectionKind = (typeof PROJECTION_KINDS)[number];

export interface Projection extends KeepOut {
  kind: ProjectionKind;
  facade: [number, number];
  wall: string;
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
}

type Feature = "bays" | "balcony" | "none";

interface Owner {
  spans: readonly Span[][];
  seed: number;
  look?: PlotLook;
}

const PROJECTION_DEPTH = 0.45;
const FIRST_FLOOR_REACH = 7.5;

const FEATURES: Partial<Record<FacadeKind, readonly Feature[]>> = {
  townhouse: ["bays", "none"],
  brick: ["bays", "none"],
  stucco: ["balcony", "bays", "none"],
};
const KERB_GAP = 0.2;
const SAMPLE = 0.5;
const BAY_STOREYS = 2;
const BAY_MARGIN = 0.1;
const MIN_BAY = 3;
const BALCONY_MARGIN = 0.4;
const MIN_BALCONY = 3;
const SLAB = 0.15;
const RAIL = 0.85;
const RAIL_THICKNESS = 0.05;
const RAILING = new Color("#2B2E33");
const SOFFIT_SHADE = 0.62;
const TOP_SHADE = 0.85;
const BAY_PARITY = 16;
const FIT = 1e-6;

export function planProjections(frame: ProjectionFrame, set: ProjectionSet): Projection[] {
  const { slice, style, plots } = frame;
  const features = FEATURES[style.kind];
  if (set === "none" || slice.owner !== "city" || !features) return [];
  const { grid } = slice;
  const first = grid.ground > 0 ? 0 : 1;
  const line = (k: number) => grid.origin + grid.ground + k * grid.storey;
  if (line(first) - slice.foot > FIRST_FLOOR_REACH) return [];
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
  let previous: Feature | undefined;
  return owners.flatMap((owner) => {
    const rolled = Math.floor(owner.seed * features.length);
    const feature = features[(rolled + (features[rolled] === previous ? 1 : 0)) % features.length]!;
    previous = feature;
    if (feature === "bays" && storeys > 0)
      return bayWindows(frame, owner, low, line(first + storeys) + LEDGE_RISE);
    if (feature === "balcony" && set === "all" && storeys > 0) return balconies(frame, owner, low);
    return [];
  });
}

function street({ slice }: ProjectionFrame, edge: number): boolean {
  const { kind, street: fronted } = slice.edges[edge]!;
  return kind === "open" && fronted;
}

function clear(
  frame: ProjectionFrame,
  edge: number,
  from: number,
  to: number,
  low: number,
  high: number,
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
  const steps = Math.max(2, Math.ceil(((to - from) * length) / SAMPLE));
  const blocked = Array.from(
    { length: steps + 1 },
    (_, k) => from + ((to - from) * k) / steps,
  ).some((t) => {
    const x = a[0] + dx * t * length + dy * PROJECTION_DEPTH;
    const y = a[1] + dy * t * length - dx * PROJECTION_DEPTH;
    return (
      roads.near(x, y, KERB_GAP) ||
      [...footprints.near(x, y, 0)].some((other) => other !== own && pointInPolygon(x, y, other))
    );
  });
  return open && kept && !blocked;
}

function bayWindows(frame: ProjectionFrame, owner: Owner, low: number, high: number): Projection[] {
  const { exposure, facades } = frame;
  const wall = owner.look?.wall ?? frame.style.wall;
  const whole = owner.spans.flatMap((open, edge) => {
    if (!street(frame, edge)) return [];
    const { length } = exposure[edge]!;
    const count = wallSpan(length) / BAY_METRES;
    if (length / count < MIN_BAY) return [];
    return Array.from({ length: count }, (_, k): [number, number, number] => [
      edge,
      k / count,
      (k + 1) / count,
    ]).filter(([, from, to]) =>
      open.some(([start, end]) => start <= from + FIT && to <= end + FIT),
    );
  });
  const parity = Math.floor(owner.seed * 2 * BAY_PARITY) % 2;
  return whole.flatMap(([edge, start, end], j): Projection[] => {
    if (j % 2 !== parity) return [];
    const inset = (end - start) * BAY_MARGIN;
    const [from, to] = [start + inset, end - inset];
    if (!clear(frame, edge, from, to, low, high)) return [];
    const facade = windowed(facades[edge]!, owner.look);
    return [{ kind: "bayWindow", edge, from, to, low, high, facade, wall }];
  });
}

function balconies(frame: ProjectionFrame, owner: Owner, low: number): Projection[] {
  const { exposure } = frame;
  const high = low + SLAB + RAIL;
  const wall = owner.look?.wall ?? frame.style.wall;
  return owner.spans.flatMap((open, edge) => {
    if (!street(frame, edge)) return [];
    const { length } = exposure[edge]!;
    const inset = BALCONY_MARGIN / length;
    return open.flatMap(([start, end]): Projection[] => {
      const [from, to] = [start + inset, end - inset];
      if ((to - from) * length < MIN_BALCONY || !clear(frame, edge, from, to, low, high)) return [];
      return [{ kind: "balcony", edge, from, to, low, high, facade: PLAIN, wall }];
    });
  });
}

export function projectionQuads(
  ring: readonly Vec2[],
  grid: StoreyGrid,
  style: FacadeStyle,
  projections: readonly Projection[],
): Record<ProjectionKind, Quad[]> {
  const trim = new Color(style.trim);
  const surface = KIND_SURFACE[style.kind];
  const drawn: Record<ProjectionKind, Quad[]> = { bayWindow: [], balcony: [] };
  for (const projection of projections) {
    const { edge, from, to } = projection;
    const [a, b] = [ring[edge]!, ring[(edge + 1) % ring.length]!];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const [dx, dy] = direction(a, b);
    const point = (t: number, out: number, along = 0): Vec2 => [
      a[0] + dx * (t * length + along) + dy * out,
      a[1] + dy * (t * length + along) - dx * out,
    ];
    const span = wallSpan(length);
    const u = (t: number, along = 0) => (t + along / length) * span;
    if (projection.kind === "bayWindow") {
      const { low, high, facade } = projection;
      const color = new Color(projection.wall);
      const corners = [
        { at: point(from, 0), u: u(from) },
        { at: point(from, PROJECTION_DEPTH, PROJECTION_DEPTH), u: u(from, PROJECTION_DEPTH) },
        { at: point(to, PROJECTION_DEPTH, -PROJECTION_DEPTH), u: u(to, -PROJECTION_DEPTH) },
        { at: point(to, 0), u: u(to) },
      ];
      const faces = corners.slice(1).map((q, k): Quad => {
        const p = corners[k]!;
        return {
          ...upright(p.at, q.at, low, high),
          uv: [
            [p.u, gridUv(grid, low)],
            [q.u, gridUv(grid, low)],
            [q.u, gridUv(grid, high)],
            [p.u, gridUv(grid, high)],
          ],
          color,
          facade,
          surface,
        };
      });
      const plan = corners.map(({ at }) => at);
      drawn.bayWindow.push(
        ...faces,
        flat(plan, high, true, trim.clone().multiplyScalar(TOP_SHADE)),
        flat(plan, low, false, trim.clone().multiplyScalar(SOFFIT_SHADE)),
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
      RAILING,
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
