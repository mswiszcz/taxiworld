import { describe, expect, it } from "vitest";
import { ATLAS_FILL, checkAtlasCells, type AtlasLayout, type Surface } from "./atlasCells.ts";
import type { Image } from "./imageDiff.ts";

const SIZE = 16;
const LAYOUT: AtlasLayout = { crate: { x: 2, y: 4, side: 8, uvCentre: [6, 7] } };

function atlas(paint: (x: number, y: number) => number[]): Image {
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) data.set(paint(x, y), (y * SIZE + x) * 4);
  }
  return { width: SIZE, height: SIZE, data };
}

const fill = [...ATLAS_FILL, 255];
const brown = [120, 80, 40, 255];
const inside = (x: number, y: number) => x >= 2 && x < 10 && y >= 4 && y < 12;
const blank = atlas(() => fill);
const baked = atlas((x, y) => (inside(x, y) ? brown : fill));
const cellUvs = [3 / SIZE, 5 / SIZE, 9 / SIZE, 5 / SIZE, 6 / SIZE, 11 / SIZE];

function triangle(metres: number, uvs = cellUvs): Surface {
  return { positions: [0, 0, 0, metres, 0, 0, 0, metres, 0], uvs };
}

const crate = triangle(0.2);

describe("checkAtlasCells", () => {
  it("passes a baked cell whose UVs stay inside", () => {
    expect(checkAtlasCells(baked, LAYOUT, { crate })).toEqual([]);
  });

  describe("with a cell left at the fill colour", () => {
    it("fails the model", () => {
      expect(checkAtlasCells(blank, LAYOUT, { crate })).toEqual([
        "crate.glb: its atlas cell holds only the unbaked fill colour",
        "crate.glb: 3 of 3 triangle corners sample unbaked texels",
      ]);
    });
  });

  describe("with a vertex on an unbaked texel in a baked cell", () => {
    it("fails the model", () => {
      const patched = atlas((x, y) => (inside(x, y) && !(x === 3 && y === 5) ? brown : fill));
      expect(checkAtlasCells(patched, LAYOUT, { crate })).toEqual([
        "crate.glb: 1 of 3 triangle corners sample unbaked texels",
      ]);
    });
  });

  describe("with UVs outside the cell", () => {
    it("fails the model", () => {
      const strayed = triangle(0.2, [...cellUvs.slice(0, 4), 12 / SIZE, 11 / SIZE]);
      expect(checkAtlasCells(baked, LAYOUT, { crate: strayed })).toContain(
        "crate.glb: UVs leave its atlas cell 2,4 8px",
      );
    });
  });

  describe("with UVs from another bake", () => {
    it("fails the model", () => {
      const rebaked = triangle(0.2, [5 / SIZE, 5 / SIZE, 9 / SIZE, 5 / SIZE, 9 / SIZE, 11 / SIZE]);
      expect(checkAtlasCells(baked, LAYOUT, { crate: rebaked })).toEqual([
        "crate.glb: UVs centred at 7.7,7.0, the atlas was baked for 6,7; ship models and atlas from one bake",
      ]);
    });
  });

  describe("with too few texels per metre", () => {
    it("fails the model", () => {
      expect(checkAtlasCells(baked, LAYOUT, { crate: triangle(2) })).toEqual([
        "crate.glb: 3.0 texels per metre on its median face, under 20",
      ]);
    });
  });

  describe("with a tree at a tree's density", () => {
    it("passes the model", () => {
      const layout = { tree_oak: LAYOUT.crate! };
      expect(checkAtlasCells(baked, layout, { tree_oak: triangle(0.6) })).toEqual([]);
    });
  });

  describe("with a cell that has no model", () => {
    it("fails the cell", () => {
      expect(checkAtlasCells(baked, LAYOUT, {})).toEqual([
        "crate: atlas cell has no model tools/art/source/props_atlas.json lists it",
      ]);
    });
  });
});
