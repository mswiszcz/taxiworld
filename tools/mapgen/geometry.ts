import type { CityData, LatLon, Vec2 } from "@taxiworld/shared";

export type Rect = CityData["bounds"];

const EARTH_RADIUS = 6_371_008.8;
const DEG = Math.PI / 180;

export function createProjection(origin: LatLon): (point: LatLon) => Vec2 {
  const metresPerDegLat = EARTH_RADIUS * DEG;
  const metresPerDegLon = metresPerDegLat * Math.cos(origin.lat * DEG);
  return ({ lat, lon }) => [
    (lon - origin.lon) * metresPerDegLon,
    (lat - origin.lat) * metresPerDegLat,
  ];
}

export function createUnprojection(origin: LatLon): (point: Vec2) => LatLon {
  const metresPerDegLat = EARTH_RADIUS * DEG;
  const metresPerDegLon = metresPerDegLat * Math.cos(origin.lat * DEG);
  return ([x, y]) => ({
    lat: origin.lat + y / metresPerDegLat,
    lon: origin.lon + x / metresPerDegLon,
  });
}

export function round1(value: number): number {
  return Math.round(value * 10) / 10 || 0;
}

export function roundPoints(points: Vec2[]): Vec2[] {
  return dedupeConsecutive(points.map(([x, y]) => [round1(x), round1(y)]));
}

const samePoint = (a: Vec2, b: Vec2): boolean => a[0] === b[0] && a[1] === b[1];

export function dedupeConsecutive(points: Vec2[]): Vec2[] {
  return points.filter((p, i) => i === 0 || !samePoint(p, points[i - 1]!));
}

export function openRing(ring: Vec2[]): Vec2[] {
  const points = dedupeConsecutive(ring);
  while (points.length > 1 && samePoint(points[0]!, points[points.length - 1]!)) points.pop();
  return points;
}

export function signedArea(ring: Vec2[]): number {
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const [ax, ay] = ring[i]!;
    const [bx, by] = ring[(i + 1) % ring.length]!;
    sum += ax * by - bx * ay;
  }
  return sum / 2;
}

export function counterClockwise(ring: Vec2[]): Vec2[] {
  return signedArea(ring) < 0 ? [...ring].reverse() : ring;
}

interface ClipEdge {
  inside: (p: Vec2) => boolean;
  cut: (a: Vec2, b: Vec2) => Vec2;
}

function atX(a: Vec2, b: Vec2, x: number): Vec2 {
  return [x, a[1] + ((x - a[0]) / (b[0] - a[0])) * (b[1] - a[1])];
}

function atY(a: Vec2, b: Vec2, y: number): Vec2 {
  return [a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]), y];
}

function clipEdges(rect: Rect): ClipEdge[] {
  return [
    { inside: (p) => p[0] >= rect.minX, cut: (a, b) => atX(a, b, rect.minX) },
    { inside: (p) => p[0] <= rect.maxX, cut: (a, b) => atX(a, b, rect.maxX) },
    { inside: (p) => p[1] >= rect.minY, cut: (a, b) => atY(a, b, rect.minY) },
    { inside: (p) => p[1] <= rect.maxY, cut: (a, b) => atY(a, b, rect.maxY) },
  ];
}

export function clipPolygon(ring: Vec2[], rect: Rect): Vec2[] {
  let output = ring;
  for (const edge of clipEdges(rect)) {
    const input = output;
    output = [];
    for (let i = 0; i < input.length; i++) {
      const current = input[i]!;
      const previous = input[(i + input.length - 1) % input.length]!;
      if (edge.inside(current)) {
        if (!edge.inside(previous)) output.push(edge.cut(previous, current));
        output.push(current);
      } else if (edge.inside(previous)) {
        output.push(edge.cut(previous, current));
      }
    }
  }
  return openRing(output);
}

function clipSegment(a: Vec2, b: Vec2, rect: Rect): { t0: number; t1: number } | null {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  let t0 = 0;
  let t1 = 1;
  const checks: [number, number][] = [
    [-dx, a[0] - rect.minX],
    [dx, rect.maxX - a[0]],
    [-dy, a[1] - rect.minY],
    [dy, rect.maxY - a[1]],
  ];
  for (const [p, q] of checks) {
    if (p === 0) {
      if (q < 0) return null;
      continue;
    }
    const t = q / p;
    if (p < 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);
    if (t0 > t1) return null;
  }
  return { t0, t1 };
}

const lerp = (a: Vec2, b: Vec2, t: number): Vec2 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
];

export function clipPolyline(points: Vec2[], rect: Rect): Vec2[][] {
  const pieces: Vec2[][] = [];
  let current: Vec2[] = [];
  const flush = (): void => {
    const piece = dedupeConsecutive(current);
    if (piece.length >= 2) pieces.push(piece);
    current = [];
  };
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const clipped = clipSegment(a, b, rect);
    if (!clipped) {
      flush();
      continue;
    }
    if (current.length === 0) current.push(lerp(a, b, clipped.t0));
    current.push(lerp(a, b, clipped.t1));
    if (clipped.t1 < 1) flush();
  }
  flush();
  return pieces;
}

export function closestPointOnSegment(p: Vec2, a: Vec2, b: Vec2): Vec2 {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lengthSq = dx * dx + dy * dy;
  if (lengthSq === 0) return a;
  const t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lengthSq;
  return lerp(a, b, Math.max(0, Math.min(1, t)));
}

const distance = (a: Vec2, b: Vec2): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function simplify(points: Vec2[], tolerance: number): Vec2[] {
  if (points.length <= 2) return points;
  const keep = new Array<boolean>(points.length).fill(false);
  keep[0] = true;
  keep[points.length - 1] = true;
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length > 0) {
    const [first, last] = stack.pop()!;
    let farthest = -1;
    let farthestDistance = tolerance;
    for (let i = first + 1; i < last; i++) {
      const p = points[i]!;
      const d = distance(p, closestPointOnSegment(p, points[first]!, points[last]!));
      if (d > farthestDistance) {
        farthest = i;
        farthestDistance = d;
      }
    }
    if (farthest === -1) continue;
    keep[farthest] = true;
    stack.push([first, farthest], [farthest, last]);
  }
  return points.filter((_, i) => keep[i]);
}

export function simplifyRing(ring: Vec2[], tolerance: number): Vec2[] {
  if (ring.length === 0) return ring;
  return openRing(simplify([...ring, ring[0]!], tolerance));
}

export function assembleRings(chains: Vec2[][]): { rings: Vec2[][]; unclosed: number } {
  const pool = chains.filter((chain) => chain.length >= 2);
  const rings: Vec2[][] = [];
  let unclosed = 0;
  while (pool.length > 0) {
    const ring = [...pool.shift()!];
    while (!samePoint(ring[0]!, ring[ring.length - 1]!)) {
      const end = ring[ring.length - 1]!;
      const index = pool.findIndex(
        (chain) => samePoint(chain[0]!, end) || samePoint(chain[chain.length - 1]!, end),
      );
      if (index === -1) break;
      const [next] = pool.splice(index, 1);
      const oriented = samePoint(next![0]!, end) ? next! : [...next!].reverse();
      ring.push(...oriented.slice(1));
    }
    if (samePoint(ring[0]!, ring[ring.length - 1]!)) rings.push(openRing(ring));
    else unclosed++;
  }
  return { rings, unclosed };
}

export function samplePolyline(points: Vec2[], spacing: number): Vec2[] {
  const samples: Vec2[] = [];
  let next = spacing / 2;
  let travelled = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const length = distance(a, b);
    while (next <= travelled + length) {
      samples.push(lerp(a, b, (next - travelled) / length));
      next += spacing;
    }
    travelled += length;
  }
  return samples;
}

export function polylineLength(points: readonly Vec2[]): number {
  return points.slice(1).reduce((sum, p, i) => sum + distance(points[i]!, p), 0);
}

export function trimPolyline(points: readonly Vec2[], start: number, end: number): Vec2[] {
  const to = polylineLength(points) - end;
  const trimmed: Vec2[] = [];
  let travelled = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const length = distance(a, b);
    const next = travelled + length;
    if (next > start && travelled < to) {
      if (trimmed.length === 0) trimmed.push(lerp(a, b, Math.max(0, start - travelled) / length));
      trimmed.push(lerp(a, b, Math.min(length, to - travelled) / length));
    }
    travelled = next;
  }
  return trimmed;
}
