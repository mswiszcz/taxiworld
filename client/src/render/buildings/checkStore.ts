import type { BufferGeometry } from "three";
import { pointInPolygon, type Vec2 } from "@taxiworld/shared";
import type { PieceKind } from "../cityGeometry.ts";
import { distanceToSegment } from "../cityMath.ts";

export const INVARIANTS = [
  "I1",
  "I2",
  "I3",
  "I4",
  "I5",
  "I6",
  "I7",
  "I9",
  "I10",
  "I11",
  "I12",
  "I13",
  "I14",
  "I15",
  "I16",
] as const;
export type ProfileInvariant = (typeof INVARIANTS)[number];
export type Invariant = ProfileInvariant | "I8";

export type Point3 = [x: number, y: number, h: number];
export type Box = [minX: number, minY: number, maxX: number, maxY: number];

export interface Piece {
  building: number;
  kind: PieceKind;
  geometry: BufferGeometry;
  slice?: number;
}

export interface CheckInput {
  pieces: readonly Piece[];
  footprints: readonly (readonly Vec2[])[];
  slices?: readonly (readonly Vec2[])[];
  terrainAt: (x: number, y: number) => number;
}

export interface Defect {
  invariant: Invariant;
  building: number;
  kind: PieceKind;
  at: Point3;
  detail: string;
  size: number;
}

export const TOLERANCE = 0.1;
export const PIERCE = 0.02;
export const OVERHANG_LIMIT = Math.SQRT2 * 0.35 + 0.02;
export const BAY_COURSE_REACH = 0.6;
export const STEP = 0.5;
const WELD = 1000;
const CELL = 4;
const FLAT = 0.1;
export const NONE: readonly number[] = [];

export interface Component {
  building: number;
  slice?: number;
  kind: PieceKind;
  geometry: BufferGeometry;
  points: Point3[];
  triangles: number[];
  faces: number[];
  corners: number[][];
  low: number;
  high: number;
  centre: Vec2;
}

export class TriangleStore {
  coords = new Float64Array(9 * 1024);
  boxes = new Float64Array(6 * 1024);
  readonly owner: number[] = [];
  readonly flat: boolean[] = [];
  private readonly buildings = new Map<number, number[]>();
  private readonly slices = new Map<number, number[]>();

  add(
    component: number,
    building: number,
    corners: readonly number[],
    slice: number | undefined,
  ): number {
    const index = this.owner.length;
    if ((index + 1) * 9 > this.coords.length) {
      this.coords = grow(this.coords);
      this.boxes = grow(this.boxes);
    }
    this.coords.set(corners, index * 9);
    this.owner.push(component);
    const [a, b, c] = this.triangle(index);
    const [nx, ny, nh] = normal(a, b, c);
    this.flat.push(Math.abs(nh) > FLAT * Math.hypot(nx, ny, nh));
    for (let axis = 0; axis < 3; axis++) {
      this.boxes[index * 6 + axis] = Math.min(a[axis]!, b[axis]!, c[axis]!);
      this.boxes[index * 6 + 3 + axis] = Math.max(a[axis]!, b[axis]!, c[axis]!);
    }
    push(this.buildings, building, index);
    if (slice !== undefined) push(this.slices, slice, index);
    return index;
  }

  of(building: number): readonly number[] {
    return this.buildings.get(building) ?? NONE;
  }

  ofSlice(slice: number): readonly number[] {
    return this.slices.get(slice) ?? NONE;
  }

  near(
    building: number,
    x: number,
    y: number,
    radius: number,
    visit: (triangle: number) => boolean,
  ): boolean {
    return this.nearIn(this.of(building), x, y, radius, visit);
  }

  nearIn(
    triangles: readonly number[],
    x: number,
    y: number,
    radius: number,
    visit: (triangle: number) => boolean,
  ): boolean {
    const box = this.boxes;
    for (const triangle of triangles) {
      const o = triangle * 6;
      if (x < box[o]! - radius || x > box[o + 3]! + radius) continue;
      if (y < box[o + 1]! - radius || y > box[o + 4]! + radius) continue;
      if (visit(triangle)) return true;
    }
    return false;
  }

  corner(triangle: number, k: number): Point3 {
    const o = triangle * 9 + k * 3;
    return [this.coords[o]!, this.coords[o + 1]!, this.coords[o + 2]!];
  }

  triangle(triangle: number): [Point3, Point3, Point3] {
    return [this.corner(triangle, 0), this.corner(triangle, 1), this.corner(triangle, 2)];
  }

  low(triangle: number): number {
    return this.boxes[triangle * 6 + 2]!;
  }

  high(triangle: number): number {
    return this.boxes[triangle * 6 + 5]!;
  }

  heightAt(triangle: number, x: number, y: number): number | undefined {
    const [a, b, c] = this.triangle(triangle);
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (Math.abs(area) < 1e-9) return undefined;
    const u = ((c[0] - b[0]) * (y - b[1]) - (c[1] - b[1]) * (x - b[0])) / area;
    const v = ((a[0] - c[0]) * (y - c[1]) - (a[1] - c[1]) * (x - c[0])) / area;
    const w = 1 - u - v;
    if (u < -1e-6 || v < -1e-6 || w < -1e-6) return undefined;
    return u * a[2] + v * b[2] + w * c[2];
  }

  overlaps(triangle: number, [x0, y0, x1, y1]: Box): boolean {
    const o = triangle * 6;
    const box = this.boxes;
    return box[o]! <= x1 && box[o + 3]! >= x0 && box[o + 1]! <= y1 && box[o + 4]! >= y0;
  }

  within(triangle: number, p: Point3, reach: number): boolean {
    const o = triangle * 6;
    if (p[2] < this.boxes[o + 2]! - reach || p[2] > this.boxes[o + 5]! + reach) return false;
    return distanceToTriangle(p[0], p[1], p[2], this.coords, triangle * 9) <= reach;
  }
}

export class FootprintGrid {
  private readonly cells = new Map<number, number[]>();
  readonly boxes: Box[];
  private readonly flat: Float64Array[];

  constructor(rings: readonly (readonly Vec2[])[]) {
    this.boxes = rings.map((ring) => (ring.length < 3 ? [0, 0, -1, -1] : boundsOf(ring)));
    this.flat = rings.map((ring) => Float64Array.from(ring.flat()));
    this.boxes.forEach((box, index) => cellsOf(box, (key) => push(this.cells, key, index)));
  }

  overlapping([x0, y0, x1, y1]: Box): number[] {
    const found = new Set<number>();
    cellsOf([x0, y0, x1, y1], (key) => {
      for (const index of this.cells.get(key) ?? NONE) {
        const box = this.boxes[index]!;
        if (box[0] <= x1 && box[2] >= x0 && box[1] <= y1 && box[3] >= y0) found.add(index);
      }
    });
    return [...found];
  }

  inside(index: number, x: number, y: number, inset: number): boolean {
    const box = this.boxes[index]!;
    if (x < box[0] || x > box[2] || y < box[1] || y > box[3]) return false;
    const ring = this.flat[index]!;
    const n = ring.length;
    let inside = false;
    for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
      const [xi, yi, xj, yj] = [ring[i]!, ring[i + 1]!, ring[j]!, ring[j + 1]!];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    if (!inside) return false;
    for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
      const [ax, ay, dx, dy] = [
        ring[j]!,
        ring[j + 1]!,
        ring[i]! - ring[j]!,
        ring[i + 1]! - ring[j + 1]!,
      ];
      const length2 = dx * dx + dy * dy;
      const t = length2 > 0 ? clamp(((x - ax) * dx + (y - ay) * dy) / length2) : 0;
      if (Math.hypot(x - ax - dx * t, y - ay - dy * t) < inset) return false;
    }
    return true;
  }
}

export class TopIndex {
  private readonly cells = new Map<number, number[]>();

  constructor(
    private readonly store: TriangleStore,
    components: readonly Component[],
    kinds: ReadonlySet<PieceKind>,
  ) {
    components.forEach((component) => {
      if (!kinds.has(component.kind)) return;
      for (const triangle of component.triangles) {
        if (!store.flat[triangle]) continue;
        const o = triangle * 6;
        const box = store.boxes;
        cellsOf([box[o]!, box[o + 1]!, box[o + 3]!, box[o + 4]!], (key) =>
          push(this.cells, key, triangle),
        );
      }
    });
  }

  topAt(x: number, y: number, except: (component: number) => boolean): number {
    let top = -Infinity;
    for (const triangle of this.cells.get(cell(x) * 65536 + cell(y)) ?? NONE) {
      if (except(this.store.owner[triangle]!)) continue;
      if (this.store.high(triangle) <= top) continue;
      top = Math.max(top, this.store.heightAt(triangle, x, y) ?? -Infinity);
    }
    return top;
  }
}

export function weld(
  geometry: BufferGeometry,
): { triangles: number[][]; corners: number[][]; faces: number[]; points: Point3[] }[] {
  const position = geometry.getAttribute("position");
  const index = geometry.getIndex();
  const count = index ? index.count : position.count;
  const ids = new Map<number, number[]>();
  const points: Point3[] = [];
  const parent: number[] = [];
  const find = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]!]!;
    return i;
  };
  const vertexId = (i: number): number => {
    const k = index ? index.getX(i) : i;
    const p: Point3 = [position.getX(k), -position.getZ(k), position.getY(k)];
    const column = Math.round(p[0] * WELD) * 1e7 + Math.round(p[1] * WELD);
    const list = ids.get(column) ?? [];
    const found = list.find((id) => Math.abs(points[id]![2] - p[2]) < 1 / WELD);
    if (found !== undefined) return found;
    const id = points.length;
    points.push(p);
    parent.push(id);
    list.push(id);
    ids.set(column, list);
    return id;
  };
  const triangles: number[][] = [];
  for (let i = 0; i + 2 < count; i += 3) {
    const corners = [vertexId(i), vertexId(i + 1), vertexId(i + 2)];
    parent[find(corners[1]!)] = find(corners[0]!);
    parent[find(corners[2]!)] = find(corners[0]!);
    triangles.push(corners);
  }
  const groups = new Map<
    number,
    { triangles: number[][]; corners: number[][]; faces: number[]; members: Set<number> }
  >();
  triangles.forEach((corners, face) => {
    const root = find(corners[0]!);
    const group = groups.get(root) ?? {
      triangles: [],
      corners: [],
      faces: [],
      members: new Set<number>(),
    };
    group.triangles.push(corners.flatMap((id) => points[id]!));
    group.corners.push(corners);
    group.faces.push(face);
    for (const id of corners) group.members.add(id);
    groups.set(root, group);
  });
  return [...groups.values()].map(({ triangles, corners, faces, members }) => ({
    triangles,
    corners,
    faces,
    points: [...members].map((id) => points[id]!),
  }));
}

export function vertexOf(geometry: BufferGeometry, face: number, k: number): number {
  const index = geometry.getIndex();
  return index ? index.getX(face * 3 + k) : face * 3 + k;
}

function push(cells: Map<number, number[]>, key: number, value: number): void {
  const list = cells.get(key);
  if (list) list.push(value);
  else cells.set(key, [value]);
}

function cellsOf([x0, y0, x1, y1]: Box, visit: (key: number) => void): void {
  for (let c = cell(x0); c <= cell(x1); c++)
    for (let r = cell(y0); r <= cell(y1); r++) visit(c * 65536 + r);
}

export function normal(a: Point3, b: Point3, c: Point3): Point3 {
  const [ux, uy, uh] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const [vx, vy, vh] = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  return [uy * vh - uh * vy, uh * vx - ux * vh, ux * vy - uy * vx];
}

function grow(array: Float64Array<ArrayBuffer>): Float64Array<ArrayBuffer> {
  const grown = new Float64Array(array.length * 2);
  grown.set(array);
  return grown;
}

function cell(value: number): number {
  return Math.floor(value / CELL);
}

export function boundsOf(ring: readonly (Vec2 | Point3)[]): Box {
  const xs = ring.map(([x]) => x);
  const ys = ring.map(([, y]) => y);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

export function distanceToRing(ring: readonly Vec2[], x: number, y: number): number {
  return Math.min(...ring.map((a, i) => distanceToSegment(x, y, a, ring[(i + 1) % ring.length]!)));
}

export function outside(ring: readonly Vec2[], x: number, y: number): number {
  if (ring.length < 3 || pointInPolygon(x, y, ring as Vec2[])) return 0;
  return distanceToRing(ring, x, y);
}

export function distanceToTriangle(
  px: number,
  py: number,
  ph: number,
  c: ArrayLike<number>,
  o: number,
): number {
  const [ax, ay, ah] = [c[o]!, c[o + 1]!, c[o + 2]!];
  const [abx, aby, abh] = [c[o + 3]! - ax, c[o + 4]! - ay, c[o + 5]! - ah];
  const [acx, acy, ach] = [c[o + 6]! - ax, c[o + 7]! - ay, c[o + 8]! - ah];
  const [apx, apy, aph] = [px - ax, py - ay, ph - ah];
  const d1 = abx * apx + aby * apy + abh * aph;
  const d2 = acx * apx + acy * apy + ach * aph;

  if (d1 <= 0 && d2 <= 0) return span(apx, apy, aph, abx, aby, abh, acx, acy, ach, 0, 0);
  const d3 = d1 - (abx * abx + aby * aby + abh * abh);
  const d4 = d2 - (abx * acx + aby * acy + abh * ach);
  if (d3 >= 0 && d4 <= d3) return span(apx, apy, aph, abx, aby, abh, acx, acy, ach, 1, 0);
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0)
    return span(apx, apy, aph, abx, aby, abh, acx, acy, ach, d1 / (d1 - d3), 0);
  const d5 = d1 - (abx * acx + aby * acy + abh * ach);
  const d6 = d2 - (acx * acx + acy * acy + ach * ach);
  if (d6 >= 0 && d5 <= d6) return span(apx, apy, aph, abx, aby, abh, acx, acy, ach, 0, 1);
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0)
    return span(apx, apy, aph, abx, aby, abh, acx, acy, ach, 0, d2 / (d2 - d6));
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const t = (d4 - d3) / (d4 - d3 + (d5 - d6));
    return span(apx, apy, aph, abx, aby, abh, acx, acy, ach, 1 - t, t);
  }
  const total = va + vb + vc;
  if (Math.abs(total) < 1e-12) return span(apx, apy, aph, abx, aby, abh, acx, acy, ach, 0, 0);
  return span(apx, apy, aph, abx, aby, abh, acx, acy, ach, vb / total, vc / total);
}

function span(
  px: number,
  py: number,
  ph: number,
  ux: number,
  uy: number,
  uh: number,
  vx: number,
  vy: number,
  vh: number,
  s: number,
  t: number,
): number {
  const [gx, gy, gh] = [px - ux * s - vx * t, py - uy * s - vy * t, ph - uh * s - vh * t];
  return Math.sqrt(gx * gx + gy * gy + gh * gh);
}

export function clamp(t: number): number {
  return Math.max(0, Math.min(1, t));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}
