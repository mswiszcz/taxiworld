import { describe, expect, it } from "vitest";
import { PropGrid } from "./propHits.ts";
import { SCATTER_KINDS } from "./scatter.ts";

describe("PropGrid", () => {
  describe.each(SCATTER_KINDS)("with a %s", (kind) => {
    const grid = new PropGrid([{ kind, position: [10, 20], heading: 0 }], () => 0);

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
});
