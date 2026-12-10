import { BufferAttribute, BufferGeometry } from "three";
import type { Building, Vec2 } from "@taxiworld/shared";
import { cleanRing, offsetRing, signedArea } from "./cityMath.ts";
import { GROUND_OCCLUSION, contactOcclusion } from "./occlusion.ts";

export const SKIRT_LIFT = 0.05;
export const GROUND_LAYERS = {
  areas: 1,
  occlusion: 2,
  roads: 3,
  markings: 4,
  contact: 5,
  route: 6,
} as const;

export type GroundOcclusionDetail = "full" | "simple";

const SETTINGS: Record<
  GroundOcclusionDetail,
  { step: number; rings: readonly number[]; alphas: readonly number[] }
> = {
  full: {
    step: 6,
    rings: [0, 0.4, 1].map((t) => t * GROUND_OCCLUSION.reach),
    alphas: [0, 0.4, 1].map(
      (t) => 1 - contactOcclusion(t * GROUND_OCCLUSION.reach, GROUND_OCCLUSION),
    ),
  },
  simple: {
    step: 14,
    rings: [0, 1].map((t) => t * GROUND_OCCLUSION.reach),
    alphas: [0, 1].map((t) => 1 - contactOcclusion(t * GROUND_OCCLUSION.reach, GROUND_OCCLUSION)),
  },
};

type HeightAt = (x: number, y: number) => number;

export function groundOcclusionGeometry(
  buildings: readonly Pick<Building, "footprint">[],
  heightAt: HeightAt,
  detail: GroundOcclusionDetail = "full",
): BufferGeometry | undefined {
  const { step, rings: distances, alphas } = SETTINGS[detail];
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  for (const building of buildings) {
    let ring = cleanRing(building.footprint);
    if (ring.length < 3) continue;
    if (signedArea(ring) < 0) ring = ring.reverse();
    const rings = distances.map((distance) => (distance === 0 ? ring : offsetRing(ring, distance)));
    for (let i = 0; i < ring.length; i++) {
      const j = (i + 1) % ring.length;
      const length = Math.hypot(ring[j]![0] - ring[i]![0], ring[j]![1] - ring[i]![1]);
      const steps = Math.max(1, Math.ceil(length / step));
      const base = positions.length / 3;
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        rings.forEach((band, k) => {
          const [x, y] = lerp(band[i]!, band[j]!, t);
          positions.push(x, heightAt(x, y) + SKIRT_LIFT, -y);
          colors.push(0, 0, 0, alphas[k]!);
        });
      }
      const stride = rings.length;
      for (let s = 0; s < steps; s++) {
        for (let k = 0; k < stride - 1; k++) {
          const a = base + s * stride + k;
          const b = a + stride;
          indices.push(a, a + 1, b, b, a + 1, b + 1);
        }
      }
    }
  }
  if (indices.length === 0) return undefined;
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute("color", new BufferAttribute(new Float32Array(colors), 4));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  return geometry;
}

function lerp(a: Vec2, b: Vec2, t: number): Vec2 {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}
