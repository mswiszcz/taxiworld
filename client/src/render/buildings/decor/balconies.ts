import { Color } from "three";
import type { Vec2 } from "@taxiworld/shared";
import { BAY_METRES, BAY_WINDOWS } from "../../facadeAtlas.ts";
import { ATLAS_ROWS, STUCCO_STACK, type FacadeStyle } from "../../facades.ts";
import { edgeU, frontageBays, type EdgeBays } from "../frontage.ts";
import type { Span } from "../quads.ts";
import type { KeepOut } from "./ledges.ts";
import { PORTICO, type TrimPiece, type TrimPlacement } from "./streetTrims.ts";
import {
  FIT,
  bayParity,
  clear,
  roll,
  street,
  type Owner,
  type Projection,
  type ProjectionFrame,
} from "./projections.ts";

export type Layout = "run" | "stack" | "balconette" | "upper" | "slab";
export type BalconyType = "balcony" | "balconette" | "slab";

export type Balcony = KeepOut & {
  kind: "balcony";
  type: BalconyType;
  deck: number;
  depth: number;
  corbels: number[];
};

interface LayoutRule {
  floors: (first: number, top: number) => number[];
  depths: readonly number[];
  reach: "window" | "bay" | "run";
  type: BalconyType;
}

interface Build {
  slab: number;
  rail?: { piece: TrimPiece; module: number; half: number; height: number };
  corbel?: { scale: number; drop: number; spacing: number };
}

const BALCONY_DEPTHS = [1.2, 1, 0.8] as const;
const BALCONETTE_DEPTHS = [0.6, 0.45] as const;
const span = (from: number, to: number) =>
  Array.from({ length: Math.max(0, to - from + 1) }, (_, k) => from + k);
export const LAYOUTS: Record<Layout, LayoutRule> = {
  run: { floors: (first) => [first], depths: BALCONY_DEPTHS, reach: "run", type: "balcony" },
  stack: {
    floors: (first, top) => span(first, top),
    depths: BALCONY_DEPTHS,
    reach: "bay",
    type: "balcony",
  },
  balconette: {
    floors: (first) => [first],
    depths: BALCONETTE_DEPTHS,
    reach: "window",
    type: "balconette",
  },
  upper: {
    floors: (first) => [first + 1],
    depths: BALCONETTE_DEPTHS,
    reach: "window",
    type: "balconette",
  },
  slab: {
    floors: (first, top) => span(first + 1, top),
    depths: BALCONY_DEPTHS,
    reach: "run",
    type: "slab",
  },
};
const IRON_RAIL = { piece: "balcony_rail", module: 0.5, half: 0.036, height: 0.92 } as const;
export const BUILDS: Record<BalconyType, Build> = {
  balcony: { slab: 0.18, rail: IRON_RAIL, corbel: { scale: 1, drop: 0.43, spacing: 1.2 } },
  balconette: {
    slab: 0.1,
    rail: IRON_RAIL,
    corbel: { scale: 0.45, drop: 0.43, spacing: Infinity },
  },
  slab: {
    slab: 0.2,
    rail: { piece: "balcony_parapet", module: 1, half: 0.065, height: 1.01 },
  },
};
const SILLS: Partial<Record<number, number>> = {
  [ATLAS_ROWS.sash]: 0.8,
  [ATLAS_ROWS.classical]: 0.75,
  [ATLAS_ROWS.arched]: 0.85,
  [ATLAS_ROWS.mansion]: 0.85,
  [ATLAS_ROWS.office]: 0.85,
};
const SILL = 0.85;
const SLAB_PIECE = { depth: 1, thickness: 0.18 };
const CORBEL_REACH_DEPTH = 1.2;
const CORBEL_INSET = 0.15;
const RAIL_INSET = 0.05;
const PAINTED = 0xffffff;
const BALCONY_KERB_GAP = 1;
const WINDOW_MARGIN = 0.12;
const END_GAP = 0.16;
const JOINT_GAP = 1;
const MIN_BALCONY = 3;
const PAIR_SALT = 952;

function wholeBay(bays: EdgeBays, [from, to]: Span): boolean {
  const [u0, u1] = [edgeU(bays, from), edgeU(bays, to)];
  const snapped = BAY_METRES * Math.round(u0 / BAY_METRES);
  return Math.abs(u1 - u0 - BAY_METRES) < 1e-3 && Math.abs(u0 - snapped) < 1e-3;
}

function windowRow(style: FacadeStyle, floor: number, first: number): number {
  return style.windows === STUCCO_STACK && floor > first ? ATLAS_ROWS.classical : style.windows;
}

export function balconies(
  frame: ProjectionFrame,
  owner: Owner,
  layout: Layout,
  floor: number,
  first: number,
  line: number,
): Projection[] {
  const { slice, style, exposure } = frame;
  const { depths, reach, type } = LAYOUTS[layout];
  const { slab, rail, corbel } = BUILDS[type];
  const frontage = frame.frontage ?? frontageBays(slice.ring, slice.edges, style.windows, exposure);
  const row = windowRow(style, floor, first);
  const deck = line + (SILLS[row] ?? SILL);
  const low = deck - slab - (corbel ? corbel.drop * corbel.scale : 0);
  const high = deck + (rail?.height ?? 0);
  const windows = BAY_WINDOWS[row] ?? [];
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
    return pieces.flatMap(([from, to]): Projection[] => {
      if (reach === "run" && (to - from) * length < MIN_BALCONY - FIT) return [];
      if (cutBefore && from * length < JOINT_GAP) return [];
      if (cutAfter && (1 - to) * length < JOINT_GAP) return [];
      if (door && door[0] < to && door[1] > from) return [];
      const depth = depths.find((reach) =>
        clear(frame, edge, [from, to], [low, high], false, reach, BALCONY_KERB_GAP),
      );
      if (depth === undefined) return [];
      const corbels = corbel ? spaced(from, to, length, corbel.spacing) : [];
      return [{ kind: "balcony", type, edge, from, to, low, high, deck, depth, corbels }];
    });
  });
}

function spaced(from: number, to: number, length: number, spacing: number): number[] {
  const [start, end] = [from + CORBEL_INSET / length, to - CORBEL_INSET / length];
  const count = Math.max(2, Math.round(((end - start) * length) / spacing) + 1);
  return Array.from({ length: count }, (_, k) => start + ((end - start) * k) / (count - 1));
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

export function balconyPlacements(
  ring: readonly Vec2[],
  style: Pick<FacadeStyle, "trim" | "wall">,
  projections: readonly Projection[],
): TrimPlacement[] {
  const trim = new Color(style.trim).getHex();
  const wall = new Color(style.wall).getHex();
  return projections.flatMap((projection): TrimPlacement[] => {
    if (projection.kind !== "balcony") return [];
    const { edge, from, to, deck, depth, type, corbels } = projection;
    const { slab, rail, corbel } = BUILDS[type];
    const [a, b] = [ring[edge]!, ring[(edge + 1) % ring.length]!];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const [dx, dy] = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
    const point = (t: number, out: number): Vec2 => [
      a[0] + dx * t * length + dy * out,
      a[1] + dy * t * length - dx * out,
    ];
    const facing = (nx: number, ny: number) => Math.atan2(ny, nx);
    const wallYaw = facing(dy, -dx);
    const place = (
      piece: TrimPiece,
      [x, y]: Vec2,
      h: number,
      yaw: number,
      scale: TrimPlacement["scale"],
      color: number,
    ): TrimPlacement => ({ piece, x, y, h, yaw, scale, color });
    const width = (to - from) * length;
    const placed = [
      place(
        "balcony_slab",
        point((from + to) / 2, 0),
        deck,
        wallYaw,
        [depth / SLAB_PIECE.depth, slab / SLAB_PIECE.thickness, width],
        trim,
      ),
      ...corbels.map((t) =>
        place(
          "balcony_corbel",
          point(t, 0),
          deck - slab,
          wallYaw,
          [(depth / CORBEL_REACH_DEPTH) * (corbel?.scale ?? 1), corbel!.scale, corbel!.scale],
          trim,
        ),
      ),
    ];
    if (!rail) return placed;
    const color = rail.piece === "balcony_parapet" ? wall : PAINTED;
    const line = depth - RAIL_INSET;
    const run = (p: Vec2, q: Vec2, yaw: number) => {
      const span = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const count = Math.max(1, Math.round(span / rail.module));
      return Array.from({ length: count }, (_, k) =>
        place(
          rail.piece,
          [p[0] + ((q[0] - p[0]) * (k + 0.5)) / count, p[1] + ((q[1] - p[1]) * (k + 0.5)) / count],
          deck,
          yaw,
          [1, 1, span / count / rail.module],
          color,
        ),
      );
    };
    const [t0, t1] = [from + RAIL_INSET / length, to - RAIL_INSET / length];
    const grow = rail.half / length;
    return [
      ...placed,
      ...run(point(t0 - grow, line), point(t1 + grow, line), wallYaw),
      ...run(point(t0, 0), point(t0, line + rail.half), facing(-dx, -dy)),
      ...run(point(t1, 0), point(t1, line + rail.half), facing(dx, dy)),
    ];
  });
}
