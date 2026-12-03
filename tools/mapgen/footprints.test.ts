import { describe, expect, it } from "vitest";
import { pointInPolygon, type Vec2 } from "@taxiworld/shared";
import {
  PARTY_INSET,
  clearSolids,
  insetPiece,
  isSimple,
  isSliver,
  overlapArea,
  overlappingPairs,
  partyWalls,
  resolveOverlaps,
  settleProbes,
  withoutHoles,
  type Footprint,
} from "./footprints.ts";
import { signedArea } from "./geometry.ts";
import { square } from "./testing/factories.ts";

const box = (cx: number, cy: number, half: number): Vec2[] => square(cx, cy, half).slice(0, 4);
const rect = (minX: number, minY: number, maxX: number, maxY: number): Vec2[] => [
  [minX, minY],
  [maxX, minY],
  [maxX, maxY],
  [minX, maxY],
];
const footprint = (osmId: number, height: number, ring: Vec2[]): Footprint => ({
  osmId,
  height,
  footprint: ring,
});
const area = (ring: Vec2[]): number => Math.abs(signedArea(ring));
const totalArea = (pieces: { footprint: Vec2[] }[]): number =>
  pieces.reduce((sum, piece) => sum + area(piece.footprint), 0);

describe("resolveOverlaps", () => {
  describe("with two overlapping buildings", () => {
    const pieces = resolveOverlaps([
      footprint(1, 10, rect(0, 0, 20, 10)),
      footprint(2, 30, rect(15, 0, 35, 10)),
    ]);

    it("leaves no overlap between them", () => {
      expect(
        overlappingPairs(
          pieces.map((p) => p.footprint),
          0.01,
        ),
      ).toEqual([]);
    });

    it("keeps the taller footprint whole", () => {
      const tall = pieces.find((p) => p.osmId === 2)!;
      expect(area(tall.footprint)).toBeCloseTo(200);
    });

    it("trims the lower one", () => {
      const low = pieces.find((p) => p.osmId === 1)!;
      expect(area(low.footprint)).toBeCloseTo(150);
    });

    it("keeps the covered area", () => {
      expect(totalArea(pieces)).toBeCloseTo(350);
    });
  });

  describe("with equal heights", () => {
    it("lets the larger footprint win", () => {
      const pieces = resolveOverlaps([
        footprint(1, 12, rect(0, 0, 10, 10)),
        footprint(2, 12, rect(5, 0, 30, 10)),
      ]);
      expect(area(pieces.find((p) => p.osmId === 2)!.footprint)).toBeCloseTo(250);
    });
  });

  describe("when a lower building is fully covered", () => {
    it("drops it", () => {
      const pieces = resolveOverlaps([
        footprint(1, 40, box(0, 0, 20)),
        footprint(2, 10, box(0, 0, 5)),
      ]);
      expect(pieces.map((p) => p.osmId)).toEqual([1]);
    });
  });

  describe("when a taller building punches a hole", () => {
    const pieces = resolveOverlaps([
      footprint(1, 10, box(0, 0, 20)),
      footprint(2, 50, box(0, 0, 4)),
    ]);
    const outer = pieces.filter((p) => p.osmId === 1);

    it("splits the lower one into hole-free pieces", () => {
      expect(outer.length).toBeGreaterThanOrEqual(2);
      for (const piece of outer) expect(pointInPolygon(0, 0, piece.footprint)).toBe(false);
    });

    it("keeps the ring around the tower", () => {
      expect(totalArea(outer)).toBeCloseTo(1600 - 64);
    });

    it("marks the cut as a seam", () => {
      expect(outer.every((p) => p.seams.length === 1)).toBe(true);
    });
  });

  describe("with a thin overlap remainder", () => {
    it("drops the sliver", () => {
      const pieces = resolveOverlaps([
        footprint(1, 30, rect(0, 0, 20, 10)),
        footprint(2, 10, rect(0, 0, 20, 10.5)),
      ]);
      expect(pieces.map((p) => p.osmId)).toEqual([1]);
    });
  });

  it("keeps counter-clockwise rings", () => {
    const pieces = resolveOverlaps([
      footprint(1, 10, rect(0, 0, 20, 10).reverse()),
      footprint(2, 30, rect(15, 0, 35, 10)),
    ]);
    for (const piece of pieces) expect(signedArea(piece.footprint)).toBeGreaterThan(0);
  });
});

describe("withoutHoles", () => {
  it("returns the outer ring of a plain polygon", () => {
    const ring = [...box(0, 0, 5), box(0, 0, 5)[0]!];
    expect(withoutHoles([ring])).toEqual([{ ring, seams: [] }]);
  });

  describe("with two holes", () => {
    it("cuts until no piece has a hole", () => {
      const outer = rect(0, 0, 40, 10);
      const holes = [box(10, 5, 2), box(30, 5, 2)].map((h) => [...h, h[0]!].reverse());
      const pieces = withoutHoles([[...outer, outer[0]!], ...holes]);
      expect(pieces.length).toBeGreaterThanOrEqual(3);
      expect(pieces.reduce((sum, p) => sum + area(p.ring.slice(0, -1)), 0)).toBeCloseTo(368);
    });
  });
});

describe("insetPiece", () => {
  it("shrinks every wall by the inset", () => {
    expect(insetPiece({ footprint: rect(0, 0, 10, 10), seams: [] })).toEqual(
      rect(PARTY_INSET, PARTY_INSET, 10 - PARTY_INSET, 10 - PARTY_INSET),
    );
  });

  describe("with a seam edge", () => {
    it("leaves the seam in place", () => {
      const inset = insetPiece({ footprint: rect(0, 0, 10, 10), seams: [10] })!;
      expect(Math.max(...inset.map((p) => p[0]))).toBe(10);
      expect(Math.min(...inset.map((p) => p[0]))).toBe(PARTY_INSET);
    });
  });

  describe("with an edge shorter than the inset", () => {
    it("still returns a simple ring", () => {
      const ring: Vec2[] = [
        [0, 0],
        [10, 0],
        [10, 10],
        [5.05, 10],
        [5, 10.05],
        [0, 10],
      ];
      const inset = insetPiece({ footprint: ring, seams: [] })!;
      expect(isSimple(inset)).toBe(true);
      expect(area(inset)).toBeLessThan(area(ring));
    });
  });

  it("separates terraced neighbours", () => {
    const a = insetPiece({ footprint: rect(0, 0, 10, 10), seams: [] })!;
    const b = insetPiece({ footprint: rect(10, 0, 20, 10), seams: [] })!;
    const gap = Math.min(...b.map((p) => p[0])) - Math.max(...a.map((p) => p[0]));
    expect(gap).toBeCloseTo(2 * PARTY_INSET);
  });
});

describe("isSliver", () => {
  it("rejects rings under 4 m²", () => {
    expect(isSliver(rect(0, 0, 1.9, 2))).toBe(true);
  });

  it("rejects rings under 1 m wide", () => {
    expect(isSliver(rect(0, 0, 40, 0.8))).toBe(true);
  });

  it("accepts a small house", () => {
    expect(isSliver(rect(0, 0, 5, 6))).toBe(false);
  });
});

describe("partyWalls", () => {
  describe("with terraced neighbours", () => {
    const [left, right] = partyWalls([rect(0, 0, 9.9, 10), rect(10.1, 0, 20, 10)]);

    it("flags the shared wall on both", () => {
      expect(left!.party).toEqual([1]);
      expect(right!.party).toEqual([3]);
    });

    it("keeps footprints unchanged", () => {
      expect(left!.footprint).toEqual(rect(0, 0, 9.9, 10));
    });
  });

  describe("without neighbours", () => {
    it("flags nothing", () => {
      expect(partyWalls([rect(0, 0, 10, 10)])[0]!.party).toEqual([]);
    });
  });

  describe("when a neighbour covers half a wall", () => {
    const [wide] = partyWalls([rect(0, 0, 20, 10), rect(0, 10.2, 10, 20)]);

    it("splits the wall where cover ends", () => {
      expect(wide!.footprint).toEqual([
        [0, 0],
        [20, 0],
        [20, 10],
        [10, 10],
        [0, 10],
      ]);
    });

    it("flags only the covered part", () => {
      expect(wide!.party).toEqual([3]);
    });
  });

  describe("when buildings only touch at a corner", () => {
    it("flags nothing", () => {
      const [a] = partyWalls([rect(0, 0, 10, 10), rect(10.2, 10.2, 20, 20)]);
      expect(a!.party).toEqual([]);
    });
  });
});

describe("settleProbes", () => {
  it("ignores a cover shorter than 1 m", () => {
    expect(settleProbes([false, true, true, false, false, false])).toEqual(
      Array.from({ length: 6 }, () => false),
    );
  });

  it("fills a gap shorter than 1 m", () => {
    const probes = [...Array(6).fill(true), false, ...Array(6).fill(true)];
    expect(settleProbes(probes)).toEqual(Array(13).fill(true));
  });
});

describe("overlapArea", () => {
  it("measures the shared area", () => {
    expect(overlapArea(rect(0, 0, 10, 10), rect(5, 5, 15, 15))).toBeCloseTo(25);
  });

  it("is zero for touching rings", () => {
    expect(overlapArea(rect(0, 0, 10, 10), rect(10, 0, 20, 10))).toBe(0);
  });
});

describe("clearSolids", () => {
  const solid = { name: "abbey", footprint: rect(0, 0, 10, 10) };
  const clear = (items: Footprint[]) => {
    const warnings: string[] = [];
    return { kept: clearSolids(items, [solid], (w) => warnings.push(w)), warnings };
  };

  describe("with a building clear of the solid", () => {
    it("keeps it as it is", () => {
      const away = footprint(1, 9, rect(20, 0, 30, 10));
      expect(clear([away]).kept).toEqual([away]);
    });
  });

  describe("with a concave building wrapping the solid", () => {
    const hall = footprint(2, 9, [
      [-5, -5],
      [15, -5],
      [15, 15],
      [8, 15],
      [8, 5],
      [2, 5],
      [2, 15],
      [-5, 15],
    ]);
    const { kept: pieces, warnings } = clear([hall]);

    it("cuts the overlap out", () => {
      expect(totalArea(pieces)).toBeCloseTo(area(hall.footprint) - 70);
      for (const piece of pieces) {
        expect(overlapArea(piece.footprint, solid.footprint)).toBeLessThan(1e-6);
      }
    });

    it("keeps height and id", () => {
      expect(pieces.every((piece) => piece.height === 9 && piece.osmId === 2)).toBe(true);
    });

    it("warns about nothing", () => {
      expect(warnings).toEqual([]);
    });
  });

  describe("with a building mostly inside", () => {
    const away = footprint(1, 9, rect(20, 0, 30, 10));
    const { kept, warnings } = clear([away, footprint(3, 9, rect(1, 1, 12, 9))]);

    it("drops it", () => {
      expect(kept).toEqual([away]);
    });

    it("warns with index, area and solid", () => {
      expect(warnings).toEqual(["outline 1 (way 3, 88 m²) dropped under solid abbey"]);
    });
  });
});
