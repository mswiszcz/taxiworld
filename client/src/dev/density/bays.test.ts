import { Color } from "three";
import { describe, expect, it } from "vitest";
import { ATLAS_ROWS, NO_ATLAS } from "../../render/facades.ts";
import { quadGeometry, type Quad } from "../../render/buildings/quads.ts";
import { BayIndex, frameBays, wallBays, type Bay } from "./bays.ts";
import { Occluders, chaseView } from "./view.ts";

const view = chaseView({ x: 0, y: 0, heading: 0 });
const clear = new Occluders([]);
const AHEAD = 12;

interface Piece {
  from: number;
  to: number;
  colour: string;
  row?: number;
}

function street(y: number, pieces: Piece[], facing: "south" | "north" = "south"): Bay[] {
  const quads = pieces.map(({ from, to, colour, row = ATLAS_ROWS.sash }): Quad => {
    const [left, right] =
      facing === "south" ? [from + AHEAD, to + AHEAD] : [to + AHEAD, from + AHEAD];
    return {
      corners: [
        [left, 0, -y],
        [right, 0, -y],
        [right, 14, -y],
        [left, 14, -y],
      ],
      uv: [
        [from, 0],
        [to, 0],
        [to, 14],
        [from, 14],
      ],
      color: new Color(colour),
      facade: [row, NO_ATLAS],
    };
  });
  return wallBays(quadGeometry(quads)!);
}

const frame = (bays: Bay[]) => frameBays(view, clear, new BayIndex(bays));

describe("frameBays", () => {
  it("counts a plain terrace as one run", () => {
    expect(frame(street(10, [{ from: 0, to: 20, colour: "#C8553D" }]))).toEqual({
      bays: 5,
      run: 5,
      colours: 1,
    });
  });

  describe("with two plots", () => {
    it("breaks the run at the joint", () => {
      const bays = street(10, [
        { from: 0, to: 12, colour: "#C8553D" },
        { from: 12, to: 20, colour: "#F7C6D3" },
      ]);
      expect(frame(bays)).toEqual({ bays: 5, run: 3, colours: 2 });
    });
  });

  describe("with neighbours in near-identical colours", () => {
    it("keeps counting across them", () => {
      const bays = street(10, [
        { from: 0, to: 12, colour: "#C8553D" },
        { from: 12, to: 20, colour: "#CA573F" },
      ]);
      expect(frame(bays)).toEqual({ bays: 5, run: 5, colours: 1 });
    });
  });

  describe("with a different window row", () => {
    it("breaks the run", () => {
      const bays = street(10, [
        { from: 0, to: 8, colour: "#C8553D" },
        { from: 8, to: 20, colour: "#C8553D", row: ATLAS_ROWS.arched },
      ]);
      expect(frame(bays).run).toBe(3);
    });
  });

  describe("with a wall facing away", () => {
    it("counts nothing", () => {
      expect(frame(street(10, [{ from: 0, to: 20, colour: "#C8553D" }], "north"))).toEqual({
        bays: 0,
        run: 0,
        colours: 0,
      });
    });
  });

  describe("with a building in between", () => {
    it("counts nothing behind it", () => {
      const block = new Occluders([
        [
          [-4, 3],
          [30, 3],
          [30, 6],
          [-4, 6],
        ],
      ]);
      const bays = street(10, [{ from: 0, to: 20, colour: "#C8553D" }]);
      expect(frameBays(view, block, new BayIndex(bays)).run).toBe(0);
    });
  });
});
