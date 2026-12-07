import type { BufferGeometry } from "three";
import { pointInPolygon, type Vec2 } from "@taxiworld/shared";
import type { PieceKind } from "../cityGeometry.ts";
import {
  BAY_METRES,
  FLOOR_METRES,
  GROUND_FLOOR_METRES,
  MAX_BAY_METRES,
  MIN_BAY_METRES,
  WINDOW_OPENINGS,
  minFacet,
  storeyMetres,
} from "../facadeAtlas.ts";
import { readGroundBand } from "../facades.ts";
import { MAX_FOLD_TURN, bend } from "./frontage.ts";
import type { Scene } from "./check.ts";
import { STEP, TOLERANCE, lerp, vertexOf, type Defect, type Point3 } from "./checkStore.ts";

const NEIGHBOUR_PROBE = 0.3;
const SIDES = [-0.25, 0.25];
const CROWN_REACH = 0.45;
const CROWN_RISE = 0.3;
const STOREY_LINE = 0.1;
const SLIVER = 0.3;
const UPRIGHT = 0.1;
const SQUEEZE = MIN_BAY_METRES / BAY_METRES - 1e-3;
const STRETCH = MAX_BAY_METRES / BAY_METRES + 1e-3;
const BLANK_RUN = 8;
const LINK = 0.05;
const CROWNS: ReadonlySet<PieceKind> = new Set(["parapet", "crown", "edge"]);
const CLOSERS: ReadonlySet<PieceKind> = new Set([...CROWNS, "roof", "gableCoping"]);

interface WallFace {
  building: number;
  a: Vec2;
  b: Vec2;
  out: Vec2;
  low: number;
  high: number;
  vLow: number;
  row: number;
  ground: number;
  offBay: number;
  offBayAt: Point3 | undefined;
  uLow: number;
  uHigh: number;
}

export function wallDefects(scene: Scene): Defect[] {
  const { components } = scene;
  const closers = new Map<number, number[]>();
  components.forEach((component) => {
    if (!CLOSERS.has(component.kind)) return;
    const list = closers.get(component.building) ?? [];
    list.push(...component.triangles);
    closers.set(component.building, list);
  });
  const defects: Defect[] = [];
  const crowned = new Map<number, Defect>();
  const plain: WallFace[] = [];
  const shortest = new Map<number, number>();
  components.forEach((component, id) => {
    if (component.kind !== "body") return;
    const worst = new Map<string, Defect>();
    for (const face of wallFaces(component.geometry, component.faces, component.building)) {
      if (face.row >= 0) {
        const facet = minFacet(face.row) ?? MIN_BAY_METRES;
        shortest.set(face.building, Math.min(shortest.get(face.building) ?? Infinity, facet));
      } else if (exposed(scene, id, face)) plain.push(face);
      for (const defect of faceDefects(
        scene,
        id,
        closers.get(face.building) ?? [],
        face,
        crowned,
      )) {
        const seen = worst.get(defect.invariant);
        if (!seen || defect.size > seen.size) worst.set(defect.invariant, defect);
      }
    }
    defects.push(...worst.values());
  });
  return [...defects, ...crowned.values(), ...blankRuns(plain, shortest)];
}

function exposed({ tops, footprints }: Scene, body: number, face: WallFace): boolean {
  const { building, a, b, out, low, high } = face;
  if (high - low < FLOOR_METRES || Math.hypot(b[0] - a[0], b[1] - a[1]) < SLIVER) return false;
  const [x, y] = [
    (a[0] + b[0]) / 2 + out[0] * NEIGHBOUR_PROBE,
    (a[1] + b[1]) / 2 + out[1] * NEIGHBOUR_PROBE,
  ];
  const own = footprints[building];
  if (own && pointInPolygon(x, y, own as Vec2[])) return false;
  return tops.topAt(x, y, (owner) => owner === body) < (low + high) / 2;
}

function blankRuns(plain: readonly WallFace[], shortest: ReadonlyMap<number, number>): Defect[] {
  const root = plain.map((_, k) => k);
  const find = (k: number): number => (root[k] === k ? k : (root[k] = find(root[k]!)));
  const ends = new Map<string, number>();
  plain.forEach((face, k) => {
    for (const end of [face.a, face.b]) {
      const at = `${face.building}:${key(end)}`;
      const other = ends.get(at);
      if (other === undefined) ends.set(at, k);
      else root[find(k)] = find(other);
    }
  });
  const runs = new Map<number, WallFace[]>();
  plain.forEach((face, k) => runs.set(find(k), [...(runs.get(find(k)) ?? []), face]));
  return [...runs.values()].flatMap((run): Defect[] => {
    const lengths = run.map(({ a, b }) => Math.hypot(b[0] - a[0], b[1] - a[1]));
    const total = lengths.reduce((sum, length) => sum + length, 0);
    const face = run[lengths.indexOf(Math.max(...lengths))]!;
    if (total <= BLANK_RUN || longestArc(run) < (shortest.get(face.building) ?? minFacet(0)!))
      return [];
    const at: Point3 = [(face.a[0] + face.b[0]) / 2, (face.a[1] + face.b[1]) / 2, face.low];
    return [wallDefect("I14", face, at, `blank run of ${total.toFixed(1)} m`, total)];
  });
}

function longestArc(run: readonly WallFace[]): number {
  const segments = [
    ...new Map(run.map((face) => [[key(face.a), key(face.b)].sort().join("|"), face])).values(),
  ];
  const root = segments.map((_, k) => k);
  const find = (k: number): number => (root[k] === k ? k : (root[k] = find(root[k]!)));
  const ends = new Map<string, number[]>();
  segments.forEach(({ a, b }, k) => {
    for (const end of [a, b]) ends.set(key(end), [...(ends.get(key(end)) ?? []), k]);
  });
  for (const [joint, joined] of ends)
    for (const k of joined)
      for (const m of joined)
        if (k < m && turn(segments[k]!, segments[m]!, joint) < MAX_FOLD_TURN)
          root[find(k)] = find(m);
  const arcs = new Map<number, number>();
  segments.forEach(({ a, b }, k) =>
    arcs.set(find(k), (arcs.get(find(k)) ?? 0) + Math.hypot(b[0] - a[0], b[1] - a[1])),
  );
  return Math.max(...arcs.values());
}

function key([x, y]: Vec2): string {
  return `${Math.round(x / LINK)},${Math.round(y / LINK)}`;
}

function turn(first: WallFace, second: WallFace, joint: string): number {
  const far = (face: WallFace) => (key(face.a) === joint ? face.b : face.a);
  const at = key(first.a) === joint ? first.a : first.b;
  return bend([far(first), at, far(second)], 1);
}

function faceDefects(
  { store, components, tops }: Scene,
  body: number,
  closers: readonly number[],
  face: WallFace,
  crowned: Map<number, Defect>,
): Defect[] {
  const { building, a, b, out, high: top } = face;
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (length < SLIVER) return [];
  const probe = (t: number): Vec2 => [
    lerp(a[0], b[0], t) + out[0] * NEIGHBOUR_PROBE,
    lerp(a[1], b[1], t) + out[1] * NEIGHBOUR_PROBE,
  ];
  const neighbourTop = (t: number) => {
    const [x, y] = probe(Math.max(0, Math.min(1, t)));
    return tops.topAt(x, y, (owner) => owner === body);
  };
  let open: Defect | undefined;
  let cut: Defect | undefined;
  const width = length / (face.uHigh - face.uLow);
  const squeezed =
    face.row >= 0 && width < SQUEEZE
      ? wallDefect(
          "I12",
          face,
          [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, face.low],
          `windows squeezed to ${width.toFixed(2)} of their width`,
          1 - width,
        )
      : undefined;
  const stretched =
    face.row >= 0 && width > STRETCH
      ? wallDefect(
          "I13",
          face,
          [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, face.low],
          `windows stretched to ${width.toFixed(2)} of their width`,
          width - 1,
        )
      : undefined;
  if (face.offBayAt)
    cut = wallDefect(
      "I2",
      face,
      face.offBayAt,
      `stretch ends ${face.offBay.toFixed(2)} m off a bay edge`,
      face.offBay,
    );
  const reach = CROWN_REACH;
  const [x0, y0, x1, y1] = [
    Math.min(a[0], b[0]) - reach,
    Math.min(a[1], b[1]) - reach,
    Math.max(a[0], b[0]) + reach,
    Math.max(a[1], b[1]) + reach,
  ];
  const local = closers.filter(
    (triangle) =>
      store.overlaps(triangle, [x0, y0, x1, y1]) &&
      store.low(triangle) <= top + reach &&
      store.high(triangle) >= top - reach,
  );
  const steps = Math.max(1, Math.round(length / STEP));
  for (let s = 0; s < steps; s++) {
    const t = (s + 0.5) / steps;
    const [x, y]: Vec2 = [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
    const p: Point3 = [x, y, top];
    let closed = false;
    const rising: number[] = [];
    const crowns: number[] = [];
    const closing = new Set<number>();
    store.nearIn(local, x, y, CROWN_REACH, (triangle) => {
      const [low, high] = [store.low(triangle), store.high(triangle)];
      const owner = store.owner[triangle]!;
      const crown = CROWNS.has(components[owner]!.kind);
      const rises = crown && high >= top + TOLERANCE;
      const closes = low <= top + TOLERANCE && high >= top + CROWN_RISE;
      if (!(crown || closes) || !store.within(triangle, p, CROWN_REACH)) return false;
      if (crown) crowns.push(triangle);
      if (rises) rising.push(triangle);
      if (!closes) return false;
      closed = true;
      if (crown) closing.add(owner);
      return false;
    });
    const crownLow = Math.min(
      ...crowns
        .filter((triangle) => closing.has(store.owner[triangle]!))
        .map((triangle) => store.low(triangle)),
    );
    const beside = neighbourTop(t);
    const hidden = Math.max(beside, ...SIDES.map((shift) => neighbourTop(t + shift / length)));
    if (hidden < top - TOLERANCE && !closed) {
      const gap = top - Math.max(hidden, face.low);
      if (!open || gap > open.size)
        open = wallDefect(
          "I1",
          face,
          p,
          `open top, ${gap.toFixed(2)} m of wall without a crown`,
          gap,
        );
    }
    if (beside >= top - TOLERANCE && Math.min(t, 1 - t) * length >= CROWN_REACH)
      for (const triangle of rising) {
        const owner = store.owner[triangle]!;
        if (crowned.has(owner)) continue;
        crowned.set(owner, {
          invariant: "I10",
          building,
          kind: components[owner]!.kind,
          at: p,
          detail: `crown on a hidden wall, neighbour top ${(beside - top).toFixed(2)} m off this top`,
          size: store.high(triangle) - top,
        });
      }
    if (face.row < 0) continue;
    const from = Math.max(face.low, beside);
    const to = Math.min(top, crownLow);
    if (to - from < STOREY_LINE) continue;
    const v = (h: number) => face.vLow + h - face.low;
    const misses: [number, number][] = [[storeyMiss(face, v(to)), to]];
    if (from > face.low) misses.push([storeyMiss(face, v(from)), from]);
    for (const [miss, h] of misses)
      if (miss >= STOREY_LINE && (!cut || miss > cut.size))
        cut = wallDefect(
          "I2",
          face,
          [x, y, h],
          `window row cut ${miss.toFixed(2)} m off a storey line`,
          miss,
        );
  }
  return [open, cut, squeezed, stretched].filter((defect) => defect !== undefined);
}

function wallDefect(
  invariant: "I1" | "I2" | "I12" | "I13" | "I14",
  face: WallFace,
  at: Point3,
  detail: string,
  size: number,
): Defect {
  return { invariant, building: face.building, kind: "body", at, detail, size };
}

function throughOpening(row: number, u: number): boolean {
  const opening = WINDOW_OPENINGS[row];
  if (opening === undefined) return true;
  const local = ((u % BAY_METRES) + BAY_METRES) % BAY_METRES;
  return Math.abs(local - BAY_METRES / 2) < opening / 2 - STOREY_LINE;
}

function storeyMiss({ row, ground }: WallFace, v: number): number {
  const band = readGroundBand(ground);
  const blank = band.kind === "blank" ? band.below : undefined;
  const lift = blank ?? (band.kind === "ground" ? GROUND_FLOOR_METRES : 0);
  if (v < lift - STOREY_LINE) return blank !== undefined ? 0 : Math.min(Math.abs(v), lift - v);
  const storey = storeyMetres(row);
  const rest = (((v - lift) % storey) + storey) % storey;
  return Math.min(rest, storey - rest);
}

function wallFaces(
  geometry: BufferGeometry,
  triangles: readonly number[],
  building: number,
): WallFace[] {
  const position = geometry.getAttribute("position");
  const normal = geometry.getAttribute("normal");
  const uv = geometry.getAttribute("uv");
  const facade = geometry.getAttribute("facade");
  const faces = new Map<string, WallFace>();
  const owners = new Map<string, { key: string; u: number }[]>();
  const offs: { key: string; at: string; u: number; off: number; point: Point3 }[] = [];
  for (const triangle of triangles) {
    const ids = [0, 1, 2].map((k) => vertexOf(geometry, triangle, k));
    const [nx, nh, nz] = [normal.getX(ids[0]!), normal.getY(ids[0]!), normal.getZ(ids[0]!)];
    if (!(Math.abs(nh) <= UPRIGHT && Math.hypot(nx, nz) > 0.5)) continue;
    const out: Vec2 = [nx / Math.hypot(nx, nz), -nz / Math.hypot(nx, nz)];
    const corners = ids.map((k) => ({
      plan: [position.getX(k), -position.getZ(k)] as Vec2,
      h: position.getY(k),
      u: uv?.getX(k) ?? 0,
      v: uv?.getY(k) ?? 0,
    }));
    const ends = corners.map(({ plan }) => -plan[0] * out[1] + plan[1] * out[0]);
    const a = corners[ends.indexOf(Math.min(...ends))]!.plan;
    const b = corners[ends.indexOf(Math.max(...ends))]!.plan;
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-3) continue;
    const key = [...a, ...b].map((value) => value.toFixed(2)).join();
    const bottom = corners.reduce((m, c) => (c.h < m.h ? c : m));
    const row = Math.floor((facade?.getX(ids[0]!) ?? -1) + 0.01);
    const face = faces.get(key) ?? {
      building,
      a,
      b,
      out,
      low: bottom.h,
      vLow: bottom.v,
      high: -Infinity,
      row,
      ground: facade?.getY(ids[0]!) ?? -1,
      offBay: 0,
      offBayAt: undefined,
      uLow: Infinity,
      uHigh: -Infinity,
    };
    if (bottom.h < face.low) Object.assign(face, { low: bottom.h, vLow: bottom.v });
    face.high = Math.max(face.high, ...corners.map(({ h }) => h));
    face.uLow = Math.min(face.uLow, ...corners.map(({ u }) => u));
    face.uHigh = Math.max(face.uHigh, ...corners.map(({ u }) => u));
    if (row >= 0)
      for (const { plan, h, u } of corners) {
        const at = `${plan[0].toFixed(2)},${plan[1].toFixed(2)}`;
        owners.set(at, [...(owners.get(at) ?? []), { key, u }]);
        const off = Math.abs(u - Math.round(u / BAY_METRES) * BAY_METRES);
        if (off >= STOREY_LINE && throughOpening(row, u))
          offs.push({ key, at, u, off, point: [...plan, h] });
      }
    faces.set(key, face);
  }
  for (const { key, at, u, off, point } of offs) {
    const face = faces.get(key)!;
    const continued = owners
      .get(at)!
      .some((other) => other.key !== key && Math.abs(other.u - u) < STOREY_LINE / 10);
    if (off > face.offBay && !continued) Object.assign(face, { offBay: off, offBayAt: point });
  }
  return [...faces.values()];
}
