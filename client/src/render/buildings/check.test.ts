import { BoxGeometry, BufferGeometry, Float32BufferAttribute } from "three";
import { describe, expect, it } from "vitest";
import type { Vec2 } from "@taxiworld/shared";
import type { PieceKind } from "../cityGeometry.ts";
import { checkPieces, type Piece } from "./check.ts";

type Rect = [minX: number, minY: number, maxX: number, maxY: number];

function box([minX, minY, maxX, maxY]: Rect, low: number, high: number): BufferGeometry {
  return new BoxGeometry(maxX - minX, high - low, maxY - minY).translate(
    (minX + maxX) / 2,
    (low + high) / 2,
    -(minY + maxY) / 2,
  );
}

function slab(outer: Rect, inner: Rect, low: number, high: number): BufferGeometry {
  const at = ([x, y]: Vec2, h: number) => [x, h, -y];
  const corners = ([minX, minY, maxX, maxY]: Rect): Vec2[] => [
    [minX, minY],
    [maxX, minY],
    [maxX, maxY],
    [minX, maxY],
  ];
  const [o, i] = [corners(outer), corners(inner)];
  const quads = o.flatMap((oa, k) => {
    const [ob, ia, ib] = [o[(k + 1) % 4]!, i[k]!, i[(k + 1) % 4]!];
    return [
      [at(oa, low), at(ob, low), at(ob, high), at(oa, high)],
      [at(oa, high), at(ob, high), at(ib, high), at(ia, high)],
    ];
  });
  const positions = quads.flatMap(([a, b, c, d]) => [a!, b!, c!, a!, c!, d!].flat());
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  return geometry;
}

const ring = ([minX, minY, maxX, maxY]: Rect): Vec2[] => [
  [minX, minY],
  [maxX, minY],
  [maxX, maxY],
  [minX, maxY],
];

const HOUSE: Rect = [0, 0, 10, 10];
const NEIGHBOUR: Rect = [10.2, 0, 20, 10];
const CHIMNEY: Rect = [4, 4, 5, 5];

const piece = (building: number, kind: PieceKind, geometry: BufferGeometry): Piece => ({
  building,
  kind,
  geometry,
});

function check(pieces: Piece[], footprints: Rect[] = [HOUSE]) {
  return checkPieces({ pieces, footprints: footprints.map(ring), terrainAt: () => 0 }).map(
    ({ invariant, kind, detail }) => ({ invariant, kind, detail }),
  );
}

const house = piece(0, "body", box(HOUSE, 0, 10));

describe("checkPieces", () => {
  describe("with a chimney seated on the roof", () => {
    it("finds nothing", () => {
      expect(check([house, piece(0, "chimney", box(CHIMNEY, 10, 11.5))])).toEqual([]);
    });
  });

  describe("with a floating box", () => {
    it("reports it unsupported", () => {
      expect(check([house, piece(0, "chimney", box(CHIMNEY, 10.5, 12))])).toEqual([
        { invariant: "I3", kind: "chimney", detail: "floats 0.50 m" },
      ]);
    });
  });

  describe("with a buried box", () => {
    it("reports it sunk in the roof", () => {
      expect(check([house, piece(0, "roofBox", box(CHIMNEY, 9.5, 11))])).toEqual([
        { invariant: "I3", kind: "roofBox", detail: "buried 0.50 m under its body" },
      ]);
    });
  });

  describe("with a box on another building", () => {
    it("does not count the other roof as support", () => {
      const neighbour = piece(1, "body", box(NEIGHBOUR, 0, 10));
      const stray = piece(0, "chimney", box([14, 4, 15, 5], 10, 11.5));
      expect(check([house, neighbour, stray], [HOUSE, NEIGHBOUR])).toContainEqual({
        invariant: "I3",
        kind: "chimney",
        detail: "floats 10.00 m",
      });
    });
  });

  describe("with a cornice slab", () => {
    const cornice = piece(0, "parapet", slab([-0.35, -0.35, 10.35, 10.35], HOUSE, 9.4, 10.45));

    it("lets it hang off its own wall", () => {
      expect(check([house, cornice])).toEqual([]);
    });

    describe("when it floats above the wall", () => {
      it("reports it hanging free", () => {
        const high = piece(0, "parapet", slab([-0.35, -0.35, 10.35, 10.35], HOUSE, 10.8, 11.5));
        expect(check([house, high])).toEqual([
          {
            invariant: "I3",
            kind: "parapet",
            detail: "hangs free, 10.80 m above the nearest surface",
          },
        ]);
      });
    });

    describe("over a taller neighbour", () => {
      it("reports it inside the neighbour", () => {
        const neighbour = piece(1, "body", box(NEIGHBOUR, 0, 12));
        expect(check([house, cornice, neighbour], [HOUSE, NEIGHBOUR])).toEqual([
          { invariant: "I4", kind: "parapet", detail: "inside building 1, 2.60 m below its top" },
        ]);
      });
    });

    describe("over a lower neighbour", () => {
      it("finds nothing", () => {
        const neighbour = piece(1, "body", box(NEIGHBOUR, 0, 8));
        expect(check([house, cornice, neighbour], [HOUSE, NEIGHBOUR])).toEqual([]);
      });
    });

    describe("past the corner", () => {
      it("reports the overhang", () => {
        const wide = piece(0, "parapet", slab([-1, -1, 10.35, 10.35], HOUSE, 9.4, 10.45));
        expect(check([house, wide])).toEqual([
          { invariant: "I5", kind: "parapet", detail: "1.41 m outside its footprint" },
        ]);
      });
    });
  });

  describe("with an awning over the street", () => {
    it("allows it past the footprint", () => {
      const awning = piece(0, "awning", box([-1.4, 2, 0, 6], 2.7, 3.3));
      expect(check([house, awning])).toEqual([]);
    });
  });
});
