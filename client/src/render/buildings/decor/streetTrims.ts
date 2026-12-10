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
export const SHOP_PIECES = [
  "trim_shop_cafe",
  "trim_shop_bakery",
  "trim_shop_bistro",
  "trim_shop_pub",
] as const;
export const TRIM_PIECES = [
  "trim_portico",
  "trim_modillions",
  ...SHOP_PIECES,
  ...BALCONY_PIECES,
] as const;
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
const SHOP_HALF_MAX = 1.92;
const SHOP_MIN_BAY = 3.35;
const SHOP_HEIGHT = 3.4;
const SHOP_KINDS: ReadonlySet<FacadeStyle["kind"]> = new Set(["townhouse", "brick", "stucco"]);
const PORTICO_ROWS: ReadonlySet<number> = new Set([
  ATLAS_ROWS.sash,
  ATLAS_ROWS.classical,
  ATLAS_ROWS.arched,
  STUCCO_STACK,
]);
const SHOP_ROWS: ReadonlySet<number> = new Set([...PORTICO_ROWS, ATLAS_ROWS.mansion]);
const PAINTED = 0xffffff;
const FIT = 1e-6;

export function streetTrims(frame: TrimFrame): TrimPlacement[] {
  const { ring, edges } = frame.slice;
  return ring.flatMap((a, i) => {
    const edge = edges[i]!;
    if (edge.kind !== "open") return [];
    const wall: Wall = { edge: i, a, b: ring[(i + 1) % ring.length]! };
    const { placements: porticos, taken } = edge.street
      ? porticoWithSpan(frame, wall)
      : { placements: [], taken: [] };
    return [
      ...porticos,
      ...shopfronts(frame, wall, taken, edge.street),
      ...(edge.street ? modillions(frame, wall) : []),
    ];
  });
}

interface Wall {
  edge: number;
  a: Vec2;
  b: Vec2;
}

type SpanRange = readonly [from: number, to: number];

function porticoWithSpan(
  { slice, exposure, style, frontage, keepOuts, groundAt }: TrimFrame,
  { edge, a, b }: Wall,
): { placements: TrimPlacement[]; taken: SpanRange[] } {
  if (!PORTICO_ROWS.has(style.windows) || slice.start > slice.grid.origin + FIT) {
    return { placements: [], taken: [] };
  }
  const { bays, length } = frontage[edge]!;
  const bay = bays[Math.floor(bays.length / 2)];
  if (!bay) return { placements: [], taken: [] };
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
  if (!(seen && !blocked && grounded)) return { placements: [], taken: [] };
  const pad = 0.15 / length;
  return { placements: [door], taken: [[from - pad, to + pad]] };
}

function shopHash(x: number, y: number, wall: string): number {
  let h = 2166136261;
  for (let i = 0; i < wall.length; i++) h = Math.imul(h ^ wall.charCodeAt(i), 16777619);
  h = Math.imul(h ^ Math.round(x * 10), 16777619);
  h = Math.imul(h ^ Math.round(y * 10), 16777619);
  return ((h >>> 0) % 10000) / 10000;
}

function shopfronts(
  { slice, exposure, style, frontage, keepOuts, groundAt }: TrimFrame,
  { edge, a, b }: Wall,
  taken: SpanRange[],
  isStreet: boolean,
): TrimPlacement[] {
  if (
    !SHOP_KINDS.has(style.kind) ||
    !SHOP_ROWS.has(style.windows) ||
    slice.start > slice.grid.origin + FIT
  ) {
    return [];
  }
  const { bays, length } = frontage[edge]!;
  const [low, high] = [slice.grid.origin, slice.grid.origin + SHOP_HEIGHT];
  const stretches = exposure[edge]!.stretches;
  const out: TrimPlacement[] = [];
  const used: SpanRange[] = [...taken];
  const chance = isStreet ? 0.45 : 0.35;

  for (const [bFrom, bTo] of bays) {
    const bayW = (bTo - bFrom) * length;
    if (bayW < SHOP_MIN_BAY) continue;
    const t = (bFrom + bTo) * 0.5;
    const half = Math.min(SHOP_HALF_MAX, bayW * 0.49);
    const [sFrom, sTo] = [t - half / length, t + half / length];

    const overlapsTaken = used.some(([u0, u1]) => sFrom < u1 && sTo > u0);
    if (overlapsTaken) continue;

    const seen = stretches.some(
      (stretch) =>
        (stretch.contact.kind === "street" || stretch.contact.kind === "nothing") &&
        stretch.clearance > 1 &&
        stretch.from <= sFrom &&
        stretch.to >= sTo,
    );
    if (!seen) continue;

    const blocked = keepOuts.some(
      (keep) =>
        keep.edge === edge &&
        keep.from < sTo &&
        keep.to > sFrom &&
        keep.low < high &&
        keep.high > low,
    );
    if (blocked) continue;

    const mx = a[0] + (b[0] - a[0]) * t;
    const my = a[1] + (b[1] - a[1]) * t;
    const roll = shopHash(mx, my, style.wall);
    if (roll > chance) continue;

    const piece =
      SHOP_PIECES[
        Math.min(SHOP_PIECES.length - 1, Math.floor((roll / chance) * SHOP_PIECES.length))
      ]!;
    const along = Math.min(1, bayW / BAY_METRES);
    const shop = place(a, b, t, low, piece, along, PAINTED);
    if (low - groundAt(shop.x, shop.y) > PORTICO.stoop) continue;

    used.push([sFrom, sTo]);
    out.push(shop);
  }
  return out;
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
