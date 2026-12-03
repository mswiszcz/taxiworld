import type { PieceKind } from "../cityGeometry.ts";
import { storeyMetres } from "../facadeAtlas.ts";
import { WALL_SURFACE, readGroundBand } from "../facades.ts";
import type { Scene } from "./check.ts";
import {
  OVERHANG_LIMIT,
  PIERCE,
  STEP,
  boundsOf,
  lerp,
  normal,
  vertexOf,
  type Component,
  type Defect,
  type Point3,
} from "./checkStore.ts";

const SLIVER_RATIO = 1e-4;
const SLIVER_LENGTH = 1;
const FLAT_UV = 0.01;
const ORIGIN_SLACK = 0.02;
const MIN_AREA = 1e-3;
const UPRIGHT = 0.1;
const STREAK = 0.25;
const STRIPED: ReadonlySet<PieceKind> = new Set(["awning"]);
const GRIDDED: ReadonlySet<PieceKind> = new Set(["body", "plinth"]);
const REQUIRED = ["uv", "color", "facade", "wallSurface"] as const;
const FINITE = [...REQUIRED, "pavement"] as const;

export function surfaceDefects(scene: Scene): Defect[] {
  return scene.components.flatMap((component, id) =>
    [
      component.kind === "roof" ? gableDefect(scene, id) : undefined,
      attributeDefect(component),
      sliverDefect(scene, component),
    ].filter((defect) => defect !== undefined),
  );
}

function gableDefect({ store, components }: Scene, id: number): Defect | undefined {
  const component = components[id]!;
  const uses = new Map<string, number>();
  const key = (p: number, q: number) => (p < q ? `${p},${q}` : `${q},${p}`);
  for (const corners of component.corners)
    corners.forEach((p, k) => {
      const edge = key(p, corners[(k + 1) % 3]!);
      uses.set(edge, (uses.get(edge) ?? 0) + 1);
    });
  let open = 0;
  let at: Point3 | undefined;
  component.corners.forEach((corners, n) => {
    const triangle = component.triangles[n]!;
    corners.forEach((p, k) => {
      if (uses.get(key(p, corners[(k + 1) % 3]!)) !== 1) return;
      const [a, b] = [store.corner(triangle, k), store.corner(triangle, (k + 1) % 3)];
      const length = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      const steps = Math.max(1, Math.round(length / STEP));
      for (let s = 0; s < steps; s++) {
        const t = (s + 0.5) / steps;
        const q: Point3 = [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
        const matched = store.near(
          component.building,
          q[0],
          q[1],
          PIERCE,
          (other) => store.owner[other] !== id && store.within(other, q, PIERCE),
        );
        if (matched) continue;
        open += length / steps;
        at ??= q;
      }
    });
  });
  if (!at) return undefined;
  return {
    invariant: "I6",
    building: component.building,
    kind: component.kind,
    at,
    detail: `${open.toFixed(2)} m of roof edge meets no wall, gable or crown`,
    size: open,
  };
}

function facadeOrigin(component: Component): number | undefined {
  const { geometry, faces, kind } = component;
  if (!GRIDDED.has(kind)) return undefined;
  const facade = geometry.getAttribute("facade");
  const uv = geometry.getAttribute("uv");
  const normals = geometry.getAttribute("normal");
  if (!facade || !uv || !normals) return undefined;
  const position = geometry.getAttribute("position");
  const tally = new Map<number, number>();
  for (const face of faces) {
    const i = vertexOf(geometry, face, 0);
    if (facade.getX(i) < 0 || Math.abs(normals.getY(i)) > UPRIGHT) continue;
    const origin = Math.round((position.getY(i) - uv.getY(i)) * 100);
    tally.set(origin, (tally.get(origin) ?? 0) + 1);
  }
  if (tally.size === 0) return undefined;
  return [...tally].reduce((best, entry) => (entry[1] > best[1] ? entry : best))[0] / 100;
}

function attributeDefect(component: Component): Defect | undefined {
  const { geometry } = component;
  const origin = facadeOrigin(component);
  const defect = (at: Point3, detail: string, size: number): Defect => ({
    invariant: "I7",
    building: component.building,
    kind: component.kind,
    at,
    detail,
    size,
  });
  const missing = REQUIRED.find((name) => !geometry.getAttribute(name));
  if (missing) return defect(component.points[0]!, `no ${missing}`, 1);
  const position = geometry.getAttribute("position");
  const uv = geometry.getAttribute("uv");
  const facade = geometry.getAttribute("facade");
  const surface = geometry.getAttribute("wallSurface");
  let worst: Defect | undefined;
  for (const face of component.faces) {
    const ids = [0, 1, 2].map((k) => vertexOf(geometry, face, k));
    const corners = ids.map((i): Point3 => [position.getX(i), -position.getZ(i), position.getY(i)]);
    const bad = FINITE.find((name) => {
      const attribute = geometry.getAttribute(name);
      if (!attribute) return false;
      const size = attribute.itemSize;
      for (const i of ids)
        for (let c = 0; c < size; c++)
          if (!Number.isFinite(attribute.array[i * size + c]!)) return true;
      return false;
    });
    if (bad) return defect(corners[0]!, `non-finite ${bad}`, 1);
    const area = Math.hypot(...normal(corners[0]!, corners[1]!, corners[2]!)) / 2;
    if (area < MIN_AREA) continue;
    const facaded = facade.getX(ids[0]!) >= 0;
    const width = (2 * area) / longestEdge(corners);
    const textured = facaded || surface.getX(ids[0]!) !== WALL_SURFACE.plain;
    if (textured && width >= STREAK && !STRIPED.has(component.kind)) {
      const [p, q, r] = ids.map((i) => [uv.getX(i), uv.getY(i)]) as [number[], number[], number[]];
      const uvArea =
        Math.abs((q[0]! - p[0]!) * (r[1]! - p[1]!) - (q[1]! - p[1]!) * (r[0]! - p[0]!)) / 2;
      if (uvArea < FLAT_UV * area && (!worst || worst.size < 1))
        worst = defect(corners[0]!, `texture smeared across ${width.toFixed(2)} m`, 1);
    }
    if (
      !facaded ||
      origin === undefined ||
      Math.abs(geometry.getAttribute("normal").getY(ids[0]!)) > UPRIGHT
    )
      continue;
    const banded = readGroundBand(facade.getY(ids[0]!)).kind !== "none";
    const storey = storeyMetres(Math.floor(facade.getX(ids[0]!) + 0.01));
    for (const i of ids) {
      const offset = position.getY(i) - uv.getY(i) - origin;
      const drift = Math.abs(banded ? offset : offset - Math.round(offset / storey) * storey);
      if (drift > ORIGIN_SLACK && (!worst || drift > worst.size))
        worst = defect(
          [position.getX(i), -position.getZ(i), position.getY(i)],
          `facade grid ${drift.toFixed(2)} m off the rest of the wall`,
          drift,
        );
    }
  }
  return worst;
}

function sliverDefect({ store, footprints }: Scene, component: Component): Defect | undefined {
  const ring = footprints[component.building] ?? [];
  const [x0, y0, x1, y1] = ring.length < 3 ? [0, 0, Infinity, Infinity] : boundsOf(ring);
  const span = Math.hypot(x1 - x0, y1 - y0) + 2 * OVERHANG_LIMIT;
  let worst: Defect | undefined;
  for (const triangle of component.triangles) {
    const corners = store.triangle(triangle);
    const edges = corners.map((p, k) => {
      const q = corners[(k + 1) % 3]!;
      return {
        p,
        q,
        length: Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]),
        plan: Math.hypot(q[0] - p[0], q[1] - p[1]),
      };
    });
    const long = edges.reduce((best, edge) => (edge.length > best.length ? edge : best));
    const plan = Math.max(...edges.map((edge) => edge.plan));
    const area = Math.hypot(...normal(...(corners as [Point3, Point3, Point3]))) / 2;
    const mid: Point3 = [
      (long.p[0] + long.q[0]) / 2,
      (long.p[1] + long.q[1]) / 2,
      (long.p[2] + long.q[2]) / 2,
    ];
    const width = (2 * area) / long.length;
    const detail =
      plan > span
        ? `edge ${plan.toFixed(1)} m across a ${span.toFixed(1)} m footprint`
        : long.length >= SLIVER_LENGTH && area < SLIVER_RATIO * long.length ** 2
          ? `sliver ${long.length.toFixed(1)} m long, ${(width * 1000).toFixed(2)} mm wide`
          : undefined;
    if (detail && (!worst || long.length > worst.size))
      worst = {
        invariant: "I9",
        building: component.building,
        kind: component.kind,
        at: mid,
        detail,
        size: long.length,
      };
  }
  return worst;
}

function longestEdge(corners: readonly Point3[]): number {
  return Math.max(
    ...corners.map((p, k) => {
      const q = corners[(k + 1) % 3]!;
      return Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
    }),
  );
}
