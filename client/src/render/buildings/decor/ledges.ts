import { Color, SRGBColorSpace } from "three";
import type { Vec2 } from "@taxiworld/shared";
import { direction, lerp } from "../../cityMath.ts";
import { BAY_METRES, bayLayout, wallU } from "../../facadeAtlas.ts";
import { KIND_SURFACE, WALL_SURFACE, type FacadeStyle, type WallSurface } from "../../facades.ts";
import type { SliceEnvelope } from "../envelope.ts";
import { visibleAt, type EdgeExposure } from "../exposure.ts";
import { FLAT_UV, PLAIN, faceUv, slabRing, type Quad, type Span } from "../quads.ts";
import type { StoreyGrid } from "../storeys.ts";
import { SHELF_LIP, SHOP_MAX_PROJECTION } from "./shopLayout.ts";

export type LedgeSet = "every" | "alternate" | "shelf";
export type Profile = readonly (readonly [out: number, rise: number])[];

export interface LedgeLine {
  height: number;
  profile: Profile;
}

export interface KeepOut {
  edge: number;
  from: number;
  to: number;
  low: number;
  high: number;
}

export interface ProjectingPart {
  edge: number;
  outline: readonly (readonly [t: number, out: number])[];
  low: number;
  eaves: number;
  top: number;
  reach: Span;
}

export interface ProfileFinish {
  color: Color;
  band?: { surface: WallSurface; start: number };
}

export const LEDGE_RISE = 0.18;
export const COURSE_DEPTH = 0.12;

const STRING_COURSE: Profile = [
  [0, 0],
  [COURSE_DEPTH, 0],
  [COURSE_DEPTH, LEDGE_RISE],
];
const SHELF: Profile = [
  [0, 0],
  [0.2, 0],
  [0.2, LEDGE_RISE],
];
const FASCIA_SHELF: Profile = [
  [0, 0],
  [SHOP_MAX_PROJECTION + SHELF_LIP, 0],
  [SHOP_MAX_PROJECTION + SHELF_LIP, LEDGE_RISE],
];

export const CORNICE: Profile = [
  [0, 0],
  [0.15, 0],
  [0.15, 0.45],
  [0.35, 0.6],
  [0.35, 1.05],
  [0, 1.05],
];

export const BAND: Profile = [
  [0, 0],
  [0.35, 0],
  [0.35, 1.05],
  [0, 1.05],
];

const STEPS: Record<LedgeSet, number> = { every: 1, alternate: 2, shelf: 0 };
const MIN_RUN = BAY_METRES;
const DEGENERATE = 1e-3;
const JOIN = 1e-6;
const SOFFIT_SHADE = 0.62;
const SLIVER = 4e-4;

const LEDGE_STEP = 0.12;

export function ledgeColor({ kind, wall, trim }: FacadeStyle): Color {
  if (KIND_SURFACE[kind] !== WALL_SURFACE.stucco) return new Color(trim);
  const { r, g, b } = new Color(wall).getRGB(new Color(), SRGBColorSpace);
  const scale = Math.max(r, g, b) * (1 + LEDGE_STEP) <= 1 ? 1 + LEDGE_STEP : 1 - LEDGE_STEP;
  return new Color().setRGB(r * scale, g * scale, b * scale, SRGBColorSpace);
}

export function ledgeLines(grid: StoreyGrid, set: LedgeSet): LedgeLine[] {
  const { origin, ground, storey, rows } = grid;
  const step = STEPS[set];
  const shelf = ground > 0 && rows > 0 ? [{ height: origin + ground, profile: SHELF }] : [];
  const courses = Array.from({ length: Math.max(0, rows - 1) }, (_, k) => k + 1)
    .filter((k) => step > 0 && k % step === 0)
    .map((k) => ({ height: origin + ground + k * storey, profile: STRING_COURSE }));
  return [...shelf, ...courses];
}

export function ledgeQuads(
  slice: SliceEnvelope,
  exposure: readonly EdgeExposure[],
  lines: readonly LedgeLine[],
  slices: readonly SliceEnvelope[],
  keepOuts: readonly KeepOut[],
  fascias: readonly Span[][],
  color: Color,
  parts: readonly ProjectingPart[] = [],
): Quad[] {
  const { ring, edges } = slice;
  const n = ring.length;
  if (!edges.some(({ street }) => street)) return [];
  const lengths = exposure.map(({ length }) => length);
  const street = edges.map((edge) => edge.street);
  const drawn = edges.map(
    ({ kind }, i) =>
      kind === "open" && lengths[i]! >= DEGENERATE && (street[i] || lengths[i]! < BAY_METRES),
  );
  return lines.flatMap(({ height, profile }) => {
    const top = height + Math.max(...profile.map(([, rise]) => rise));
    const exposed = visibleAt(exposure, slices, height);
    const spans = exposed.map((open, i): Span[] => {
      if (!drawn[i]) return [];
      return keepOuts
        .filter(({ edge, low, high }) => edge === i && low < top && high > height)
        .reduce(
          (kept, { from, to }) =>
            cut(kept, [
              [0, from],
              [to, 1],
            ]),
          open,
        );
    });
    const beyond = (i: number, t: number, facing: number): boolean => {
      const corner = facing > 0 ? t >= 1 - JOIN : t <= JOIN;
      const edge = corner ? (i + facing + n) % n : i;
      const at = corner ? (facing > 0 ? 0 : 1) : t + facing * JOIN * 2;
      return exposed[edge]!.some(([from, to]) => from <= at + JOIN && at - JOIN <= to);
    };
    const fronted = profile === SHELF && fascias.some((spans) => spans.length > 0);
    const depth = Math.max(...(fronted ? FASCIA_SHELF : profile).map(([out]) => out));
    const set = setBack(streetRuns(spans, lengths, street), lengths, depth, beyond);
    const meeting = parts.filter(({ low, top: roof }) => height < roof - JOIN && top > low + JOIN);
    const wraps = meeting.filter(
      (part) =>
        top <= part.eaves + JOIN &&
        depth < Math.max(...part.outline.map(([, out]) => out)) &&
        set[part.edge]!.some(([from, to]) => from <= extent(part)[0] && extent(part)[1] <= to),
    );
    const runs = set.map((open, i) =>
      meeting
        .filter(({ edge }) => edge === i)
        .reduce(
          (kept, part) =>
            cut(kept, outside([top <= part.eaves + JOIN ? extent(part) : part.reach])),
          open,
        ),
    );
    const shapes: [Profile, Span[][]][] = fronted
      ? [
          [SHELF, runs.map((open, i) => cut(open, outside(fascias[i] ?? [])))],
          [FASCIA_SHELF, runs.map((open, i) => cut(open, fascias[i] ?? []))],
        ]
      : [[profile, runs]];
    return shapes.flatMap(([shape, pieces]) => {
      const [path, open] = splice(ring, pieces, wraps);
      return profileQuads(
        path,
        open,
        height,
        shape,
        { color },
        ledgeSegments(path, open),
        () => true,
      );
    });
  });
}

type Segment = (out: number, edge: number) => readonly [Vec2, Vec2];

function slabSegments(ring: readonly Vec2[], spans: readonly Span[][]): Segment {
  const rings = new Map<number, Vec2[]>();
  return (out, i) => {
    const outer = rings.get(out) ?? slabRing(ring, spans, out);
    rings.set(out, outer);
    return [outer[i]!, outer[(i + 1) % ring.length]!];
  };
}

export function profileQuads(
  ring: readonly Vec2[],
  spans: readonly Span[][],
  base: number,
  profile: Profile,
  { color, band }: ProfileFinish,
  segment: Segment = slabSegments(ring, spans),
  capped: (edge: number, t: number, facing: number) => boolean = () => false,
): Quad[] {
  if (spans.every((open) => open.length === 0)) return [];
  const n = ring.length;
  const shadow = color.clone().multiplyScalar(SOFFIT_SHADE);
  const segments = new Map(
    profile.map(([out]) => [
      out,
      spans.map((open, i) => (open.length > 0 ? segment(out, i) : undefined)),
    ]),
  );
  const point = (out: number, i: number, t: number): Vec2 => {
    const [start, end] = segments.get(out)![i]!;
    if (t <= JOIN) return start;
    if (t >= 1 - JOIN) return end;
    const [a, b] = [ring[i]!, ring[(i + 1) % n]!];
    const [dx, dy] = direction(a, b);
    return [lerp(a[0], b[0], t) + dy * out, lerp(a[1], b[1], t) - dx * out];
  };
  const at = ([x, y]: Vec2, h: number): [number, number, number] => [x, h, -y];
  const opensAt = (i: number, t: number, facing: number) =>
    !joins(spans, i, t, facing) && capped(i, t, facing);
  return spans.flatMap((open, i) =>
    open.flatMap(([from, to]) => {
      const faces = profile.slice(1).map(([out1, rise1], k): Quad => {
        const [out0, rise0] = profile[k]!;
        const corners = [
          at(point(out0, i, from), base + rise0),
          at(point(out0, i, to), base + rise0),
          at(point(out1, i, to), base + rise1),
          at(point(out1, i, from), base + rise1),
        ];
        const soffit = rise0 === rise1 && out1 > out0;
        const upright = out0 === out1;
        const [p, q] = [point(out0, i, from), point(out0, i, to)];
        const layout = bayLayout(Math.hypot(q[0] - p[0], q[1] - p[1]));
        const span = wallU(layout, 1) - wallU(layout, 0);
        return {
          corners,
          uv:
            upright && band
              ? faceUv(span, base + rise0 - band.start, base + rise1 - band.start)
              : FLAT_UV,
          color: soffit ? shadow : color,
          facade: PLAIN,
          surface: upright ? band?.surface : undefined,
        };
      });
      const ends = [
        ...(opensAt(i, from, -1) ? [cap(profile, base, (out) => point(out, i, from), -1, i)] : []),
        ...(opensAt(i, to, 1) ? [cap(profile, base, (out) => point(out, i, to), 1, i)] : []),
      ];
      return [
        ...faces,
        ...ends.flat().map((corners): Quad => ({ corners, uv: FLAT_UV, color, facade: PLAIN })),
      ].flatMap(solidParts);
    }),
  );

  function cap(
    shape: Profile,
    low: number,
    place: (out: number) => Vec2,
    facing: number,
    i: number,
  ): [number, number, number][][] {
    const [dx, dy] = direction(ring[i]!, ring[(i + 1) % n]!);
    const [out, rise] = shape.at(-1)!;
    const closed = out === 0 ? shape : [...shape, [0, rise] as const];
    const points = closed.map(([o, r]) => at(place(o), low + r));
    const apex = points.at(-1)!;
    return points.slice(0, -2).map((p, k) => {
      const q = points[k + 1]!;
      const [ux, uy, uz] = [p[0] - apex[0], p[1] - apex[1], p[2] - apex[2]];
      const [vx, vy, vz] = [q[0] - apex[0], q[1] - apex[1], q[2] - apex[2]];
      const along = (uy * vz - uz * vy) * dx - (ux * vy - uy * vx) * dy;
      return along * facing >= 0 ? [apex, p, q] : [apex, q, p];
    });
  }
}

export function solidParts(quad: Quad): Quad[] {
  const fans =
    quad.corners.length === 3
      ? [[0, 1, 2]]
      : [
          [0, 1, 2],
          [0, 2, 3],
        ];
  const kept = fans.filter((fan) => !thin(fan.map((k) => quad.corners[k]!)));
  if (kept.length === fans.length) return [quad];
  return kept.map((fan) => ({
    ...quad,
    corners: fan.map((k) => quad.corners[k]!),
    uv: fan.map((k) => quad.uv[k]!),
  }));
}

function thin([a, b, c]: [number, number, number][]): boolean {
  const ab = [b![0] - a![0], b![1] - a![1], b![2] - a![2]];
  const ac = [c![0] - a![0], c![1] - a![1], c![2] - a![2]];
  const area = Math.hypot(
    ab[1]! * ac[2]! - ab[2]! * ac[1]!,
    ab[2]! * ac[0]! - ab[0]! * ac[2]!,
    ab[0]! * ac[1]! - ab[1]! * ac[0]!,
  );
  const longest = Math.max(
    ...[a!, b!, c!].map((p, k, all) => {
      const q = all[(k + 1) % 3]!;
      return Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
    }),
  );
  return area < SLIVER * longest ** 2;
}

function joins(spans: readonly Span[][], i: number, t: number, facing: number): boolean {
  const n = spans.length;
  return facing < 0
    ? t <= JOIN && spans[(i - 1 + n) % n]!.some(([, to]) => to >= 1 - JOIN)
    : t >= 1 - JOIN && spans[(i + 1) % n]!.some(([from]) => from <= JOIN);
}

function ledgeSegments(ring: readonly Vec2[], spans: readonly Span[][]): Segment {
  const slab = slabSegments(ring, spans);
  return (out, i) => {
    const [a, b] = [ring[i]!, ring[(i + 1) % ring.length]!];
    const [dx, dy] = direction(a, b);
    const [start, end] = slab(out, i);
    const end1 = (t: number, corner: Vec2, facing: number): Vec2 => {
      const square: Vec2 = [lerp(a[0], b[0], t) + dy * out, lerp(a[1], b[1], t) - dx * out];
      if (joins(spans, i, t, facing)) return corner;
      const reach = ((corner[0] - square[0]) * dx + (corner[1] - square[1]) * dy) * facing;
      return reach < 0 ? corner : square;
    };
    return [end1(0, start, -1), end1(1, end, 1)];
  };
}

function extent({ outline }: ProjectingPart): Span {
  return [outline[0]![0], outline.at(-1)![0]];
}

function splice(
  ring: readonly Vec2[],
  spans: readonly Span[][],
  parts: readonly ProjectingPart[],
): [Vec2[], Span[][]] {
  if (parts.length === 0) return [[...ring], [...spans]];
  const n = ring.length;
  const path: Vec2[] = [];
  const open: Span[][] = [];
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % n]!;
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const [dx, dy] = direction(a, b);
    const at = ([t, out]: readonly [number, number]): Vec2 => [
      a[0] + dx * t * length + dy * out,
      a[1] + dy * t * length - dx * out,
    ];
    let [cursor, start] = [0, a];
    const wall = (to: number) => {
      if ((to - cursor) * length <= DEGENERATE) return;
      path.push(start);
      open.push(remap(spans[i]!, cursor, to));
    };
    for (const part of parts
      .filter(({ edge }) => edge === i)
      .sort((p, q) => extent(p)[0] - extent(q)[0])) {
      const corners = part.outline.map(at);
      wall(extent(part)[0]);
      corners.slice(0, -1).forEach((corner) => {
        path.push(corner);
        open.push([[0, 1]]);
      });
      [cursor, start] = [extent(part)[1], corners.at(-1)!];
    }
    wall(1);
  });
  return [path, open];
}

function remap(spans: readonly Span[], from: number, to: number): Span[] {
  return cut(spans, [[from, to]]).map(([s, e]): Span => [
    (s - from) / (to - from),
    (e - from) / (to - from),
  ]);
}

function outside(spans: readonly Span[]): Span[] {
  const edges = [0, ...spans.flat(), 1];
  return Array.from({ length: edges.length / 2 }, (_, k): Span => [
    edges[2 * k]!,
    edges[2 * k + 1]!,
  ]);
}

function cut(spans: readonly Span[], allowed: readonly Span[]): Span[] {
  return spans.flatMap(([from, to]) =>
    allowed.flatMap(([low, high]): Span[] => {
      const [start, end] = [Math.max(from, low), Math.min(to, high)];
      return end - start > JOIN ? [[start, end]] : [];
    }),
  );
}

function setBack(
  spans: readonly Span[][],
  lengths: readonly number[],
  depth: number,
  capped: (edge: number, t: number, facing: number) => boolean,
): Span[][] {
  const stops = (i: number, t: number, facing: number) =>
    t > JOIN && t < 1 - JOIN && !capped(i, t, facing);
  return spans.map((open, i) =>
    open.flatMap(([from, to]): Span[] => {
      const inset = depth / lengths[i]!;
      const start = stops(i, from, -1) ? from + inset : from;
      const end = stops(i, to, 1) ? to - inset : to;
      return end - start > JOIN ? [[start, end]] : [];
    }),
  );
}

function streetRuns(
  spans: readonly Span[][],
  lengths: readonly number[],
  street: readonly boolean[],
): Span[][] {
  const n = spans.length;
  const flat = spans.flatMap((open, i) => open.map((span) => ({ i, span })));
  const firsts = spans.map((_, i) => flat.findIndex((piece) => piece.i >= i));
  const root = flat.map((_, k) => k);
  const find = (k: number): number => (root[k] === k ? k : (root[k] = find(root[k]!)));
  flat.forEach(({ i, span: [, to] }, k) => {
    const next = (i + 1) % n;
    if (to >= 1 - JOIN && (spans[next]![0]?.[0] ?? 1) <= JOIN) root[find(k)] = find(firsts[next]!);
  });
  const total = new Map<number, number>();
  const fronts = new Set<number>();
  flat.forEach(({ i, span: [from, to] }, k) => {
    total.set(find(k), (total.get(find(k)) ?? 0) + (to - from) * lengths[i]!);
    if (street[i]) fronts.add(find(k));
  });
  const kept = (k: number) => fronts.has(find(k)) && total.get(find(k))! >= MIN_RUN;
  return spans.map((open, i) => open.filter((_, m) => kept(firsts[i]! + m)));
}
