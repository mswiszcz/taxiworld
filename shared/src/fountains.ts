import type { Area, Vec2 } from "./city.ts";

export interface FountainSpot {
  position: Vec2;
  scale: number;
  water: Area;
}

const FOUNTAIN_MAX_AREA = 1500;
const FOUNTAIN_MIN_AREA = 20;
const FOUNTAIN_REFERENCE_SPAN = 14;
const DEFAULT_CURB_OUT = 0.5;
const MAX_MITER_SCALE = 1.35;
const MIN_MITER_DOT = 0.55;

function signedArea(ring: readonly Vec2[]): number {
  let area = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[j]!;
    const b = ring[i]!;
    area += a[0] * b[1] - b[0] * a[1];
  }
  return area * 0.5;
}

function ringCentroid(ring: readonly Vec2[]): Vec2 {
  if (ring.length === 0) return [0, 0];
  let cx = 0;
  let cy = 0;
  for (const [x, y] of ring) {
    cx += x;
    cy += y;
  }
  return [cx / ring.length, cy / ring.length];
}

function inPolygon(x: number, y: number, polygon: readonly Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i]![0];
    const yi = polygon[i]![1];
    const xj = polygon[j]![0];
    const yj = polygon[j]![1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function borderedByPlaza(ring: readonly Vec2[], centre: Vec2, plazas: readonly Area[]): boolean {
  if (plazas.some((plaza) => inPolygon(centre[0], centre[1], plaza.polygon))) return true;
  let hits = 0;
  for (const [x, y] of ring) {
    const dx = x - centre[0];
    const dy = y - centre[1];
    const len = Math.hypot(dx, dy);
    if (len < 1e-4) continue;
    const ox = x + (dx / len) * 0.8;
    const oy = y + (dy / len) * 0.8;
    if (plazas.some((plaza) => inPolygon(ox, oy, plaza.polygon))) hits++;
  }
  return ring.length > 0 && hits * 2 >= ring.length;
}

/** Identify plaza-enclosed fountain basins eligible for fountain sculptures and curb collision. */
export function fountainSpots(areas: readonly Area[]): FountainSpot[] {
  const plazas = areas.filter((area) => area.kind === "plaza");
  return areas.flatMap((area) => {
    if (area.kind !== "water") return [];
    const size = Math.abs(signedArea(area.polygon));
    if (size > FOUNTAIN_MAX_AREA || size < FOUNTAIN_MIN_AREA) return [];
    const centre = ringCentroid(area.polygon);
    if (!borderedByPlaza(area.polygon, centre, plazas)) return [];
    const span = Math.sqrt(size);
    const scale = Math.min(1.6, Math.max(0.6, span / FOUNTAIN_REFERENCE_SPAN));
    return [{ position: centre, scale, water: area }];
  });
}

function edgeNormal(a: Vec2, b: Vec2): Vec2 {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy);
  return len > 1e-6 ? [-dy / len, dx / len] : [0, 0];
}

/** Build the outward mitered stone-curb outer polygon matching the rendered fountain basin rim. */
export function fountainCurbPolygon(polygon: readonly Vec2[], out = DEFAULT_CURB_OUT): Vec2[] {
  let ring: Vec2[] = [];
  for (const p of polygon) {
    const prev = ring.at(-1);
    if (!prev || Math.hypot(p[0] - prev[0], p[1] - prev[1]) > 1e-4) ring.push([p[0], p[1]]);
  }
  if (
    ring.length > 2 &&
    Math.hypot(ring[0]![0] - ring.at(-1)![0], ring[0]![1] - ring.at(-1)![1]) <= 1e-4
  ) {
    ring.pop();
  }
  if (ring.length < 3) return [];
  if (signedArea(ring) < 0) ring = ring.reverse();

  const n = ring.length;
  const curb: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    const p = ring[i]!;
    const prev = ring[(i - 1 + n) % n]!;
    const next = ring[(i + 1) % n]!;
    const n1 = edgeNormal(prev, p);
    const n2 = edgeNormal(p, next);
    const sx = n1[0] + n2[0];
    const sy = n1[1] + n2[1];
    const sl = Math.hypot(sx, sy);
    const [nx, ny] = sl > 1e-6 ? [sx / sl, sy / sl] : Math.hypot(n2[0], n2[1]) > 1e-6 ? n2 : n1;
    const dot = nx * n2[0] + ny * n2[1];
    const scale = Math.min(MAX_MITER_SCALE, 1 / Math.max(MIN_MITER_DOT, dot));
    curb.push([p[0] - nx * out * scale, p[1] - ny * out * scale]);
  }
  return curb;
}
