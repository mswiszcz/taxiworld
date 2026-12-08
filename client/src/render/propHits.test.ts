import { describe, expect, it } from "vitest";
import { PROP_BODIES, PropGrid } from "./propHits.ts";
import { SCATTER_KINDS, scatterStreetLife } from "./scatter.ts";
import { GROUND_COVER } from "./vegetation.ts";
import type { ZebraCrossing } from "./streetMarkings.ts";
import { emptyScatterCity, openWorld } from "./scatterWorlds.ts";

describe("PropGrid", () => {
  describe.each([...GROUND_COVER])("with ground cover %s", (kind) => {
    it("lets a cab drive through", () => {
      const grid = new PropGrid(
        [{ kind, position: [10, 20], heading: 0 }],
        () => 0,
        () => 1,
      );
      expect(grid.hits({ x: 10, y: 20, z: 0.2, radius: 1.5 })).toEqual([]);
    });

    it("lets a walker step through", () => {
      const grid = new PropGrid(
        [{ kind, position: [10, 20], heading: 0 }],
        () => 0,
        () => 1,
      );
      expect(grid.blocks(10, 20, 0.3)).toBe(false);
    });
  });

  describe.each(SCATTER_KINDS.filter((kind) => !GROUND_COVER.has(kind)))("with a %s", (kind) => {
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
    const zebra: ZebraCrossing = { centre: [0, 0], tangent: [1, 0], kerbs: [-4, 4], bridge: false };
    const placed = scatterStreetLife(emptyScatterCity, openWorld, 1, [], [zebra])
      .filter(({ kind, position }) => kind === "guard_rail" && position[0] > 0 && position[1] > 0)
      .sort((a, b) => a.position[0] - b.position[0])
      .slice(0, 3);
    const run = new PropGrid(
      placed,
      () => 0,
      () => 1,
    );
    const [middle] = placed.slice(1);

    it("is a run of three", () => {
      expect(placed).toHaveLength(3);
    });

    it.each([1.9, 2.1, 2.2])("breaks one piece for a cab of radius %s", (radius) => {
      const [x, y] = middle!.position;
      expect(run.hits({ x, y, z: 0.5, radius })).toEqual([1]);
    });

    describe("with someone on foot", () => {
      const WALKER = 0.4;
      const [first, second] = placed.map(({ position }) => position);
      const joint = { x: (first![0] + second![0]) / 2, y: (first![1] + second![1]) / 2 };
      const heading = middle!.heading;

      it("keeps them out of the joint between pieces", () => {
        expect(run.blocks(joint.x, joint.y, WALKER)).toBe(true);
      });

      it("lets them stand a stride beside the run", () => {
        const x = joint.x - Math.sin(heading);
        const y = joint.y + Math.cos(heading);
        expect(run.blocks(x, y, WALKER)).toBe(false);
      });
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

    describe("with someone on foot", () => {
      const WALKER = 0.5;
      const blocksAt = (size: number, distance: number) =>
        new PropGrid(
          [{ kind: "tree_round", position: [0, 0], heading: 0 }],
          () => 0,
          () => size,
        ).blocks(distance, 0, WALKER);
      const reach = WALKER + PROP_BODIES.tree_round.hitRadius;

      it("keeps them off a grown tree's trunk", () => {
        expect(blocksAt(1, reach * 1.05)).toBe(false);
        expect(blocksAt(1.2, reach * 1.05)).toBe(true);
      });

      it("lets them past a shrunk tree", () => {
        expect(blocksAt(1, reach * 0.97)).toBe(true);
        expect(blocksAt(0.85, reach * 0.97)).toBe(false);
      });
    });
  });
});
