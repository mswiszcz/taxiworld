import { Color } from "three";
import { describe, expect, it } from "vitest";
import { PLAIN, type Quad } from "../buildings/quads.ts";
import { ATLAS_ROWS, NO_ATLAS, WALL_SURFACE } from "../facades.ts";
import type { Vec2 } from "@taxiworld/shared";
import { plotRoof } from "../buildings/roofPlots.ts";
import { roofFaces } from "../buildings/roofShape.ts";
import { dormerFace, slopeDormers, type SlopeFace } from "./dormers.ts";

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
    const [left, middle, crown, right] = quads;

    it("aligns the dormers to along0", () => {
      expect(middle!.corners.map(([x]) => x)).toEqual([1, 9, 9, 1]);
    });

    it("stops the dormers under the break", () => {
      expect(middle!.corners.slice(2).map(([, h]) => h)).toEqual([
        expect.closeTo(14.16),
        expect.closeTo(14.16),
      ]);
    });

    it("keeps the break line whole", () => {
      expect(crown!.corners.slice(2).map(([x, h]) => [x, h])).toEqual([
        [10, 14.4],
        [0, 14.4],
      ]);
    });

    it("uses the dormer row without ground", () => {
      expect(middle!.facade).toEqual([ATLAS_ROWS.dormer, NO_ATLAS]);
    });

    it("keeps the rest plain", () => {
      expect([left, crown, right].map((quad) => quad!.facade)).toEqual([PLAIN, PLAIN, PLAIN]);
    });

    it("covers the face exactly", () => {
      const total = quads.reduce((sum, quad) => sum + planArea(quad), 0);
      expect(total).toBeCloseTo(13);
    });

    it("abuts the pieces to the dormers", () => {
      expect(left!.corners.slice(1, 3)).toEqual([middle!.corners[0], middle!.corners[3]]);
      expect(crown!.corners.slice(0, 2)).toEqual([middle!.corners[3], middle!.corners[2]]);
      expect([right!.corners[0], right!.corners[3]]).toEqual(middle!.corners.slice(1, 3));
    });

    it("starts v at the eave", () => {
      expect(middle!.uv.map(([, v]) => v)).toEqual([
        0,
        0,
        expect.closeTo(0.9 * SLANT),
        expect.closeTo(0.9 * SLANT),
      ]);
    });

    it("runs the uv on across the ends", () => {
      expect(left!.uv[1]).toEqual(middle!.uv[0]);
      expect(right!.uv[3]).toEqual(middle!.uv[2]);
    });
  });

  describe("with a clay mansard", () => {
    it("keeps clay on every piece", () => {
      const quads = dormerFace(slope({ surface: WALL_SURFACE.clay }))!;
      expect(new Set(quads.map(({ surface }) => surface))).toEqual(new Set([WALL_SURFACE.clay]));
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
      expect(quads).toHaveLength(3);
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
      expect(dormer(quads).corners.map(([x]) => x)).toEqual([4, 8, 8, 4]);
    });

    it("shows no part bay beside a hip", () => {
      expect(dormer(quads).uv.map(([u]) => u)).toEqual([4, 8, 8, 4]);
    });

    it("covers the trapezoid exactly", () => {
      const total = quads.reduce((sum, quad) => sum + planArea(quad), 0);
      expect(total).toBeCloseTo(((12 + 9.4) / 2) * 1.3);
    });
  });
});

describe("slopeDormers", () => {
  describe("with a mansard split by plot joints", () => {
    const ring: Vec2[] = [
      [0, 0],
      [40, 0],
      [40, 12],
      [0, 12],
    ];
    const inner: Vec2[] = [
      [1.3, 1.3],
      [38.7, 1.3],
      [38.7, 10.7],
      [1.3, 10.7],
    ];
    const joints = [
      { edge: 0, at: 0.25 },
      { edge: 0, at: 0.6 },
    ];
    const front = plotRoof(ring, roofFaces(ring, new Set(), inner, 12, 14.4), joints).filter(
      ({ edge }) => edge === 0,
    );
    const rows = front.map(({ points }) => ({
      span: points.map(([[x]]) => x),
      quads: slopeDormers(points, [ring[0]!, ring[1]!], new Color("#4A4F57"), WALL_SURFACE.slate),
    }));

    it("dresses every plot piece", () => {
      expect(front).toHaveLength(3);
      for (const { quads } of rows)
        expect(quads?.some((quad) => quad.facade[0] === ATLAS_ROWS.dormer)).toBe(true);
    });

    it("keeps every dormer inside its plot piece", () => {
      for (const { span, quads } of rows)
        for (const { corners } of quads!)
          for (const [x] of corners) {
            expect(x).toBeGreaterThanOrEqual(Math.min(...span) - 1e-6);
            expect(x).toBeLessThanOrEqual(Math.max(...span) + 1e-6);
          }
    });

    it("never straddles a joint", () => {
      for (const { corners } of rows.flatMap(({ quads }) => quads!)) {
        const xs = corners.map(([x]) => x);
        for (const joint of [10, 24])
          expect((Math.min(...xs) - joint) * (Math.max(...xs) - joint)).toBeGreaterThanOrEqual(
            -1e-9,
          );
      }
    });
  });

  describe.each([
    [6.4, [1.2, 5.2]],
    [10.1, [1.05, 9.05]],
    [3.3, undefined],
  ])("with a %s m eave", (width, dormers) => {
    const points: [Vec2, number][] = [
      [[0, 0], 12],
      [[width, 0], 12],
      [[width, 1.3], 14.4],
      [[0, 1.3], 14.4],
    ];
    const quads = slopeDormers(
      points,
      [
        [0, 0],
        [width, 0],
      ],
      new Color("#4A4F57"),
      WALL_SURFACE.slate,
    );

    it("draws dormers at natural width", () => {
      const eave = (quads && dormer(quads))?.corners.flatMap(([x, h], k) =>
        h === 12 ? [{ x, u: dormer(quads!).uv[k]![0] }] : [],
      );
      expect(eave?.map(({ x }) => +x.toFixed(6)).sort((p, q) => p - q)).toEqual(dormers);
      if (eave)
        expect(Math.abs(eave[1]!.u - eave[0]!.u)).toBeCloseTo(Math.abs(eave[1]!.x - eave[0]!.x), 9);
    });
  });
});
