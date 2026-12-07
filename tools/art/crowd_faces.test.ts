import { beforeAll, describe, expect, it } from "vitest";
import { ATLAS_FILL } from "./atlasCells.ts";
import {
  FACES,
  drawFaces,
  faceBandProblems,
  faceCellProblems,
  faceCells,
  faceLayers,
} from "./crowd_faces.ts";

const SIZE = 1024;

function unbaked() {
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let at = 0; at < data.length; at += 4) data.set([...ATLAS_FILL, 255], at);
  return { width: SIZE, height: SIZE, data };
}

describe("faceCellProblems", () => {
  let drawn: Uint8Array;
  const faced = () => ({ width: SIZE, height: SIZE, data: drawn.slice() });

  beforeAll(() => {
    const image = unbaked();
    drawFaces(image);
    drawn = image.data;
  }, 60_000);

  describe("with an unbaked atlas", () => {
    it("reports every face cell", () => {
      expect(faceCellProblems(unbaked())).toHaveLength(faceCells().length);
    });
  });

  describe("with the faces drawn", () => {
    it("reports nothing", () => {
      expect(faceCellProblems(faced())).toEqual([]);
    });
  });

  describe("with one fill texel left in a cell", () => {
    it("reports that cell", () => {
      const image = faced();
      image.data.set(ATLAS_FILL, (5 * SIZE + 70) * 4);
      expect(faceCellProblems(image)).toEqual([
        "crowd_atlas.png: face cell 64,0 holds the unbaked fill colour",
      ]);
    });
  });
});

describe("faceBandProblems", () => {
  describe("with UVs below the face band", () => {
    it("reports nothing", () => {
      expect(faceBandProblems({ ped_a: [0.1, 0.25, 0.9, 0.99] })).toEqual([]);
    });
  });

  describe("with UVs inside the face band", () => {
    it("counts them per figure", () => {
      expect(
        faceBandProblems({ ped_a: [0.1, 0.0, 0.5, 0.2, 0.5, 0.6], ped_b: [0.3, 0.7] }),
      ).toEqual(["ped_a.glb: 2 UVs fall in the crowd face band, rows 0-255"]);
    });
  });
});

describe("FACES", () => {
  const CELL = 64;
  const CLEAR = 2;
  const ink = (shape: (u: number, v: number) => boolean) => {
    const texels: [number, number][] = [];
    for (let y = 0; y < CELL; y++) {
      for (let x = 0; x < CELL; x++)
        if (shape((x + 0.5) / CELL, (y + 0.5) / CELL)) texels.push([x, y]);
    }
    return texels;
  };

  describe("with closed eyes", () => {
    it("keeps the brows clear of them", () => {
      for (const face of FACES.filter(({ eyes }) => eyes === "happy" || eyes === "wink")) {
        const [, eyes, brows] = faceLayers(face).map(([shape]) => shape);
        const lids = ink(eyes!);
        const gap = Math.min(
          ...ink(brows!).flatMap(([x, y]) => lids.map(([p, q]) => Math.hypot(x - p, y - q))),
        );
        expect(gap).toBeGreaterThanOrEqual(CLEAR);
      }
    });
  });
});
