import { describe, expect, it } from "vitest";
import { Color, SRGBColorSpace } from "three";
import { pointInPolygon, type Building, type Road, type Vec2 } from "@taxiworld/shared";
import type { PieceKind } from "../../cityGeometry.ts";
import { CITY_QUALITY } from "../../cityQuality.ts";
import { distanceToSegment } from "../../cityMath.ts";
import {
  ATLAS_ROWS,
  STUCCO_STACK,
  WALL_SURFACE,
  facadeStyle,
  type FacadeKind,
  type FacadeStyle,
} from "../../facades.ts";
import { checkPieces } from "../check.ts";
import { drawCity } from "../checkCity.ts";
import { OVERHANG_LIMIT } from "../checkStore.ts";
import { BAY_WINDOWS } from "../../facadeAtlas.ts";
import { PILASTER_WIDTH, type Plot, type SlicePlots } from "../plots.ts";
import { roofEnvelope, type Edge } from "../envelope.ts";
import type { EdgeExposure, Stretch } from "../exposure.ts";
import type { Span } from "../quads.ts";
import type { StoreyGrid } from "../storeys.ts";
import type { KeepOut } from "./ledges.ts";
import { bodyQuads } from "./walls.ts";
import {
  BAY_EAVES,
  BAY_TONE,
  bayTone,
  planProjections,
  projectionQuads,
  type Projection,
  type ProjectionFrame,
  type ProjectionSet,
} from "./projections.ts";

const RING: Vec2[] = [
  [0, 0],
  [32, 0],
  [32, 10],
  [0, 10],
];
const RISE = 0.18;
const DEPTH = 0.38;
const BALCONY = 1.2;
const BALCONETTE = 0.6;

const style = (kind: FacadeKind): FacadeStyle => ({
  kind,
  wall: "#C8553D",
  trim: "#F6EBD2",
  roof: "#5A6272",
  windows: ATLAS_ROWS.sash,
  shops: false,
  sign: 0,
  awning: "#A44636",
  cornice: true,
  roofShape: "flat",
  roofDetail: "none",
});

const street = (from = 0, to = 1): Stretch => ({
  from,
  to,
  contact: { kind: "street" },
  hiddenTo: -Infinity,
  clearance: Infinity,
});

const grid = (rows: number, ground: 0 | 4.2 = 0): StoreyGrid => ({
  origin: 0,
  ground,
  storey: 3.5,
  rows,
});

const plot = (seed: number, from: number, to: number): Plot => ({
  course: 0,
  spans: RING.map((_, i): Span[] => (i === 0 ? [[from, to]] : [])),
  seed,
});

const unsplit: SlicePlots = { plots: [], joints: [] };

function frame(overrides: Partial<ProjectionFrame> & { rows?: number } = {}): ProjectionFrame {
  const { rows = 4, ...rest } = overrides;
  return {
    slice: {
      ring: RING,
      edges: RING.map((_, i): Edge => ({
        kind: "open",
        source: i,
        street: i === 0,
        low: 0,
        high: 0,
      })),
      owner: "city",
      grid: grid(rows),
      foot: 0,
    },
    exposure: RING.map((a, i): EdgeExposure => {
      const b = RING[(i + 1) % RING.length]!;
      return { length: Math.hypot(b[0] - a[0], b[1] - a[1]), stretches: [street()] };
    }),
    plots: {
      plots: [plot(0.1, 0, 0.25), plot(0.1, 0.25, 0.5), plot(0.1, 0.5, 0.75), plot(0.1, 0.75, 1)],
      joints: [],
    },
    style: style("brick"),
    facades: RING.map((): [number, number] => [ATLAS_ROWS.sash, -1]),
    keepOuts: [],
    roads: { near: () => false },
    footprints: { near: () => new Set() },
    own: RING,
    recent: [],
    ...rest,
  };
}

const plan = (overrides?: Parameters<typeof frame>[0], set: ProjectionSet = "all") =>
  planProjections(frame(overrides), set).projections;

const baysOf = (projections: readonly Projection[]) =>
  projections.filter(({ kind }) => kind === "bayWindow");

const bays = (overrides?: Parameters<typeof frame>[0], set: ProjectionSet = "all") =>
  baysOf(plan(overrides, set));

const plotted = (projections: readonly Projection[], count: number) =>
  Array.from({ length: count }, (_, p) =>
    projections.some(({ from }) => from >= p / count && from < (p + 1) / count),
  );

const plotsOf = (...widths: number[]) => {
  const bounds = widths.reduce((ends, width) => [...ends, ends.at(-1)! + width / 32], [0]);
  return { plots: widths.map((_, k) => plot(0.1, bounds[k]!, bounds[k + 1]!)), joints: [] };
};

const kinds = (projections: readonly Projection[]) => projections.map(({ kind }) => kind);

describe("planProjections", () => {
  describe("with a plotted brick terrace", () => {
    const projections = bays();

    it("puts bay windows on the street wall", () => {
      expect(projections.length).toBeGreaterThan(0);
      for (const { edge, kind } of projections) {
        expect(edge).toBe(0);
        expect(kind).toBe("bayWindow");
      }
    });

    it("spans the first and second floor", () => {
      for (const { low, high } of projections) {
        expect(low).toBeCloseTo(3.5 + RISE);
        expect(high).toBeCloseTo(10.5);
      }
    });

    it("breaks a run at the third alike plot", () => {
      expect(plotted(projections, 4)).toEqual([true, true, false, true]);
    });

    it("keeps each bay inside its plot", () => {
      for (const { from, to } of projections)
        expect(Math.floor(from * 4)).toBe(Math.floor((to - 1e-9) * 4));
    });

    it("takes the building's windows", () => {
      for (const projection of projections)
        if (projection.kind === "bayWindow") expect(projection.facade[0]).toBe(ATLAS_ROWS.sash);
    });

    it("draws the same bays every time", () => {
      expect(bays()).toEqual(projections);
    });
  });

  describe("when the last slice ended on two bays", () => {
    it("carries the run on", () => {
      const run = bays({ recent: ["bays", "bays"] });
      expect(plotted(run, 4)).toEqual([false, true, true, false]);
    });
  });

  it("hands the run to the next slice", () => {
    expect(planProjections(frame(), "all").recent).toEqual(["none", "bays"]);
  });

  describe.each([
    [4, 1],
    [8, 1],
    [12, 1],
    [16, 2],
  ])("with a %s m plot", (width, count) => {
    it(`draws ${count} bay windows`, () => {
      expect(bays({ plots: plotsOf(width) })).toHaveLength(count);
    });
  });

  describe("with a three-bay plot", () => {
    it("centres its bay", () => {
      const [bay] = bays({ plots: plotsOf(12) });
      expect(((bay!.from + bay!.to) / 2) * 32).toBeCloseTo(6);
    });
  });

  describe("with shops below", () => {
    it("starts on the shelf over the shop floor", () => {
      const slice = { ...frame().slice, grid: grid(3, 4.2) };
      const projections = bays({ slice });
      expect(projections.length).toBeGreaterThan(0);
      for (const { low, high } of projections) {
        expect(low).toBeCloseTo(4.2 + RISE);
        expect(high).toBeCloseTo(4.2 + 7);
      }
    });
  });

  describe("with three storeys", () => {
    it("keeps the bay to the first floor", () => {
      for (const { high } of bays({ rows: 3 })) expect(high).toBeCloseTo(7);
    });
  });

  describe("with two storeys", () => {
    it("draws none", () => {
      expect(plan({ rows: 2 })).toEqual([]);
    });
  });

  describe("when the first floor sits high above the slice foot", () => {
    it("draws none", () => {
      const slice = { ...frame().slice, foot: -7.5 };
      expect(plan({ slice })).toEqual([]);
    });
  });

  describe("without a street on the wall", () => {
    it("draws none", () => {
      const slice = {
        ...frame().slice,
        edges: frame().slice.edges.map((edge) => ({ ...edge, street: false })),
      };
      expect(plan({ slice })).toEqual([]);
    });
  });

  describe("with a party wall on the street", () => {
    it("draws none", () => {
      const slice = {
        ...frame().slice,
        edges: frame().slice.edges.map((edge): Edge => ({ ...edge, kind: "party" })),
      };
      expect(plan({ slice })).toEqual([]);
    });
  });

  describe("with a neighbour against part of the wall", () => {
    it("keeps off the covered stretch", () => {
      const exposure = frame().exposure.map((edge, i) =>
        i === 0
          ? {
              ...edge,
              stretches: [
                {
                  ...street(0, 0.5),
                  contact: { kind: "solid" as const, sibling: false },
                  hiddenTo: 4,
                },
                street(0.5, 1),
              ],
            }
          : edge,
      );
      const projections = bays({ exposure });
      expect(projections.length).toBeGreaterThan(0);
      for (const { from } of projections) expect(from).toBeGreaterThanOrEqual(0.5);
    });
  });

  describe("with a wall ad", () => {
    it("keeps off it", () => {
      const ad: KeepOut = { edge: 0, from: 0, to: 1, low: 3, high: 8 };
      expect(plan({ keepOuts: [ad] })).toEqual([]);
    });
  });

  describe("with a wall ad on another storey", () => {
    it("keeps the bays", () => {
      const ad: KeepOut = { edge: 0, from: 0, to: 1, low: 12, high: 14 };
      expect(plan({ keepOuts: [ad] })).toEqual(plan());
    });
  });

  describe("with a pavement too narrow for it", () => {
    it("draws none", () => {
      expect(plan({ roads: { near: () => true } })).toEqual([]);
    });
  });

  describe("with a neighbouring footprint in reach", () => {
    it("draws none", () => {
      const other: Vec2[] = [
        [-1, -2],
        [40, -2],
        [40, -0.1],
        [-1, -0.1],
      ];
      expect(plan({ footprints: { near: () => new Set([other]) } })).toEqual([]);
    });
  });

  describe("with a shallow neighbour beside a bay", () => {
    it("drops that bay", () => {
      const [bay, ...rest] = bays();
      const x = bay!.from * 32;
      const other: Vec2[] = [
        [x - 5, -0.3],
        [x + 0.2, -0.3],
        [x + 0.2, -0.01],
        [x - 5, -0.01],
      ];
      expect(bays({ footprints: { near: () => new Set([other]) } })).toEqual(rest);
    });
  });

  describe.each(["civic", "gothic", "glass"] as const)("with a %s front", (kind) => {
    it("draws none", () => {
      expect(plan({ style: style(kind) })).toEqual([]);
    });
  });

  describe("with a landmark slice", () => {
    it("draws none", () => {
      expect(plan({ slice: { ...frame().slice, owner: "landmark" } })).toEqual([]);
    });
  });

  describe("with the low profile", () => {
    it("draws none", () => {
      expect(plan({}, "none")).toEqual([]);
    });
  });

  describe("with a stucco terrace", () => {
    const stucco = { style: style("stucco") };

    it("gives some plots a balcony", () => {
      expect(kinds(plan(stucco))).toContain("balcony");
    });

    it("leaves the first floor to a baked stack", () => {
      const stack = { style: { ...style("stucco"), windows: STUCCO_STACK } };
      const balconies = plan(stack).filter(({ kind }) => kind === "balcony");
      expect(balconies.length).toBeGreaterThan(0);
      for (const { low } of balconies) expect(low).toBeCloseTo(7 + RISE);
    });

    it("runs the balcony along its plot", () => {
      for (const { from, to } of plan(stucco).filter(({ kind }) => kind === "balcony"))
        expect((to - from) * 32).toBeGreaterThan(6);
    });

    describe("with the phone profile", () => {
      it("keeps the same bay windows", () => {
        expect(bays(stucco, "few")).toEqual(bays(stucco));
      });
    });
  });

  describe("with an unsplit building", () => {
    it("rolls one feature for the whole front", () => {
      const seeds = Array.from({ length: 12 }, (_, k) => k * 3.7);
      const fronts = seeds.map((dx) => {
        const ring = RING.map(([x, y]): Vec2 => [x + dx, y]);
        const base = frame();
        return planProjections({ ...base, slice: { ...base.slice, ring }, plots: unsplit }, "all")
          .projections;
      });
      expect(fronts.some((projections) => projections.length > 0)).toBe(true);
      expect(fronts.some((projections) => projections.length === 0)).toBe(true);
    });
  });
});

type Balcony = Extract<Projection, { kind: "balcony" }>;

const balconiesOf = (projections: readonly Projection[]) =>
  projections.filter((projection): projection is Balcony => projection.kind === "balcony");

const balconies = (overrides?: Parameters<typeof frame>[0], set: ProjectionSet = "all") =>
  balconiesOf(plan(overrides, set));

const openings = (row: number) =>
  Array.from({ length: 8 }, (_, k) =>
    (BAY_WINDOWS[row] ?? []).map(([c, half]): Span => [4 * k + c - half, 4 * k + c + half]),
  ).flat();

const inside = (u: number, [from, to]: Span) => u > from + 1e-6 && u < to - 1e-6;

const floorsOf = (drawn: readonly Balcony[], origin = 0) =>
  [...new Set(drawn.map(({ low }) => Math.round((low - origin - RISE) / 3.5)))].sort();

const mansion = {
  style: { ...style("brick"), windows: ATLAS_ROWS.mansion },
  rows: 6,
  plots: { plots: [plot(0.1, 0, 0.5), plot(0.1, 0.5, 1)], joints: [] },
};

const office = {
  style: { ...style("office"), windows: ATLAS_ROWS.office },
  rows: 6,
  plots: { plots: [plot(0.1, 0, 1)], joints: [] },
};

const stack = { style: { ...style("stucco"), windows: STUCCO_STACK } };

describe("balconies", () => {
  describe.each([
    ["a brick terrace", {}, ATLAS_ROWS.sash],
    ["a mansion block", mansion, ATLAS_ROWS.mansion],
    ["a stucco terrace", { style: style("stucco") }, ATLAS_ROWS.sash],
    ["a baked stucco stack", stack, ATLAS_ROWS.classical],
  ] as const)("with %s", (_, overrides, row) => {
    const drawn = balconies(overrides);

    it("draws some", () => {
      expect(drawn.length).toBeGreaterThan(0);
    });

    it("keeps its ends off the windows", () => {
      for (const { from, to } of drawn)
        for (const window of openings(row)) {
          expect(inside(from * 32, window)).toBe(false);
          expect(inside(to * 32, window)).toBe(false);
        }
    });

    it("fronts at least one window", () => {
      for (const { from, to } of drawn)
        expect(
          openings(row).some(([w0, w1]) => from * 32 <= w0 + 1e-6 && w1 <= to * 32 + 1e-6),
        ).toBe(true);
    });

    it("keeps clear of the plot pilasters", () => {
      for (const { from, to } of drawn)
        for (const joint of [0, 8, 16, 24, 32]) {
          expect(Math.abs(from * 32 - joint)).toBeGreaterThan(PILASTER_WIDTH / 2);
          expect(Math.abs(to * 32 - joint)).toBeGreaterThan(PILASTER_WIDTH / 2);
        }
    });

    it("keeps off the bay windows", () => {
      const all = plan(overrides);
      for (const balcony of balconiesOf(all))
        for (const bay of baysOf(all))
          expect(
            bay.to <= balcony.from ||
              bay.from >= balcony.to ||
              bay.high <= balcony.low ||
              bay.low >= balcony.high,
          ).toBe(true);
    });

    it("hangs iron rails", () => {
      for (const { railing } of drawn) expect(railing).toBe("iron");
    });
  });

  describe("with a brick terrace", () => {
    const drawn = balconies();

    it("puts small ones on the first floor", () => {
      for (const { low, depth } of drawn) {
        expect(low).toBeCloseTo(3.5 + RISE);
        expect(depth).toBe(BALCONETTE);
      }
    });

    it("braces each with brackets", () => {
      for (const { brackets } of drawn) expect(brackets.length).toBeGreaterThanOrEqual(2);
    });

    describe("with shops below", () => {
      it("leaves the brackets off", () => {
        const slice = { ...frame().slice, grid: grid(3, 4.2) };
        const shopped = balconies({ slice, style: { ...style("brick"), shops: true } });
        expect(shopped.length).toBeGreaterThan(0);
        for (const { brackets } of shopped) expect(brackets).toEqual([]);
      });
    });

    it("keeps off the portico", () => {
      const door: Span = [(17 - 1.1) / 32, (17 + 1.1) / 32];
      expect(drawn.some(({ from }) => from >= 0.5 && from < 0.75)).toBe(true);
      for (const { from, to } of drawn) expect(to <= door[0] || from >= door[1]).toBe(true);
    });

    describe("with shops below", () => {
      it("starts over the shop fascia", () => {
        const slice = { ...frame().slice, grid: grid(3, 4.2) };
        const shopped = balconies({ slice, style: { ...style("brick"), shops: true } });
        expect(shopped.length).toBeGreaterThan(0);
        for (const { low } of shopped) expect(low).toBeCloseTo(4.2 + RISE);
      });
    });
  });

  describe("with a mansion block", () => {
    const drawn = balconies(mansion);
    const kerb = (edge: number) => ({
      near: (_: number, y: number, reach: number) => -y + reach > edge,
    });

    it("reaches well out", () => {
      for (const { depth } of drawn) expect(depth).toBe(BALCONY);
    });

    describe("with a narrow pavement", () => {
      it("shrinks to fit", () => {
        const narrow = balconies({ ...mansion, roads: kerb(2.1) });
        expect(narrow.length).toBe(drawn.length);
        for (const { depth } of narrow) expect(depth).toBe(1);
      });
    });

    it("never reaches over the road edge", () => {
      for (const pavement of [0.5, 1, 1.5, 2, 2.5, 3])
        for (const { depth } of balconies({ ...mansion, roads: kerb(pavement) }))
          expect(depth).toBeLessThan(pavement);
    });

    describe("with a pavement too narrow for any", () => {
      it("skips them", () => {
        expect(balconies({ ...mansion, roads: kerb(1.7) })).toEqual([]);
      });
    });

    it("stacks them up to the floor below the top", () => {
      expect(floorsOf(drawn)).toEqual([1, 2, 3, 4]);
    });

    it("takes every other bay", () => {
      const bayIndex = drawn.map(({ from }) => Math.floor(from * 8));
      expect(new Set(bayIndex.map((k) => k % 2)).size).toBe(1);
      expect(new Set(bayIndex).size).toBe(4);
    });

    describe("with the phone profile", () => {
      it("keeps the two lowest floors", () => {
        expect(floorsOf(balconies(mansion, "few"))).toEqual([1, 2]);
      });
    });

    describe("with a stepped section beside it", () => {
      it("keeps a metre off the joint", () => {
        const edges = frame().slice.edges.map((edge, i): Edge =>
          i === 1 ? { ...edge, kind: "cut" } : edge,
        );
        const slice = { ...frame().slice, edges };
        expect(drawn.some(({ to }) => (1 - to) * 32 < 1)).toBe(true);
        const stepped = balconies({ ...mansion, slice });
        expect(stepped.length).toBeGreaterThan(0);
        for (const { to } of stepped) expect((1 - to) * 32).toBeGreaterThanOrEqual(1);
      });
    });

    describe("with a section on a raised grid", () => {
      it("follows the section's storeys", () => {
        const slice = { ...frame().slice, grid: { ...grid(6), origin: 1.5 }, foot: 1.5 };
        const raised = balconies({ ...mansion, slice });
        expect(raised).toHaveLength(drawn.length);
        raised.forEach(({ low }, k) => expect(low - 1.5).toBeCloseTo(drawn[k]!.low));
      });
    });

    describe("with a pavement too narrow for it", () => {
      it("draws none", () => {
        expect(balconies({ ...mansion, roads: { near: () => true } })).toEqual([]);
      });
    });
  });

  describe("with a stucco terrace", () => {
    it("ends each run on a pier", () => {
      const runs = balconies({ style: style("stucco") });
      expect(runs.length).toBeGreaterThan(0);
      for (const { from, to } of runs) {
        expect((from * 32 - 0.16) % 4).toBeCloseTo(0);
        expect((to * 32 + 0.16) % 4).toBeCloseTo(0);
      }
    });
  });

  describe("with an office block", () => {
    const drawn = balconies(office);

    it("lays slabs on the upper floors", () => {
      expect(floorsOf(drawn)).toEqual([2, 3, 4]);
    });

    it("fits solid rails", () => {
      for (const { railing } of drawn) expect(railing).toBe("solid");
    });

    it("runs the slab along the front", () => {
      for (const { from, to } of drawn) expect((to - from) * 32).toBeCloseTo(32 - 0.32);
    });
  });
});

describe("projectionQuads", () => {
  const projections = plan({ style: style("stucco") });
  const drawn = projectionQuads(
    { ring: RING, grid: grid(4), owner: "city", building: 0 },
    style("stucco"),
    projections,
  );
  const triangles = (corners: number) => (corners === 4 ? 2 : 1);

  it("keeps each piece under 150 triangles", () => {
    const bays = projections.filter(({ kind }) => kind === "bayWindow").length;
    const balconies = projections.filter(({ kind }) => kind === "balcony").length;
    const count = (quads: typeof drawn.bayWindow) =>
      quads.reduce((sum, { corners }) => sum + triangles(corners.length), 0);
    expect(bays).toBeGreaterThan(0);
    expect(balconies).toBeGreaterThan(0);
    expect(count(drawn.bayWindow) / bays).toBeLessThanOrEqual(150);
    expect(count(drawn.balcony) / balconies).toBeLessThanOrEqual(300);
  });

  describe.each([
    ["a mansion block", mansion, 6],
    ["an office block", office, 6],
  ] as const)("with %s", (_, overrides, rows) => {
    const own = balconies(overrides);
    const quads = projectionQuads(
      { ring: RING, grid: grid(rows), owner: "city", building: 0 },
      overrides.style,
      own,
    ).balcony;

    it("keeps each balcony under 300 triangles", () => {
      const count = quads.reduce((sum, { corners }) => sum + triangles(corners.length), 0);
      expect(own.length).toBeGreaterThan(0);
      expect(count / own.length).toBeLessThanOrEqual(300);
    });

    it("projects no further than its depth", () => {
      for (const { corners } of quads)
        for (const [x, , z] of corners)
          expect(distanceToSegment(x, -z, RING[0]!, RING[1]!)).toBeLessThanOrEqual(BALCONY + 1e-9);
    });
  });

  it("projects no further than its depth", () => {
    const reach = (quads: typeof drawn.balcony, depth: number) => {
      for (const { corners } of quads)
        for (const [x, , z] of corners)
          expect(distanceToSegment(x, -z, RING[0]!, RING[1]!)).toBeLessThanOrEqual(depth + 1e-9);
    };
    reach(drawn.bayWindow, DEPTH + BAY_EAVES);
    reach(drawn.balcony, BALCONY);
  });

  describe("with storey bands on the wall", () => {
    const civic = style("civic");
    const banded = { ring: RING, grid: grid(4, 4.2), owner: "city" as const, building: 0 };
    const bay: Projection = {
      kind: "bayWindow",
      edge: 0,
      from: 0.1,
      to: 0.2,
      low: 2,
      high: 9,
      facade: [ATLAS_ROWS.classical, -1],
    };
    const body = bodyQuads(
      {
        ...banded,
        id: 0,
        building: 0,
        edges: RING.map((): Edge => ({ kind: "open", source: 0, street: true, low: 0, high: 0 })),
        foot: 0,
        start: 0,
        attic: 0,
        wallTop: 14,
        roof: { ...roofEnvelope(RING, new Set(), "flat", 14, 14), inner: RING },
      },
      RING.map((a, i) => ({
        length: Math.hypot(RING[(i + 1) % 4]![0] - a[0], RING[(i + 1) % 4]![1] - a[1]),
        stretches: [street()],
      })),
      RING.map((): [number, number] => [ATLAS_ROWS.classical, -1]),
      civic,
    );
    const shadeAt = (h: number) =>
      body.find(({ corners }) => {
        const heights = corners.map(([, y]) => y);
        return Math.min(...heights) <= h && h <= Math.max(...heights);
      })!.color;

    it("shades each bay face like the wall behind it", () => {
      const faces = projectionQuads(banded, civic, [bay]).bayWindow.filter(
        ({ corners, surface }) =>
          surface !== WALL_SURFACE.slate && new Set(corners.map(([, y]) => y)).size === 2,
      );
      const tone = bayTone(civic, 0);
      const wall = new Color(civic.wall);
      expect(faces.length).toBeGreaterThan(0);
      for (const { corners, color } of faces) {
        const heights = corners.map(([, y]) => y);
        const middle = (Math.min(...heights) + Math.max(...heights)) / 2;
        const shade = shadeAt(middle).r / wall.r;
        expect(color.r).toBeCloseTo(tone.r * shade);
        expect(color.g).toBeCloseTo(tone.g * shade);
        expect(color.b).toBeCloseTo(tone.b * shade);
      }
    });
  });

  describe("with a bay window", () => {
    const bay: Projection = {
      kind: "bayWindow",
      edge: 0,
      from: 0.1,
      to: 0.2,
      low: 2,
      high: 9,
      facade: [ATLAS_ROWS.sash, -1],
    };
    const quads = projectionQuads(
      { ring: RING, grid: grid(4), owner: "city", building: 0 },
      style("brick"),
      [bay],
    ).bayWindow;
    const upward = quads.filter(({ corners: [p, q, r] }) => {
      const [ux, , uz] = [q![0] - p![0], q![1] - p![1], q![2] - p![2]];
      const [vx, , vz] = [r![0] - p![0], r![1] - p![1], r![2] - p![2]];
      return uz * vx - ux * vz > 1e-9;
    });

    it("roofs it with no open top", () => {
      const samples = Array.from({ length: 21 }, (_, i) =>
        Array.from({ length: 5 }, (_, j): Vec2 => {
          const out = (DEPTH * (j + 0.5)) / 5;
          const splay = out + 0.01;
          return [3.2 + splay + ((3.2 - 2 * splay) * i) / 20, -out];
        }),
      ).flat();
      for (const [x, y] of samples) {
        const covered = upward.some(({ corners }) =>
          pointInPolygon(
            x,
            y,
            corners.map(([px, , pz]): Vec2 => [px, -pz]),
          ),
        );
        expect(covered).toBe(true);
      }
    });

    it("rises from the wall tops to a ridge", () => {
      const walls = quads.filter(({ surface }) => surface === WALL_SURFACE.brick);
      const roof = quads.filter(({ surface }) => surface === WALL_SURFACE.slate);
      const tops = walls.flatMap(({ corners }) => corners.map(([, h]) => h));
      const eaves = roof.flatMap(({ corners }) => corners.map(([, h]) => h));
      expect(roof.length).toBeGreaterThan(0);
      expect(Math.min(...eaves)).toBeCloseTo(Math.max(...tops));
      expect(Math.max(...eaves)).toBeGreaterThan(Math.max(...tops));
    });
  });

  it("aligns fronts with the window grid", () => {
    const fronts = drawn.bayWindow.filter(
      ({ corners, facade }) => facade[0] >= 0 && Math.abs(-corners[0]![2]) > DEPTH - 1e-6,
    );
    expect(fronts.length).toBeGreaterThan(0);
    for (const { corners, uv } of fronts) {
      expect(uv[0]![0]).toBeCloseTo(corners[0]![0]);
      expect(uv[0]![1]).toBeCloseTo(corners[0]![1]);
    }
  });
});

describe("bayTone", () => {
  const value = (color: Color) => {
    const { r, g, b } = color.getRGB(new Color(), SRGBColorSpace);
    return Math.max(r, g, b);
  };
  const steps = (wall: FacadeStyle) =>
    Array.from(
      { length: 40 },
      (_, building) => value(bayTone(wall, building)) / value(new Color(wall.wall)),
    );
  const within = (ratio: number) =>
    (ratio >= 0.88 && ratio <= 0.92) || (ratio >= 1.08 && ratio <= 1.12);

  describe("with a brick wall", () => {
    it("darkens the bay by a step", () => {
      for (const ratio of steps(style("brick"))) expect(ratio).toBeCloseTo(1 - BAY_TONE);
    });
  });

  describe("with a render wall", () => {
    const ratios = steps(style("stucco"));

    it("steps lighter or darker", () => {
      for (const ratio of ratios) expect(within(ratio)).toBe(true);
      expect(ratios.some((ratio) => ratio > 1)).toBe(true);
      expect(ratios.some((ratio) => ratio < 1)).toBe(true);
    });
  });

  describe("with a white render wall", () => {
    it("darkens rather than clip", () => {
      for (const ratio of steps({ ...style("stucco"), wall: "#F8F4EC" }))
        expect(ratio).toBeCloseTo(1 - BAY_TONE);
    });
  });
});

describe("projections in a drawn terrace", () => {
  const footprint = (offset: number): Vec2[] => [
    [offset, 10],
    [offset + 40, 10],
    [offset + 40, 22],
    [offset, 22],
  ];
  const offset = Array.from({ length: 60 }, (_, k) => k * 61).find(
    (x) =>
      facadeStyle({ height: 15, base: 0, footprint: footprint(x) }).kind === "brick" &&
      !facadeStyle({ height: 15, base: 0, footprint: footprint(x) }).shops,
  )!;
  const building: Building = { height: 15, base: 0, footprint: footprint(offset) };
  const road: Road = {
    kind: "minor",
    width: 8,
    bridge: false,
    points: [
      [offset - 20, 4],
      [offset + 60, 4],
    ],
  };
  const city = { buildings: [building], roads: [road], areas: [] };
  const flat = {
    surfaceHeight: () => 0,
    terrainHeight: () => 0,
    deckHeight: () => 0,
    waterLevel: () => 0,
  };
  const pieces = (profile: keyof typeof CITY_QUALITY) =>
    drawCity(city, flat, { detail: CITY_QUALITY[profile].detail }).pieces;
  const of = (kind: PieceKind, profile: keyof typeof CITY_QUALITY = "desktop") =>
    pieces(profile)
      .filter((piece) => piece.kind === kind)
      .flatMap(({ geometry }) => {
        const position = geometry.getAttribute("position");
        return Array.from({ length: position.count }, (_, i): [number, number, number] => [
          position.getX(i),
          -position.getZ(i),
          position.getY(i),
        ]);
      });

  it("draws bay windows", () => {
    expect(of("bayWindow").length).toBeGreaterThan(0);
  });

  it("wraps string courses round bay windows", () => {
    const course = 0.12;
    const wrapped = of("ledge").filter(([, y]) => Math.abs(y - (10 - DEPTH - course)) < 1e-3);
    expect(wrapped.length).toBeGreaterThan(0);
  });

  it("passes the building checks", () => {
    const drawing = drawCity(city, flat, { detail: CITY_QUALITY.desktop.detail });
    const defects = checkPieces(drawing).filter(
      ({ kind }) => kind === "bayWindow" || kind === "balcony",
    );
    expect(defects).toEqual([]);
  });

  it("stays within the overhang limit", () => {
    for (const [, y] of of("bayWindow")) expect(10 - y).toBeLessThanOrEqual(OVERHANG_LIMIT);
  });

  it("draws the same geometry on every build", () => {
    expect(of("bayWindow")).toEqual(of("bayWindow"));
  });

  it("puts the same bay windows on the phone", () => {
    expect(of("bayWindow", "phone")).toEqual(of("bayWindow"));
  });

  describe("with the low profile", () => {
    it("draws none", () => {
      expect(of("bayWindow", "low")).toEqual([]);
      expect(of("balcony", "low")).toEqual([]);
    });
  });
});

describe.each([
  ["mansion block", 21, (s: FacadeStyle) => s.windows === ATLAS_ROWS.mansion],
  ["stucco stack", 15, (s: FacadeStyle) => s.windows === STUCCO_STACK],
  ["office tower", 45, (s: FacadeStyle) => s.kind === "office"],
] as const)("balconies on a drawn %s", (_, height, wanted) => {
  const footprint = (offset: number): Vec2[] => [
    [offset, 10],
    [offset + 40, 10],
    [offset + 40, 22],
    [offset, 22],
  ];
  const flat = {
    surfaceHeight: () => 0,
    terrainHeight: () => 0,
    deckHeight: () => 0,
    waterLevel: () => 0,
  };
  const drawing = (profile: keyof typeof CITY_QUALITY) =>
    Array.from({ length: 400 }, (_, k) => k * 61)
      .map((offset) => {
        const building: Building = { height, base: 0, footprint: footprint(offset) };
        const road: Road = {
          kind: "minor",
          width: 8,
          bridge: false,
          points: [
            [offset - 20, 4],
            [offset + 60, 4],
          ],
        };
        return { building, road };
      })
      .filter(({ building }) => wanted(facadeStyle(building)))
      .map(({ building, road }) =>
        drawCity({ buildings: [building], roads: [road] }, flat, {
          detail: CITY_QUALITY[profile].detail,
        }),
      )
      .find((drawn) => drawn.pieces.some(({ kind }) => kind === "balcony"))!;
  const desktop = drawing("desktop");

  it("draws balconies", () => {
    expect(desktop).toBeDefined();
  });

  it("passes the building checks", () => {
    expect(checkPieces(desktop)).toEqual([]);
  });

  const points = (kind: PieceKind) =>
    desktop.pieces
      .filter((piece) => piece.kind === kind)
      .flatMap(({ geometry }) => {
        const position = geometry.getAttribute("position");
        return Array.from({ length: position.count }, (_, i): [number, number, number] => [
          position.getX(i),
          -position.getZ(i),
          position.getY(i),
        ]);
      });

  it("keeps off the carriageway", () => {
    const carriageway = 4 + 8 / 2;
    expect(points("balcony").length).toBeGreaterThan(0);
    for (const [, y] of points("balcony")) expect(y).toBeGreaterThan(carriageway);
  });

  it("hangs every balcony on its own wall", () => {
    const top = Math.max(...points("body").map(([, , h]) => h));
    const ring = footprint(Math.min(...points("body").map(([x]) => x)));
    for (const [x, y, h] of points("balcony")) {
      const reach = Math.min(
        ...ring.map((a, i) => distanceToSegment(x, y, a, ring[(i + 1) % ring.length]!)),
      );
      expect(reach).toBeLessThanOrEqual(BALCONY + 1e-6);
      expect(h).toBeLessThan(top);
    }
  });
});

describe("projections on a wavy shop frontage", () => {
  const step = Math.sqrt(3 ** 2 - 0.6 ** 2);
  const wavy = (offset: number): Vec2[] => [
    ...Array.from({ length: 11 }, (_, k): Vec2 => [offset + k * step, 10 + (k % 2) * 0.6]),
    [offset + 10 * step, 22],
    [offset, 22],
  ];
  const straight = (offset: number): Vec2[] => [
    [offset, 10],
    [offset + 10 * step, 10],
    [offset + 10 * step, 22],
    [offset, 22],
  ];
  const bent = (offset: number): Vec2[] => {
    const front = [8, 2, 8, 2, 8].reduce<Vec2[]>(
      (points, length, k) => {
        const [x, y] = points.at(-1)!;
        const heading = ((k % 2) * 8 * Math.PI) / 180;
        return [...points, [x + length * Math.cos(heading), y + length * Math.sin(heading)]];
      },
      [[offset, 10]],
    );
    return [...front, [front.at(-1)![0], 22], [offset, 22]];
  };
  const shops = (footprint: Vec2[]) => facadeStyle({ height: 15, base: 0, footprint }).shops;
  const offset = Array.from({ length: 400 }, (_, k) => k * 61).find(
    (x) => shops(wavy(x)) && shops(straight(x)) && shops(bent(x)),
  )!;
  const kinds = (footprint: Vec2[]) => {
    const road: Road = {
      kind: "minor",
      width: 8,
      bridge: false,
      points: [
        [offset - 20, 4],
        [offset + 60, 4],
      ],
    };
    const flat = {
      surfaceHeight: () => 0,
      terrainHeight: () => 0,
      deckHeight: () => 0,
      waterLevel: () => 0,
    };
    const city = { buildings: [{ height: 15, base: 0, footprint }], roads: [road], areas: [] };
    const front = ([x, y]: Vec2) =>
      x > offset + 0.5 && x < offset + 10 * step - 0.5 && y > 7 && y < 11;
    const fronted = drawCity(city, flat).pieces.filter(({ geometry }) => {
      const position = geometry.getAttribute("position");
      return Array.from({ length: position.count }, (_, i): Vec2 => [
        position.getX(i),
        -position.getZ(i),
      ]).some(front);
    });
    return new Set(fronted.map(({ kind }) => kind));
  };

  it("puts shops on a straight frontage", () => {
    expect(kinds(straight(offset)).has("shopSign")).toBe(true);
  });

  it("puts no shop or bay on a folded run", () => {
    const drawn = kinds(bent(offset));
    expect(
      ["shopSign", "awning", "bayWindow"].filter((kind) => drawn.has(kind as PieceKind)),
    ).toEqual([]);
  });

  it("puts no shop or bay on cropped bays", () => {
    const drawn = kinds(wavy(offset));
    expect(
      ["shopSign", "awning", "bayWindow"].filter((kind) => drawn.has(kind as PieceKind)),
    ).toEqual([]);
  });
});
