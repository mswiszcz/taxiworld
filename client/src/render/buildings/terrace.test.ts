import { describe, expect, it } from "vitest";
import type { Vec2 } from "@taxiworld/shared";
import { terraceSlices } from "./terrace.ts";

function square(x: number, y: number, size: number): [number, number][] {
  return [
    [x, y],
    [x + size, y],
    [x + size, y + size],
    [x, y + size],
  ];
}

describe("terraceSlices", () => {
  const along = new Set([0]);
  const street = (ring: readonly Vec2[]) => ring.map((_, i) => along.has(i));
  const area = (ring: readonly Vec2[]) =>
    ring.reduce((sum, [x, y], i) => {
      const [nx, ny] = ring[(i + 1) % ring.length]!;
      return sum + (x * ny - nx * y) / 2;
    }, 0);

  it("keeps a gentle frontage whole", () => {
    const ring = square(0, 0, 20);
    expect(terraceSlices(ring, street(ring), () => 0)).toHaveLength(1);
  });

  it("splits a steep frontage into steps", () => {
    const ring = square(0, 0, 40);
    const slices = terraceSlices(ring, street(ring), (x) => x * 0.1);
    expect(slices).toHaveLength(4);
    expect(slices.reduce((sum, slice) => sum + area(slice.ring), 0)).toBeCloseTo(1600);
  });

  describe("with a concave footprint", () => {
    it("cuts each wing into its own piece", () => {
      const ring: Vec2[] = [
        [0, 0],
        [40, 0],
        [40, 30],
        [30, 30],
        [30, 10],
        [10, 10],
        [10, 30],
        [0, 30],
      ];
      const slices = terraceSlices(ring, street(ring), (x) => x * 0.1);
      expect(slices.every((slice) => area(slice.ring) > 0)).toBe(true);
      expect(slices.reduce((sum, slice) => sum + area(slice.ring), 0)).toBeCloseTo(800);
      expect(slices.every((slice) => slice.edges.filter((edge) => edge < 0).length <= 2)).toBe(
        true,
      );
    });
  });
});
