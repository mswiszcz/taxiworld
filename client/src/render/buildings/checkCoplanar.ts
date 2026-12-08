import type { PieceKind } from "../cityGeometry.ts";
import type { Scene } from "./check.ts";
import type { Component, Defect, Point3 } from "./checkStore.ts";

const ROOF_KINDS: ReadonlySet<PieceKind> = new Set([
  "body",
  "parapet",
  "crown",
  "edge",
  "roof",
  "gableCoping",
]);
const PLANE = 0.01;
const FACING = 0.999;
const MIN_OVERLAP = 0.005;
const CELL = 4;

interface Face {
  triangle: number;
  owner: number;
  normal: Point3;
  offset: number;
  axes: [number, number];
}

export function coplanarDefects({ store, components }: Scene): Defect[] {
  const faces: Face[] = [];
  const cells = new Map<string, number[]>();
  components.forEach((component, owner) => {
    if (!ROOF_KINDS.has(component.kind)) return;
    for (const triangle of component.triangles) {
      const [a, b, c] = store.triangle(triangle);
      const normal = unit(cross(minus(b, a), minus(c, a)));
      if (!normal) continue;
      const index = faces.length;
      faces.push({ triangle, owner, normal, offset: dot(normal, a), axes: dropAxis(normal) });
      const [x0, y0, x1, y1] = [
        Math.min(a[0], b[0], c[0]),
        Math.min(a[1], b[1], c[1]),
        Math.max(a[0], b[0], c[0]),
        Math.max(a[1], b[1], c[1]),
      ];
      for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++)
        for (let j = Math.floor(y0 / CELL); j <= Math.floor(y1 / CELL); j++) {
          const key = `${i}:${j}`;
          const list = cells.get(key);
          if (list) list.push(index);
          else cells.set(key, [index]);
        }
    }
  });
  const worst = new Map<string, Defect>();
  const seen = new Set<string>();
  for (const list of cells.values())
    for (let p = 0; p < list.length; p++)
      for (let q = p + 1; q < list.length; q++) {
        const [first, second] = [faces[list[p]!]!, faces[list[q]!]!];
        const [one, two] = [components[first.owner]!, components[second.owner]!];
        if (!neighbours(one, two)) continue;
        if (dot(first.normal, second.normal) < FACING) continue;
        const corners = store.triangle(second.triangle);
        if (corners.some((p) => Math.abs(dot(first.normal, p) - first.offset) > PLANE)) continue;
        const pair = `${Math.min(first.triangle, second.triangle)}:${Math.max(first.triangle, second.triangle)}`;
        if (seen.has(pair)) continue;
        seen.add(pair);
        const overlap = overlapArea(store.triangle(first.triangle), corners, first.axes);
        if (overlap < MIN_OVERLAP) continue;
        const [lower, upper] = one.high <= two.high ? [one, two] : [two, one];
        const key = `${Math.min(first.owner, second.owner)}:${Math.max(first.owner, second.owner)}`;
        const known = worst.get(key);
        const size = (known?.size ?? 0) + overlap;
        const at = centroid(store.triangle(first.triangle));
        worst.set(key, {
          invariant: "I15",
          building: lower.building,
          kind: lower.kind,
          at: known?.at ?? at,
          detail: `shares a plane with a ${upper.kind} over ${size.toFixed(2)} m²`,
          size,
        });
      }
  return [...worst.values()];
}

function neighbours(one: Component, two: Component): boolean {
  if (one.building !== two.building) return true;
  return one.slice !== undefined && two.slice !== undefined && one.slice !== two.slice;
}

function overlapArea(
  first: readonly Point3[],
  second: readonly Point3[],
  [u, v]: [number, number],
): number {
  const flat = (points: readonly Point3[]) => {
    const ring = points.map((p): [number, number] => [p[u]!, p[v]!]);
    return area(ring) < 0 ? ring.reverse() : ring;
  };
  let clipped = flat(first);
  const edges = flat(second);
  for (let k = 0; k < edges.length && clipped.length > 0; k++) {
    const [a, b] = [edges[k]!, edges[(k + 1) % edges.length]!];
    const side = (p: [number, number]) =>
      (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
    const next: [number, number][] = [];
    clipped.forEach((p, i) => {
      const r = clipped[(i + 1) % clipped.length]!;
      const [sp, sr] = [side(p), side(r)];
      if (sp >= 0) next.push(p);
      if (sp >= 0 !== sr >= 0) {
        const t = sp / (sp - sr);
        next.push([p[0] + (r[0] - p[0]) * t, p[1] + (r[1] - p[1]) * t]);
      }
    });
    clipped = next;
  }
  return Math.abs(area(clipped));
}

function area(ring: readonly [number, number][]): number {
  return ring.reduce((sum, [x, y], i) => {
    const [nx, ny] = ring[(i + 1) % ring.length]!;
    return sum + (x * ny - nx * y) / 2;
  }, 0);
}

function dropAxis([x, y, h]: Point3): [number, number] {
  const [ax, ay, ah] = [Math.abs(x), Math.abs(y), Math.abs(h)];
  if (ah >= ax && ah >= ay) return [0, 1];
  return ax >= ay ? [1, 2] : [0, 2];
}

function centroid([a, b, c]: readonly Point3[]): Point3 {
  return [(a![0] + b![0] + c![0]) / 3, (a![1] + b![1] + c![1]) / 3, (a![2] + b![2] + c![2]) / 3];
}

function minus(a: Point3, b: Point3): Point3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function cross(a: Point3, b: Point3): Point3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function dot(a: Point3, b: Point3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function unit(a: Point3): Point3 | undefined {
  const length = Math.hypot(...a);
  return length < 1e-9 ? undefined : [a[0] / length, a[1] / length, a[2] / length];
}
