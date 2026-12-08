import { pointInPolygon, type Vec2 } from "@taxiworld/shared";
import type { PieceKind } from "../cityGeometry.ts";
import { clutterDefects } from "./checkClutter.ts";
import { coplanarDefects } from "./checkCoplanar.ts";
import { windowDefects } from "./checkWindows.ts";
import {
  FootprintGrid,
  BAY_COURSE_REACH,
  OVERHANG_LIMIT,
  PIERCE,
  STEP,
  TOLERANCE,
  TopIndex,
  TriangleStore,
  boundsOf,
  distanceToRing,
  lerp,
  weld,
  type Box,
  type CheckInput,
  type Component,
  type Defect,
  type Point3,
} from "./checkStore.ts";
import { surfaceDefects } from "./checkSurfaces.ts";
import { wallDefects } from "./checkWalls.ts";

export {
  INVARIANTS,
  type ProfileInvariant,
  type CheckInput,
  type Defect,
  type Invariant,
  type Piece,
  type Point3,
} from "./checkStore.ts";

const SNAP = 10;
const BAY_COURSE_WRAP = 0.2;
const PULL = 0.01;
const EXTERIOR = 0.05;
const BOXES: ReadonlySet<PieceKind> = new Set(["chimney", "roofBox"]);
const SEATED: ReadonlySet<PieceKind> = new Set(["chimney", "roofBox", "gableCoping"]);
const HANGING: ReadonlySet<PieceKind> = new Set([
  "parapet",
  "crown",
  "coping",
  "awning",
  "shopSign",
  "ledge",
  "pilaster",
  "bayWindow",
]);
const STREET_FURNITURE: ReadonlySet<PieceKind> = new Set(["awning"]);
const TOPS: ReadonlySet<PieceKind> = new Set(["body", "roof"]);

interface Solids {
  grid: FootprintGrid;
  triangles: (solid: number) => readonly number[];
  name: (solid: number) => string;
}

export interface Scene {
  store: TriangleStore;
  components: readonly Component[];
  grid: FootprintGrid;
  footprints: readonly (readonly Vec2[])[];
  tops: TopIndex;
}

export function checkPieces({ pieces, footprints, slices = [], terrainAt }: CheckInput): Defect[] {
  const store = new TriangleStore();
  const components: Component[] = [];
  for (const piece of pieces) {
    for (const { triangles, corners, faces, points } of weld(piece.geometry)) {
      const id = components.length;
      const component: Component = {
        building: piece.building,
        slice: piece.slice,
        kind: piece.kind,
        geometry: piece.geometry,
        points,
        triangles: triangles.map((triangle) =>
          store.add(id, piece.building, triangle, piece.slice),
        ),
        corners,
        faces,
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
  const sliceGrid = new FootprintGrid(slices);
  const buildingSolids: Solids = {
    grid,
    triangles: (other) => store.of(other),
    name: (other) => `building ${other}`,
  };
  const sliceSolids: Solids = {
    grid: sliceGrid,
    triangles: (other) => store.ofSlice(other),
    name: (other) => `slice ${other} of its own building`,
  };
  const siblings = new Map<number, number[]>();
  for (const { building, slice } of components)
    if (slice !== undefined && !siblings.get(building)?.includes(slice))
      siblings.set(building, [...(siblings.get(building) ?? []), slice]);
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
    const ring = footprints[component.building] ?? [];
    const supported = supportDefect(store, components, id, terrainAt, ring);
    if (supported) defects.push(supported);
    const pierced = [
      penetrationDefect(store, components, id, buildingSolids, neighbours.get(component.building)!),
      component.slice === undefined
        ? undefined
        : penetrationDefect(
            store,
            components,
            id,
            sliceSolids,
            siblings.get(component.building)!.filter((slice) => slice !== component.slice),
          ),
    ].reduce<Defect | undefined>(
      (worst, defect) => (defect && (!worst || defect.size > worst.size) ? defect : worst),
      undefined,
    );
    if (pierced) defects.push(pierced);
    const overhang = overhangDefect(component, ring, (p) =>
      wrapsBay(store, components, component, p),
    );
    if (overhang) defects.push(overhang);
  });
  const scene: Scene = {
    store,
    components,
    grid,
    footprints,
    tops: new TopIndex(store, components, TOPS),
  };
  defects.push(
    ...wallDefects(scene),
    ...surfaceDefects(scene),
    ...clutterDefects(scene),
    ...coplanarDefects(scene),
    ...windowDefects(scene),
  );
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
  { grid, triangles, name }: Solids,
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
      store.nearIn(triangles(other), p[0], p[1], 0, (triangle) => {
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
          detail: `inside ${name(other)}, ${depth.toFixed(2)} m below its top`,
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

function wrapsBay(
  store: TriangleStore,
  components: readonly Component[],
  { building, kind }: Component,
  p: Point3,
): boolean {
  return (
    kind === "ledge" &&
    store.near(
      building,
      p[0],
      p[1],
      BAY_COURSE_WRAP,
      (triangle) =>
        components[store.owner[triangle]!]!.kind === "bayWindow" &&
        store.within(triangle, p, BAY_COURSE_WRAP),
    )
  );
}

function overhangDefect(
  component: Component,
  ring: readonly Vec2[],
  wrapsBay: (p: Point3) => boolean,
): Defect | undefined {
  if (ring.length < 3 || STREET_FURNITURE.has(component.kind)) return undefined;
  let worst: Defect | undefined;
  for (const p of component.points) {
    if (pointInPolygon(p[0], p[1], ring as Vec2[])) continue;
    const reach = distanceToRing(ring, p[0], p[1]);
    const limit = reach > OVERHANG_LIMIT && wrapsBay(p) ? BAY_COURSE_REACH : OVERHANG_LIMIT;
    if (reach > limit && (!worst || reach > worst.size))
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
    const kind = components[store.owner[triangle]!]!.kind;
    if (BOXES.has(component.kind) && BOXES.has(kind)) return false;
    if (h > cover) [cover, under] = [h, kind];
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
