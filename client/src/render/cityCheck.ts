import type { BufferGeometry } from "three";
import { pointInPolygon, type CityData, type Vec2 } from "@taxiworld/shared";
import {
  buildCityGeometry,
  type BuildingDecor,
  type CitySurface,
  type GeometryRecorder,
  type RecordedPiece,
} from "./cityGeometry.ts";
import { SpatialGrid, distanceToSegment } from "./cityMath.ts";

type Point3 = [number, number, number];
type Triangle = [Point3, Point3, Point3];
type Slab = Extract<RecordedPiece, { kind: "slab" }>;

export interface Defect {
  building: number;
  at: Point3;
}

const FOOT_TOLERANCE = 0.1;
const CORNER_INSET = 0.01;
const SLAB_SLACK = 0.02;
const SAMPLES = [0.1, 0.5, 0.9];

export function cityDefects(
  city: Pick<CityData, "buildings" | "roads" | "areas">,
  surface: CitySurface,
  decor: BuildingDecor,
): Record<string, Defect[]> {
  return pieceDefects(
    city.buildings.map(({ footprint }) => footprint),
    (record) => buildCityGeometry(city, surface, { ...decor, record }),
  );
}

export function pieceDefects(
  footprints: readonly Vec2[][],
  draw: (record: GeometryRecorder) => void,
): Record<string, Defect[]> {
  const roofs = new Map<number, Triangle[]>();
  const furniture: [number, "chimney" | "roofBox", BufferGeometry][] = [];
  const slabs: [number, Slab][] = [];
  draw((building, piece) => {
    if (piece.kind === "slab") slabs.push([building, piece]);
    else if (piece.kind === "roof")
      roofs.set(building, [...(roofs.get(building) ?? []), ...planTriangles(piece.geometry)]);
    else furniture.push([building, piece.kind, piece.geometry]);
  });
  const defects: Record<string, Defect[]> = {};
  const note = (name: string, building: number, at: Point3) =>
    (defects[name] ??= []).push({ building, at: at.map((v) => +v.toFixed(2)) as Point3 });
  const roofAt = (building: number, x: number, y: number) =>
    heightOn(roofs.get(building) ?? [], x, y);

  for (const [building, kind, geometry] of furniture) {
    const footprint = footprints[building]!;
    const { corners, feet, crest, capCorners } = boxShape(geometry);
    const [cx, cy] = centreOf(corners);
    corners.forEach(([x, y], k) => {
      const at: Point3 = [x, y, feet[k]!];
      if (outside(footprint, x, y) > SLAB_SLACK) note(`${kind}.outsideFootprint`, building, at);
      const pull = CORNER_INSET / Math.max(Math.hypot(cx - x, cy - y), CORNER_INSET);
      const roof = roofAt(building, x + (cx - x) * pull, y + (cy - y) * pull);
      if (roof === undefined) note(`${kind}.noRoofBelow`, building, at);
      else if (feet[k]! - roof > FOOT_TOLERANCE) note(`${kind}.floating`, building, at);
      else if (roof - feet[k]! > FOOT_TOLERANCE) note(`${kind}.buried`, building, at);
    });
    if (kind === "chimney" && capCorners !== corners.length)
      note("chimney.capMisaligned", building, [cx, cy, crest]);
  }

  const grid = new SpatialGrid<number>(32);
  footprints.forEach((footprint, index) => {
    if (footprint.length === 0) return;
    const xs = footprint.map(([x]) => x);
    const ys = footprint.map(([, y]) => y);
    grid.insertBox(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), index);
  });
  for (const [building, { ring, outer, spans, overhang, low }] of slabs) {
    const footprint = footprints[building]!;
    const reach = overhang * Math.SQRT2 + SLAB_SLACK;
    spans.forEach((open, i) => {
      const j = (i + 1) % ring.length;
      const strip = (t: number): Vec2 => [
        (lerp(ring[i]![0], ring[j]![0], t) + lerp(outer[i]![0], outer[j]![0], t)) / 2,
        (lerp(ring[i]![1], ring[j]![1], t) + lerp(outer[i]![1], outer[j]![1], t)) / 2,
      ];
      for (const [from, to] of open) {
        for (const t of [from, to]) {
          const x = lerp(outer[i]![0], outer[j]![0], t);
          const y = lerp(outer[i]![1], outer[j]![1], t);
          if (outside(footprint, x, y) > reach) note("slab.overshoot", building, [x, y, low]);
        }
        for (const sample of SAMPLES) {
          const [x, y] = strip(lerp(from, to, sample));
          for (const other of grid.near(x, y, 0)) {
            if (other === building || !pointInPolygon(x, y, footprints[other]!)) continue;
            const roof = roofAt(other, x, y);
            if (roof !== undefined && roof < low - FOOT_TOLERANCE)
              note("slab.overNeighbourRoof", building, [x, y, low]);
          }
        }
      }
    });
  }
  return defects;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function outside(ring: readonly Vec2[], x: number, y: number): number {
  if (pointInPolygon(x, y, ring as Vec2[])) return 0;
  return Math.min(...ring.map((a, i) => distanceToSegment(x, y, a, ring[(i + 1) % ring.length]!)));
}

function centreOf(points: readonly Vec2[]): Vec2 {
  return [
    points.reduce((sum, [x]) => sum + x, 0) / points.length,
    points.reduce((sum, [, y]) => sum + y, 0) / points.length,
  ];
}

function points(geometry: BufferGeometry): Point3[] {
  const position = geometry.getAttribute("position");
  return Array.from({ length: position.count }, (_, i): Point3 => [
    position.getX(i),
    -position.getZ(i),
    position.getY(i),
  ]);
}

function boxShape(geometry: BufferGeometry) {
  const all = points(geometry);
  const crest = Math.max(...all.map((p) => p[2]));
  const key = ([x, y]: Point3) => `${x.toFixed(3)},${y.toFixed(3)}`;
  const columns = new Map<string, Point3[]>();
  for (const p of all) columns.set(key(p), [...(columns.get(key(p)) ?? []), p]);
  const corners = [...columns.values()].map(([p]): Vec2 => [p![0], p![1]]);
  const feet = [...columns.values()].map((column) => Math.min(...column.map((p) => p[2])));
  const capCorners = new Set(all.filter((p) => p[2] > crest - 1e-4).map(key)).size;
  return { corners, feet, crest, capCorners };
}

function planTriangles(geometry: BufferGeometry): Triangle[] {
  const all = points(geometry);
  const triangles: Triangle[] = [];
  for (let k = 0; k + 2 < all.length; k += 3) {
    const [a, b, c] = [all[k]!, all[k + 1]!, all[k + 2]!];
    const plan = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (Math.abs(plan) > 1e-9) triangles.push([a, b, c]);
  }
  return triangles;
}

function heightOn(triangles: readonly Triangle[], x: number, y: number): number | undefined {
  let best: number | undefined;
  for (const [a, b, c] of triangles) {
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const u = ((c[0] - b[0]) * (y - b[1]) - (c[1] - b[1]) * (x - b[0])) / area;
    const v = ((a[0] - c[0]) * (y - c[1]) - (a[1] - c[1]) * (x - c[0])) / area;
    const w = 1 - u - v;
    if (Math.min(u, v, w) < -1e-6) continue;
    const height = u * a[2] + v * b[2] + w * c[2];
    best = best === undefined ? height : Math.max(best, height);
  }
  return best;
}
