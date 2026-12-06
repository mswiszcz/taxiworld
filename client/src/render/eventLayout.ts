import {
  isShutEvent,
  mulberry32,
  type BlockadeProp,
  type CityEvent,
  type Vec2,
} from "@taxiworld/shared";
import { cumulativeLengths, hash2 } from "./cityMath.ts";
import { PEDESTRIAN_VARIANTS } from "./models/people.ts";
import type { QualityProfile } from "./quality.ts";

export interface StretchFrame {
  path: readonly Vec2[];
  lengths: readonly number[];
  length: number;
}

export interface StretchPoint {
  s: number;
  t: number;
}

export interface StandingFigure {
  position: Vec2;
  yaw: number;
  variant: number;
  look: number;
  placard: number | undefined;
}

export interface Rubble {
  position: Vec2;
  size: number;
  yaw: number;
  tone: number;
}

export interface Slab {
  position: Vec2;
  yaw: number;
  length: number;
  tilt: number;
}

export interface CollapseSite {
  centre: Vec2;
  floor: Vec2[];
  hole: Vec2[];
  rim: Vec2[];
  rubble: Rubble[];
  slabs: Slab[];
}

export interface RoadworksPatch {
  inner: Vec2[];
  outer: Vec2[];
}

export interface StreetBand {
  offset: number;
  half: number;
}

export interface FigureCaps {
  perProtest: number;
  perCity: number;
}

export const FIGURE_CAPS: Record<QualityProfile["name"], FigureCaps> = {
  desktop: { perProtest: 40, perCity: 120 },
  phone: { perProtest: 40, perCity: 44 },
  low: { perProtest: 16, perCity: 48 },
};

const SQUARE_METRES_PER_FIGURE = 3;
export const PLACARD_CYCLE = 7;
const PLACARD_SLOTS: ReadonlySet<number> = new Set([0, 4]);
const PLACARD_COLOURS = 4;
const LOOKS = 1024;
const SHUT_KEEPOUT_BEYOND = 2;

const SEAL_MARGIN = 0.5;
const PAVEMENT_GUESS = 3;
const CROWD_END_GAP = 1.2;
const CROWD_KERB_GAP = 0.4;
const FACING_SPREAD = 0.9;
const CELL_JITTER = 0.6;
const HOLE_SIDES = 12;
const HOLE_WIDTH_SHARE: [number, number] = [0.6, 0.8];
const HOLE_EDGE: [number, number] = [0.86, 1];
const FLOOR_SHARE = 0.68;
const RIM_EDGE: [number, number] = [1.08, 1.18];
const RUBBLE_COUNT: [number, number] = [8, 15];
const RUBBLE_SIZE: [number, number] = [0.3, 0.75];
const RUBBLE_REACH: [number, number] = [0.9, 1.5];
const RUBBLE_TONES = 3;
const RUBBLE_END_GAP = 1.5;
const SLAB_EVERY = 2;
const SLAB_KEEP = 0.75;
const SLAB_LENGTH: [number, number] = [0.9, 1.5];
const SLAB_TILT: [number, number] = [0.35, 0.7];
const PATCH_END_GAP = 6;
const PATCH_INNER = 0.8;
const PATCH_KERB_GAP = 0.4;
const PATCH_STEP = 2;
const PATCH_JITTER = 0.15;

export function stretchFrame(path: readonly Vec2[]): StretchFrame {
  const lengths = cumulativeLengths(path);
  return { path, lengths, length: lengths.at(-1) ?? 0 };
}

export function stretchPoint(frame: StretchFrame, { s, t }: StretchPoint): Vec2 {
  const { path, lengths } = frame;
  let i = 1;
  while (i < path.length - 1 && lengths[i]! < s) i++;
  const a = path[i - 1]!;
  const b = path[i]!;
  const span = lengths[i]! - lengths[i - 1]! || 1;
  const tx = (b[0] - a[0]) / span;
  const ty = (b[1] - a[1]) / span;
  const along = s - lengths[i - 1]!;
  return [a[0] + tx * along - ty * t, a[1] + ty * along + tx * t];
}

export function stretchHeading(frame: StretchFrame, s: number): number {
  const { path, lengths } = frame;
  let i = 1;
  while (i < path.length - 1 && lengths[i]! < s) i++;
  const a = path[i - 1]!;
  const b = path[i]!;
  return Math.atan2(b[1] - a[1], b[0] - a[0]);
}

export function locate(frame: StretchFrame, x: number, y: number): StretchPoint {
  const { path, lengths } = frame;
  let best = { distance: Infinity, s: 0, t: 0 };
  const last = path.length - 1;
  for (let i = 1; i <= last; i++) {
    const a = path[i - 1]!;
    const b = path[i]!;
    const span = lengths[i]! - lengths[i - 1]!;
    if (span === 0) continue;
    const tx = (b[0] - a[0]) / span;
    const ty = (b[1] - a[1]) / span;
    const along = (x - a[0]) * tx + (y - a[1]) * ty;
    const low = i === 1 ? -Infinity : 0;
    const high = i === last ? Infinity : span;
    const clamped = Math.max(low, Math.min(high, along));
    const t = -(x - a[0]) * ty + (y - a[1]) * tx;
    const distance = Math.hypot(along - clamped, t);
    if (distance < best.distance) best = { distance, s: lengths[i - 1]! + clamped, t };
  }
  return { s: best.s, t: best.t };
}

export function pathSeed(path: readonly Vec2[]): number {
  const [x0, y0] = path[0]!;
  const [x1, y1] = path.at(-1)!;
  return Math.floor(hash2(x0, y0, Math.round(x1 * 10) ^ Math.round(y1 * 7919)) * 4294967296);
}

function between(random: () => number, [low, high]: readonly [number, number]): number {
  return low + random() * (high - low);
}

function shuffled<T>(items: T[], random: () => number): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [items[i], items[j]] = [items[j]!, items[i]!];
  }
  return items;
}

export function streetBand(event: CityEvent): StreetBand {
  const frame = stretchFrame(event.path);
  const offset =
    event.ends.reduce((sum, { position: [x, y] }) => sum + locate(frame, x, y).t, 0) /
    event.ends.length;
  const sealed = Math.min(...event.ends.map((end) => end.width)) / 2 - SEAL_MARGIN;
  return {
    offset,
    half: Math.min(sealed, Math.max(event.roadWidth / 2, sealed - PAVEMENT_GUESS)),
  };
}

function protestCapacity(event: CityEvent): number {
  const length = stretchFrame(event.path).length - 2 * CROWD_END_GAP;
  const width = 2 * (streetBand(event).half - CROWD_KERB_GAP);
  if (length <= 0 || width <= 0) return 0;
  return Math.floor((length * width) / SQUARE_METRES_PER_FIGURE);
}

export function protestCrowd(event: CityEvent, cap: number): StandingFigure[] {
  const frame = stretchFrame(event.path);
  const length = frame.length - 2 * CROWD_END_GAP;
  const band = streetBand(event);
  const half = band.half - CROWD_KERB_GAP;
  const count = Math.min(cap, protestCapacity(event));
  if (count <= 0) return [];
  const random = mulberry32(pathSeed(event.path));
  const cell = Math.sqrt((length * 2 * half) / count);
  const columns = Math.max(1, Math.round(length / cell));
  const rows = Math.ceil(count / columns);
  const cells = shuffled(
    Array.from({ length: columns * rows }, (_, k) => [k % columns, Math.floor(k / columns)]),
    random,
  ).slice(0, count);
  return cells.map(([column, row], index) => {
    const s =
      CROWD_END_GAP +
      ((column! + (1 - CELL_JITTER) / 2 + random() * CELL_JITTER) / columns) * length;
    const t =
      band.offset -
      half +
      ((row! + (1 - CELL_JITTER) / 2 + random() * CELL_JITTER) / rows) * 2 * half;
    const ahead = stretchHeading(frame, s);
    const facing = s < frame.length / 2 ? ahead + Math.PI : ahead;
    return {
      position: stretchPoint(frame, { s, t }),
      yaw: facing + (random() - 0.5) * FACING_SPREAD,
      variant: Math.floor(random() * PEDESTRIAN_VARIANTS),
      look: Math.floor(random() * LOOKS),
      placard: PLACARD_SLOTS.has(index % PLACARD_CYCLE)
        ? Math.floor(random() * PLACARD_COLOURS)
        : undefined,
    };
  });
}

export function protestCap(events: readonly CityEvent[], caps: FigureCaps): number {
  const protests = events.filter((event) => event.kind === "protest").length;
  return Math.min(caps.perProtest, Math.floor(caps.perCity / Math.max(1, protests)));
}

export function collapseSite(event: CityEvent): CollapseSite {
  const frame = stretchFrame(event.path);
  const random = mulberry32(pathSeed(event.path));
  const { offset, half } = streetBand(event);
  const centreS = frame.length / 2;
  const along = frame.length / 6;
  const across = between(random, HOLE_WIDTH_SHARE) * half;
  const ring = (radius: (side: number) => number): Vec2[] =>
    Array.from({ length: HOLE_SIDES }, (_, side) => {
      const angle = (side / HOLE_SIDES) * Math.PI * 2;
      const r = radius(side);
      return stretchPoint(frame, {
        s: centreS + Math.cos(angle) * along * r,
        t: offset + Math.sin(angle) * across * r,
      });
    });
  const edges = Array.from({ length: HOLE_SIDES }, () => between(random, HOLE_EDGE));
  const rims = edges.map((edge) => edge * between(random, RIM_EDGE));
  const count = Math.round(between(random, RUBBLE_COUNT));
  const rubble = Array.from({ length: count }, () => {
    const angle = random() * Math.PI * 2;
    const reach = between(random, RUBBLE_REACH);
    const size = between(random, RUBBLE_SIZE);
    const s = centreS + Math.cos(angle) * along * reach;
    const t = Math.sin(angle) * across * reach;
    const limit = half - size;
    return {
      position: stretchPoint(frame, {
        s: Math.max(RUBBLE_END_GAP, Math.min(frame.length - RUBBLE_END_GAP, s)),
        t: offset + Math.max(-limit, Math.min(limit, t)),
      }),
      size,
      yaw: random() * Math.PI * 2,
      tone: Math.floor(random() * RUBBLE_TONES),
    };
  });
  const hole = ring((side) => edges[side]!);
  const slabs = hole.flatMap((point, side) => {
    if (side % SLAB_EVERY !== 0 || random() > SLAB_KEEP) return [];
    const before = hole[(side + HOLE_SIDES - 1) % HOLE_SIDES]!;
    const after = hole[(side + 1) % HOLE_SIDES]!;
    return [
      {
        position: point,
        yaw: Math.atan2(after[1] - before[1], after[0] - before[0]),
        length: between(random, SLAB_LENGTH),
        tilt: between(random, SLAB_TILT),
      },
    ];
  });
  return {
    centre: stretchPoint(frame, { s: centreS, t: offset }),
    floor: ring((side) => edges[side]! * FLOOR_SHARE),
    hole,
    rim: ring((side) => rims[side]!),
    rubble,
    slabs,
  };
}

function roadworksSide(event: CityEvent): 1 | -1 {
  const frame = stretchFrame(event.path);
  const lean = event.obstacles.reduce(
    (sum, { position: [x, y] }) => sum + locate(frame, x, y).t,
    0,
  );
  return lean < 0 ? -1 : 1;
}

export function roadworksPatch(event: CityEvent): RoadworksPatch | undefined {
  const frame = stretchFrame(event.path);
  const from = PATCH_END_GAP;
  const to = frame.length - PATCH_END_GAP;
  const outerT = event.roadWidth / 2 - PATCH_KERB_GAP;
  if (to - from < PATCH_STEP || outerT - PATCH_INNER < PATCH_JITTER * 2) return undefined;
  const side = roadworksSide(event);
  const random = mulberry32(pathSeed(event.path));
  const steps = Math.ceil((to - from) / PATCH_STEP);
  const inner: Vec2[] = [];
  const outer: Vec2[] = [];
  for (let k = 0; k <= steps; k++) {
    const s = from + ((to - from) * k) / steps;
    const jitter = () => (random() - 0.5) * 2 * PATCH_JITTER;
    inner.push(stretchPoint(frame, { s, t: side * (PATCH_INNER + PATCH_JITTER + jitter()) }));
    outer.push(stretchPoint(frame, { s, t: side * (outerT - PATCH_JITTER + jitter()) }));
  }
  return { inner, outer };
}

export class ShutZones {
  private readonly zones: {
    frame: StretchFrame;
    offset: number;
    half: number;
    box: [number, number, number, number];
  }[];

  constructor(events: readonly CityEvent[]) {
    this.zones = events.filter(isShutEvent).map((event) => {
      const half = Math.max(...event.ends.map((end: BlockadeProp) => end.width)) / 2;
      const { offset } = streetBand(event);
      const reach = half + Math.abs(offset) + SHUT_KEEPOUT_BEYOND;
      const xs = event.path.map(([x]) => x);
      const ys = event.path.map(([, y]) => y);
      return {
        frame: stretchFrame(event.path),
        offset,
        half,
        box: [
          Math.min(...xs) - reach,
          Math.min(...ys) - reach,
          Math.max(...xs) + reach,
          Math.max(...ys) + reach,
        ],
      };
    });
  }

  contains(x: number, y: number, radius = 0): boolean {
    return this.zones.some(({ frame, offset, half, box: [minX, minY, maxX, maxY] }) => {
      if (x < minX - radius || x > maxX + radius || y < minY - radius || y > maxY + radius) {
        return false;
      }
      const { s, t } = locate(frame, x, y);
      const beyond = SHUT_KEEPOUT_BEYOND + radius;
      return s >= -beyond && s <= frame.length + beyond && Math.abs(t - offset) <= half + radius;
    });
  }
}
