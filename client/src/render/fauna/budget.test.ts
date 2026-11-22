import { describe, expect, it } from "vitest";
import { nearest } from "./budget.ts";

const points: [number, number][] = [
  [50, 0],
  [10, 0],
  [200, 0],
  [30, 0],
];

describe("nearest", () => {
  it("orders by distance", () => {
    expect(nearest(points, (p) => p, 0, 0, 100, 10)).toEqual([
      [10, 0],
      [30, 0],
      [50, 0],
    ]);
  });

  it("caps the count", () => {
    expect(nearest(points, (p) => p, 0, 0, 100, 2)).toHaveLength(2);
  });

  it("hides anything beyond the radius", () => {
    expect(nearest(points, (p) => p, 0, 0, 5, 10)).toEqual([]);
  });

  describe("without anything", () => {
    it("returns nothing", () => {
      expect(nearest([], (p: [number, number]) => p, 0, 0, 100, 10)).toEqual([]);
    });
  });
});
