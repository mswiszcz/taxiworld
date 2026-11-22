import { describe, expect, it } from "vitest";
import type { Road, Vec2 } from "@taxiworld/shared";
import {
  DASH_LENGTH,
  DASH_PERIOD,
  ZEBRA_LENGTH,
  findJunctions,
  freeIntervals,
  hasZebra,
  roadMarkings,
} from "./streetMarkings.ts";

function road(kind: Road["kind"], points: Vec2[], width = kind === "major" ? 12 : 8): Road {
  return { kind, width, bridge: false, points };
}

const length = (points: Vec2[]) =>
  points
    .slice(1)
    .reduce((sum, p, i) => sum + Math.hypot(p[0] - points[i]![0], p[1] - points[i]![1]), 0);

describe("findJunctions", () => {
  it("joins roads sharing a node", () => {
    const junctions = findJunctions([
      road("minor", [
        [0, 0],
        [100, 0],
      ]),
      road("minor", [
        [50, -50],
        [100, 0],
      ]),
    ]);
    expect([...junctions.keys()]).toEqual(["100,0"]);
  });

  it("counts a through road as two arms", () => {
    const junctions = findJunctions([
      road("major", [
        [0, 0],
        [50, 0],
        [100, 0],
      ]),
      road("minor", [
        [50, 0],
        [50, 80],
      ]),
    ]);
    expect(junctions.get("50,0")?.arms).toBe(3);
    expect(junctions.get("50,0")?.clearance).toBe(6);
  });

  describe("with pedestrian streets", () => {
    it("ignores them", () => {
      const junctions = findJunctions([
        road("minor", [
          [0, 0],
          [10, 0],
        ]),
        road("pedestrian", [
          [10, 0],
          [10, 10],
        ]),
      ]);
      expect(junctions.size).toBe(0);
    });
  });
});

describe("freeIntervals", () => {
  it("cuts blocked spans out", () => {
    expect(freeIntervals(100, [[40, 60]])).toEqual([
      [0, 40],
      [60, 100],
    ]);
  });

  it("drops slivers shorter than a dash", () => {
    expect(freeIntervals(100, [[2, 98]])).toEqual([]);
  });
});

describe("roadMarkings", () => {
  describe("with a lone minor road", () => {
    const strips = roadMarkings([
      road("minor", [
        [0, 0],
        [60, 0],
      ]),
    ]);

    it("dashes the white centre line", () => {
      expect(strips).toHaveLength(Math.floor((60 + DASH_PERIOD - DASH_LENGTH) / DASH_PERIOD));
      expect(strips.every((strip) => strip.color === "white")).toBe(true);
    });

    it("makes each dash a dash long", () => {
      for (const strip of strips) expect(length(strip.points)).toBeCloseTo(DASH_LENGTH);
    });
  });

  describe("with a major road", () => {
    const strips = roadMarkings([
      road("major", [
        [0, 0],
        [80, 0],
      ]),
    ]);

    it("draws a double yellow centre", () => {
      const yellow = strips.filter((strip) => strip.color === "yellow");
      expect(yellow.map((strip) => strip.points[0]![1]).sort()).toEqual([-0.2, 0.2]);
    });

    it("dashes lane lines on both halves", () => {
      const lanes = strips.filter((strip) => strip.color === "white");
      expect(new Set(lanes.map((strip) => strip.points[0]![1]))).toEqual(new Set([3, -3]));
    });
  });

  describe("when roads meet", () => {
    const crossing = (x: number) => [
      road("minor", [
        [x - 100, 0],
        [x, 0],
        [x + 100, 0],
      ]),
      road("minor", [
        [x, 0],
        [x, 100],
      ]),
    ];
    const zebraAt = Array.from({ length: 50 }, (_, k) => k * 10).find((x) =>
      hasZebra(findJunctions(crossing(x)).get(`${x},0`)!),
    )!;
    const plainAt = Array.from({ length: 50 }, (_, k) => k * 10).find(
      (x) => !hasZebra(findJunctions(crossing(x)).get(`${x},0`)!),
    )!;
    const zebras = (x: number) => roadMarkings(crossing(x)).filter((strip) => strip.width > 0.5);

    it("keeps lines out of the junction", () => {
      const lines = roadMarkings(crossing(plainAt));
      const near = lines.filter((strip) =>
        strip.points.some(([x, y]) => Math.hypot(x - plainAt, y) < 4 + 2),
      );
      expect(near).toEqual([]);
    });

    it("paints zebra stripes across arms", () => {
      const stripes = zebras(zebraAt);
      expect(stripes.length).toBeGreaterThan(0);
      for (const stripe of stripes) expect(length(stripe.points)).toBeCloseTo(ZEBRA_LENGTH);
    });

    describe("with a road forking at a shallow angle", () => {
      it("skips stripes that would land on it", () => {
        const roads = [
          ...crossing(zebraAt),
          road("minor", [
            [zebraAt, 0],
            [zebraAt + 100, 8],
          ]),
        ];
        const stripes = roadMarkings(roads).filter((strip) => strip.width > 0.5);
        expect(stripes.some((stripe) => stripe.points[0]![0] > zebraAt + 4)).toBe(false);
      });
    });

    describe("without the zebra roll", () => {
      it("paints no stripes", () => {
        expect(zebras(plainAt)).toEqual([]);
      });
    });
  });

  describe("with service roads", () => {
    it("leaves them unmarked", () => {
      expect(
        roadMarkings([
          road("service", [
            [0, 0],
            [60, 0],
          ]),
        ]),
      ).toEqual([]);
    });
  });
});
