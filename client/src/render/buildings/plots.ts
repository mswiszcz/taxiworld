import { Color, LinearSRGBColorSpace } from "three";
import { pointInPolygon, type Vec2 } from "@taxiworld/shared";
import { direction, hash2, lerp, pick } from "../cityMath.ts";
import { BAY_METRES, wallSpan } from "../facadeAtlas.ts";
import {
  WALL_PALETTES,
  WINDOW_PAIRS,
  jitterWall,
  roofFamily,
  type FacadeKind,
  type FacadeStyle,
} from "../facades.ts";
import type { KeepOut } from "./decor/ledges.ts";
import type { Edge, SliceEnvelope } from "./envelope.ts";
import type { EdgeExposure } from "./exposure.ts";
import type { Span } from "./quads.ts";
import { gridTop, type StoreyGrid } from "./storeys.ts";

export const PILASTER_WIDTH = 0.45;
export const COLOUR_GAP = 10;

const PLOT_FRONTAGE = 24;
const COURSES = [0, 0.6, 1] as const;

const PLOT_WIDTHS = {
  townhouse: [8, 12],
  brick: [8, 12],
  stucco: [12, 16],
} as const satisfies Partial<Record<FacadeKind, readonly [number, number]>>;
const ANY_WIDTH = [8, 16] as const;
const BANDED: ReadonlySet<FacadeKind> = new Set(["civic", "office", "glass"]);
const BASE_SHADE = 0.88;
const TOP_SHADE = 1.06;
const JOINT_CLEAR = 1;
const STEP_DEPTH = 1;
const BEND = Math.PI / 9;
const DEGENERATE = 1e-3;
const FIT = 1e-6;
const D65 = [0.95047, 1, 1.08883] as const;

type PlotKind = keyof typeof PLOT_WIDTHS;
type Frontage = Pick<SliceEnvelope, "ring" | "edges" | "owner"> & {
  roof: Pick<SliceEnvelope["roof"], "inner">;
};

export interface PlotLook {
  wall: string;
  windows: number;
  roof: string;
  course: number;
}

export interface Plot {
  look: PlotLook;
  spans: Span[][];
  seed: number;
}

export interface Joint {
  edge: number;
  at: number;
}

export interface SlicePlots {
  plots: Plot[];
  joints: Joint[];
}

export interface StoreyBand {
  from: number;
  to: number;
  shade: number;
  windows?: number;
}

interface Cut extends Joint {
  offset: number;
}

interface Chain {
  edges: readonly number[];
  loop: boolean;
  ring: readonly Vec2[];
  lengths: readonly number[];
  blocked: (edge: number, at: number) => boolean;
}

export interface Neighbour {
  ring: readonly Vec2[];
  style: FacadeStyle;
  plan: SlicePlots;
}

export type Beside = (edge: number, at: 0 | 1) => string | undefined;

interface Bounds {
  previous?: PlotLook;
  before?: string;
  after?: string;
}

export function baseLook(style: FacadeStyle): PlotLook {
  return { wall: style.wall, windows: style.windows, roof: style.roof, course: 0 };
}

export function planPlots(
  slice: Frontage,
  exposure: readonly EdgeExposure[],
  keepOuts: readonly KeepOut[],
  style: FacadeStyle,
  previous?: PlotLook,
  beside: Beside = () => undefined,
): SlicePlots {
  const plan: SlicePlots = { plots: [], joints: [] };
  if (slice.owner !== "city" || !(style.kind in PLOT_WIDTHS)) return plan;
  const kind = style.kind as PlotKind;
  const lengths = exposure.map(({ length }) => length);
  const blocked = (edge: number, at: number): boolean => {
    const clear = JOINT_CLEAR / lengths[edge]!;
    const [low, high] = [at - clear, at + clear];
    return (
      exposure[edge]!.stretches.some(
        ({ from, to, contact }) =>
          from < high && to > low && contact.kind !== "street" && contact.kind !== "nothing",
      ) || keepOuts.some(({ edge: other, from, to }) => other === edge && from < high && to > low)
    );
  };
  const n = slice.edges.length;
  const roofed = slice.roof.inner !== undefined;
  const flush = (edge: number) => roofed || slice.edges[(edge + n) % n]!.kind !== "party";
  for (const { edges, loop } of chains(slice, lengths)) {
    const bounds: Bounds = loop
      ? { previous }
      : {
          previous,
          before: beside((edges[0]! - 1 + n) % n, 1),
          after: beside((edges.at(-1)! + 1) % n, 0),
        };
    const { plots, joints } = planChain(
      { edges, loop, ring: slice.ring, lengths, blocked },
      kind,
      style,
      bounds,
    );
    const ends = [
      [plots[0], flush(edges[0]! - 1)],
      [plots.at(-1), flush(edges.at(-1)! + 1)],
    ] as const;
    for (const [plot, level] of ends) if (plot && level && !loop) plot.look.course = 0;
    for (const plot of plots) if (!deepBehind(slice.ring, plot.spans)) plot.look.course = 0;
    plan.plots.push(...plots);
    plan.joints.push(...joints);
  }
  return plan;
}

export function plotAt({ plots }: SlicePlots, edge: number, at: number): Plot | undefined {
  return plots.find((plot) => plot.spans[edge]!.some(([from, to]) => from <= at && at <= to));
}

export function nearestPlot(
  { plots }: SlicePlots,
  ring: readonly Vec2[],
  [x, y]: Vec2,
): Plot | undefined {
  let best: Plot | undefined;
  let gap = Infinity;
  for (const plot of plots)
    plot.spans.forEach((open, i) => {
      const [a, b] = [ring[i]!, ring[(i + 1) % ring.length]!];
      for (const [from, to] of open) {
        const distance = segmentDistance(
          [x, y],
          [lerp(a[0], b[0], from), lerp(a[1], b[1], from)],
          [lerp(a[0], b[0], to), lerp(a[1], b[1], to)],
        );
        if (distance < gap) [best, gap] = [plot, distance];
      }
    });
  return best;
}

export function besideWalls(
  ring: readonly Vec2[],
  edges: readonly Pick<Edge, "kind">[],
  exposure: readonly EdgeExposure[],
  neighbour: (slice: number) => Neighbour | undefined,
): Beside {
  return (edge, at) => {
    if (edges[edge]!.kind !== "party") return undefined;
    const touching = exposure[edge]!.stretches.find(
      ({ from, to, contact }) =>
        (at === 0 ? from <= FIT : to >= 1 - FIT) &&
        contact.kind === "solid" &&
        !contact.sibling &&
        contact.slice !== undefined,
    );
    const slice = touching?.contact.kind === "solid" ? touching.contact.slice : undefined;
    const other = slice === undefined ? undefined : neighbour(slice);
    if (!other) return undefined;
    const corner = ring[(edge + at) % ring.length]!;
    return nearestPlot(other.plan, other.ring, corner)?.look.wall ?? other.style.wall;
  };
}

export function storeyBands(
  style: FacadeStyle,
  owner: SliceEnvelope["owner"],
  grid: StoreyGrid,
): StoreyBand[] {
  if (owner !== "city" || !BANDED.has(style.kind)) return [];
  const top = grid.origin + gridTop(grid);
  const base = grid.origin + (grid.ground > 0 ? grid.ground : grid.storey);
  if (base >= top - FIT) return [];
  const attic = top - grid.storey;
  const pair: readonly number[] = style.kind === "civic" ? WINDOW_PAIRS.civic : [];
  const windows = pair.find((row) => row !== style.windows);
  return [
    { from: -Infinity, to: base, shade: BASE_SHADE },
    ...(attic > base + FIT
      ? [{ from: attic, to: Infinity, shade: TOP_SHADE, ...(windows !== undefined && { windows }) }]
      : []),
  ];
}

export function colourDistance(a: Color, b: Color): number {
  const [l1, a1, b1] = lab(a);
  const [l2, a2, b2] = lab(b);
  return Math.hypot(l1 - l2, a1 - a2, b1 - b2);
}

function lab(color: Color): [number, number, number] {
  const { r, g, b } = color.getRGB({ r: 0, g: 0, b: 0 }, LinearSRGBColorSpace);
  const xyz = [
    (0.4124 * r + 0.3576 * g + 0.1805 * b) / D65[0],
    (0.2126 * r + 0.7152 * g + 0.0722 * b) / D65[1],
    (0.0193 * r + 0.1192 * g + 0.9505 * b) / D65[2],
  ].map((t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116));
  const [fx, fy, fz] = xyz as [number, number, number];
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

function segmentDistance([x, y]: Vec2, [ax, ay]: Vec2, [bx, by]: Vec2): number {
  const [dx, dy] = [bx - ax, by - ay];
  const length = dx * dx + dy * dy;
  const t = length > 0 ? Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / length)) : 0;
  return Math.hypot(x - ax - dx * t, y - ay - dy * t);
}

function deepBehind(ring: Vec2[], spans: readonly Span[][]): boolean {
  return spans.every((open, i) => {
    const [a, b] = [ring[i]!, ring[(i + 1) % ring.length]!];
    const [dx, dy] = direction(a, b);
    return open.every(([from, to]) =>
      [from, (from + to) / 2, to].every((t) =>
        pointInPolygon(
          lerp(a[0], b[0], t) - dy * STEP_DEPTH,
          lerp(a[1], b[1], t) + dx * STEP_DEPTH,
          ring,
        ),
      ),
    );
  });
}

function chains(
  { ring, edges }: Frontage,
  lengths: readonly number[],
): { edges: number[]; loop: boolean }[] {
  const n = edges.length;
  const member = edges.map(({ kind, street }) => kind === "open" && street);
  if (member.every(Boolean)) {
    const turn = (i: number) => (lengths[i]! < DEGENERATE ? -Infinity : bend(ring, i));
    const start = ring.reduce((best, _, i) => (turn(i) > turn(best) ? i : best), 0);
    return [{ edges: Array.from({ length: n }, (_, k) => (start + k) % n), loop: true }];
  }
  const first = member.findIndex((inside) => !inside);
  const found: { edges: number[]; loop: boolean }[] = [];
  for (let k = 1; k <= n; k++) {
    const i = (first + k) % n;
    if (!member[i]) continue;
    const previous = found.at(-1);
    if (previous && previous.edges.at(-1) === (i - 1 + n) % n) previous.edges.push(i);
    else found.push({ edges: [i], loop: false });
  }
  return found;
}

function bend(ring: readonly Vec2[], i: number): number {
  const n = ring.length;
  const [ax, ay] = direction(ring[(i - 1 + n) % n]!, ring[i]!);
  const [bx, by] = direction(ring[i]!, ring[(i + 1) % n]!);
  return Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by));
}

function planChain(
  { edges, loop, ring, lengths, blocked }: Chain,
  kind: PlotKind,
  style: FacadeStyle,
  plotBounds: Bounds,
): SlicePlots {
  const n = ring.length;
  const total = edges.reduce((sum, edge) => sum + lengths[edge]!, 0);
  if (total <= PLOT_FRONTAGE && !plotBounds.previous) return { plots: [], joints: [] };
  const offsets: number[] = [];
  const cuts = edges.reduce<Cut[]>((found, edge, k) => {
    const offset = k > 0 ? offsets[k - 1]! + lengths[edges[k - 1]!]! : 0;
    offsets.push(offset);
    const length = lengths[edge]!;
    if (length < DEGENERATE) return found;
    const bays = wallSpan(length) / BAY_METRES;
    for (let bay = 1; bay < bays; bay++) {
      const at = bay / bays;
      if (!blocked(edge, at)) found.push({ edge, at, offset: offset + at * length });
    }
    const next = edges[k + 1];
    if (
      next !== undefined &&
      lengths[next]! >= DEGENERATE &&
      bend(ring, (edge + 1) % n) < BEND &&
      !blocked(edge, 1) &&
      !blocked(next, 0)
    )
      found.push({ edge, at: 1, offset: offset + length });
    return found;
  }, []);
  const [x0, y0] = ring[edges[0]!]!;
  const roll = (salt: number) => hash2(x0, y0, salt);
  const points = [0, ...cuts.map(({ offset }) => offset), total];
  const chosen =
    total <= PLOT_FRONTAGE
      ? [points.length - 1]
      : (partition(points, PLOT_WIDTHS[kind], roll) ?? partition(points, ANY_WIDTH, roll));
  if (!chosen) return { plots: [], joints: [] };
  const bounds = [0, ...chosen];
  const looks = plotLooks(bounds.length - 1, kind, style, loop, roll, plotBounds);
  const plots = looks.map((look, p): Plot => {
    const [low, high] = [points[bounds[p]!]!, points[bounds[p + 1]!]!];
    const spans: Span[][] = ring.map(() => []);
    edges.forEach((edge, k) => {
      const [start, length] = [offsets[k]!, lengths[edge]!];
      if (length < DEGENERATE) {
        if (start >= low && (start < high || p === looks.length - 1)) spans[edge]!.push([0, 1]);
        return;
      }
      const [from, to] = [Math.max(low, start), Math.min(high, start + length)];
      if (to - from > FIT) spans[edge]!.push([(from - start) / length, (to - start) / length]);
    });
    return { look, spans, seed: roll(900 + p) };
  });
  const joints = chosen.slice(0, -1).map((index) => {
    const { edge, at } = cuts[index - 1]!;
    return { edge, at };
  });
  return { plots, joints };
}

function partition(
  points: readonly number[],
  [min, max]: readonly [number, number],
  roll: (salt: number) => number,
): number[] | undefined {
  const last = points.length - 1;
  const fits = (j: number, k: number) => {
    const width = points[k]! - points[j]!;
    return width >= min - FIT && width <= max + FIT;
  };
  const feasible = points.map((_, j) => j === last);
  for (let j = last - 1; j >= 0; j--) {
    for (let k = j + 1; k <= last && !feasible[j]; k++) feasible[j] = feasible[k]! && fits(j, k);
  }
  if (!feasible[0]) return undefined;
  const chosen: number[] = [];
  for (let j = 0; j < last;) {
    const target = min + roll(700 + chosen.length) * (max - min);
    const options = points.flatMap((_, k) => (k > j && feasible[k] && fits(j, k) ? [k] : []));
    const next = options.reduce((best, k) =>
      Math.abs(points[k]! - points[j]! - target) < Math.abs(points[best]! - points[j]! - target)
        ? k
        : best,
    );
    chosen.push(next);
    j = next;
  }
  return chosen;
}

function plotLooks(
  count: number,
  kind: PlotKind,
  style: FacadeStyle,
  loop: boolean,
  roll: (salt: number) => number,
  { previous, before, after }: Bounds,
): PlotLook[] {
  const looks: PlotLook[] = [];
  const roofs = roofFamily(style);
  for (let p = 0; p < count; p++) {
    const salt = (k: number) => roll(810 + p * 8 + k);
    const last = looks[p - 1] ?? previous;
    const avoid = [
      last?.wall,
      p === 0 ? before : undefined,
      p === count - 1 && !loop ? after : undefined,
      loop && p > 0 && p === count - 1 ? looks[0]!.wall : undefined,
    ].flatMap((hex) => (hex === undefined ? [] : [new Color(hex)]));
    const gap = (hex: string) =>
      Math.min(Infinity, ...avoid.map((other) => colourDistance(new Color(hex), other)));
    if (p === 0 && !previous && gap(style.wall) >= COLOUR_GAP) {
      looks.push({ ...baseLook(style), course: pick(COURSES, roll(800)) });
      continue;
    }
    const tones = WALL_PALETTES[kind].map((hex) => jitterWall(hex, salt(0), salt(1)));
    const apart = tones.filter((hex) => gap(hex) >= COLOUR_GAP);
    const wall =
      apart.length > 0
        ? pick(apart, salt(2))
        : tones.reduce((best, hex) => (gap(hex) > gap(best) ? hex : best));
    const other = roofs.filter((roof) => roof !== last?.roof);
    looks.push({
      wall,
      windows: pick(WINDOW_PAIRS[kind], salt(3)),
      roof: other.length > 0 ? pick(other, salt(4)) : style.roof,
      course: pick(COURSES, salt(5)),
    });
  }
  return looks;
}
