import { describe, expect, it } from "vitest";
import { pointInPolygon, type Vec2 } from "@taxiworld/shared";
import type { Joint } from "./plots.ts";
import { plotRoof, type RoofPiece } from "./roofPlots.ts";
import { roofFaces, type RoofPoint } from "./roofShape.ts";

const ring: Vec2[] = [
  [0, 0],
  [40, 0],
  [40, 12],
  [0, 12],
];
const inner: Vec2[] = [
  [2, 2],
  [38, 2],
  [38, 10],
  [2, 10],
];
const faces = roofFaces(ring, new Set(), inner, 10, 12);
const joints: Joint[] = [
  { edge: 0, at: 0.6 },
  { edge: 0, at: 0.25 },
];
const pieces = plotRoof(ring, faces, joints);
const on = (edge: number) => pieces.filter((piece) => piece.edge === edge);
const area = (points: readonly RoofPoint[]) =>
  Math.abs(
    points.reduce((sum, [[x, y]], k) => {
      const [[nx, ny]] = points[(k + 1) % points.length]!;
      return sum + x * ny - nx * y;
    }, 0) / 2,
  );
const centre = ({ points }: RoofPiece): Vec2 => [
  points.reduce((sum, [[x]]) => sum + x, 0) / points.length,
  points.reduce((sum, [[, y]]) => sum + y, 0) / points.length,
];

describe("plotRoof", () => {
  it("cuts the front and back slopes at every joint", () => {
    expect([on(0).length, on(1).length, on(2).length, on(3).length]).toEqual([3, 1, 3, 1]);
  });

  it("covers every slope exactly once", () => {
    for (const face of faces.filter(({ edge }) => edge >= 0)) {
      const parts = on(face.edge);
      expect(parts.reduce((sum, { points }) => sum + area(points), 0)).toBeCloseTo(
        area(face.points),
        6,
      );
      for (const part of parts) {
        const [x, y] = centre(part);
        const holders = parts.filter(({ points }) =>
          pointInPolygon(
            x,
            y,
            points.map(([p]) => p),
          ),
        );
        expect(holders).toEqual([part]);
      }
    }
  });

  it("cuts both slopes at the same ridge points", () => {
    const ridge = (edge: number) =>
      [
        ...new Set(
          on(edge).flatMap(({ points }) =>
            points.filter(([, h]) => h === 12).map(([[x]]) => x.toFixed(6)),
          ),
        ),
      ].sort();
    expect(ridge(0)).toEqual(ridge(2));
  });

  it("leaves the hips whole", () => {
    expect([...on(1), ...on(3)].map(({ cut }) => cut)).toEqual([false, false]);
  });

  it("never cuts the deck", () => {
    expect(pieces.filter(({ edge }) => edge < 0).every(({ cut }) => !cut)).toBe(true);
  });

  describe("with a joint over a hip", () => {
    it("leaves the roof uncut there", () => {
      expect(plotRoof(ring, faces, [{ edge: 0, at: 0.03 }]).some(({ cut }) => cut)).toBe(false);
    });
  });

  describe("with a joint through a ridge corner", () => {
    it("leaves no repeated corner in a piece", () => {
      for (const { points } of plotRoof(ring, faces, [{ edge: 0, at: 0.95 }]))
        points.forEach(([[x, y], h], k) => {
          const [[nx, ny], nh] = points[(k + 1) % points.length]!;
          expect(Math.hypot(nx - x, ny - y, nh - h)).toBeGreaterThan(1e-6);
        });
    });
  });

  describe("with a joint a hair off a ridge corner", () => {
    it("leaves no sliver in a piece", () => {
      for (const { points } of plotRoof(ring, faces, [{ edge: 0, at: 0.95 - 0.0004 / 40 }]))
        points.forEach(([[x, y]], k) => {
          const [[nx, ny]] = points[(k + 1) % points.length]!;
          expect(Math.hypot(nx - x, ny - y)).toBeGreaterThan(1e-3);
        });
    });
  });

  describe("without joints", () => {
    it("keeps every face whole", () => {
      expect(plotRoof(ring, faces, [])).toEqual(faces.map((face) => ({ ...face, cut: false })));
    });
  });
});
