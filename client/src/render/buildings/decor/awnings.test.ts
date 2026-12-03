import { describe, expect, it } from "vitest";
import { streetFacingEdges } from "./awnings.ts";

function square(x: number, y: number, size: number): [number, number][] {
  return [
    [x, y],
    [x + size, y],
    [x + size, y + size],
    [x, y + size],
  ];
}

describe("streetFacingEdges", () => {
  it("picks walls whose outside is a street", () => {
    const edges = streetFacingEdges(square(0, 0, 10), (_x, y) => y < 0);
    expect(edges).toEqual([
      [
        [0, 0],
        [10, 0],
      ],
    ]);
  });

  describe("with short walls", () => {
    it("skips them", () => {
      expect(streetFacingEdges(square(0, 0, 3), () => true)).toEqual([]);
    });
  });

  describe("with a party wall", () => {
    it("skips it", () => {
      expect(streetFacingEdges(square(0, 0, 10), (_x, y) => y < 0, new Set([0]))).toEqual([]);
    });
  });
});
