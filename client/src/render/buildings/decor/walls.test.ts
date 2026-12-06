import { describe, expect, it } from "vitest";
import type { Vec2 } from "@taxiworld/shared";
import { Color } from "three";
import { ATLAS_ROWS, NO_ATLAS, WALL_SURFACE, facadeStyle, readGroundBand } from "../../facades.ts";
import { roofEnvelope, type Edge, type SliceEnvelope } from "../envelope.ts";
import type { EdgeExposure, Stretch } from "../exposure.ts";
import type { SlicePlots } from "../plots.ts";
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
const NO_PLOTS: SlicePlots = { plots: [], joints: [] };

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

function southQuads(exposure: EdgeExposure[], roofed = false, plots = NO_PLOTS): Quad[] {
  return bodyQuads(
    slice(roofed),
    exposure,
    ring.map(() => WINDOWS),
    style,
    plots,
  ).filter(({ corners }) => corners.length === 4 && corners.every(([, , z]) => Math.abs(z) < 1e-9));
}

const along = ({ corners }: Quad): [number, number] => [
  Math.min(...corners.map(([x]) => x)),
  Math.max(...corners.map(([x]) => x)),
];

const facadeAt = (quads: Quad[], x: number) =>
  quads.find((quad) => along(quad)[0] <= x && x <= along(quad)[1])!.facade;

describe("bodyQuads", () => {
  describe("with an open street wall", () => {
    const [wall, ...rest] = southQuads(south(open()));

    it("draws it as one quad", () => {
      expect(rest).toEqual([]);
      expect(along(wall!)).toEqual([0, 20]);
    });

    it("keeps its facade and bay layout", () => {
      expect(wall!.facade).toEqual(WINDOWS);
      expect(wall!.uv).toEqual([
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
      expect(quads.map(along)).toEqual([
        [0, 16],
        [16, 20],
      ]);
    });

    it("keeps the wall's u along each piece", () => {
      expect(quads.map(({ uv }) => [uv[0]![0], uv[1]![0]])).toEqual([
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
      expect(quads.map(({ facade }) => facade)).toEqual([WINDOWS]);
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
        NO_PLOTS,
      ).filter(({ corners }) => corners.length === 4);
      expect(quads.map(({ corners: [a, b] }) => Math.hypot(b![0] - a![0], b![2] - a![2]))).toEqual([
        20, 10, 20, 10,
      ]);
    });
  });

  describe("with a flat roof", () => {
    it("caps the body in felt", () => {
      const caps = bodyQuads(
        slice(),
        south(open()),
        ring.map(() => WINDOWS),
        style,
        NO_PLOTS,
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
        NO_PLOTS,
      );
      expect(quads.some(({ surface }) => surface === WALL_SURFACE.felt)).toBe(false);
    });
  });

  describe("with two plots on the street wall", () => {
    const look = (wall: string, windows: number) => ({ wall, windows, roof: "#5A6272", course: 0 });
    const plots: SlicePlots = {
      plots: [
        { look: look("#C8553D", ATLAS_ROWS.sash), spans: [[[0, 0.6]], [], [], []], seed: 0 },
        { look: look("#9E4232", ATLAS_ROWS.arched), spans: [[[0.6, 1]], [], [], []], seed: 1 },
      ],
      joints: [{ edge: 0, at: 0.6 }],
    };
    const quads = southQuads(south(open()), false, plots);

    it("splits the wall at the joint", () => {
      expect(quads.map(along)).toEqual([
        [0, 12],
        [12, 20],
      ]);
    });

    it("paints each plot in its own look", () => {
      expect(quads.map(({ color }) => color.getHexString())).toEqual([
        new Color("#C8553D").getHexString(),
        new Color("#9E4232").getHexString(),
      ]);
      expect(quads.map(({ facade }) => facade[0])).toEqual([ATLAS_ROWS.sash, ATLAS_ROWS.arched]);
    });
  });

  describe("with a civic building", () => {
    const civic = { ...style, kind: "civic" as const, shops: false, windows: ATLAS_ROWS.classical };
    const quads = bodyQuads(
      slice(true),
      south(open()),
      ring.map(() => WINDOWS),
      civic,
      NO_PLOTS,
    ).filter(({ corners }) => corners.every(([, , z]) => Math.abs(z) < 1e-9));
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

    it("swaps the top storey's windows", () => {
      expect(quads.map(({ facade }) => facade[0])).toEqual([0, 0, ATLAS_ROWS.arched]);
    });
  });
});
