import polygonClipping, { type Polygon, type Ring } from "polygon-clipping";
import type { BuildingRole, Vec2 } from "@taxiworld/shared";
import { pointInPolygon, segmentsCross } from "@taxiworld/shared";
import { counterClockwise, openRing, signedArea, simplifyRing } from "./geometry.ts";

export const PARTY_INSET = 0.1;
export const MIN_PIECE_AREA = 4;
export const MIN_PIECE_WIDTH = 1;
export const MAX_OVERLAP = 0.5;
export const MAX_SOLID_SHARE = 0.5;
const MIN_CLEARED_WIDTH = 2.2;
const CLEAN_TOLERANCE = 0.05;
const SEAM_EPSILON = 1e-6;
const MITER_LIMIT = 4;
const PARTY_PROBE_OUT = 0.3;
const PARTY_PROBE_STEP = 0.25;
const MIN_PARTY_RUN = 1;
const GRID_CELL = 64;

export interface Footprint {
  osmId: number;
  height: number;
  footprint: Vec2[];
  landmark?: string;
  role?: BuildingRole;
}

export interface Piece extends Footprint {
  seams: number[];
}

export interface PartyFootprint {
  footprint: Vec2[];
  party: number[];
}

interface Box {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

const round2 = (value: number): number => Math.round(value * 100) / 100 || 0;

function boxOf(ring: readonly Vec2[]): Box {
  const xs = ring.map((p) => p[0]);
  const ys = ring.map((p) => p[1]);
  return {
    minX: Math.min(...xs),
    minY: Math.min(...ys),
    maxX: Math.max(...xs),
    maxY: Math.max(...ys),
  };
}

const boxesTouch = (a: Box, b: Box, margin = 0): boolean =>
  a.minX <= b.maxX + margin &&
  b.minX <= a.maxX + margin &&
  a.minY <= b.maxY + margin &&
  b.minY <= a.maxY + margin;

class BoxGrid {
  private readonly cells = new Map<string, number[]>();
  readonly boxes: Box[] = [];

  add(box: Box): void {
    const id = this.boxes.length;
    this.boxes.push(box);
    for (const key of this.keys(box, 0)) {
      const list = this.cells.get(key);
      if (list) list.push(id);
      else this.cells.set(key, [id]);
    }
  }

  near(box: Box, margin = 0): number[] {
    const found = new Set<number>();
    for (const key of this.keys(box, margin)) {
      for (const id of this.cells.get(key) ?? []) {
        if (boxesTouch(this.boxes[id]!, box, margin)) found.add(id);
      }
    }
    return [...found];
  }

  private *keys(box: Box, margin: number): Generator<string> {
    for (
      let cx = Math.floor((box.minX - margin) / GRID_CELL);
      cx <= Math.floor((box.maxX + margin) / GRID_CELL);
      cx++
    ) {
      for (
        let cy = Math.floor((box.minY - margin) / GRID_CELL);
        cy <= Math.floor((box.maxY + margin) / GRID_CELL);
        cy++
      ) {
        yield `${cx},${cy}`;
      }
    }
  }
}

const closed = (ring: readonly Vec2[]): Ring => [...ring, ring[0]!] as Ring;

function perimeterOf(ring: readonly Vec2[]): number {
  let length = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    length += Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  return length;
}

export function isSliver(ring: readonly Vec2[]): boolean {
  const area = Math.abs(signedArea([...ring]));
  return area < MIN_PIECE_AREA || (2 * area) / perimeterOf(ring) < MIN_PIECE_WIDTH;
}

const rounded = (ring: readonly Vec2[]): Vec2[] =>
  openRing(ring.map(([x, y]): Vec2 => [round2(x), round2(y)]));

function cleanRing(ring: Ring): Vec2[][] {
  const points = rounded(simplifyRing(openRing(ring as Vec2[]), CLEAN_TOLERANCE));
  if (points.length < 3) return [];
  const rings = isSimple(points)
    ? [points]
    : polygonClipping.union([closed(points)]).map((polygon) => rounded(polygon[0]! as Vec2[]));
  return rings.filter((r) => r.length >= 3 && isSimple(r) && !isSliver(r)).map(counterClockwise);
}

export function withoutHoles(
  polygon: Polygon,
  seams: number[] = [],
): { ring: Ring; seams: number[] }[] {
  if (polygon.length <= 1) return polygon.length === 0 ? [] : [{ ring: polygon[0]!, seams }];
  const hole = boxOf(polygon[1]! as Vec2[]);
  const outer = boxOf(polygon[0]! as Vec2[]);
  const cut = (hole.minX + hole.maxX) / 2;
  const half = (minX: number, maxX: number): Polygon => [
    [
      [minX, outer.minY - 1],
      [maxX, outer.minY - 1],
      [maxX, outer.maxY + 1],
      [minX, outer.maxY + 1],
      [minX, outer.minY - 1],
    ],
  ];
  return [
    ...polygonClipping.intersection(polygon, half(outer.minX - 1, cut)),
    ...polygonClipping.intersection(polygon, half(cut, outer.maxX + 1)),
  ].flatMap((piece) => withoutHoles(piece, [...seams, cut]));
}

const byPriority = (a: Footprint, b: Footprint): number =>
  b.height - a.height ||
  Math.abs(signedArea(b.footprint)) - Math.abs(signedArea(a.footprint)) ||
  a.osmId - b.osmId;

export function resolveOverlaps(footprints: readonly Footprint[]): Piece[] {
  const placed: Piece[] = [];
  const grid = new BoxGrid();
  for (const item of [...footprints].sort(byPriority)) {
    const box = boxOf(item.footprint);
    const blockers = grid.near(box).map((id) => [closed(placed[id]!.footprint)] as Polygon);
    const subject: Polygon = [closed(item.footprint)];
    for (const polygon of polygonClipping.difference(subject, ...blockers)) {
      for (const { ring, seams } of withoutHoles(polygon)) {
        for (const footprint of cleanRing(ring)) {
          placed.push({ ...item, footprint, seams });
          grid.add(boxOf(footprint));
        }
      }
    }
  }
  return placed;
}

function onSeam(a: Vec2, b: Vec2, seams: readonly number[]): boolean {
  return seams.some((x) => Math.abs(a[0] - x) < SEAM_EPSILON && Math.abs(b[0] - x) < SEAM_EPSILON);
}

function offsetRing(ring: readonly Vec2[], distances: readonly number[]): Vec2[] {
  const n = ring.length;
  const units = ring.map((a, i) => {
    const b = ring[(i + 1) % n]!;
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [(b[0] - a[0]) / length, (b[1] - a[1]) / length] as Vec2;
  });
  return ring.map((point, i) => {
    const j = (i - 1 + n) % n;
    const [ux, uy] = units[j]!;
    const [vx, vy] = units[i]!;
    const ax = point[0] - uy * distances[j]!;
    const ay = point[1] + ux * distances[j]!;
    const bx = point[0] - vy * distances[i]!;
    const by = point[1] + vx * distances[i]!;
    const cross = ux * vy - uy * vx;
    let corner: Vec2 =
      Math.abs(cross) < 1e-9
        ? [bx, by]
        : [
            ax + ux * (((bx - ax) * vy - (by - ay) * vx) / cross),
            ay + uy * (((bx - ax) * vy - (by - ay) * vx) / cross),
          ];
    const reach = Math.hypot(corner[0] - point[0], corner[1] - point[1]);
    const limit = MITER_LIMIT * Math.max(distances[i]!, distances[j]!);
    if (reach > limit) {
      corner = [
        point[0] + ((corner[0] - point[0]) * limit) / reach,
        point[1] + ((corner[1] - point[1]) * limit) / reach,
      ];
    }
    return corner;
  });
}

function collapsedEdge(before: readonly Vec2[], after: readonly Vec2[]): number {
  const n = before.length;
  for (let i = 0; i < n; i++) {
    const a = before[i]!;
    const b = before[(i + 1) % n]!;
    const c = after[i]!;
    const d = after[(i + 1) % n]!;
    if ((b[0] - a[0]) * (d[0] - c[0]) + (b[1] - a[1]) * (d[1] - c[1]) <= 0) return i;
  }
  return -1;
}

export function isSimple(ring: readonly Vec2[]): boolean {
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      if (segmentsCross(ring[i]!, ring[(i + 1) % n]!, ring[j]!, ring[(j + 1) % n]!)) return false;
    }
  }
  return true;
}

export function insetPiece(
  piece: Pick<Piece, "footprint" | "seams">,
  inset = PARTY_INSET,
): Vec2[] | null {
  let ring = [...piece.footprint];
  let distances = ring.map((a, i) =>
    onSeam(a, ring[(i + 1) % ring.length]!, piece.seams) ? 0 : inset,
  );
  while (ring.length >= 3) {
    const shrunk = offsetRing(ring, distances);
    const collapsed = collapsedEdge(ring, shrunk);
    if (collapsed === -1) {
      const points = openRing(shrunk.map(([x, y]): Vec2 => [round2(x), round2(y)]));
      if (points.length < 3 || !isSimple(points) || isSliver(points)) return null;
      return counterClockwise(points);
    }
    const next = (collapsed + 1) % ring.length;
    const merged = Math.max(distances[collapsed]!, distances[next]!);
    ring = ring.filter((_, i) => i !== next);
    distances = distances.filter((_, i) => i !== next);
    distances[next === 0 ? distances.length - 1 : collapsed] = merged;
  }
  return null;
}

function runsOf(values: readonly boolean[]): [start: number, end: number][] {
  const runs: [number, number][] = [];
  let start = 0;
  for (let i = 1; i <= values.length; i++) {
    if (i === values.length || values[i] !== values[start]) {
      runs.push([start, i]);
      start = i;
    }
  }
  return runs;
}

export function settleProbes(probes: readonly boolean[]): boolean[] {
  const minimum = Math.ceil(MIN_PARTY_RUN / PARTY_PROBE_STEP);
  const result = [...probes];
  for (const value of [true, false]) {
    if (!result.includes(true)) break;
    for (const [start, end] of runsOf(result)) {
      if (result[start] === value && end - start < minimum) result.fill(!value, start, end);
    }
  }
  return result;
}

export function partyWalls(footprints: readonly Vec2[][]): PartyFootprint[] {
  const grid = new BoxGrid();
  for (const ring of footprints) grid.add(boxOf(ring));
  return footprints.map((ring, index) => {
    const neighbours = grid
      .near(grid.boxes[index]!, PARTY_PROBE_OUT)
      .filter((id) => id !== index)
      .map((id) => ({ ring: footprints[id]!, box: grid.boxes[id]! }));
    const inside = ([x, y]: Vec2): boolean =>
      neighbours.some(
        ({ ring: other, box }) =>
          x >= box.minX &&
          x <= box.maxX &&
          y >= box.minY &&
          y <= box.maxY &&
          pointInPolygon(x, y, other),
      );
    const footprint: Vec2[] = [];
    const party: number[] = [];
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]!;
      const b = ring[(i + 1) % ring.length]!;
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const dx = (b[0] - a[0]) / length;
      const dy = (b[1] - a[1]) / length;
      const count = Math.max(1, Math.round(length / PARTY_PROBE_STEP));
      const step = length / count;
      const probes = settleProbes(
        Array.from({ length: count }, (_, k) => {
          const s = (k + 0.5) * step;
          return inside([
            a[0] + dx * s + dy * PARTY_PROBE_OUT,
            a[1] + dy * s - dx * PARTY_PROBE_OUT,
          ]);
        }),
      );
      footprint.push(a);
      if (probes[0]) party.push(footprint.length - 1);
      for (let k = 1; k < count; k++) {
        if (probes[k] === probes[k - 1]) continue;
        footprint.push([round2(a[0] + dx * k * step), round2(a[1] + dy * k * step)]);
        if (probes[k]) party.push(footprint.length - 1);
      }
    }
    return { footprint, party };
  });
}

const polygonArea = (polygon: Polygon): number =>
  polygon.reduce(
    (area, ring, i) => area + (i === 0 ? 1 : -1) * Math.abs(signedArea(ring as Vec2[])),
    0,
  );

export function overlapArea(a: readonly Vec2[], b: readonly Vec2[]): number {
  return polygonClipping
    .intersection([closed(a)], [closed(b)])
    .reduce((sum, polygon) => sum + polygonArea(polygon), 0);
}

export interface NamedSolid {
  name: string;
  footprint: Vec2[];
}

export function clearPolygons(
  footprints: readonly Footprint[],
  cutouts: readonly Vec2[][],
): Footprint[] {
  const index = new BoxGrid();
  for (const polygon of cutouts) index.add(boxOf(polygon));
  return footprints.flatMap((item) => {
    const nearby = index.near(boxOf(item.footprint));
    const blockers = nearby
      .filter((i) => overlapArea(item.footprint, cutouts[i]!) > 0.01)
      .map((i): Polygon => [closed(cutouts[i]!)]);
    if (blockers.length === 0) return [item];
    return polygonClipping
      .difference([closed(item.footprint)], ...blockers)
      .flatMap((polygon) => withoutHoles(polygon))
      .flatMap(({ ring }) => cleanRing(ring))
      .filter((ring) => (2 * Math.abs(signedArea(ring))) / perimeterOf(ring) >= MIN_CLEARED_WIDTH)
      .map((footprint) => ({ ...item, footprint }));
  });
}

export function clearSolids(
  footprints: readonly Footprint[],
  solids: readonly NamedSolid[],
  warn: (message: string) => void,
): Footprint[] {
  const boxes = solids.map((solid) => boxOf(solid.footprint));
  return footprints.flatMap((item, index) => {
    const box = boxOf(item.footprint);
    const touching = solids.filter((_, i) => boxesTouch(box, boxes[i]!));
    if (touching.length === 0) return [item];
    const blockers = touching.map((solid) => [closed(solid.footprint)] as Polygon);
    const rest = polygonClipping.difference([closed(item.footprint)], ...blockers);
    const area = Math.abs(signedArea(item.footprint));
    const kept = rest.reduce((sum, polygon) => sum + polygonArea(polygon), 0);
    if (area - kept <= MAX_OVERLAP) return [item];
    if (kept < area * (1 - MAX_SOLID_SHARE)) {
      const names = touching.map((solid) => solid.name).join(", ");
      warn(
        `outline ${index} (way ${item.osmId}, ${Math.round(area)} m²) dropped under solid ${names}`,
      );
      return [];
    }
    return rest
      .flatMap((polygon) => withoutHoles(polygon))
      .flatMap(({ ring }) => cleanRing(ring))
      .map((footprint) => ({ ...item, footprint }));
  });
}

export function overlappingPairs(
  footprints: readonly Vec2[][],
  minArea = MAX_OVERLAP,
): { a: number; b: number; area: number }[] {
  const grid = new BoxGrid();
  const pairs: { a: number; b: number; area: number }[] = [];
  footprints.forEach((ring, index) => {
    const box = boxOf(ring);
    for (const other of grid.near(box)) {
      const area = overlapArea(ring, footprints[other]!);
      if (area > minArea) pairs.push({ a: other, b: index, area });
    }
    grid.add(box);
  });
  return pairs;
}
