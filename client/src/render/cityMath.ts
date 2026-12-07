import { ShapeUtils, Vector2 } from "three";
import { pointInPolygon, type Vec2 } from "@taxiworld/shared";

export function hash2(x: number, y: number, salt = 0): number {
  let h = Math.imul(Math.round(x * 10) | 0, 73856093) ^ Math.imul(Math.round(y * 10) | 0, 19349663);
  h = Math.imul(h ^ Math.imul(salt + 1, 83492791), 0x45d9f3b);
  h ^= h >>> 16;
  h = Math.imul(h, 0x45d9f3b);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export function pick<T>(items: readonly T[], unit: number): T {
  return items[Math.min(items.length - 1, Math.floor(unit * items.length))]!;
}

export function ringCentroid(ring: readonly Vec2[]): Vec2 {
  let area = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x0, y0] = ring[i]!;
    const [x1, y1] = ring[(i + 1) % ring.length]!;
    const cross = x0 * y1 - x1 * y0;
    area += cross;
    cx += (x0 + x1) * cross;
    cy += (y0 + y1) * cross;
  }
  if (Math.abs(area) < 1e-9) {
    const n = ring.length || 1;
    return [ring.reduce((s, p) => s + p[0], 0) / n, ring.reduce((s, p) => s + p[1], 0) / n];
  }
  return [cx / (3 * area), cy / (3 * area)];
}

export function signedArea(ring: readonly Vec2[]): number {
  let area = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x0, y0] = ring[i]!;
    const [x1, y1] = ring[(i + 1) % ring.length]!;
    area += x0 * y1 - x1 * y0;
  }
  return area / 2;
}

export function longestEdgeAngle(ring: readonly Vec2[]): number {
  let best = -1;
  let angle = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x0, y0] = ring[i]!;
    const [x1, y1] = ring[(i + 1) % ring.length]!;
    const length = Math.hypot(x1 - x0, y1 - y0);
    if (length > best) {
      best = length;
      angle = Math.atan2(y1 - y0, x1 - x0);
    }
  }
  return angle;
}

export function bboxCentre(ring: readonly Vec2[]): Vec2 {
  const xs = ring.map((p) => p[0]);
  const ys = ring.map((p) => p[1]);
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
}

export function closestPointOnSegment(px: number, py: number, a: Vec2, b: Vec2): Vec2 {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const length2 = dx * dx + dy * dy;
  const t =
    length2 > 0 ? Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / length2)) : 0;
  return [a[0] + dx * t, a[1] + dy * t];
}

export function distanceToSegment(px: number, py: number, a: Vec2, b: Vec2): number {
  const [cx, cy] = closestPointOnSegment(px, py, a, b);
  return Math.hypot(px - cx, py - cy);
}

export class SpatialGrid<T> {
  private readonly cells = new Map<string, T[]>();

  constructor(private readonly cellSize: number) {}

  insertBox(minX: number, minY: number, maxX: number, maxY: number, item: T): void {
    const c0 = Math.floor(minX / this.cellSize);
    const c1 = Math.floor(maxX / this.cellSize);
    const r0 = Math.floor(minY / this.cellSize);
    const r1 = Math.floor(maxY / this.cellSize);
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const key = `${c},${r}`;
        const list = this.cells.get(key);
        if (list) list.push(item);
        else this.cells.set(key, [item]);
      }
    }
  }

  near(x: number, y: number, radius: number): Set<T> {
    const found = new Set<T>();
    const c0 = Math.floor((x - radius) / this.cellSize);
    const c1 = Math.floor((x + radius) / this.cellSize);
    const r0 = Math.floor((y - radius) / this.cellSize);
    const r1 = Math.floor((y + radius) / this.cellSize);
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        for (const item of this.cells.get(`${c},${r}`) ?? []) found.add(item);
      }
    }
    return found;
  }
}

export class FootprintIndex {
  private readonly grid = new SpatialGrid<number>(32);

  constructor(private readonly rings: readonly (readonly Vec2[])[]) {
    rings.forEach((ring, index) => {
      if (ring.length < 3) return;
      const xs = ring.map((p) => p[0]);
      const ys = ring.map((p) => p[1]);
      this.grid.insertBox(
        Math.min(...xs),
        Math.min(...ys),
        Math.max(...xs),
        Math.max(...ys),
        index,
      );
    });
  }

  containing(x: number, y: number): number[] {
    return [...this.grid.near(x, y, 0)]
      .filter((index) => pointInPolygon(x, y, this.rings[index] as Vec2[]))
      .sort((a, b) => Math.abs(signedArea(this.rings[a]!)) - Math.abs(signedArea(this.rings[b]!)));
  }
}

const MITER_LIMIT = 2.5;

export function dedupe(points: readonly Vec2[]): Vec2[] {
  return points.filter((point, i) => {
    const previous = points[i - 1];
    return !previous || previous[0] !== point[0] || previous[1] !== point[1];
  });
}

export function cleanRing(points: readonly Vec2[]): Vec2[] {
  const ring = dedupe(points);
  const first = ring[0];
  const last = ring.at(-1);
  if (ring.length > 1 && first && last && first[0] === last[0] && first[1] === last[1]) ring.pop();
  return ring;
}

export function direction(a: Vec2, b: Vec2): Vec2 {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
}

export function miterNormal(line: readonly Vec2[], index: number): [number, number, number] {
  const previous = line[index - 1];
  const current = line[index]!;
  const next = line[index + 1];
  const incoming = previous ? direction(previous, current) : undefined;
  const outgoing = next ? direction(current, next) : undefined;
  const a = incoming ?? outgoing!;
  const b = outgoing ?? incoming!;
  let tx = a[0] + b[0];
  let ty = a[1] + b[1];
  const length = Math.hypot(tx, ty);
  if (length < 1e-6) {
    tx = a[0];
    ty = a[1];
  } else {
    tx /= length;
    ty /= length;
  }
  const normal: Vec2 = [-ty, tx];
  const cos = normal[0] * -a[1] + normal[1] * a[0];
  const scale = Math.min(MITER_LIMIT, 1 / Math.max(cos, 1e-6));
  return [normal[0], normal[1], scale];
}

export function offsetLine(line: readonly Vec2[], offset: number): Vec2[] {
  return line.map((point, i) => {
    const [nx, ny, scale] = miterNormal(line, i);
    return [point[0] + nx * offset * scale, point[1] + ny * offset * scale];
  });
}

export function cumulativeLengths(line: readonly Vec2[]): number[] {
  const lengths = [0];
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1]!;
    const [bx, by] = line[i]!;
    lengths.push(lengths[i - 1]! + Math.hypot(bx - ax, by - ay));
  }
  return lengths;
}

export function pointAlong(line: readonly Vec2[], lengths: readonly number[], s: number): Vec2 {
  const total = lengths.at(-1) ?? 0;
  const t = Math.max(0, Math.min(total, s));
  let i = 1;
  while (i < line.length - 1 && lengths[i]! < t) i++;
  const a = line[i - 1]!;
  const b = line[i] ?? a;
  const span = lengths[i]! - lengths[i - 1]! || 1;
  const f = (t - lengths[i - 1]!) / span;
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
}

export function tangentAt(line: readonly Vec2[], lengths: readonly number[], s: number): Vec2 {
  let i = 1;
  while (i < line.length - 1 && lengths[i]! < s) i++;
  return direction(line[i - 1]!, line[i] ?? line[i - 1]!);
}

export function sliceLine(
  line: readonly Vec2[],
  lengths: readonly number[],
  from: number,
  to: number,
): Vec2[] {
  const result: Vec2[] = [pointAlong(line, lengths, from)];
  for (let i = 0; i < line.length; i++) {
    if (lengths[i]! > from && lengths[i]! < to) result.push(line[i]!);
  }
  result.push(pointAlong(line, lengths, to));
  return dedupe(result);
}

export function offsetRing(ring: readonly Vec2[], distance: number): Vec2[] {
  const n = ring.length;
  return ring.map((point, i) => {
    const local = [ring[(i - 1 + n) % n]!, point, ring[(i + 1) % n]!];
    const [nx, ny, scale] = miterNormal(local, 1);
    return [point[0] - nx * distance * scale, point[1] - ny * distance * scale];
  });
}

export function offsetEdges(ring: readonly Vec2[], distances: readonly number[]): Vec2[] {
  const n = ring.length;
  const units = ring.map((a, i) => direction(a, ring[(i + 1) % n]!));
  return ring.map((point, i) => {
    const j = (i - 1 + n) % n;
    const [ux, uy] = units[j]!;
    const [vx, vy] = units[i]!;
    const ax = point[0] + uy * distances[j]!;
    const ay = point[1] - ux * distances[j]!;
    const bx = point[0] + vy * distances[i]!;
    const by = point[1] - vx * distances[i]!;
    const cross = ux * vy - uy * vx;
    if (Math.abs(cross) < 1e-6) return [bx, by];
    const s = ((bx - ax) * vy - (by - ay) * vx) / cross;
    const corner: Vec2 = [ax + ux * s, ay + uy * s];
    const reach = Math.hypot(corner[0] - point[0], corner[1] - point[1]);
    const limit = MITER_LIMIT * Math.max(distances[i]!, distances[j]!);
    if (reach <= limit) return corner;
    return [
      point[0] + ((corner[0] - point[0]) * limit) / reach,
      point[1] + ((corner[1] - point[1]) * limit) / reach,
    ];
  });
}

export function lerp(from: number, to: number, t: number): number {
  return from + (to - from) * t;
}

export function ringArea(ring: readonly Vec2[]): number {
  return Math.abs(ShapeUtils.area(ring.map(([x, y]) => new Vector2(x, y))));
}

export const STREET_REACH = 4;
export const FRONTAGE_REACH = 12;

export function facesStreet(
  a: Vec2,
  b: Vec2,
  isStreet: (x: number, y: number) => boolean,
): boolean {
  const [dx, dy] = direction(a, b);
  return isStreet((a[0] + b[0]) / 2 + dy * STREET_REACH, (a[1] + b[1]) / 2 - dx * STREET_REACH);
}
