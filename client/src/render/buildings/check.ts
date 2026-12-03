import type { BufferGeometry } from "three";
import { pointInPolygon, type Vec2 } from "@taxiworld/shared";
import type { PieceKind } from "../cityGeometry.ts";
import { distanceToSegment } from "../cityMath.ts";

export type Invariant = "I3" | "I4" | "I5";
export const INVARIANTS: readonly Invariant[] = ["I3", "I4", "I5"];

export type Point3 = [x: number, y: number, h: number];
type Box = [minX: number, minY: number, maxX: number, maxY: number];

export interface Piece {
  building: number;
  kind: PieceKind;
  geometry: BufferGeometry;
}

export interface CheckInput {
  pieces: readonly Piece[];
  footprints: readonly (readonly Vec2[])[];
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

const TOLERANCE = 0.1;
const PIERCE = 0.02;
const OVERHANG_LIMIT = Math.SQRT2 * 0.35 + 0.02;
const STEP = 0.5;
const SNAP = 10;
const PULL = 0.01;
const EXTERIOR = 0.05;
const WELD = 1000;
const CELL = 4;
const FLAT = 0.1;
const NONE: readonly number[] = [];
const BOXES: ReadonlySet<PieceKind> = new Set(["chimney", "roofBox"]);
const SEATED: ReadonlySet<PieceKind> = new Set(["chimney", "roofBox", "gableCoping"]);
const HANGING: ReadonlySet<PieceKind> = new Set(["parapet", "crown", "coping", "awning"]);
const STREET_FURNITURE: ReadonlySet<PieceKind> = new Set(["awning"]);

interface Component {
  building: number;
  kind: PieceKind;
  points: Point3[];
  triangles: number[];
  low: number;
  high: number;
  centre: Vec2;
}

class TriangleStore {
  coords = new Float64Array(9 * 1024);
  boxes = new Float64Array(6 * 1024);
  readonly owner: number[] = [];
  readonly flat: boolean[] = [];
  private readonly buildings = new Map<number, number[]>();

  add(component: number, building: number, corners: readonly number[]): number {
    const index = this.owner.length;
    if ((index + 1) * 9 > this.coords.length) {
      this.coords = grow(this.coords);
      this.boxes = grow(this.boxes);
    }
    this.coords.set(corners, index * 9);
    this.owner.push(component);
    const [a, b, c] = [0, 1, 2].map((k) => this.corner(index, k)) as [Point3, Point3, Point3];
    const [nx, ny, nh] = normal(a, b, c);
    this.flat.push(Math.abs(nh) > FLAT * Math.hypot(nx, ny, nh));
    for (let axis = 0; axis < 3; axis++) {
      this.boxes[index * 6 + axis] = Math.min(a[axis]!, b[axis]!, c[axis]!);
      this.boxes[index * 6 + 3 + axis] = Math.max(a[axis]!, b[axis]!, c[axis]!);
    }
    const list = this.buildings.get(building);
    if (list) list.push(index);
    else this.buildings.set(building, [index]);
    return index;
  }

  near(
    building: number,
    x: number,
    y: number,
    radius: number,
    visit: (triangle: number) => boolean,
  ): boolean {
    const box = this.boxes;
    for (const triangle of this.buildings.get(building) ?? NONE) {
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

  heightAt(triangle: number, x: number, y: number): number | undefined {
    const [a, b, c] = [0, 1, 2].map((k) => this.corner(triangle, k)) as [Point3, Point3, Point3];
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
    const [a, b, c] = [0, 1, 2].map((n) => this.corner(triangle, n)) as [Point3, Point3, Point3];
    const q = closestOnTriangle(p, a, b, c);
    return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) <= reach;
  }
}

class FootprintGrid {
  private readonly cells = new Map<number, number[]>();
  readonly boxes: Box[];
  private readonly flat: Float64Array[];

  constructor(rings: readonly (readonly Vec2[])[]) {
    this.boxes = rings.map((ring) => (ring.length < 3 ? [0, 0, -1, -1] : boundsOf(ring)));
    this.flat = rings.map((ring) => Float64Array.from(ring.flat()));
    this.boxes.forEach(([x0, y0, x1, y1], index) => {
      for (let c = cell(x0); c <= cell(x1); c++)
        for (let r = cell(y0); r <= cell(y1); r++) {
          const list = this.cells.get(c * 65536 + r);
          if (list) list.push(index);
          else this.cells.set(c * 65536 + r, [index]);
        }
    });
  }

  overlapping([x0, y0, x1, y1]: Box): number[] {
    const found = new Set<number>();
    for (let c = cell(x0); c <= cell(x1); c++)
      for (let r = cell(y0); r <= cell(y1); r++)
        for (const index of this.cells.get(c * 65536 + r) ?? NONE) {
          const box = this.boxes[index]!;
          if (box[0] <= x1 && box[2] >= x0 && box[1] <= y1 && box[3] >= y0) found.add(index);
        }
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

export function checkPieces({ pieces, footprints, terrainAt }: CheckInput): Defect[] {
  const store = new TriangleStore();
  const components: Component[] = [];
  for (const piece of pieces) {
    for (const { triangles, points } of weld(piece.geometry)) {
      const id = components.length;
      const component: Component = {
        building: piece.building,
        kind: piece.kind,
        points,
        triangles: triangles.map((corners) => store.add(id, piece.building, corners)),
        low: Infinity,
        high: -Infinity,
        centre: [0, 0],
      };
      for (const [x, y, h] of component.points) {
        component.low = Math.min(component.low, h);
        component.high = Math.max(component.high, h);
        component.centre[0] += x / component.points.length;
        component.centre[1] += y / component.points.length;
      }
      components.push(component);
    }
  }
  const grid = new FootprintGrid(footprints);
  const reach = new Map<number, Box>();
  for (const { building, points } of components) {
    const [x0, y0, x1, y1] = boundsOf(points);
    const box = reach.get(building) ?? [x0, y0, x1, y1];
    reach.set(building, [
      Math.min(box[0], x0),
      Math.min(box[1], y0),
      Math.max(box[2], x1),
      Math.max(box[3], y1),
    ]);
  }
  const neighbours = new Map(
    [...reach].map(([building, box]) => [
      building,
      grid.overlapping(box).filter((other) => other !== building),
    ]),
  );
  const defects: Defect[] = [];
  components.forEach((component, id) => {
    const supported = supportDefect(
      store,
      components,
      id,
      terrainAt,
      footprints[component.building] ?? [],
    );
    if (supported) defects.push(supported);
    const pierced = penetrationDefect(
      store,
      components,
      id,
      grid,
      neighbours.get(component.building)!,
    );
    if (pierced) defects.push(pierced);
    const overhang = overhangDefect(component, footprints[component.building] ?? []);
    if (overhang) defects.push(overhang);
  });
  return defects;
}

function supportDefect(
  store: TriangleStore,
  components: readonly Component[],
  id: number,
  terrainAt: (x: number, y: number) => number,
  ring: readonly Vec2[],
): Defect | undefined {
  const component = components[id]!;
  const { building } = component;
  const sameBuilding = (triangle: number) => {
    const owner = store.owner[triangle]!;
    return owner !== id && components[owner]!.building === building;
  };
  const reach = HANGING.has(component.kind) ? OVERHANG_LIMIT : TOLERANCE;
  const touches = (p: Point3) =>
    p[2] <= terrainAt(p[0], p[1]) + TOLERANCE ||
    store.near(
      building,
      p[0],
      p[1],
      reach,
      (triangle) => sameBuilding(triangle) && store.within(triangle, p, reach),
    );
  const defect = (at: Point3, detail: string, size: number): Defect => ({
    invariant: "I3",
    building,
    kind: component.kind,
    at,
    detail,
    size,
  });
  if (HANGING.has(component.kind)) {
    if (component.points.some(touches)) return undefined;
    const at = lowest(component.points);
    const gap = gapBelow(store, building, sameBuilding, at, terrainAt);
    return defect(at, `hangs free, ${gap.toFixed(2)} m above the nearest surface`, gap);
  }
  const feet = BOXES.has(component.kind)
    ? columnFeet(component.points)
    : component.points.filter(
        ([x, y, h]) => h <= component.low + TOLERANCE && exterior(ring, x, y),
      );
  let worst: Defect | undefined;
  for (const foot of feet) {
    const [depth, under] = SEATED.has(component.kind)
      ? coverAbove(store, building, sameBuilding, foot, components, component)
      : [0, undefined];
    if (depth > 0) {
      if (!worst || depth > worst.size)
        worst = defect(foot, `buried ${depth.toFixed(2)} m under its ${under}`, depth);
    } else if (!touches(foot)) {
      const gap = gapBelow(store, building, sameBuilding, foot, terrainAt);
      if (!worst || gap > worst.size) worst = defect(foot, `floats ${gap.toFixed(2)} m`, gap);
    }
  }
  return worst;
}

function penetrationDefect(
  store: TriangleStore,
  components: readonly Component[],
  id: number,
  grid: FootprintGrid,
  neighbours: readonly number[],
): Defect | undefined {
  const component = components[id]!;
  const [x0, y0, x1, y1] = boundsOf(component.points);
  const others = neighbours.filter((other) => {
    const box = grid.boxes[other]!;
    return box[0] <= x1 && box[2] >= x0 && box[1] <= y1 && box[3] >= y0;
  });
  if (others.length === 0) return undefined;
  const samples = new Map<number, Point3>();
  const boxes = others.map((other) => grid.boxes[other]!);
  for (const triangle of component.triangles) {
    if (!boxes.some((box) => store.overlaps(triangle, box))) continue;
    const corners = [0, 1, 2].map((k) => store.corner(triangle, k));
    corners.forEach((a, k) => {
      const b = corners[(k + 1) % 3]!;
      const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / STEP));
      for (const box of boxes) {
        const span = clipToBox(a, b, box);
        if (!span) continue;
        for (let s = Math.ceil(span[0] * steps); s <= Math.floor(span[1] * steps); s++) {
          const t = s / steps;
          const column =
            Math.round(lerp(a[0], b[0], t) * SNAP) * 1e7 + Math.round(lerp(a[1], b[1], t) * SNAP);
          const h = lerp(a[2], b[2], t);
          const seen = samples.get(column);
          if (!seen || h < seen[2])
            samples.set(column, [lerp(a[0], b[0], t), lerp(a[1], b[1], t), h]);
        }
      }
    });
  }
  let worst: Defect | undefined;
  for (const p of samples.values()) {
    for (const other of others) {
      if (!grid.inside(other, p[0], p[1], PIERCE)) continue;
      let top = -Infinity;
      store.near(other, p[0], p[1], 0, (triangle) => {
        if (!store.flat[triangle]) return false;
        top = Math.max(top, store.heightAt(triangle, p[0], p[1]) ?? -Infinity);
        return false;
      });
      const depth = top - p[2];
      if (depth > PIERCE && (!worst || depth > worst.size))
        worst = {
          invariant: "I4",
          building: component.building,
          kind: component.kind,
          at: p,
          detail: `inside building ${other}, ${depth.toFixed(2)} m below its top`,
          size: depth,
        };
    }
  }
  return worst;
}

function clipToBox(a: Point3, b: Point3, [x0, y0, x1, y1]: Box): [number, number] | undefined {
  let from = 0;
  let to = 1;
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  if (Math.abs(dx) < 1e-12) {
    if (a[0] < x0 || a[0] > x1) return undefined;
  } else {
    const [t0, t1] = [(x0 - a[0]) / dx, (x1 - a[0]) / dx];
    from = Math.max(from, Math.min(t0, t1));
    to = Math.min(to, Math.max(t0, t1));
  }
  if (Math.abs(dy) < 1e-12) {
    if (a[1] < y0 || a[1] > y1) return undefined;
  } else {
    const [t0, t1] = [(y0 - a[1]) / dy, (y1 - a[1]) / dy];
    from = Math.max(from, Math.min(t0, t1));
    to = Math.min(to, Math.max(t0, t1));
  }
  return from <= to ? [from, to] : undefined;
}

function overhangDefect(component: Component, ring: readonly Vec2[]): Defect | undefined {
  if (ring.length < 3 || STREET_FURNITURE.has(component.kind)) return undefined;
  let worst: Defect | undefined;
  for (const p of component.points) {
    if (pointInPolygon(p[0], p[1], ring as Vec2[])) continue;
    const reach = distanceToRing(ring, p[0], p[1]);
    if (reach > OVERHANG_LIMIT && (!worst || reach > worst.size))
      worst = {
        invariant: "I5",
        building: component.building,
        kind: component.kind,
        at: p,
        detail: `${reach.toFixed(2)} m outside its footprint`,
        size: reach,
      };
  }
  return worst;
}

function coverAbove(
  store: TriangleStore,
  building: number,
  sameBuilding: (triangle: number) => boolean,
  foot: Point3,
  components: readonly Component[],
  component: Component,
): [number, PieceKind | undefined] {
  const [x, y] = pulled(foot, component.centre);
  let cover = -Infinity;
  let under: PieceKind | undefined;
  store.near(building, x, y, 0, (triangle) => {
    if (!sameBuilding(triangle) || !store.flat[triangle]) return false;
    const h = store.heightAt(triangle, x, y);
    if (h === undefined || h <= foot[2] + TOLERANCE || h >= component.high - TOLERANCE)
      return false;
    if (h > cover) [cover, under] = [h, components[store.owner[triangle]!]!.kind];
    return false;
  });
  return [Math.max(0, cover - foot[2]), under];
}

function gapBelow(
  store: TriangleStore,
  building: number,
  sameBuilding: (triangle: number) => boolean,
  p: Point3,
  terrainAt: (x: number, y: number) => number,
): number {
  let below = terrainAt(p[0], p[1]);
  store.near(building, p[0], p[1], 0, (triangle) => {
    if (!sameBuilding(triangle) || !store.flat[triangle]) return false;
    const h = store.heightAt(triangle, p[0], p[1]);
    if (h !== undefined && h <= p[2] + TOLERANCE) below = Math.max(below, h);
    return false;
  });
  return p[2] - below;
}

function weld(geometry: BufferGeometry): { triangles: number[][]; points: Point3[] }[] {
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
  const groups = new Map<number, { triangles: number[][]; members: Set<number> }>();
  for (const corners of triangles) {
    const root = find(corners[0]!);
    const group = groups.get(root) ?? { triangles: [], members: new Set<number>() };
    group.triangles.push(corners.flatMap((id) => points[id]!));
    for (const id of corners) group.members.add(id);
    groups.set(root, group);
  }
  return [...groups.values()].map(({ triangles, members }) => ({
    triangles,
    points: [...members].map((id) => points[id]!),
  }));
}

function columnFeet(points: readonly Point3[]): Point3[] {
  const feet = new Map<string, Point3>();
  for (const p of points) {
    const column = `${Math.round(p[0] * 100)},${Math.round(p[1] * 100)}`;
    const foot = feet.get(column);
    if (!foot || p[2] < foot[2]) feet.set(column, p);
  }
  return [...feet.values()];
}

function exterior(ring: readonly Vec2[], x: number, y: number): boolean {
  return (
    ring.length < 3 ||
    !pointInPolygon(x, y, ring as Vec2[]) ||
    distanceToRing(ring, x, y) <= EXTERIOR
  );
}

function lowest(points: readonly Point3[]): Point3 {
  return points.reduce((best, p) => (p[2] < best[2] ? p : best));
}

function pulled([x, y]: Point3, [cx, cy]: Vec2): Vec2 {
  const reach = Math.hypot(cx - x, cy - y);
  if (reach < PULL) return [x, y];
  return [x + ((cx - x) * PULL) / reach, y + ((cy - y) * PULL) / reach];
}

function normal(a: Point3, b: Point3, c: Point3): Point3 {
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

function boundsOf(ring: readonly (Vec2 | Point3)[]): [number, number, number, number] {
  const xs = ring.map(([x]) => x);
  const ys = ring.map(([, y]) => y);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

function distanceToRing(ring: readonly Vec2[], x: number, y: number): number {
  return Math.min(...ring.map((a, i) => distanceToSegment(x, y, a, ring[(i + 1) % ring.length]!)));
}

function closestOnTriangle(p: Point3, a: Point3, b: Point3, c: Point3): Point3 {
  const sub = (u: Point3, v: Point3): Point3 => [u[0] - v[0], u[1] - v[1], u[2] - v[2]];
  const dot = (u: Point3, v: Point3) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  const along = (from: Point3, d: Point3, t: number): Point3 => [
    from[0] + d[0] * t,
    from[1] + d[1] * t,
    from[2] + d[2] * t,
  ];
  const ab = sub(b, a);
  const ac = sub(c, a);
  const ap = sub(p, a);
  const d1 = dot(ab, ap);
  const d2 = dot(ac, ap);
  if (d1 <= 0 && d2 <= 0) return a;
  const bp = sub(p, b);
  const d3 = dot(ab, bp);
  const d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return b;
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return along(a, ab, d1 / (d1 - d3));
  const cp = sub(p, c);
  const d5 = dot(ab, cp);
  const d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return c;
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return along(a, ac, d2 / (d2 - d6));
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0)
    return along(b, sub(c, b), (d4 - d3) / (d4 - d3 + (d5 - d6)));
  const total = va + vb + vc;
  if (Math.abs(total) < 1e-12) return a;
  const v = vb / total;
  const w = vc / total;
  return [a[0] + ab[0] * v + ac[0] * w, a[1] + ab[1] * v + ac[1] * w, a[2] + ab[2] * v + ac[2] * w];
}

function clamp(t: number): number {
  return Math.max(0, Math.min(1, t));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}
