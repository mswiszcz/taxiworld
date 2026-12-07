import { describe, expect, it } from "vitest";
import { ATLAS_FILL } from "./atlasCells.ts";
import type { Image } from "./imageDiff.ts";
import { checkSkinCells, checkSkinUvs } from "./skinCells.ts";

const WIDTH = 8;
const HEIGHT = 12;
const SHEET = { sheet: "skins", rows: 3, pieces: ["top_a", "top_b"] };
const fill = [...ATLAS_FILL, 255];
const grey = [204, 204, 204, 255];

function sheet(paint: (x: number, y: number) => number[]): Image {
  const data = new Uint8Array(WIDTH * HEIGHT * 4);
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) data.set(paint(x, y), (y * WIDTH + x) * 4);
  }
  return { width: WIDTH, height: HEIGHT, data };
}

describe("checkSkinCells", () => {
  it("passes when every listed row is painted", () => {
    expect(
      checkSkinCells(
        sheet((_, y) => (y < 8 ? grey : fill)),
        SHEET,
      ),
    ).toEqual([]);
  });

  describe("with a back view left unpainted", () => {
    it("names the piece and the view", () => {
      const image = sheet((x, y) => (y >= 4 && y < 8 && x >= 4 ? fill : grey));
      expect(checkSkinCells(image, SHEET)).toEqual([
        "skins: the back of top_b holds only the unbaked fill colour",
      ]);
    });
  });

  describe("with a painted view that holds some texels of the fill colour", () => {
    it("passes", () => {
      const image = sheet((x, y) => (x === 1 && y === 1 ? fill : grey));
      expect(checkSkinCells(image, SHEET)).toEqual([]);
    });
  });

  describe("with more skins than rows", () => {
    it("fails the sheet", () => {
      expect(
        checkSkinCells(
          sheet(() => grey),
          { ...SHEET, rows: 1 },
        ),
      ).toEqual(["skins: 2 skins for 1 rows"]);
    });
  });
});

describe("checkSkinUvs", () => {
  it("passes UVs inside the row", () => {
    expect(checkSkinUvs("top_jacket", [0, 0.5, 1, 0.2])).toEqual([]);
  });

  describe("with a UV outside the row", () => {
    it("fails the model", () => {
      expect(checkSkinUvs("top_jacket", [0.2, 1.1])).toEqual([
        "top_jacket.glb: UVs leave its row of the skin sheet",
      ]);
    });
  });
});
