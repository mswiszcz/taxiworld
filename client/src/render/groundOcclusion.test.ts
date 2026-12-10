import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { pointInPolygon, type Vec2 } from "@taxiworld/shared";
import { SKIRT_LIFT, groundOcclusionGeometry } from "./groundOcclusion.ts";

const square: Vec2[] = [
  [0, 0],
  [10, 0],
  [10, 10],
  [0, 10],
];
const slope = (x: number) => x * 0.1;

describe("groundOcclusionGeometry", () => {
  const geometry = groundOcclusionGeometry([{ footprint: square }], slope)!;
  const position = geometry.getAttribute("position");
  const color = geometry.getAttribute("color");

  it("stays outside the footprint", () => {
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i);
      const y = -position.getZ(i);
      const inside = pointInPolygon(x, y, square) && x > 0.01 && x < 9.99 && y > 0.01 && y < 9.99;
      expect(inside).toBe(false);
    }
  });

  it("drapes on the ground", () => {
    for (let i = 0; i < position.count; i++) {
      expect(position.getY(i)).toBeCloseTo(slope(position.getX(i)) + SKIRT_LIFT, 5);
    }
  });

  it("fades out away from the wall", () => {
    const wall = (i: number) =>
      Math.min(
        Math.abs(position.getX(i)),
        Math.abs(position.getX(i) - 10),
        Math.abs(position.getZ(i)),
        Math.abs(position.getZ(i) + 10),
      );
    const touching = [...Array(position.count).keys()].filter((i) => wall(i) < 1e-6);
    const far = [...Array(position.count).keys()].filter((i) => wall(i) > 1);
    expect(Math.min(...touching.map((i) => color.getW(i)))).toBeGreaterThan(0.2);
    expect(Math.max(...far.map((i) => color.getW(i)))).toBeLessThan(0.05);
  });

  it("faces the sky", () => {
    const index = geometry.getIndex()!;
    const [a, b, c] = [0, 1, 2].map((k) =>
      new Vector3().fromBufferAttribute(position, index.getX(k)),
    );
    const normal = b!.clone().sub(a!).cross(c!.clone().sub(a!));
    expect(normal.y).toBeGreaterThan(0);
  });

  describe("with a clockwise footprint", () => {
    it("still faces the sky", () => {
      const clockwise = groundOcclusionGeometry([{ footprint: [...square].reverse() }], slope)!;
      const p = clockwise.getAttribute("position");
      const index = clockwise.getIndex()!;
      const [a, b, c] = [0, 1, 2].map((k) => new Vector3().fromBufferAttribute(p, index.getX(k)));
      expect(b!.clone().sub(a!).cross(c!.clone().sub(a!)).y).toBeGreaterThan(0);
    });
  });

  describe("without usable footprints", () => {
    it("builds nothing", () => {
      const line: Vec2[] = [
        [0, 0],
        [1, 1],
      ];
      expect(groundOcclusionGeometry([{ footprint: line }], slope)).toBeUndefined();
    });
  });

  describe("with simple detail", () => {
    it("stays outside the footprint with fewer triangles than full", () => {
      const simple = groundOcclusionGeometry([{ footprint: square }], slope, "simple")!;
      expect(simple.getIndex()!.count).toBeLessThan(geometry.getIndex()!.count);
      const p = simple.getAttribute("position");
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i);
        const y = -p.getZ(i);
        const inside = pointInPolygon(x, y, square) && x > 0.01 && x < 9.99 && y > 0.01 && y < 9.99;
        expect(inside).toBe(false);
      }
    });
  });
});
