import type { Area } from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import { WATER_LIFT } from "./cityGeometry.ts";
import { waterSurface } from "./waterSurface.ts";

const square = (kind: Area["kind"], size: number): Area => ({
  kind,
  polygon: [
    [0, 0],
    [size, 0],
    [size, size],
    [0, size],
  ],
});

const surface = { waterLevel: (polygon: readonly unknown[]) => polygon.length + 1 };

describe("waterSurface", () => {
  describe("inside a water area", () => {
    it("is that area's level plus the lift", () => {
      const at = waterSurface([square("water", 10)], surface, 0);
      expect(at(5, 5)).toBeCloseTo(5 + WATER_LIFT, 6);
    });
  });

  describe("outside every water area", () => {
    it("is the sea level plus the lift", () => {
      const at = waterSurface([square("water", 10), square("park", 50)], surface, 2);
      expect(at(30, 30)).toBeCloseTo(2 + WATER_LIFT, 6);
    });
  });
});
