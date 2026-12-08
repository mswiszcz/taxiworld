import { pointInPolygon, type Vec2 } from "@taxiworld/shared";
import { direction, hash2, lerp, pick, signedArea } from "../cityMath.ts";
import { bayLayout } from "../facadeAtlas.ts";
import type { FacadeKind, FacadeStyle } from "../facades.ts";
import type { KeepOut } from "./decor/ledges.ts";
import type { SliceEnvelope } from "./envelope.ts";
import { bend, frontageBays, type EdgeBays } from "./frontage.ts";
import type { EdgeExposure } from "./exposure.ts";
import type { Span } from "./quads.ts";
import { gridTop, type StoreyGrid } from "./storeys.ts";

export const PILASTER_WIDTH = 0.28;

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

type PlotKind = keyof typeof PLOT_WIDTHS;
type Frontage = Pick<SliceEnvelope, "ring" | "edges" | "owner"> & {
  roof: Pick<SliceEnvelope["roof"], "inner">;
};

export interface Plot {
  course: number;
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
}

interface Cut extends Joint {
  offset: number;
  grid: number;
}

interface Chain {
  edges: readonly number[];
  ring: readonly Vec2[];
  lengths: readonly number[];
  frontage: readonly EdgeBays[];
  blocked: (edge: number, at: number) => boolean;
}

export function planPlots(
  slice: Frontage,
  exposure: readonly EdgeExposure[],
  keepOuts: readonly KeepOut[],
  style: FacadeStyle,
  frontage: readonly EdgeBays[] = frontageBays(slice.ring, slice.edges, style.windows, exposure),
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
    const { plots, joints } = planChain(
      { edges, ring: slice.ring, lengths, frontage, blocked },
      kind,
    );
    const ends = [
      [plots[0], flush(edges[0]! - 1)],
      [plots.at(-1), flush(edges.at(-1)! + 1)],
    ] as const;
    for (const [plot, level] of ends) if (plot && level && !loop) plot.course = 0;
    for (const plot of plots)
      if (!deepBehind(slice.ring, plot.spans) || wrapsInside(slice.ring, plot.spans))
        plot.course = 0;
    plan.plots.push(...plots);
    plan.joints.push(...joints);
  }
  return plan;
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
  return [
    { from: -Infinity, to: base, shade: BASE_SHADE },
    ...(attic > base + FIT ? [{ from: attic, to: Infinity, shade: TOP_SHADE }] : []),
  ];
}

function wrapsInside(ring: Vec2[], spans: readonly Span[][]): boolean {
  const n = ring.length;
  const sense = Math.sign(signedArea(ring));
  return ring.some((corner, i) => {
    const before = (i + n - 1) % n;
    if (!spans[before]!.some(([, to]) => to > 1 - FIT) || !spans[i]!.some(([from]) => from < FIT))
      return false;
    const [ax, ay] = direction(ring[before]!, corner);
    const [bx, by] = direction(corner, ring[(i + 1) % n]!);
    return (ax * by - ay * bx) * sense < -DEGENERATE;
  });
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

function planChain({ edges, ring, lengths, frontage, blocked }: Chain, kind: PlotKind): SlicePlots {
  const n = ring.length;
  const total = edges.reduce((sum, edge) => sum + lengths[edge]!, 0);
  if (total <= PLOT_FRONTAGE) return { plots: [], joints: [] };
  const offsets: number[] = [];
  const grids: number[] = [];
  const cuts = edges.reduce<Cut[]>((found, edge, k) => {
    const offset = k > 0 ? offsets[k - 1]! + lengths[edges[k - 1]!]! : 0;
    const grid = k > 0 ? grids[k - 1]! + gridAt(frontage[edges[k - 1]!]!, 1) : 0;
    offsets.push(offset);
    grids.push(grid);
    const length = lengths[edge]!;
    if (length < DEGENERATE) return found;
    const { bays, run } = frontage[edge]!;
    for (const [, at] of bays)
      if (at < 1 - FIT && bays.some(([from]) => Math.abs(from - at) < FIT) && !blocked(edge, at))
        found.push({
          edge,
          at,
          offset: offset + at * length,
          grid: grid + gridAt(frontage[edge]!, at),
        });
    const next = edges[k + 1];
    if (
      next !== undefined &&
      (run < 0 || frontage[next]!.run !== run) &&
      lengths[next]! >= DEGENERATE &&
      bend(ring, (edge + 1) % n) < BEND &&
      !blocked(edge, 1) &&
      !blocked(next, 0)
    )
      found.push({ edge, at: 1, offset: offset + length, grid: grid + gridAt(frontage[edge]!, 1) });
    return found;
  }, []);
  const [x0, y0] = ring[edges[0]!]!;
  const roll = (salt: number) => hash2(x0, y0, salt);
  const points = [0, ...cuts.map(({ offset }) => offset), total];
  const measure = [
    0,
    ...cuts.map(({ grid }) => grid),
    grids.at(-1)! + gridAt(frontage[edges.at(-1)!]!, 1),
  ];
  const chosen = partition(measure, PLOT_WIDTHS[kind], roll) ?? partition(measure, ANY_WIDTH, roll);
  if (!chosen) return { plots: [], joints: [] };
  const bounds = [0, ...chosen];
  const plots = chosen.map((_, p): Plot => {
    const [low, high] = [points[bounds[p]!]!, points[bounds[p + 1]!]!];
    const spans: Span[][] = ring.map(() => []);
    edges.forEach((edge, k) => {
      const [start, length] = [offsets[k]!, lengths[edge]!];
      if (length < DEGENERATE) {
        if (start >= low && (start < high || p === chosen.length - 1)) spans[edge]!.push([0, 1]);
        return;
      }
      const [from, to] = [Math.max(low, start), Math.min(high, start + length)];
      if (to - from > FIT) spans[edge]!.push([(from - start) / length, (to - start) / length]);
    });
    return { course: pick(COURSES, roll(815 + 8 * p)), spans, seed: roll(900 + p) };
  });
  const joints = chosen.slice(0, -1).map((index) => {
    const { edge, at } = cuts[index - 1]!;
    return { edge, at };
  });
  return { plots, joints };
}

function gridAt({ layout, offset, length }: EdgeBays, at: number): number {
  const natural = bayLayout(layout.length);
  if (natural.bays !== layout.bays) return at * length;
  const scale = natural.width / layout.width;
  const place = (p: number) =>
    Math.min(layout.length, Math.max(0, natural.margin + (p - layout.margin) * scale));
  return place(offset + at * length) - place(offset);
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
