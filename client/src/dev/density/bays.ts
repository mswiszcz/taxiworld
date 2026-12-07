import { Color, LinearSRGBColorSpace, type BufferGeometry } from "three";
import type { Vec2 } from "@taxiworld/shared";
import { BAY_METRES } from "../../render/facadeAtlas.ts";
import { VIEW_RANGE, inView, type Occluders, type View } from "./view.ts";

const UPRIGHT = 0.1;
const LINK = 0.5;
const OUT = 0.3;
const LOW_SAMPLE = 6;
const CELL = 32;
const COLOUR_GAP = 10;
const D65 = [0.95047, 1, 1.08883] as const;

export interface Bay {
  a: Vec2;
  b: Vec2;
  out: Vec2;
  start: number;
  high: number;
  colour: Color;
  row: number;
}

export interface FrameBays {
  bays: number;
  run: number;
  colours: number;
}

interface Band {
  low: number;
  high: number;
  colour: Color;
  row: number;
}

export function wallBays(geometry: BufferGeometry): Bay[] {
  const position = geometry.getAttribute("position");
  const normal = geometry.getAttribute("normal");
  const uv = geometry.getAttribute("uv");
  const colour = geometry.getAttribute("color");
  const facade = geometry.getAttribute("facade");
  const columns = new Map<string, { a: Vec2; b: Vec2; out: Vec2; bands: Band[] }>();
  for (let first = 0; first < position.count; first += 3) {
    const row = Math.floor(facade.getX(first) + 0.01);
    const [nx, nh, nz] = [normal.getX(first), normal.getY(first), normal.getZ(first)];
    if (row < 0 || Math.abs(nh) > UPRIGHT) continue;
    const corners = [first, first + 1, first + 2].map((k) => ({
      plan: [position.getX(k), -position.getZ(k)] as Vec2,
      h: position.getY(k),
      u: uv.getX(k),
    }));
    const left = corners.reduce((m, c) => (c.u < m.u ? c : m));
    const right = corners.reduce((m, c) => (c.u > m.u ? c : m));
    if (right.u - left.u < 1e-3) continue;
    const at = (u: number): Vec2 => {
      const t = (u - left.u) / (right.u - left.u);
      return [
        left.plan[0] + (right.plan[0] - left.plan[0]) * t,
        left.plan[1] + (right.plan[1] - left.plan[1]) * t,
      ];
    };
    const length = Math.hypot(nx, nz);
    const out: Vec2 = [nx / length, -nz / length];
    const band: Band = {
      low: Math.min(...corners.map(({ h }) => h)),
      high: Math.max(...corners.map(({ h }) => h)),
      colour: new Color(colour.getX(first), colour.getY(first), colour.getZ(first)),
      row,
    };
    for (let k = Math.round(left.u / BAY_METRES); k < Math.round(right.u / BAY_METRES); k++) {
      const [a, b] = [at(k * BAY_METRES), at((k + 1) * BAY_METRES)];
      const key = [...a, ...b].map((value) => value.toFixed(1)).join();
      const column = columns.get(key) ?? { a, b, out, bands: [] };
      if (!column.bands.some(({ low, high }) => low === band.low && high === band.high))
        column.bands.push(band);
      columns.set(key, column);
    }
  }
  return [...columns.values()].map(({ a, b, out, bands }) => {
    const start = Math.min(...bands.map(({ low }) => low));
    const high = Math.max(...bands.map(({ high: top }) => top));
    const middle = (start + high) / 2;
    const look = bands.find(({ low, high: top }) => low <= middle && middle <= top) ?? bands[0]!;
    return { a, b, out, start, high, colour: look.colour, row: look.row };
  });
}

export class BayIndex {
  private readonly cells = new Map<string, Bay[]>();
  private readonly starts = new Map<string, Bay[]>();
  private readonly following = new Map<Bay, Bay | undefined>();
  private readonly leading = new Map<Bay, Bay>();

  constructor(bays: readonly Bay[]) {
    for (const bay of bays) {
      const [cx, cy] = centre(bay);
      push(this.cells, key(cx, cy), bay);
      push(this.starts, key(...bay.a), bay);
    }
    for (const bay of bays) {
      const next = this.linked(bay);
      this.following.set(bay, next);
      if (next) this.leading.set(next, bay);
    }
  }

  near(x: number, y: number, radius: number): Bay[] {
    const found: Bay[] = [];
    for (let cx = Math.floor((x - radius) / CELL); cx <= Math.floor((x + radius) / CELL); cx++)
      for (let cy = Math.floor((y - radius) / CELL); cy <= Math.floor((y + radius) / CELL); cy++)
        found.push(...(this.cells.get(`${cx},${cy}`) ?? []));
    return found;
  }

  next(bay: Bay): Bay | undefined {
    return this.following.get(bay);
  }

  previous(bay: Bay): Bay | undefined {
    return this.leading.get(bay);
  }

  private linked(bay: Bay): Bay | undefined {
    const [x, y] = bay.b;
    let best: Bay | undefined;
    let gap = LINK;
    for (let cx = Math.floor((x - LINK) / CELL); cx <= Math.floor((x + LINK) / CELL); cx++)
      for (let cy = Math.floor((y - LINK) / CELL); cy <= Math.floor((y + LINK) / CELL); cy++)
        for (const other of this.starts.get(`${cx},${cy}`) ?? []) {
          const distance = Math.hypot(other.a[0] - x, other.a[1] - y);
          if (other !== bay && distance < gap) [best, gap] = [other, distance];
        }
    return best;
  }
}

function identical(first: Bay, second: Bay): boolean {
  return first.row === second.row && colourDistance(first.colour, second.colour) < COLOUR_GAP;
}

export function frameBays(view: View, occluders: Occluders, index: BayIndex): FrameBays {
  const [ex, ey] = view.eye;
  const seen = new Set(
    index.near(ex, ey, VIEW_RANGE).filter((bay) => visible(view, occluders, bay)),
  );
  let run = 0;
  for (const bay of seen) {
    const before = index.previous(bay);
    if (before && seen.has(before) && identical(before, bay)) continue;
    let length = 1;
    for (let at = bay, next = index.next(at); next && seen.has(next) && identical(at, next);) {
      length++;
      at = next;
      next = index.next(at);
    }
    run = Math.max(run, length);
  }
  const palette: Color[] = [];
  for (const { colour } of seen)
    if (palette.every((other) => colourDistance(other, colour) >= COLOUR_GAP)) palette.push(colour);
  return { bays: seen.size, run, colours: palette.length };
}

function visible(view: View, occluders: Occluders, bay: Bay): boolean {
  const [cx, cy] = centre(bay);
  const [x, y] = [cx + bay.out[0] * OUT, cy + bay.out[1] * OUT];
  const [ex, ey] = view.eye;
  if ((ex - x) * bay.out[0] + (ey - y) * bay.out[1] <= 0) return false;
  const middle = (bay.high - bay.start) / 2;
  return (
    [Math.min(LOW_SAMPLE, middle), middle].some((z) => inView(view, x, y, z)) &&
    !occluders.blocks(ex, ey, x, y)
  );
}

function centre({ a, b }: Bay): Vec2 {
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
}

function key(x: number, y: number): string {
  return `${Math.floor(x / CELL)},${Math.floor(y / CELL)}`;
}

function push(map: Map<string, Bay[]>, at: string, bay: Bay): void {
  const list = map.get(at);
  if (list) list.push(bay);
  else map.set(at, [bay]);
}

function colourDistance(a: Color, b: Color): number {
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
