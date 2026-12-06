import { describe, expect, it } from "vitest";
import { PROP_BODIES, PropGrid } from "./propHits.ts";
import { RAIL_PITCH } from "./junctionFurniture.ts";
import { SCATTER_KINDS } from "./scatter.ts";

describe("PropGrid", () => {
  describe.each(SCATTER_KINDS)("with a %s", (kind) => {
    const grid = new PropGrid(
      [{ kind, position: [10, 20], heading: 0 }],
      () => 0,
      () => 1,
    );

    it("is hit by a cab driving into it", () => {
      expect(grid.hits({ x: 10, y: 20.5, z: 0.5, radius: 1.5 })).toEqual([0]);
    });

    it("is missed by a cab passing well clear", () => {
      expect(grid.hits({ x: 20, y: 20, z: 0.5, radius: 1.5 })).toEqual([]);
    });

    it("is missed by a cab flying above it", () => {
      expect(grid.hits({ x: 10, y: 20, z: 30, radius: 1.5 })).toEqual([]);
    });
  });

  describe("with a run of guard rails", () => {
    const run = new PropGrid(
      [-1, 0, 1].map((slot) => ({
        kind: "guard_rail" as const,
        position: [slot * RAIL_PITCH, 0] as [number, number],
        heading: 0,
      })),
      () => 0,
      () => 1,
    );

    it.each([1.9, 2.1, 2.2])("breaks one piece for a cab of radius %s", (radius) => {
      expect(run.hits({ x: 0, y: 0, z: 0.5, radius })).toEqual([1]);
    });
  });

  describe("with instances of different sizes", () => {
    const RADIUS = 1.5;
    const edge = RADIUS * 0.75 + PROP_BODIES.tree_round.hitRadius;
    const hitAt = (size: number, distance: number, z = 0.5) =>
      new PropGrid(
        [{ kind: "tree_round", position: [0, 0], heading: 0 }],
        () => 0,
        () => size,
      ).hits({ x: distance, y: 0, z, radius: RADIUS }).length > 0;

    it("hits a grown tree where a standard one is missed", () => {
      expect(hitAt(1, edge * 1.05)).toBe(false);
      expect(hitAt(1.2, edge * 1.05)).toBe(true);
    });

    it("misses a shrunk tree where a standard one is hit", () => {
      expect(hitAt(1, edge * 0.97)).toBe(true);
      expect(hitAt(0.85, edge * 0.97)).toBe(false);
    });

    it("clips a grown tree from a height a standard one clears", () => {
      const above = PROP_BODIES.tree_round.height * 1.1;
      expect(hitAt(1, 0, above)).toBe(false);
      expect(hitAt(1.2, 0, above)).toBe(true);
    });
  });
});
