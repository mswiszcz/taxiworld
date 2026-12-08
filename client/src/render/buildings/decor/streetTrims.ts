import { Color } from "three";
import type { Vec2 } from "@taxiworld/shared";
import { BAY_METRES, BAY_WINDOWS } from "../../facadeAtlas.ts";
import { ATLAS_ROWS, STUCCO_STACK, type FacadeStyle } from "../../facades.ts";
import type { SliceEnvelope } from "../envelope.ts";
import type { EdgeExposure } from "../exposure.ts";
import type { EdgeBays } from "../frontage.ts";
import type { Span } from "../quads.ts";
import type { KeepOut } from "./ledges.ts";

export const BALCONY_PIECES = [
  "balcony_slab",
  "balcony_rail",
  "balcony_corbel",
  "balcony_parapet",
] as const;
export const TRIM_PIECES = ["trim_portico", "trim_modillions", ...BALCONY_PIECES] as const;
export type TrimPiece = (typeof TRIM_PIECES)[number];

export interface TrimPlacement {
  piece: TrimPiece;
  x: number;
  y: number;
  h: number;
  yaw: number;
  scale: [out: number, up: number, along: number];
  color: number;
}

export interface TrimFrame {
  slice: Pick<SliceEnvelope, "ring" | "edges" | "start" | "grid">;
  exposure: readonly EdgeExposure[];
  style: FacadeStyle;
  frontage: readonly EdgeBays[];
  keepOuts: readonly KeepOut[];
  cornice?: { spans: readonly (readonly Span[])[]; base: number };
  groundAt: (x: number, y: number) => number;
}

export const PORTICO = { half: 1.1, height: 3.48, stoop: 1.5 } as const;
const PORTICO_ROWS: ReadonlySet<number> = new Set([
  ATLAS_ROWS.sash,
  ATLAS_ROWS.classical,
  ATLAS_ROWS.arched,
  STUCCO_STACK,
]);
const PAINTED = 0xffffff;
const FIT = 1e-6;

export function streetTrims(frame: TrimFrame): TrimPlacement[] {
  const { ring, edges } = frame.slice;
  return ring.flatMap((a, i) => {
    const edge = edges[i]!;
    if (edge.kind !== "open" || !edge.street) return [];
    const wall: Wall = { edge: i, a, b: ring[(i + 1) % ring.length]! };
    return [...portico(frame, wall), ...modillions(frame, wall)];
  });
}

interface Wall {
  edge: number;
  a: Vec2;
  b: Vec2;
}

function portico(
  { slice, exposure, style, frontage, keepOuts, groundAt }: TrimFrame,
  { edge, a, b }: Wall,
): TrimPlacement[] {
  if (style.shops || !PORTICO_ROWS.has(style.windows) || slice.start > slice.grid.origin + FIT)
    return [];
  const { bays, length } = frontage[edge]!;
  const bay = bays[Math.floor(bays.length / 2)];
  if (!bay) return [];
  const [centre] = BAY_WINDOWS[style.windows]![0]!;
  const t = bay[0] + ((bay[1] - bay[0]) * centre) / BAY_METRES;
  const [from, to] = [t - PORTICO.half / length, t + PORTICO.half / length];
  const [low, high] = [slice.grid.origin, slice.grid.origin + PORTICO.height];
  const seen = exposure[edge]!.stretches.some(
    (stretch) => stretch.contact.kind === "street" && stretch.from <= from && stretch.to >= to,
  );
  const blocked = keepOuts.some(
    (keep) =>
      keep.edge === edge && keep.from < to && keep.to > from && keep.low < high && keep.high > low,
  );
  const door = place(a, b, t, low, "trim_portico", 1, PAINTED);
  const grounded = low - groundAt(door.x, door.y) <= PORTICO.stoop;
  return seen && !blocked && grounded ? [door] : [];
}

function modillions({ style, cornice }: TrimFrame, { edge, a, b }: Wall): TrimPlacement[] {
  if (!cornice) return [];
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const color = new Color(style.trim).getHex();
  return cornice.spans[edge]!.flatMap(([from, to]) => {
    const metres = (to - from) * length;
    const count = Math.round(metres / BAY_METRES);
    const step = (to - from) / count;
    return Array.from({ length: count }, (_, k) =>
      place(
        a,
        b,
        from + (k + 0.5) * step,
        cornice.base,
        "trim_modillions",
        metres / count / BAY_METRES,
        color,
      ),
    );
  });
}

function place(
  a: Vec2,
  b: Vec2,
  t: number,
  h: number,
  piece: TrimPiece,
  along: number,
  color: number,
): TrimPlacement {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  return {
    piece,
    x: a[0] + dx * t,
    y: a[1] + dy * t,
    h,
    yaw: Math.atan2(-dx, dy),
    scale: [1, 1, along],
    color,
  };
}
