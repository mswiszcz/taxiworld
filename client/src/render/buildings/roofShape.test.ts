import { describe, expect, it } from "vitest";
import { pointInPolygon, type Vec2 } from "@taxiworld/shared";
import { roofOutline } from "./roofShape.ts";

describe("roofOutline", () => {
  const house: Vec2[] = [
    [0, 0],
    [6, 0],
    [6, 12],
    [0, 12],
  ];

  it("insets every open wall", () => {
    const roof = roofOutline(house, new Set(), "mansard")!;
    for (const [x, y] of roof.ring) {
      expect(Math.min(x, 6 - x, y, 12 - y)).toBeGreaterThan(0.5);
    }
  });

  it("stays inside the footprint", () => {
    const roof = roofOutline(house, new Set(), "pitched")!;
    expect(roof.ring.every(([x, y]) => pointInPolygon(x, y, house))).toBe(true);
    expect(roof.rise).toBeGreaterThan(1);
  });

  describe("with party walls", () => {
    it("keeps gable ends on them", () => {
      const roof = roofOutline(house, new Set([1, 3]), "pitched")!;
      const xs = roof.ring.map(([x]) => x);
      expect(Math.min(...xs)).toBeCloseTo(0);
      expect(Math.max(...xs)).toBeCloseTo(6);
    });
  });

  describe("with a flat roof", () => {
    it("adds nothing", () => {
      expect(roofOutline(house, new Set(), "flat")).toBeUndefined();
    });
  });

  describe("with a sliver corner", () => {
    it("adds nothing", () => {
      const sliver: Vec2[] = [
        [0, 0],
        [11.4, 7.6],
        [1, 23.4],
        [1.9, 24],
        [0, 26.9],
      ];
      expect(roofOutline(sliver, new Set(), "mansard")).toBeUndefined();
    });
  });

  describe("with a small triangle", () => {
    it("keeps every edge facing its wall", () => {
      const triangle: Vec2[] = [
        [0, 0],
        [3.2, -6.1],
        [14.9, 0],
      ];
      const roof = roofOutline(triangle, new Set(), "pitched")!;
      triangle.forEach(([ax, ay], i) => {
        const [bx, by] = triangle[(i + 1) % 3]!;
        const [px, py] = roof.ring[i]!;
        const [qx, qy] = roof.ring[(i + 1) % 3]!;
        expect((qx - px) * (bx - ax) + (qy - py) * (by - ay)).toBeGreaterThan(0);
      });
    });
  });

  describe("with only party walls", () => {
    it("adds nothing", () => {
      expect(roofOutline(house, new Set([0, 1, 2, 3]), "pitched")).toBeUndefined();
    });
  });

  describe("with a concave footprint", () => {
    it("keeps the roof inside", () => {
      const ell: Vec2[] = [
        [0, 0],
        [10, 0],
        [10, 4],
        [4, 4],
        [4, 10],
        [0, 10],
      ];
      const roof = roofOutline(ell, new Set(), "pitched")!;
      expect(roof.ring.every(([x, y]) => pointInPolygon(x, y, ell))).toBe(true);
    });
  });
});
