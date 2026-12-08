import { describe, expect, it } from "vitest";
import type { Vec2 } from "@taxiworld/shared";
import { ATLAS_ROWS, NO_ATLAS, WALL_SURFACE, facadeStyle, readGroundBand } from "../../facades.ts";
import { roofEnvelope, type Edge, type SliceEnvelope } from "../envelope.ts";
import type { EdgeExposure, Stretch } from "../exposure.ts";
import { bayEdge, wallLayout } from "../../facadeAtlas.ts";
import { PLAIN, type Quad } from "../quads.ts";
import { bodyQuads } from "./walls.ts";

const ring: Vec2[] = [
  [0, 0],
  [20, 0],
  [20, 10],
  [0, 10],
];
const edge: Edge = { kind: "open", source: 0, street: true, low: 0, high: 0 };
const style = facadeStyle({ height: 14, base: 0, footprint: ring });
type Point = [number, number, number];
const WINDOWS: [number, number] = [0, NO_ATLAS];

function slice(roofed = false): SliceEnvelope {
  return {
    id: 0,
    building: 0,
    owner: "city",
    ring,
    edges: ring.map(() => edge),
    foot: -0.3,
    start: 0,
    grid: { origin: 0, ground: 0, storey: 3.5, rows: 4 },
    attic: 0,
    wallTop: 14,
    roof: {
      ...roofEnvelope(ring, new Set(), "flat", 14, 14),
      ...(roofed && { inner: ring }),
    },
  };
}

const open = (from = 0, to = 1): Stretch => ({
  from,
  to,
  contact: { kind: "street" },
  hiddenTo: -Infinity,
  clearance: Infinity,
});

const solid = (from: number, to: number, hiddenTo: number, kind: "solid" | "corner" = "solid") => ({
  from,
  to,
  contact: { kind, slice: 1, sibling: false },
  hiddenTo,
  clearance: 0.2,
});

function south(...stretches: Stretch[]): EdgeExposure[] {
  return ring.map((a, i) => ({
    length: Math.hypot(ring[(i + 1) % 4]![0] - a[0], ring[(i + 1) % 4]![1] - a[1]),
    stretches: i === 0 ? stretches : [open()],
  }));
}

function southQuads(exposure: EdgeExposure[], roofed = false): Quad[] {
  return bodyQuads(
    slice(roofed),
    exposure,
    ring.map(() => WINDOWS),
    style,
  ).filter(({ corners }) => corners.length === 4 && corners.every(([, , z]) => Math.abs(z) < 1e-9));
}

const along = ({ corners }: Quad): [number, number] => [
  Math.min(...corners.map(([x]) => x)),
  Math.max(...corners.map(([x]) => x)),
];

const pieces = (length: number, cuts: number[] = []) => {
  const layout = wallLayout(length);
  const edges = [0, ...cuts, layout.bays].map((k) => bayEdge(layout, k) * length);
  return [0, ...edges, length]
    .slice(1)
    .map((to, k, ends): [number, number] => [k > 0 ? ends[k - 1]! : 0, to]);
};
const close = (spans: [number, number][]) =>
  spans.map((span) => span.map((x) => expect.closeTo(x)));

const facadeAt = (quads: Quad[], x: number) =>
  quads.find((quad) => along(quad)[0] <= x && x <= along(quad)[1])!.facade;

describe("bodyQuads", () => {
  describe("with an open street wall", () => {
    const quads = southQuads(south(open()));
    const wall = quads[1];

    it("draws windows between plain ends", () => {
      expect(quads.map(along)).toEqual(close(pieces(20)));
      expect(quads.map(({ facade }) => facade)).toEqual([PLAIN, WINDOWS, PLAIN]);
    });

    it("keeps its bay layout", () => {
      expect(wall!.uv.map(([u, v]) => [+u.toFixed(6), v])).toEqual([
        [0, 0],
        [20, 0],
        [20, 14],
        [0, 14],
      ]);
    });
  });

  describe("with a neighbour covering 70 % of the wall", () => {
    const quads = southQuads(south(solid(0, 0.7, 8), open(0.7, 1)));

    it("keeps whole bays in the open part", () => {
      expect(facadeAt(quads, 18)).toEqual(WINDOWS);
    });

    it("starts the covered rows above it", () => {
      expect(readGroundBand(facadeAt(quads, 6)[1])).toEqual({ kind: "blank", below: 10.5 });
    });

    it("blanks the partly covered bay below it", () => {
      expect(facadeAt(quads, 14)).toEqual(facadeAt(quads, 6));
    });

    it("splits the wall at bay edges only", () => {
      expect(quads.map(along)).toEqual(close(pieces(20, [4])));
    });

    it("keeps the wall's u along each piece", () => {
      expect(
        quads.slice(1, 3).map(({ uv }) => [+uv[0]![0].toFixed(6), +uv[1]![0].toFixed(6)]),
      ).toEqual([
        [0, 16],
        [16, 20],
      ]);
    });
  });

  describe("with a neighbour above the top row", () => {
    it("leaves the partly covered bay plain", () => {
      const quads = southQuads(south(solid(0, 0.7, 15), open(0.7, 1)));
      expect(facadeAt(quads, 14)).toEqual(PLAIN);
      expect(facadeAt(quads, 18)).toEqual(WINDOWS);
    });
  });

  describe("with a neighbour touching a corner", () => {
    it("keeps windows down the wall", () => {
      const quads = southQuads(south(open(0, 0.97), solid(0.97, 1, 15, "corner")));
      expect(quads.map(({ facade }) => facade)).toEqual([PLAIN, WINDOWS, PLAIN]);
    });
  });

  describe("with a neighbour face in front", () => {
    const screened = (from: number, to: number) =>
      southQuads(
        south(open()).map((exposure, i) =>
          i === 0 ? { ...exposure, screens: [{ from, to, top: 20 }] } : exposure,
        ),
      );

    it("blanks the bay whose window it cuts", () => {
      expect(facadeAt(screened(0.05, 0.5), 2)).toEqual(PLAIN);
    });

    it("keeps a window it hides whole", () => {
      expect(facadeAt(screened(0.05, 0.5), 9)).toEqual(WINDOWS);
    });

    it("keeps windows beside a pier it fronts", () => {
      expect(screened(0.09, 0.11).map(({ facade }) => facade)).toEqual([PLAIN, WINDOWS, PLAIN]);
    });
  });

  describe("with a zero-length ring edge", () => {
    it("draws no wall on it", () => {
      const doubled: Vec2[] = [
        [0, 0],
        [20, 0],
        [20, 0],
        [20, 10],
        [0, 10],
      ];
      const quads = bodyQuads(
        { ...slice(), ring: doubled, edges: doubled.map(() => edge) },
        doubled.map((a, i) => ({
          length: Math.hypot(doubled[(i + 1) % 5]![0] - a[0], doubled[(i + 1) % 5]![1] - a[1]),
          stretches: [open()],
        })),
        doubled.map(() => WINDOWS),
        style,
      ).filter(({ corners }) => corners.length === 4);
      const widths = [20, 10, 20, 10].flatMap((length) => pieces(length).map(([a, b]) => b - a));
      expect(quads.map(({ corners: [a, b] }) => Math.hypot(b![0] - a![0], b![2] - a![2]))).toEqual(
        widths.map((width) => expect.closeTo(width)),
      );
    });
  });

  describe("with a flat roof", () => {
    it("caps the body in felt", () => {
      const caps = bodyQuads(
        slice(),
        south(open()),
        ring.map(() => WINDOWS),
        style,
      ).filter(({ surface }) => surface === WALL_SURFACE.felt);
      expect(caps.length).toBe(2);
      for (const { corners } of caps) {
        expect(corners.every(([, y]) => y === 14)).toBe(true);
        const [[ax, , az], [bx, , bz], [cx, , cz]] = corners as [Point, Point, Point];
        expect((cx - ax) * (bz - az) - (bx - ax) * (cz - az)).toBeGreaterThan(0);
      }
    });
  });

  describe("under a roof", () => {
    it("drops the cap", () => {
      const quads = bodyQuads(
        slice(true),
        south(open()),
        ring.map(() => WINDOWS),
        style,
      );
      expect(quads.some(({ surface }) => surface === WALL_SURFACE.felt)).toBe(false);
    });
  });

  describe("with a civic building", () => {
    const civic = { ...style, kind: "civic" as const, shops: false, windows: ATLAS_ROWS.classical };
    const quads = bodyQuads(
      slice(true),
      south(open()),
      ring.map(() => WINDOWS),
      civic,
    ).filter(
      ({ corners, facade }) => facade[0] >= 0 && corners.every(([, , z]) => Math.abs(z) < 1e-9),
    );
    const heights = quads.map(({ corners }) => [corners[0]![1], corners[2]![1]]);

    it("splits the wall into storey bands", () => {
      expect(heights).toEqual([
        [0, 3.5],
        [3.5, 10.5],
        [10.5, 14],
      ]);
    });

    it("darkens the base and lightens the top", () => {
      const [base, middle, top] = quads.map(({ color }) => color.r);
      expect(base).toBeLessThan(middle!);
      expect(top).toBeGreaterThan(middle!);
    });

    it("keeps one window row on every storey", () => {
      expect(quads.map(({ facade }) => facade[0])).toEqual([0, 0, 0]);
    });
  });

  describe.each([
    [6.4, [[1.2, 5.2]]],
    [10.1, [[1.05, 9.05]]],
    [2.2, [[0.1, 2.2]]],
    [1.2, []],
  ])("with a %s m street wall", (width, windowed) => {
    const narrow: Vec2[] = [
      [0, 0],
      [width, 0],
      [width, 10],
      [0, 10],
    ];
    const quads = bodyQuads(
      { ...slice(true), ring: narrow },
      narrow.map((a, i) => ({
        length: Math.hypot(narrow[(i + 1) % 4]![0] - a[0], narrow[(i + 1) % 4]![1] - a[1]),
        stretches: [open()],
      })),
      narrow.map(() => WINDOWS),
      style,
    ).filter(({ corners }) => corners.every(([, , z]) => Math.abs(z) < 1e-9));
    const windows = quads.filter(({ facade }) => facade[0] >= 0);

    it("centres its windows between plain ends", () => {
      expect(windows.map((quad) => along(quad).map((x) => +x.toFixed(6)))).toEqual(windowed);
    });

    it("draws every bay 4 m wide", () => {
      for (const { corners, uv } of windows)
        expect(Math.abs(uv[1]![0] - uv[0]![0])).toBeCloseTo(corners[1]![0] - corners[0]![0], 9);
    });
  });

  describe("with a 2.2 m street wall", () => {
    it("centres the crop on one window", () => {
      const quads = facetQuads([
        [0, 0],
        [2.2, 0],
        [2.2, 10],
        [0, 10],
      ]).filter(({ facade }) => facade[0] >= 0);
      const us = quads.flatMap(({ corners, uv }) =>
        corners.flatMap(([, , z], k) => (Math.abs(z) < 1e-9 ? [uv[k]![0]] : [])),
      );
      expect([Math.min(...us), Math.max(...us)].map((u) => +u.toFixed(6))).toEqual([0, 2.1]);
    });
  });

  describe("with a wavy frontage of 1.5 m facets", () => {
    const heading = (k: number) => ((k % 2) * Math.PI) / 12;
    const front = Array.from({ length: 8 }, (_, k) => k).reduce<Vec2[]>(
      (points, k) => {
        const [x, y] = points.at(-1)!;
        return [...points, [x + 1.5 * Math.cos(heading(k)), y - 1.5 * Math.sin(heading(k))]];
      },
      [[0, 0]],
    );
    const wavy: Vec2[] = [...front, [front.at(-1)![0], 10], [0, 10]];
    const windows = facetQuads(wavy).filter(({ facade }) => facade[0] >= 0);

    it("folds windows over joints without a tear", () => {
      for (const [x, y] of front.slice(1, -1)) {
        const us = windows.flatMap(({ corners, uv }) =>
          corners.flatMap(([cx, , cz], k) =>
            Math.hypot(cx - x, -cz - y) < 1e-6 ? [+uv[k]![0].toFixed(6)] : [],
          ),
        );
        expect(new Set(us).size).toBeLessThanOrEqual(1);
      }
      expect(windows.length).toBeGreaterThan(0);
    });
  });
});

function facetQuads(footprint: Vec2[]): Quad[] {
  return bodyQuads(
    { ...slice(true), ring: footprint, edges: footprint.map(() => edge) },
    footprint.map((a, i) => {
      const b = footprint[(i + 1) % footprint.length]!;
      return { length: Math.hypot(b[0] - a[0], b[1] - a[1]), stretches: [open()] };
    }),
    footprint.map(() => WINDOWS),
    style,
  );
}
