import { describe, expect, it } from "vitest";
import type { Vec2 } from "@taxiworld/shared";
import { BAY_METRES, BAY_WINDOWS } from "../facadeAtlas.ts";
import { ATLAS_ROWS } from "../facades.ts";
import type { EdgeExposure } from "./exposure.ts";
import { edgePieces, edgeU, frontageBays } from "./frontage.ts";

const SASH = ATLAS_ROWS.sash;
const WINDOWS = BAY_WINDOWS[SASH]!;
const DEGREE = Math.PI / 180;

function facets(headings: readonly number[], lengths = headings.map(() => 1.5)): Vec2[] {
  const front = headings.reduce<Vec2[]>(
    (points, heading, k) => {
      const [x, y] = points.at(-1)!;
      const length = lengths[k]!;
      return [...points, [x + length * Math.cos(heading), y - length * Math.sin(heading)]];
    },
    [[0, 0]],
  );
  const [x, y] = front.at(-1)!;
  return [...front, [x, y + 20], [0, 20]];
}

function lay(ring: Vec2[], exposure?: EdgeExposure[]) {
  const edges = ring.map((_, i) => ({ kind: i < ring.length - 3 ? "open" : "cut" }) as const);
  return frontageBays(ring, edges, SASH, exposure);
}

function facing(ring: Vec2[], faced: number, clearance: number): EdgeExposure[] {
  return ring.map((_, i) => ({
    length: 1.5,
    stretches: [
      {
        from: 0,
        to: 1,
        contact: { kind: "street" },
        hiddenTo: -Infinity,
        clearance: i === faced ? clearance : Infinity,
      },
    ],
  }));
}

const wavy = facets(Array.from({ length: 8 }, (_, k) => (k % 2) * 15 * DEGREE));

describe("frontageBays", () => {
  describe("with eight 1.5 m facets turning 15°", () => {
    const bays = lay(wavy);
    const windows = bays
      .slice(0, 8)
      .flatMap((edge) => edge.bays.map(([from, to]) => [edgeU(edge, from), edgeU(edge, to)]));
    const centres = [
      ...new Set(windows.map(([u0, u1]) => Math.floor((u0! + u1!) / 2 / BAY_METRES))),
    ];
    const joints = bays.slice(1, 8).map((edge) => edgeU(edge, 0));

    it("lays them out as one run", () => {
      expect(new Set(bays.slice(0, 8).map(({ run }) => run)).size).toBe(1);
      expect(bays[0]!.run).toBeGreaterThanOrEqual(0);
    });

    it("keeps u continuous across joints", () => {
      for (let k = 0; k < 7; k++) expect(edgeU(bays[k]!, 1)).toBeCloseTo(edgeU(bays[k + 1]!, 0), 9);
    });

    it("spaces windows one natural bay apart", () => {
      expect(centres).toEqual([0, 1, 2]);
      for (const [u0, u1] of windows) expect(u1! - u0!).toBeLessThanOrEqual(BAY_METRES + 1e-9);
    });

    it("folds each opening over one joint at most", () => {
      for (const centre of centres)
        for (const [c, half] of WINDOWS) {
          const middle = centre * BAY_METRES + c;
          const crossed = joints.filter((u) => Math.abs(u - middle) < half - 1e-6);
          expect(crossed.length).toBeLessThanOrEqual(1);
        }
    });

    it("lays out the same every time", () => {
      expect(lay(wavy)).toEqual(bays);
    });
  });

  describe("with 35° joints", () => {
    it("folds them into one run", () => {
      const bays = lay(facets(Array.from({ length: 8 }, (_, k) => (k % 2) * 35 * DEGREE)));
      expect(new Set(bays.slice(0, 8).map(({ run }) => run))).toEqual(new Set([0]));
    });
  });

  describe("with a facet facing a wall 0.6 m away", () => {
    const bays = lay(wavy, facing(wavy, 3, 0.6));

    it("leaves that facet out of the run", () => {
      expect(bays[3]!.run).toBe(-1);
      expect(bays[3]!.bays).toEqual([]);
    });
  });

  describe("with a bay ending 1 cm past a joint", () => {
    const ring = facets(
      [0, 15, 0].map((degrees) => degrees * DEGREE),
      [1.5, 2.49, 4.01],
    );

    it("leaves no piece narrower than 5 cm", () => {
      for (const edge of lay(ring).slice(0, 3))
        for (const { from, to } of edgePieces(edge))
          expect((to - from) * edge.length).toBeGreaterThanOrEqual(0.05);
    });
  });

  describe("with a 60° joint in the middle", () => {
    const headings = [0, 15, 0, 15, 75, 60, 75, 60].map((degrees) => degrees * DEGREE);
    const bays = lay(facets(headings));

    it("lays out two separate runs", () => {
      const runs = bays.slice(0, 8).map(({ run }) => run);
      expect(new Set(runs.slice(0, 4)).size).toBe(1);
      expect(new Set(runs.slice(4)).size).toBe(1);
      expect(runs[0]).not.toBe(runs[4]);
      expect(runs[0]).toBeGreaterThanOrEqual(0);
      expect(runs[4]).toBeGreaterThanOrEqual(0);
    });

    it("folds no window over the sharp joint", () => {
      expect(edgeU(bays[3]!, 1)).not.toBeCloseTo(edgeU(bays[4]!, 0), 3);
    });
  });

  describe("with an opening forced over two joints", () => {
    const ring = facets(Array.from({ length: 4 }, (_, k) => (k % 2) * 10 * DEGREE));
    const short: Vec2[] = ring.map(([x, y]) => [x * 0.4, y * 0.4]);
    const bays = lay(short);

    it("leaves that bay plain", () => {
      expect(bays.slice(0, 4).map((edge) => edge.bays)).toEqual([[], [], [], []]);
      expect(bays[0]!.run).toBeGreaterThanOrEqual(0);
    });
  });
});
