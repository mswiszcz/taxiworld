import { Color } from "three";
import { describe, expect, it } from "vitest";
import { ATLAS_ROWS } from "../facades.ts";
import { louvreFace, type BoxFace } from "./louvres.ts";

const face = (overrides: Partial<BoxFace> = {}): BoxFace => ({
  a: [0, 0],
  b: [0, 3.6],
  base: 20,
  top: 22.8,
  color: new Color("#CFC8BB"),
  ...overrides,
});

describe("louvreFace", () => {
  describe("when the face is too narrow", () => {
    it("gives no louvre", () => {
      expect(louvreFace(face({ b: [0, 1.4] }))).toBeUndefined();
    });
  });

  describe("when the face is too short", () => {
    it("gives no louvre", () => {
      expect(louvreFace(face({ top: 22.1 }))).toBeUndefined();
    });
  });

  describe("with a box side that qualifies", () => {
    const quad = louvreFace(face())!;

    it("spans the side from base to top", () => {
      expect(quad.corners).toEqual([
        [0, 20, -0],
        [0, 20, -3.6],
        [0, 22.8, -3.6],
        [0, 22.8, -0],
      ]);
    });

    it("stretches one bay over the side", () => {
      expect(quad.uv).toEqual([
        [0, 0],
        [4, 0],
        [4, expect.closeTo(2.8)],
        [0, expect.closeTo(2.8)],
      ]);
    });

    it("uses the louvre row", () => {
      expect(quad.facade[0]).toBe(ATLAS_ROWS.louvre);
    });
  });

  describe("with a side wider than a bay", () => {
    it("starts the bay a margin in", () => {
      const quad = louvreFace(face({ b: [6, 0] }))!;
      expect(quad.uv.map(([u]) => u)).toEqual([-1, 5, 5, -1]);
    });
  });
});
