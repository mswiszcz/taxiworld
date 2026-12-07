import { BufferAttribute, BufferGeometry, Color } from "three";
import type { Vec2 } from "@taxiworld/shared";
import { lerp, offsetEdges } from "../cityMath.ts";
import { NO_ATLAS, WALL_SURFACE, type WallSurface } from "../facades.ts";

export type Span = readonly [from: number, to: number];

export const PLAIN: [number, number] = [NO_ATLAS, NO_ATLAS];

export const planUv = ([x, y]: Vec2): [number, number] => [x, -y];

export function slabRing(
  ring: readonly Vec2[],
  spans: readonly Span[][],
  overhang: number,
): Vec2[] {
  return overhangRing(
    ring,
    spans.map((open) => (open.length === 0 ? 0 : overhang)),
  );
}

export function slabPieces(
  ring: readonly Vec2[],
  outer: readonly Vec2[],
  spans: readonly Span[][],
): [Vec2, Vec2, Vec2, Vec2][] {
  const between = (p: Vec2, q: Vec2, t: number): Vec2 => [lerp(p[0], q[0], t), lerp(p[1], q[1], t)];
  return spans.flatMap((open, i) => {
    const j = (i + 1) % ring.length;
    const [oa, ob, ra, rb] = [outer[i]!, outer[j]!, ring[i]!, ring[j]!];
    return open.map(([from, to]): [Vec2, Vec2, Vec2, Vec2] => [
      between(oa, ob, from),
      between(oa, ob, to),
      between(ra, rb, from),
      between(ra, rb, to),
    ]);
  });
}

export function overhangRing(ring: readonly Vec2[], overhangs: readonly number[]): Vec2[] {
  const n = ring.length;
  return offsetEdges(ring, overhangs).map((corner, i) => {
    const [x, y] = ring[i]!;
    const limit = Math.SQRT2 * Math.max(overhangs[i]!, overhangs[(i - 1 + n) % n]!);
    const reach = Math.hypot(corner[0] - x, corner[1] - y);
    if (reach <= limit) return corner;
    return [x + ((corner[0] - x) * limit) / reach, y + ((corner[1] - y) * limit) / reach];
  });
}

export const faceUv = (span: number, from: number, to: number): [number, number][] => [
  [0, from],
  [span, from],
  [span, to],
  [0, to],
];

export const FLAT_UV: [number, number][] = [
  [0, 0],
  [0, 0],
  [0, 0],
  [0, 0],
];

export interface Quad {
  corners: [number, number, number][];
  uv: [number, number][];
  color: Color;
  facade: [number, number];
  surface?: WallSurface;
}

export function quadGeometry(quads: readonly Quad[]): BufferGeometry | undefined {
  if (quads.length === 0) return undefined;
  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const facades: number[] = [];
  const surfaces: number[] = [];
  for (const quad of quads) {
    for (const k of quad.corners.length === 3 ? [0, 1, 2] : [0, 1, 2, 0, 2, 3]) {
      positions.push(...quad.corners[k]!);
      uvs.push(...quad.uv[k]!);
      colors.push(quad.color.r, quad.color.g, quad.color.b);
      facades.push(...quad.facade);
      surfaces.push(quad.surface ?? WALL_SURFACE.plain);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2));
  geometry.setAttribute("color", new BufferAttribute(new Float32Array(colors), 3));
  geometry.setAttribute("facade", new BufferAttribute(new Float32Array(facades), 2));
  geometry.setAttribute("wallSurface", new BufferAttribute(new Float32Array(surfaces), 1));
  geometry.computeVertexNormals();
  return geometry;
}

export function boxQuads(
  ring: readonly Vec2[],
  feet: readonly number[],
  high: number,
  start: number,
  color: Color,
  surface: WallSurface,
): { sides: Quad[]; top: Quad } {
  const at = ([px, py]: Vec2, h: number): [number, number, number] => [px, h, -py];
  const sides = ring.map((a, i): Quad => {
    const j = (i + 1) % ring.length;
    const b = ring[j]!;
    const span = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return {
      corners: [at(a, feet[i]!), at(b, feet[j]!), at(b, high), at(a, high)],
      uv: [
        [0, feet[i]! - start],
        [span, feet[j]! - start],
        [span, high - start],
        [0, high - start],
      ],
      color,
      facade: PLAIN,
      surface,
    };
  });
  const top: Quad = {
    corners: ring.map((p) => at(p, high)),
    uv: ring.map(planUv),
    color: color.clone().multiplyScalar(0.85),
    facade: PLAIN,
    surface,
  };
  return { sides, top };
}

export function clipSpans(current: readonly Span[], allowed: readonly Span[]): Span[] {
  return current.flatMap(([from, to]) =>
    allowed.flatMap(([low, high]): Span[] => {
      const [start, end] = [Math.max(from, low), Math.min(to, high)];
      return end - start > 1e-6 ? [[start, end]] : [];
    }),
  );
}
