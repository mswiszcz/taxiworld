import { describe, expect, it } from "vitest";
import { pointInPolygon, type Vec2 } from "@taxiworld/shared";
import type { Plot, PlotLook, SlicePlots } from "./plots.ts";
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
const look = (roof: string): PlotLook => ({ wall: "#C8553D", windows: 0, roof, course: 0 });
const plot = (roof: string, from: number, to: number, seed: number): Plot => ({
  look: look(roof),
  spans: [[[from, to]], [], [], []],
  seed,
});
const plan: SlicePlots = {
  plots: [plot("#5A6272", 0, 0.25, 1), plot("#9A4A3A", 0.25, 0.6, 2), plot("#6B5E57", 0.6, 1, 3)],
  joints: [
    { edge: 0, at: 0.6 },
    { edge: 0, at: 0.25 },
  ],
};
const pieces = plotRoof(ring, faces, plan);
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
const plotAtX = (x: number) => plan.plots.find(({ spans }) => spans[0]![0]![1] * 40 >= x)!;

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

  it("gives each piece its plot's roof colour", () => {
    for (const piece of [...on(0), ...on(2)])
      expect(piece.look).toBe(plotAtX(centre(piece)[0]).look);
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

  it("leaves the hips whole with their end plots", () => {
    expect(on(3)[0]!.look).toBe(plan.plots[0]!.look);
    expect(on(1)[0]!.look).toBe(plan.plots[2]!.look);
  });

  it("keeps the deck in its own colour", () => {
    expect(pieces.filter(({ edge }) => edge < 0).every(({ look, cut }) => !look && !cut)).toBe(
      true,
    );
  });

  describe("with a joint over a hip", () => {
    it("leaves the roof uncut there", () => {
      const near: SlicePlots = {
        plots: [plot("#5A6272", 0, 0.03, 1), plot("#9A4A3A", 0.03, 1, 2)],
        joints: [{ edge: 0, at: 0.03 }],
      };
      expect(plotRoof(ring, faces, near).some(({ cut }) => cut)).toBe(false);
    });
  });

  describe("with a joint through a ridge corner", () => {
    it("leaves no repeated corner in a piece", () => {
      const corner: SlicePlots = {
        plots: [plot("#5A6272", 0, 0.95, 1), plot("#9A4A3A", 0.95, 1, 2)],
        joints: [{ edge: 0, at: 0.95 }],
      };
      for (const { points } of plotRoof(ring, faces, corner))
        points.forEach(([[x, y], h], k) => {
          const [[nx, ny], nh] = points[(k + 1) % points.length]!;
          expect(Math.hypot(nx - x, ny - y, nh - h)).toBeGreaterThan(1e-6);
        });
    });
  });

  describe("without plots", () => {
    it("keeps every face whole", () => {
      expect(plotRoof(ring, faces, { plots: [], joints: [] })).toEqual(
        faces.map((face) => ({ ...face, cut: false })),
      );
    });
  });
});
