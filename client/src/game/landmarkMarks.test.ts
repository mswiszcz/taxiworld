import type { Landmark } from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import { landmarkMarks, placeNames } from "./landmarkMarks.ts";

const landmarks: Landmark[] = [
  { id: "a", name: "Alpha", position: [1, 2] },
  { id: "b", name: "Bravo", position: [3, 4] },
  { id: "c", name: "Charlie", position: [5, 6] },
];

describe("landmarkMarks", () => {
  it("maps every landmark in order", () => {
    expect(landmarkMarks(landmarks)).toEqual([
      { name: "Alpha", position: [1, 2] },
      { name: "Bravo", position: [3, 4] },
      { name: "Charlie", position: [5, 6] },
    ]);
  });

  describe("with an empty landmark list", () => {
    it("returns no marks", () => {
      expect(landmarkMarks([])).toEqual([]);
    });
  });
});

describe("placeNames", () => {
  const area = { width: 200, height: 100 };

  it("puts a name right of its glyph", () => {
    expect(placeNames([{ anchor: [50, 50], width: 40 }], area, 10, 12)).toEqual([
      { x: 60, y: 44, width: 40, height: 12 },
    ]);
  });

  describe("when the name would leave the canvas", () => {
    it("flips it left of the glyph", () => {
      const [box] = placeNames([{ anchor: [180, 50], width: 40 }], area, 10, 12);
      expect(box).toMatchObject({ x: 130 });
    });

    it("keeps it below the top edge", () => {
      const [box] = placeNames([{ anchor: [50, 2], width: 40 }], area, 10, 12);
      expect(box).toMatchObject({ y: 0 });
    });

    it("keeps a too-wide name on the canvas", () => {
      const [box] = placeNames([{ anchor: [20, 50], width: 190 }], area, 10, 12);
      expect(box).toMatchObject({ x: 0 });
    });
  });

  describe("when names overlap", () => {
    it("skips the later name", () => {
      const boxes = placeNames(
        [
          { anchor: [50, 50], width: 40 },
          { anchor: [55, 55], width: 40 },
          { anchor: [50, 80], width: 40 },
        ],
        area,
        10,
        12,
      );
      expect(boxes.map((box) => box !== undefined)).toEqual([true, false, true]);
    });
  });
});
