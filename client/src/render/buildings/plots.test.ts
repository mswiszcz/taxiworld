import { Color } from "three";
import { describe, expect, it } from "vitest";
import type { Vec2 } from "@taxiworld/shared";
import { BAY_METRES, wallSpan } from "../facadeAtlas.ts";
import {
  ATLAS_ROWS,
  WALL_PALETTES,
  roofFamily,
  type FacadeKind,
  type FacadeStyle,
} from "../facades.ts";
import type { Edge, EdgeKind } from "./envelope.ts";
import type { EdgeExposure, Stretch } from "./exposure.ts";
import {
  COLOUR_GAP,
  besideWalls,
  colourDistance,
  nearestPlot,
  planPlots,
  plotAt,
  storeyBands,
  type SlicePlots,
} from "./plots.ts";

const style = (kind: FacadeKind, wall = "#C8553D"): FacadeStyle => ({
  kind,
  wall,
  trim: "#F6EBD2",
  roof: "#5A6272",
  windows: ATLAS_ROWS.sash,
  shops: true,
  sign: 0,
  awning: "#A44636",
  cornice: true,
  roofShape: "flat",
  roofDetail: "chimneys",
});

const box = (x: number, y: number, width: number, depth = 12): Vec2[] => [
  [x, y],
  [x + width, y],
  [x + width, y + depth],
  [x, y + depth],
];

const street = (from = 0, to = 1): Stretch => ({
  from,
  to,
  contact: { kind: "street" },
  hiddenTo: -Infinity,
  clearance: Infinity,
});

const covered = (from: number, to: number): Stretch => ({
  from,
  to,
  contact: { kind: "solid", slice: 3, sibling: false },
  hiddenTo: 9,
  clearance: 0,
});

function frontage(ring: Vec2[], kinds: EdgeKind[], streets: boolean[]) {
  const edges = ring.map((_, i): Edge => ({
    kind: kinds[i]!,
    source: i,
    street: streets[i]!,
    low: 0,
    high: 0,
  }));
  const exposure = ring.map((a, i): EdgeExposure => {
    const b = ring[(i + 1) % ring.length]!;
    return { length: Math.hypot(b[0] - a[0], b[1] - a[1]), stretches: [street()] };
  });
  return { slice: { ring, edges, owner: "city" as const, roof: {} }, exposure };
}

const terrace = (x: number, width: number) =>
  frontage(box(x, 0, width), ["open", "party", "open", "party"], [true, false, false, false]);

const widths = (plan: SlicePlots, lengths: readonly number[]) =>
  plan.plots.map(({ spans }) =>
    spans.reduce(
      (sum, open, i) => sum + open.reduce((s, [a, b]) => s + (b - a), 0) * lengths[i]!,
      0,
    ),
  );

const sweep = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, k) => from + k);

describe("planPlots", () => {
  it("keeps a 24 m frontage whole", () => {
    const { slice, exposure } = terrace(0, 24);
    expect(planPlots(slice, exposure, [], style("brick")).plots).toEqual([]);
  });

  it("splits a 25 m frontage", () => {
    const { slice, exposure } = terrace(0, 25);
    expect(planPlots(slice, exposure, [], style("brick")).plots.length).toBeGreaterThan(1);
  });

  it("keeps plot widths within 8 to 16 m", () => {
    for (const width of sweep(25, 90)) {
      const { slice, exposure } = terrace(width * 7.3, width);
      const plan = planPlots(slice, exposure, [], style("brick"));
      for (const plotWidth of widths(
        plan,
        exposure.map(({ length }) => length),
      )) {
        expect(plotWidth).toBeGreaterThanOrEqual(8 - 1e-6);
        expect(plotWidth).toBeLessThanOrEqual(16 + 1e-6);
      }
    }
  });

  it("puts every joint on a bay edge", () => {
    for (const width of sweep(25, 90)) {
      const { slice, exposure } = terrace(width * 3.1, width);
      const bays = wallSpan(exposure[0]!.length) / BAY_METRES;
      for (const { edge, at } of planPlots(slice, exposure, [], style("stucco")).joints) {
        expect(edge).toBe(0);
        expect(at * bays).toBeCloseTo(Math.round(at * bays), 9);
      }
    }
  });

  it("gives stucco broader plots than brick", () => {
    const mean = (kind: FacadeKind) => {
      const all = sweep(30, 90).flatMap((width) => {
        const { slice, exposure } = terrace(width * 5, width);
        return widths(
          planPlots(slice, exposure, [], style(kind)),
          exposure.map(({ length }) => length),
        );
      });
      return all.reduce((sum, w) => sum + w, 0) / all.length;
    };
    expect(mean("stucco")).toBeGreaterThan(mean("brick") + 2);
  });

  describe("with a wall ad on the frontage", () => {
    it("keeps joints off the ad", () => {
      for (const width of sweep(30, 60)) {
        const { slice, exposure } = terrace(width * 2, width);
        const keepOut = { edge: 0, from: 0.2, to: 0.6, low: 4, high: 9 };
        for (const { at } of planPlots(slice, exposure, [keepOut], style("brick")).joints) {
          expect(at < 0.2 - 0.2 / width || at > 0.6 + 0.2 / width).toBe(true);
        }
      }
    });
  });

  describe("with a neighbour hiding part of the frontage", () => {
    it("keeps joints on the open wall", () => {
      for (const width of sweep(30, 60)) {
        const { slice, exposure } = terrace(width * 2, width);
        exposure[0] = { ...exposure[0]!, stretches: [street(0, 0.5), covered(0.5, 1)] };
        for (const { at } of planPlots(slice, exposure, [], style("brick")).joints) {
          expect(at).toBeLessThan(0.5);
        }
      }
    });
  });

  it("never gives neighbouring plots the same colour", () => {
    for (const kind of ["townhouse", "brick", "stucco"] as const) {
      for (const width of sweep(25, 120)) {
        const { slice, exposure } = terrace(width * 11, width);
        const { plots } = planPlots(slice, exposure, [], style(kind, WALL_PALETTES[kind][0]!));
        plots.slice(1).forEach(({ look }, p) => {
          const before = new Color(plots[p]!.look.wall);
          expect(colourDistance(new Color(look.wall), before)).toBeGreaterThanOrEqual(COLOUR_GAP);
        });
      }
    }
  });

  it("keeps the building's look on the first plot", () => {
    const { slice, exposure } = terrace(0, 60);
    const own = style("brick", "#B5543F");
    const [first] = planPlots(slice, exposure, [], own).plots;
    expect(first!.look).toMatchObject({ wall: own.wall, windows: own.windows, roof: own.roof });
  });

  it("plans the same plots every time", () => {
    const first = terrace(40, 70);
    const second = terrace(40, 70);
    expect(planPlots(first.slice, first.exposure, [], style("brick"))).toEqual(
      planPlots(second.slice, second.exposure, [], style("brick")),
    );
  });

  it("covers the frontage from party wall to party wall", () => {
    const { slice, exposure } = terrace(0, 50);
    const { plots } = planPlots(slice, exposure, [], style("brick"));
    const front = plots.flatMap(({ spans }) => spans[0]!);
    expect(front[0]![0]).toBe(0);
    expect(front.at(-1)![1]).toBe(1);
    expect(plots.every(({ spans }) => spans.slice(1).every((open) => open.length === 0))).toBe(
      true,
    );
  });

  describe("with gables at both ends", () => {
    it("keeps the end plots' parapets off the rakes", () => {
      for (const width of sweep(30, 70)) {
        const { slice, exposure } = terrace(width * 3, width);
        const { plots } = planPlots(
          { ...slice, roof: { inner: slice.ring } },
          exposure,
          [],
          style("brick"),
        );
        expect([plots[0]!.look.course, plots.at(-1)!.look.course]).toEqual([0, 0]);
      }
    });
  });

  describe("with open side walls", () => {
    it("keeps the end plots' cornices level round the corners", () => {
      for (const width of sweep(30, 70)) {
        const ring = box(width * 3, 0, width);
        const { slice, exposure } = frontage(
          ring,
          ["open", "open", "party", "open"],
          [true, false, false, false],
        );
        const { plots } = planPlots(slice, exposure, [], style("brick"));
        expect([plots[0]!.look.course, plots.at(-1)!.look.course]).toEqual([0, 0]);
      }
    });
  });

  describe("with flat-roofed party walls at both ends", () => {
    it("lets the end plots step their cornices", () => {
      const ends = sweep(30, 70).flatMap((width) => {
        const { slice, exposure } = terrace(width * 3, width);
        const { plots } = planPlots(slice, exposure, [], style("brick"));
        return [plots[0]!.look.course, plots.at(-1)!.look.course];
      });
      expect(ends.some((course) => course > 0)).toBe(true);
    });
  });

  describe("with a shallow building behind the frontage", () => {
    it("keeps every cornice level", () => {
      for (const width of sweep(30, 70)) {
        const { slice, exposure } = frontage(
          box(width * 3, 0, width, 0.8),
          ["open", "party", "open", "party"],
          [true, false, false, false],
        );
        const { plots } = planPlots(slice, exposure, [], style("brick"));
        expect(plots.every(({ look }) => look.course === 0)).toBe(true);
      }
    });
  });

  describe("with terrace steps at both ends", () => {
    it("keeps the end plots' parapets level with the cornice", () => {
      for (const width of sweep(30, 70)) {
        const ring = box(width * 3, 0, width);
        const { slice, exposure } = frontage(
          ring,
          ["open", "cut", "open", "cut"],
          [true, false, false, false],
        );
        const { plots } = planPlots(slice, exposure, [], style("brick"));
        expect([plots[0]!.look.course, plots.at(-1)!.look.course]).toEqual([0, 0]);
      }
    });
  });

  describe("with a corner frontage", () => {
    it("wraps one plot round the corner", () => {
      const ring = box(0, 0, 30, 20);
      const { slice, exposure } = frontage(
        ring,
        ["open", "open", "party", "party"],
        [true, true, false, false],
      );
      const plan = planPlots(slice, exposure, [], style("brick"));
      expect(plan.joints.every(({ at }) => at > 0 && at < 1)).toBe(true);
      expect(plotAt(plan, 0, 1)).toBe(plotAt(plan, 1, 0));
    });
  });

  describe("with a bend in the frontage", () => {
    const bent = (degrees: number) => {
      const turn = (degrees * Math.PI) / 180;
      const knee: Vec2 = [14 + 14 * Math.cos(turn), 14 * Math.sin(turn)];
      return frontage(
        [
          [0, 0],
          [14, 0],
          knee,
          [knee[0] - 12 * Math.sin(turn), knee[1] + 12 * Math.cos(turn)],
          [0, 12],
        ],
        ["open", "open", "party", "open", "party"],
        [true, true, false, false, false],
      );
    };
    const ads = [
      { edge: 0, from: 0, to: 0.85, low: 4, high: 9 },
      { edge: 1, from: 0.15, to: 1, low: 4, high: 9 },
    ];

    it("puts a joint on a shallow bend", () => {
      const { slice, exposure } = bent(10);
      expect(planPlots(slice, exposure, ads, style("brick")).joints).toEqual([{ edge: 0, at: 1 }]);
    });

    it("never puts one on a sharp corner", () => {
      const { slice, exposure } = bent(90);
      expect(planPlots(slice, exposure, ads, style("brick")).plots).toEqual([]);
    });
  });

  describe("with an earlier slice of the same building", () => {
    const before = { wall: "#C8553D", windows: ATLAS_ROWS.sash, roof: "#5A6272", course: 0 };

    it("gives a short slice a new colour", () => {
      const { slice, exposure } = terrace(0, 12);
      const { plots } = planPlots(slice, exposure, [], style("brick"), before);
      expect(plots).toHaveLength(1);
      expect(
        colourDistance(new Color(plots[0]!.look.wall), new Color(before.wall)),
      ).toBeGreaterThanOrEqual(COLOUR_GAP);
    });

    it("starts a long slice in a new colour", () => {
      const { slice, exposure } = terrace(0, 50);
      const { plots } = planPlots(slice, exposure, [], style("brick"), before);
      expect(
        colourDistance(new Color(plots[0]!.look.wall), new Color(before.wall)),
      ).toBeGreaterThanOrEqual(COLOUR_GAP);
    });
  });

  describe("with a neighbour in the same colour", () => {
    const same = "#C8553D";
    const beside = () => same;

    it("moves the first and last plot off it", () => {
      for (const width of sweep(30, 70)) {
        const { slice, exposure } = terrace(width * 5, width);
        const { plots } = planPlots(slice, exposure, [], style("brick", same), undefined, beside);
        for (const plot of [plots[0]!, plots.at(-1)!])
          expect(colourDistance(new Color(plot.look.wall), new Color(same))).toBeGreaterThanOrEqual(
            COLOUR_GAP,
          );
      }
    });
  });

  describe("with a large mansard", () => {
    it("keeps every plot roof in the building's family", () => {
      const mansard = { ...style("stucco"), roofShape: "mansard" as const, roof: "#88837B" };
      for (const width of sweep(30, 70)) {
        const { slice, exposure } = terrace(width * 6, width);
        const { plots } = planPlots(
          { ...slice, roof: { inner: slice.ring } },
          exposure,
          [],
          mansard,
        );
        for (const { look } of plots) expect(roofFamily(mansard)).toContain(look.roof);
      }
    });
  });

  it("gives every plot its own seed", () => {
    const { slice, exposure } = terrace(0, 70);
    const seeds = planPlots(slice, exposure, [], style("brick")).plots.map(({ seed }) => seed);
    expect(new Set(seeds).size).toBe(seeds.length);
  });

  describe("with streets all round", () => {
    it("starts the loop at a corner and closes it in a new colour", () => {
      const ring = box(0, 0, 40, 30);
      const { slice, exposure } = frontage(
        ring,
        ["open", "open", "open", "open"],
        [true, true, true, true],
      );
      const { plots } = planPlots(slice, exposure, [], style("brick"));
      const [first, last] = [plots[0]!, plots.at(-1)!];
      expect(colourDistance(new Color(first.look.wall), new Color(last.look.wall))).toBeGreaterThan(
        COLOUR_GAP,
      );
      expect(plots.flatMap(({ spans }) => spans.flat()).every(([a, b]) => b > a)).toBe(true);
    });
  });

  it("leaves civic, office and glass buildings whole", () => {
    for (const kind of ["civic", "office", "glass", "gothic"] as const) {
      const { slice, exposure } = terrace(0, 80);
      expect(planPlots(slice, exposure, [], style(kind)).plots).toEqual([]);
    }
  });

  it("leaves restyled landmarks whole", () => {
    const { slice, exposure } = terrace(0, 80);
    expect(planPlots({ ...slice, owner: "landmark" }, exposure, [], style("brick")).plots).toEqual(
      [],
    );
  });
});

describe("storeyBands", () => {
  const grid = { origin: 2, ground: 4.2 as const, storey: 3.5, rows: 4 };

  it("gives a civic building a base and a top storey", () => {
    const bands = storeyBands(style("civic"), "city", grid);
    expect(bands.map(({ from, to }) => [from, to])).toEqual([
      [-Infinity, 6.2],
      [16.7, Infinity],
    ]);
    expect(bands[0]!.shade).toBeLessThan(1);
    expect(bands[1]!.shade).toBeGreaterThan(1);
  });

  it("swaps the civic top storey's windows", () => {
    const civic = { ...style("civic"), windows: ATLAS_ROWS.classical };
    expect(storeyBands(civic, "city", grid)[1]!.windows).toBe(ATLAS_ROWS.arched);
  });

  it("keeps the window row of an office", () => {
    expect(storeyBands(style("office"), "city", grid)[1]!.windows).toBeUndefined();
  });

  describe("without shops", () => {
    it("has only a base band over two storeys", () => {
      const bands = storeyBands(style("office"), "city", { ...grid, ground: 0, rows: 2 });
      expect(bands.map(({ from, to }) => [from, to])).toEqual([[-Infinity, 5.5]]);
    });
  });

  it("leaves terraces and landmarks unbanded", () => {
    expect(storeyBands(style("brick"), "city", grid)).toEqual([]);
    expect(storeyBands(style("civic"), "landmark", grid)).toEqual([]);
  });
});

describe("nearestPlot", () => {
  it("finds the plot in front of a point behind the frontage", () => {
    const { slice, exposure } = terrace(0, 50);
    const plan = planPlots(slice, exposure, [], style("brick"));
    for (const plot of plan.plots) {
      const [from, to] = plot.spans[0]![0]!;
      const middle: Vec2 = [((from + to) / 2) * 50, 10];
      expect(nearestPlot(plan, slice.ring, middle)).toBe(plot);
    }
  });
});

describe("besideWalls", () => {
  const ring = box(0, 0, 40);
  const neighbour = terrace(-40.2, 40);
  const plan = planPlots(neighbour.slice, neighbour.exposure, [], style("brick", "#B5651D"));
  const touching = (sibling: boolean): EdgeExposure[] =>
    ring.map((_, i) => ({
      length: 40,
      stretches: [
        i === 3
          ? {
              ...street(),
              contact: { kind: "solid", slice: 7, sibling },
              hiddenTo: 12,
              clearance: 0,
            }
          : street(),
      ],
    }));
  const kinds: Pick<Edge, "kind">[] = ["open", "party", "open", "party"].map((kind) => ({
    kind: kind as EdgeKind,
  }));
  const lookup = (slice: number) =>
    slice === 7
      ? { ring: neighbour.slice.ring, style: style("brick", "#B5651D"), plan }
      : undefined;

  it("reads the neighbour's plot at the shared corner", () => {
    const beside = besideWalls(ring, kinds, touching(false), lookup);
    const corner = nearestPlot(plan, neighbour.slice.ring, ring[0]!)!;
    expect(beside(3, 1)).toBe(corner.look.wall);
  });

  describe("with a sibling slice", () => {
    it("reads nothing", () => {
      expect(besideWalls(ring, kinds, touching(true), lookup)(3, 1)).toBeUndefined();
    });
  });

  describe("with an open wall", () => {
    it("reads nothing", () => {
      expect(besideWalls(ring, kinds, touching(false), lookup)(0, 1)).toBeUndefined();
    });
  });
});
