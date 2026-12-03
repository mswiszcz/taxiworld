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
import { FLOOR_METRES, GOTHIC_STOREY_METRES, GROUND_FLOOR_METRES } from "./facadeAtlas.ts";
import { ATLAS_ROWS, readGroundBand } from "./facades.ts";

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
const WALL_SAMPLES = [0.25, 0.5, 0.75];
const NEIGHBOUR_PROBE = 0.3;
const SLIT = [-0.25, 0, 0.25];
const CROWN_REACH = 0.45;
const CROWN_RISE = 0.3;
const EXPOSED = 0.1;
const STOREY_LINE = 0.1;
const SLIVER = 0.3;

interface FacadeFace {
  a: Vec2;
  b: Vec2;
  out: Vec2;
  low: number;
  high: number;
  vLow: number;
  row: number;
  ground: number;
}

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
  const walls: [number, BufferGeometry][] = [];
  const crowns = new SpatialGrid<[number, FacadeFace]>(32);
  draw((building, piece) => {
    if (piece.kind === "drawn") return;
    if (piece.kind === "slab") slabs.push([building, piece]);
    else if (piece.kind === "walls") walls.push([building, piece.geometry]);
    else if (piece.kind === "crown")
      for (const face of uprightFaces(piece.geometry))
        crowns.insertBox(...faceBox(face), [building, face]);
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
  const hiddenUpTo = ([x, y]: Vec2) =>
    Math.max(
      -Infinity,
      ...[...grid.near(x, y, 0)].flatMap((other) => {
        const roof = pointInPolygon(x, y, footprints[other]!) ? roofAt(other, x, y) : undefined;
        return roof === undefined ? [] : [roof];
      }),
    );
  for (const [building, geometry] of walls) {
    for (const face of uprightFaces(geometry)) {
      const length = Math.hypot(face.b[0] - face.a[0], face.b[1] - face.a[1]);
      if (length < SLIVER) continue;
      const probe = (t: number): Vec2 => [
        lerp(face.a[0], face.b[0], t) + face.out[0] * NEIGHBOUR_PROBE,
        lerp(face.a[1], face.b[1], t) + face.out[1] * NEIGHBOUR_PROBE,
      ];
      for (const t of WALL_SAMPLES) {
        const at: Vec2 = [lerp(face.a[0], face.b[0], t), lerp(face.a[1], face.b[1], t)];
        const hidden = Math.max(
          ...SLIT.map((shift) => hiddenUpTo(probe(Math.min(1, Math.max(0, t + shift / length))))),
        );
        if (hidden >= face.high - EXPOSED) continue;
        const crown = crownOver(crowns, building, at, face);
        if (crown === undefined) note("crown.missing", building, [...at, face.high]);
        if (face.row < 0) continue;
        const from = Math.max(face.low, hiddenUpTo(probe(t)));
        const to = Math.min(face.high, crown ?? face.high);
        if (to - from < STOREY_LINE) continue;
        const v = (h: number) => face.vLow + h - face.low;
        if (!onStoreyLine(face, v(to))) note("facade.cutTop", building, [...at, to]);
        if (from > face.low && !onStoreyLine(face, v(from)))
          note("facade.cutByNeighbour", building, [...at, from]);
      }
    }
  }
  return defects;
}

function uprightFaces(geometry: BufferGeometry): FacadeFace[] {
  const position = geometry.getAttribute("position");
  const normal = geometry.getAttribute("normal");
  const uv = geometry.getAttribute("uv");
  const facade = geometry.getAttribute("facade");
  const faces = new Map<string, FacadeFace>();
  for (let i = 0; i + 2 < position.count; i += 3) {
    const [nx, nz] = [normal.getX(i), normal.getZ(i)];
    if (!(Math.abs(normal.getY(i)) <= 0.1 && Math.hypot(nx, nz) > 0.5)) continue;
    const out: Vec2 = [nx / Math.hypot(nx, nz), -nz / Math.hypot(nx, nz)];
    const corners = [i, i + 1, i + 2].map((k) => ({
      plan: [position.getX(k), -position.getZ(k)] as Vec2,
      h: position.getY(k),
      v: uv?.getY(k) ?? 0,
    }));
    const ends = corners.map(({ plan }) => -plan[0] * out[1] + plan[1] * out[0]);
    const a = corners[ends.indexOf(Math.min(...ends))]!.plan;
    const b = corners[ends.indexOf(Math.max(...ends))]!.plan;
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-3) continue;
    const key = [...a, ...b].map((value) => value.toFixed(2)).join();
    const bottom = corners.reduce((m, c) => (c.h < m.h ? c : m));
    const face = faces.get(key) ?? {
      a,
      b,
      out,
      low: bottom.h,
      vLow: bottom.v,
      high: -Infinity,
      row: Math.floor((facade?.getX(i) ?? -1) + 0.01),
      ground: facade?.getY(i) ?? -1,
    };
    if (bottom.h < face.low) Object.assign(face, { low: bottom.h, vLow: bottom.v });
    face.high = Math.max(face.high, ...corners.map(({ h }) => h));
    faces.set(key, face);
  }
  return [...faces.values()];
}

function onStoreyLine({ row, ground }: FacadeFace, v: number): boolean {
  const band = readGroundBand(ground);
  const blank = band.kind === "blank" ? band.below : undefined;
  const lift = blank ?? (band.kind === "ground" ? GROUND_FLOOR_METRES : 0);
  if (v < lift - STOREY_LINE) return blank !== undefined || v < STOREY_LINE;
  const storey = row === ATLAS_ROWS.gothic ? GOTHIC_STOREY_METRES : FLOOR_METRES;
  const rest = (((v - lift) % storey) + storey) % storey;
  return rest < STOREY_LINE || storey - rest < STOREY_LINE;
}

function faceBox({ a, b }: FacadeFace): [number, number, number, number] {
  return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
}

function crownOver(
  crowns: SpatialGrid<[number, FacadeFace]>,
  building: number,
  [x, y]: Vec2,
  wall: FacadeFace,
): number | undefined {
  const top = wall.high;
  const inside: number[] = [];
  const beside: number[] = [];
  for (const [owner, face] of crowns.near(x, y, CROWN_REACH)) {
    if (owner !== building || face.out[0] * wall.out[0] + face.out[1] * wall.out[1] < 0.5) continue;
    if (face.low > top + EXPOSED || face.high < top + CROWN_RISE) continue;
    if (distanceToSegment(x, y, face.a, face.b) > CROWN_REACH) continue;
    const [dx, dy] = [face.b[0] - face.a[0], face.b[1] - face.a[1]];
    const t = ((x - face.a[0]) * dx + (y - face.a[1]) * dy) / (dx * dx + dy * dy);
    (t >= 0 && t <= 1 ? inside : beside).push(face.low);
  }
  const lows = inside.length > 0 ? inside : beside;
  return lows.length > 0 ? Math.min(...lows) : undefined;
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
