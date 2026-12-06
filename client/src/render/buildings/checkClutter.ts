import type { Vec2 } from "@taxiworld/shared";
import type { PieceKind } from "../cityGeometry.ts";
import type { Scene } from "./check.ts";
import {
  NONE,
  PIERCE,
  TOLERANCE,
  boundsOf,
  outside,
  type Box,
  type Component,
  type Defect,
  type Point3,
} from "./checkStore.ts";

const CLUTTER: ReadonlySet<PieceKind> = new Set([
  "chimney",
  "roofBox",
  "roofUnit",
  "pot",
  "aerial",
]);
const RIMS: ReadonlySet<PieceKind> = new Set(["parapet", "crown", "coping", "edge", "gableCoping"]);
const RIM_STEP = 0.25;
const PAIR_CELL = 8;

interface Item {
  id: number;
  component: Component;
  hull: Vec2[];
  box: Box;
}

export function clutterDefects(scene: Scene): Defect[] {
  const items: Item[] = [];
  scene.components.forEach((component, id) => {
    if (!CLUTTER.has(component.kind)) return;
    const hull = convexHull(component.points.map(([x, y]): Vec2 => [x, y]));
    if (hull.length >= 3) items.push({ id, component, hull, box: boundsOf(hull) });
  });
  const rims = new Map<number, number[]>();
  scene.components.forEach((component) => {
    if (!RIMS.has(component.kind)) return;
    const list = rims.get(component.building) ?? [];
    list.push(...component.triangles.filter((triangle) => scene.store.flat[triangle]));
    rims.set(component.building, list);
  });
  const worst = new Map<number, Defect>();
  const note = (item: Item, at: Point3, detail: string, size: number) => {
    const seen = worst.get(item.id);
    if (!seen || size > seen.size)
      worst.set(item.id, {
        invariant: "I11",
        building: item.component.building,
        kind: item.component.kind,
        at,
        detail,
        size,
      });
  };
  const cells = new Map<number, Item[]>();
  for (const item of items) {
    const [x0, y0, x1, y1] = item.box;
    const others = new Set<Item>();
    for (let c = Math.floor(x0 / PAIR_CELL); c <= Math.floor(x1 / PAIR_CELL); c++)
      for (let r = Math.floor(y0 / PAIR_CELL); r <= Math.floor(y1 / PAIR_CELL); r++) {
        const key = c * 65536 + r;
        for (const other of cells.get(key) ?? []) others.add(other);
        cells.set(key, [...(cells.get(key) ?? []), item]);
      }
    for (const other of others) {
      const rise =
        Math.min(item.component.high, other.component.high) -
        Math.max(item.component.low, other.component.low);
      if (rise <= TOLERANCE) continue;
      const depth = penetration(item.hull, other.hull);
      if (depth > PIERCE)
        note(
          item,
          [...centreOf(item.hull), item.component.low],
          `overlaps a ${other.component.kind} by ${depth.toFixed(2)} m`,
          depth,
        );
    }
    const ring = scene.footprints[item.component.building] ?? [];
    for (const [x, y] of item.hull) {
      const past = outside(ring, x, y);
      if (past > PIERCE)
        note(item, [x, y, item.component.low], `${past.toFixed(2)} m past the roof edge`, past);
    }
    rimDefect(scene, rims.get(item.component.building) ?? NONE, item, note);
  }
  return [...worst.values()];
}

function rimDefect(
  { store, components }: Scene,
  rims: readonly number[],
  item: Item,
  note: (item: Item, at: Point3, detail: string, size: number) => void,
): void {
  const { low, high } = item.component;
  const centre = centreOf(item.hull);
  const samples: Vec2[] = [centre];
  item.hull.forEach((a, k) => {
    const b = item.hull[(k + 1) % item.hull.length]!;
    const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / RIM_STEP));
    for (let s = 0; s < steps; s++) {
      const [x, y] = [a[0] + ((b[0] - a[0]) * s) / steps, a[1] + ((b[1] - a[1]) * s) / steps];
      const reach = Math.hypot(centre[0] - x, centre[1] - y);
      const pull = reach > PIERCE ? PIERCE / reach : 0;
      samples.push([x + (centre[0] - x) * pull, y + (centre[1] - y) * pull]);
    }
  });
  for (const [x, y] of samples)
    store.nearIn(rims, x, y, 0, (triangle) => {
      const top = store.heightAt(triangle, x, y);
      if (top === undefined || top <= low + TOLERANCE) return false;
      const rim = components[store.owner[triangle]!]!;
      if (rim.low >= high - TOLERANCE) return false;
      note(item, [x, y, top], `runs into its ${rim.kind}`, Math.min(top, high) - low);
      return true;
    });
}

function convexHull(points: Vec2[]): Vec2[] {
  const sorted = [...points].sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const cross = (o: Vec2, a: Vec2, b: Vec2) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: Vec2[]) => {
    const chain: Vec2[] = [];
    for (const p of list) {
      while (chain.length >= 2 && cross(chain.at(-2)!, chain.at(-1)!, p) <= 1e-9) chain.pop();
      chain.push(p);
    }
    chain.pop();
    return chain;
  };
  return [...half(sorted), ...half([...sorted].reverse())];
}

function penetration(p: readonly Vec2[], q: readonly Vec2[]): number {
  let depth = Infinity;
  for (const hull of [p, q])
    hull.forEach((a, k) => {
      const b = hull[(k + 1) % hull.length]!;
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (length < 1e-9) return;
      const axis: Vec2 = [(a[1] - b[1]) / length, (b[0] - a[0]) / length];
      const project = (list: readonly Vec2[]) => list.map(([x, y]) => x * axis[0] + y * axis[1]);
      const [ps, qs] = [project(p), project(q)];
      depth = Math.min(
        depth,
        Math.min(Math.max(...ps), Math.max(...qs)) - Math.max(Math.min(...ps), Math.min(...qs)),
      );
    });
  return depth;
}

function centreOf(hull: readonly Vec2[]): Vec2 {
  return [
    hull.reduce((sum, [x]) => sum + x, 0) / hull.length,
    hull.reduce((sum, [, y]) => sum + y, 0) / hull.length,
  ];
}
