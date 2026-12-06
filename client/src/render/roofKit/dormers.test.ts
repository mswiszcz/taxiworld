import { Color } from "three";
import { describe, expect, it } from "vitest";
import type { Quad } from "../buildings/quads.ts";
import { ATLAS_ROWS, NO_ATLAS, WALL_SURFACE } from "../facades.ts";
import { dormerFace, type SlopeFace } from "./dormers.ts";

const SLANT = Math.hypot(1.3, 2.4);

const slope = (overrides: Partial<SlopeFace> = {}): SlopeFace => ({
  eave: [
    [0, 0],
    [10, 0],
  ],
  eaveHeight: 12,
  break: [
    [0, 1.3],
    [10, 1.3],
  ],
  breakHeight: 14.4,
  along0: 1,
  bay: 4,
  color: new Color("#4A4F57"),
  surface: WALL_SURFACE.slate,
  ...overrides,
});

const planArea = ({ corners }: Quad) =>
  Math.abs(
    corners.reduce((sum, [x, , z], k) => {
      const [nx, , nz] = corners[(k + 1) % corners.length]!;
      return sum + x * -nz - nx * -z;
    }, 0) / 2,
  );

const dormer = (quads: Quad[]) => quads.find(({ facade }) => facade[0] === ATLAS_ROWS.dormer)!;

describe("dormerFace", () => {
  describe("when no whole bay fits", () => {
    it("gives no dormers", () => {
      const eave: SlopeFace["eave"] = [
        [0, 0],
        [3.5, 0],
      ];
      const ridge: SlopeFace["break"] = [
        [0, 1.3],
        [3.5, 1.3],
      ];
      expect(dormerFace(slope({ eave, break: ridge, along0: 0 }))).toBeUndefined();
    });
  });

  describe("with a straight mansard slope", () => {
    const quads = dormerFace(slope())!;
    const [left, middle, right] = quads;

    it("aligns the dormers to along0", () => {
      expect(middle!.corners.slice(0, 2).map(([x]) => x)).toEqual([1, 9]);
    });

    it("keeps the break line whole", () => {
      expect(middle!.corners.slice(2).map(([x]) => x)).toEqual([10, 0]);
    });

    it("uses the dormer row without ground", () => {
      expect(middle!.facade).toEqual([ATLAS_ROWS.dormer, NO_ATLAS]);
    });

    it("keeps the ends plain", () => {
      expect([left!.facade, right!.facade]).toEqual([
        [NO_ATLAS, NO_ATLAS],
        [NO_ATLAS, NO_ATLAS],
      ]);
    });

    it("covers the face exactly", () => {
      const total = quads.reduce((sum, quad) => sum + planArea(quad), 0);
      expect(total).toBeCloseTo(13);
    });

    it("abuts the ends to the dormers", () => {
      expect(left!.corners[1]).toEqual(middle!.corners[0]);
      expect(left!.corners[2]).toEqual(middle!.corners[3]);
      expect(right!.corners[0]).toEqual(middle!.corners[1]);
      expect(right!.corners[2]).toEqual(middle!.corners[2]);
    });

    it("starts v at the eave", () => {
      expect(middle!.uv.map(([, v]) => v)).toEqual([
        0,
        0,
        expect.closeTo(SLANT),
        expect.closeTo(SLANT),
      ]);
    });

    it("runs the uv on across the ends", () => {
      expect(left!.uv[1]).toEqual(middle!.uv[0]);
      expect(right!.uv[2]).toEqual(middle!.uv[2]);
    });
  });

  describe("with a clay mansard", () => {
    it("keeps clay on every piece", () => {
      const quads = dormerFace(slope({ surface: WALL_SURFACE.clay }))!;
      expect(quads.map(({ surface }) => surface)).toEqual([
        WALL_SURFACE.clay,
        WALL_SURFACE.clay,
        WALL_SURFACE.clay,
      ]);
    });
  });

  describe("with along0 behind the eave", () => {
    it("starts u on a whole bay", () => {
      const middle = dormer(dormerFace(slope({ along0: -3 }))!);
      expect(middle.uv[0]![0]).toBe(4);
      expect(middle.corners[0]![0]).toBe(1);
    });
  });

  describe("with bays stretched to a 10 m wall", () => {
    const quads = dormerFace(slope({ along0: 0, bay: 10 / 3 }))!;

    it("puts a dormer in every window bay", () => {
      expect(dormer(quads).corners.map(([x]) => x)).toEqual([0, 10, 10, 0]);
    });

    it("scales u to whole atlas bays", () => {
      expect(dormer(quads).uv.map(([u]) => u)).toEqual(
        [0, 12, 12, 0].map((u) => expect.closeTo(u)),
      );
    });
  });

  describe("when the dormers fill the face", () => {
    it("leaves no end pieces", () => {
      expect(
        dormerFace(
          slope({
            along0: 0,
            eave: [
              [1, 0],
              [9, 0],
            ],
            break: [
              [1, 1.3],
              [9, 1.3],
            ],
          }),
        ),
      ).toHaveLength(1);
    });
  });

  describe("with a bay edge a hair from the eave end", () => {
    const quads = dormerFace(slope({ along0: 0.03 }))!;

    it("runs the dormers to the end", () => {
      expect(quads).toHaveLength(2);
      expect(dormer(quads).corners[0]![0]).toBe(0);
    });

    it("still covers the face", () => {
      const total = quads.reduce((sum, quad) => sum + planArea(quad), 0);
      expect(total).toBeCloseTo(13);
    });
  });

  describe("with a hip-end trapezoid", () => {
    const eave: SlopeFace["eave"] = [
      [0, 0],
      [12, 0],
    ];
    const ridge: SlopeFace["break"] = [
      [1.3, 1.3],
      [10.7, 1.3],
    ];
    const quads = dormerFace(slope({ eave, break: ridge, along0: 0 }))!;

    it("keeps the bays under the break", () => {
      expect(
        dormer(quads)
          .corners.slice(0, 2)
          .map(([x]) => x),
      ).toEqual([4, 8]);
    });

    it("covers the trapezoid exactly", () => {
      const total = quads.reduce((sum, quad) => sum + planArea(quad), 0);
      expect(total).toBeCloseTo(((12 + 9.4) / 2) * 1.3);
    });
  });
});
