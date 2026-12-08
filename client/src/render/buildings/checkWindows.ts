import type { Vec2 } from "@taxiworld/shared";
import type { PieceKind } from "../cityGeometry.ts";
import { BAY_METRES, BAY_WINDOWS, GROUND_FLOOR_METRES, storeyMetres } from "../facadeAtlas.ts";
import { readGroundBand } from "../facades.ts";
import type { Scene } from "./check.ts";
import { vertexOf, type Defect, type Point3 } from "./checkStore.ts";

const UPRIGHT = 0.1;
const OUT = 0.03;
const REACH = 0.97;
const EDGE = 0.08;
const CELL = 4;
const OCCLUDERS: ReadonlySet<PieceKind> = new Set([
  "body",
  "plinth",
  "pilaster",
  "roof",
  "bayWindow",
]);

interface Window {
  owner: number;
  samples: Point3[];
  out: Vec2;
}

export function windowDefects(scene: Scene): Defect[] {
  const { store, components, tops } = scene;
  const blockers = new Map<number, number[]>();
  components.forEach((component) => {
    if (!OCCLUDERS.has(component.kind)) return;
    for (const triangle of component.triangles) {
      if (store.flat[triangle]) continue;
      const o = triangle * 6;
      const box = store.boxes;
      for (let i = Math.floor(box[o]! / CELL); i <= Math.floor(box[o + 3]! / CELL); i++)
        for (let j = Math.floor(box[o + 1]! / CELL); j <= Math.floor(box[o + 4]! / CELL); j++) {
          const key = i * 65536 + j;
          const list = blockers.get(key);
          if (list) list.push(triangle);
          else blockers.set(key, [triangle]);
        }
    }
  });
  const hit = (owner: number, [x, y, h]: Point3, [ox, oy]: Vec2): string | undefined => {
    const [sx, sy] = [x + ox * OUT, y + oy * OUT];
    if (tops.topAt(sx, sy, (other) => other === owner) > h) return "volume";
    const [ex, ey] = [sx + ox * REACH, sy + oy * REACH];
    const keys = new Set(
      [sx, ex].flatMap((cx) =>
        [sy, ey].map((cy) => Math.floor(cx / CELL) * 65536 + Math.floor(cy / CELL)),
      ),
    );
    const list = [...keys].flatMap((key) => blockers.get(key) ?? []);
    const found = list.find(
      (triangle) =>
        store.owner[triangle] !== owner &&
        h >= store.low(triangle) &&
        h <= store.high(triangle) &&
        crosses(store.triangle(triangle), [sx, sy, h], [ox * REACH, oy * REACH]),
    );
    return found === undefined ? undefined : components[store.owner[found]!]!.kind;
  };
  const worst = new Map<number, Defect>();
  components.forEach((component, owner) => {
    if (component.kind !== "body" || component.slice === undefined) return;
    for (const window of windowsOf(component.geometry, component.faces, owner)) {
      const kinds = window.samples.map((p) => hit(owner, p, window.out));
      const blocked = window.samples.filter((_, k) => kinds[k] !== undefined);
      if (blocked.length === 0 || blocked.length === window.samples.length) continue;
      const size = blocked.length / window.samples.length;
      const seen = worst.get(owner);
      if (!seen || size > seen.size)
        worst.set(owner, {
          invariant: "I16",
          building: component.building,
          kind: "body",
          at: blocked[0]!,
          detail: `window ${Math.round(size * 100)} % behind a ${kinds.find((kind) => kind !== undefined)}`,
          size,
        });
    }
  });
  return [...worst.values()];
}

function windowsOf(
  geometry: Scene["components"][number]["geometry"],
  triangles: readonly number[],
  owner: number,
): Window[] {
  const position = geometry.getAttribute("position");
  const normal = geometry.getAttribute("normal");
  const uv = geometry.getAttribute("uv");
  const facade = geometry.getAttribute("facade");
  if (!facade || !uv) return [];
  const windows: Window[] = [];
  const seen = new Set<string>();
  for (const triangle of triangles) {
    const ids = [0, 1, 2].map((k) => vertexOf(geometry, triangle, k));
    const row = Math.floor(facade.getX(ids[0]!) + 0.01);
    const bay = BAY_WINDOWS[row];
    if (!bay) continue;
    const [nx, nh, nz] = [normal.getX(ids[0]!), normal.getY(ids[0]!), normal.getZ(ids[0]!)];
    if (!(Math.abs(nh) <= UPRIGHT && Math.hypot(nx, nz) > 0.5)) continue;
    const out: Vec2 = [nx / Math.hypot(nx, nz), -nz / Math.hypot(nx, nz)];
    const corners = ids.map((k) => ({
      x: position.getX(k),
      y: -position.getZ(k),
      h: position.getY(k),
      u: uv.getX(k),
      v: uv.getY(k),
    }));
    const band = readGroundBand(facade.getY(ids[0]!));
    const lift =
      band.kind === "blank" ? band.below : band.kind === "ground" ? GROUND_FLOOR_METRES : 0;
    const storey = storeyMetres(row);
    const [uLow, uHigh] = [
      Math.min(...corners.map((c) => c.u)),
      Math.max(...corners.map((c) => c.u)),
    ];
    const [vLow, vHigh] = [
      Math.min(...corners.map((c) => c.v)),
      Math.max(...corners.map((c) => c.v)),
    ];
    for (let k = Math.ceil((vLow - lift) / storey - 0.5); lift + (k + 0.5) * storey <= vHigh; k++) {
      const v = lift + (k + 0.5) * storey;
      if (k < 0 || v < vLow) continue;
      for (let b = Math.floor(uLow / BAY_METRES); b * BAY_METRES < uHigh; b++)
        for (const [c, half] of bay) {
          const [u0, u1] = [b * BAY_METRES + c - half, b * BAY_METRES + c + half];
          const samples = [u0 + EDGE, (u0 + u1) / 2, u1 - EDGE].flatMap((u) => {
            const p = locate(corners, u, v);
            return p ? [p] : [];
          });
          if (samples.length === 0) continue;
          const key = `${owner}:${samples.map((p) => p.map((value) => value.toFixed(1)).join()).join()}`;
          if (seen.has(key)) continue;
          seen.add(key);
          windows.push({ owner, samples, out });
        }
    }
  }
  return windows;
}

function locate(
  corners: readonly { x: number; y: number; h: number; u: number; v: number }[],
  u: number,
  v: number,
): Point3 | undefined {
  const [a, b, c] = corners as [(typeof corners)[0], (typeof corners)[0], (typeof corners)[0]];
  const area = (b.u - a.u) * (c.v - a.v) - (b.v - a.v) * (c.u - a.u);
  if (Math.abs(area) < 1e-9) return undefined;
  const wb = ((u - a.u) * (c.v - a.v) - (v - a.v) * (c.u - a.u)) / area;
  const wc = ((b.u - a.u) * (v - a.v) - (b.v - a.v) * (u - a.u)) / area;
  const wa = 1 - wb - wc;
  if (wa < -1e-6 || wb < -1e-6 || wc < -1e-6) return undefined;
  return [
    wa * a.x + wb * b.x + wc * c.x,
    wa * a.y + wb * b.y + wc * c.y,
    wa * a.h + wb * b.h + wc * c.h,
  ];
}

function crosses(
  [a, b, c]: readonly [Point3, Point3, Point3],
  [x, y, h]: Point3,
  [dx, dy]: Vec2,
): boolean {
  const e1: Point3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const e2: Point3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const p: Point3 = [dy * e2[2], -dx * e2[2], dx * e2[1] - dy * e2[0]];
  const det = e1[0] * p[0] + e1[1] * p[1] + e1[2] * p[2];
  if (Math.abs(det) < 1e-12) return false;
  const s: Point3 = [x - a[0], y - a[1], h - a[2]];
  const u = (s[0] * p[0] + s[1] * p[1] + s[2] * p[2]) / det;
  if (u < 0 || u > 1) return false;
  const q: Point3 = [
    s[1] * e1[2] - s[2] * e1[1],
    s[2] * e1[0] - s[0] * e1[2],
    s[0] * e1[1] - s[1] * e1[0],
  ];
  const v = (dx * q[0] + dy * q[1]) / det;
  if (v < 0 || u + v > 1) return false;
  const t = (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) / det;
  return t >= 0 && t <= 1;
}
