import { describe, expect, it } from "vitest";
import { Color, SRGBColorSpace } from "three";
import { pointInPolygon, type Vec2 } from "@taxiworld/shared";
import {
  GOTHIC_STOREY_METRES,
  GROUND_FLOOR_METRES,
  ROOFTOP_STOREY_METRES,
} from "../../facadeAtlas.ts";
import { roofEnvelope, type Edge, type SliceEnvelope } from "../envelope.ts";
import type { EdgeExposure, Stretch } from "../exposure.ts";
import type { Quad, Span } from "../quads.ts";
import { lineAbove, type StoreyGrid } from "../storeys.ts";
import type { FacadeStyle } from "../../facades.ts";
import { AWNING_TOP } from "./awnings.ts";
import { SHOP_MAX_PROJECTION } from "./shopLayout.ts";
import {
  CORNICE,
  LEDGE_RISE,
  ledgeLines,
  ledgeColor,
  ledgeQuads,
  profileQuads,
  type KeepOut,
  type LedgeLine,
  type ProjectingPart,
} from "./ledges.ts";

type Point = [number, number, number];

const TRIM = new Color("#ffffff");
const grid = (rows: number, ground: 0 | 4.2 = 0, storey = 3.5): StoreyGrid => ({
  origin: 1,
  ground,
  storey,
  rows,
});

const RECT: Vec2[] = [
  [0, 0],
  [20, 0],
  [20, 10],
  [0, 10],
];
const ELL: Vec2[] = [
  [0, 0],
  [20, 0],
  [20, 8],
  [8, 8],
  [8, 20],
  [0, 20],
];

const open = (from = 0, to = 1): Stretch => ({
  from,
  to,
  contact: { kind: "street" },
  hiddenTo: -Infinity,
  clearance: Infinity,
});

const solid = (from: number, to: number, hiddenTo: number): Stretch => ({
  from,
  to,
  contact: { kind: "solid", sibling: false },
  hiddenTo,
  clearance: 0.2,
});

function sliceOf(
  ring: Vec2[],
  street = ring.map(() => true),
  kinds: Edge["kind"][] = ring.map(() => "open"),
): SliceEnvelope {
  return {
    id: 0,
    building: 0,
    owner: "city",
    ring,
    edges: ring.map((_, i): Edge => ({
      kind: kinds[i]!,
      source: i,
      street: street[i]!,
      low: 0,
      high: 0,
    })),
    foot: 0,
    start: 1,
    grid: grid(4),
    attic: 0,
    wallTop: 15,
    roof: roofEnvelope(ring, new Set(), "flat", 15, 15),
  };
}

function exposureOf(ring: Vec2[], stretches: (i: number) => Stretch[] = () => [open()]) {
  return ring.map((a, i): EdgeExposure => ({
    length: Math.hypot(
      ring[(i + 1) % ring.length]![0] - a[0],
      ring[(i + 1) % ring.length]![1] - a[1],
    ),
    stretches: stretches(i),
  }));
}

const LINE: LedgeLine[] = ledgeLines(grid(2), "every");

function draw(
  ring: Vec2[],
  stretches?: (i: number) => Stretch[],
  {
    keepOuts = [] as KeepOut[],
    street = ring.map(() => true),
    kinds = ring.map((): Edge["kind"] => "open"),
    lines = LINE,
    fascias = [] as Span[][],
    parts = [] as ProjectingPart[],
  } = {},
): Quad[] {
  const slice = sliceOf(ring, street, kinds);
  return ledgeQuads(
    slice,
    exposureOf(ring, stretches),
    lines,
    [slice],
    keepOuts,
    fascias,
    TRIM,
    parts,
  );
}

const fronts = (quads: Quad[]) =>
  quads.filter(({ corners }) => corners.length === 4 && corners[0]![1] !== corners[2]![1]);
const caps = (quads: Quad[]) => quads.filter(({ corners }) => corners.length === 3);
const key = ([x, h, z]: Point) => [x, h, z].map((v) => v.toFixed(4)).join(",");

describe("ledgeLines", () => {
  describe("with a single storey", () => {
    it("draws no string course", () => {
      expect(ledgeLines(grid(1), "every")).toEqual([]);
    });
  });

  describe("with a shop floor and nothing above", () => {
    it("draws no shelf", () => {
      expect(ledgeLines(grid(0, GROUND_FLOOR_METRES), "every")).toEqual([]);
    });
  });

  describe("with a shop floor", () => {
    const [shelf] = ledgeLines(grid(3, GROUND_FLOOR_METRES), "every");

    it("puts the shelf on the ground-band line", () => {
      expect(shelf!.height).toBeCloseTo(1 + GROUND_FLOOR_METRES);
    });

    it("keeps the shelf above the awnings", () => {
      expect(shelf!.height - 1).toBeGreaterThan(AWNING_TOP);
    });
  });

  for (const [name, storey] of [
    ["gothic", GOTHIC_STOREY_METRES],
    ["rooftop", ROOFTOP_STOREY_METRES],
  ] as const) {
    describe(`with ${name} storeys`, () => {
      it("lands every line on the grid", () => {
        const rows = grid(5, 0, storey);
        const heights = ledgeLines(rows, "every").map(({ height }) => height);
        expect(heights).toHaveLength(4);
        for (const h of heights) expect(lineAbove(rows, h) + rows.origin).toBeCloseTo(h);
        expect(heights[0]! - rows.origin).toBeCloseTo(storey);
      });
    });
  }

  describe("with cheaper profiles", () => {
    const rows = grid(9, GROUND_FLOOR_METRES);
    const heights = (set: "every" | "alternate" | "shelf") =>
      ledgeLines(rows, set).map(({ height }) => height);

    it("keeps phone lines a subset of desktop", () => {
      expect(heights("every")).toEqual(expect.arrayContaining(heights("alternate")));
      expect(heights("alternate").length).toBeLessThan(heights("every").length);
    });

    it("keeps only the shelf on low", () => {
      expect(heights("shelf")).toEqual([1 + GROUND_FLOOR_METRES]);
      expect(heights("alternate")).toEqual(expect.arrayContaining(heights("shelf")));
    });
  });
});

describe("ledgeQuads", () => {
  describe("with an open detached block", () => {
    const quads = draw(RECT);

    it("wraps every wall", () => {
      expect(fronts(quads)).toHaveLength(4);
    });

    it("leaves no open end", () => {
      expect(caps(quads)).toEqual([]);
    });

    it("hangs a dark soffit under the line", () => {
      const soffits = quads.filter(({ color }) => color.r < TRIM.r);
      expect(soffits).toHaveLength(4);
      for (const { corners } of soffits) for (const [, h] of corners) expect(h).toBeCloseTo(4.5);
    });
  });

  describe("with an L-shaped corner", () => {
    const quads = fronts(draw(ELL));

    it("meets each neighbour at one mitre", () => {
      const bottoms = quads.map(({ corners }) => [
        key(corners[0] as Point),
        key(corners[1] as Point),
      ]);
      bottoms.forEach(([, end], k) => expect(bottoms[(k + 1) % bottoms.length]![0]).toBe(end));
    });

    it("keeps the inner corner short of the walls", () => {
      const inner = quads[2]!.corners[1]!;
      expect(inner[0]).toBeCloseTo(8.12);
      expect(-inner[2]).toBeCloseTo(8.12);
    });
  });

  describe("when fully enclosed", () => {
    it("draws nothing", () => {
      expect(draw(RECT, () => [solid(0, 1, 20)])).toEqual([]);
    });
  });

  describe("with one exposed stretch shorter than a bay", () => {
    it("draws nothing", () => {
      const stretches = (i: number) =>
        i === 0 ? [solid(0, 0.85, 20), open(0.85, 1)] : [solid(0, 1, 20)];
      expect(draw(RECT, stretches)).toEqual([]);
    });
  });

  describe("with a neighbour below the line", () => {
    it("runs over it", () => {
      const quads = draw(RECT, (i) =>
        (i === 0 ? [solid(0, 0.5, 4)] : [open()]).concat(i === 0 ? [open(0.5, 1)] : []),
      );
      expect(fronts(quads)).toHaveLength(4);
    });
  });

  describe("with a neighbour above the line", () => {
    const stretches = (i: number) => (i === 0 ? [solid(0, 0.5, 9), open(0.5, 1)] : [open()]);
    const quads = draw(RECT, stretches);

    it("stops a ledge depth short of it", () => {
      const xs = fronts(quads)[0]!.corners.map(([x]) => x);
      expect(Math.min(...xs)).toBeCloseTo(10.12);
    });

    it("caps the set-back end", () => {
      const ends = caps(quads).map(({ corners: [apex] }) => apex![0].toFixed(2));
      expect([...new Set(ends)].sort()).toEqual(["0.00", "10.12"]);
    });
  });

  describe("without a street on the wall", () => {
    it("draws nothing on a long back wall", () => {
      const quads = draw(RECT, undefined, { street: [true, false, false, false] });
      expect(fronts(quads)).toHaveLength(1);
    });
  });

  describe("with a short party jog left open", () => {
    const JOG: Vec2[] = [
      [0, 0],
      [20, 0],
      [20, 2],
      [20.5, 2],
      [20.5, 10],
      [0, 10],
    ];
    const kinds: Edge["kind"][] = ["open", "open", "party", "open", "open", "open"];
    const quads = draw(JOG, (i) => (i === 2 ? [solid(0, 0.4, 20), open(0.4, 1)] : [open()]), {
      kinds,
    });

    it("draws nothing on the party wall", () => {
      const onJog = quads.filter(({ corners }) =>
        corners.some(([x, , z]) => x > 20.15 && x < 20.45 && -z > 1.7 && -z < 1.99),
      );
      expect(onJog).toEqual([]);
    });
  });

  describe("with a taller terrace neighbour at a corner", () => {
    const quads = draw(RECT, (i) => (i === 1 ? [solid(0, 1, 20)] : [open()]), {
      kinds: ["open", "party", "open", "open"],
    });

    it("caps the course against it", () => {
      const ends = caps(quads).map(({ corners: [apex] }) => apex![0].toFixed(2));
      expect(ends).toContain("20.00");
    });
  });

  describe("with a shop fascia on part of a wall", () => {
    const quads = draw(RECT, undefined, {
      lines: ledgeLines(grid(3, GROUND_FLOOR_METRES), "shelf"),
      fascias: [[[0.25, 0.75]]],
    });
    const south = fronts(quads).filter(({ corners }) => corners.every(([, , z]) => z > 0.01));
    const reach = (low: number, high: number) =>
      south
        .filter(({ corners }) => corners.every(([x]) => x > low - 1e-6 && x < high + 1e-6))
        .map(({ corners: [p] }) => p![2]);

    it("projects the shelf past the fascia", () => {
      expect(reach(5, 15).length).toBeGreaterThan(0);
      for (const out of reach(5, 15)) expect(out).toBeGreaterThan(SHOP_MAX_PROJECTION);
    });

    it("keeps 0.2 m beside it", () => {
      expect(reach(-1, 5)).toEqual([expect.closeTo(0.2)]);
      expect(reach(15, 21)).toEqual([expect.closeTo(0.2)]);
    });
  });

  describe("with a wall ad", () => {
    const keepOuts: KeepOut[] = [{ edge: 0, from: 0.3, to: 0.7, low: 3, high: 11 }];
    const quads = draw(RECT, undefined, { keepOuts });

    it("leaves the panel clear", () => {
      const south = fronts(quads).filter(({ corners }) => corners.every(([, , z]) => z > 0));
      const xs = south.flatMap(({ corners }) => corners.map(([x]) => x));
      expect(south).toHaveLength(2);
      expect(xs.filter((x) => x > 6.001 && x < 13.999)).toEqual([]);
      expect(xs).toEqual(expect.arrayContaining([expect.closeTo(6), expect.closeTo(14)]));
    });

    it("caps both cut ends", () => {
      const ends = caps(quads).map(({ corners: [apex] }) => apex![0].toFixed(2));
      expect([...new Set(ends)].sort()).toEqual(["14.00", "6.00"]);
    });
  });
});

describe("ledgeQuads round a projecting part", () => {
  const COURSE = 0.12;
  const BAY = 0.4;
  const part = (eaves: number, top = eaves + 0.3): ProjectingPart => ({
    edge: 0,
    outline: [
      [0.4, 0],
      [0.42, BAY],
      [0.58, BAY],
      [0.6, 0],
    ],
    low: 2,
    eaves,
    top,
    reach: [0.39, 0.61],
  });
  const plan: Vec2[] = part(9).outline.map(([t, out]) => [t * 20, -out]);
  const corners = (quads: Quad[]) => quads.flatMap(({ corners }) => corners);
  const along = (quads: Quad[]) => corners(quads).map(([x]) => x);

  describe("with a line across its walls", () => {
    const quads = draw(RECT, undefined, { parts: [part(9)] });

    it("wraps its three faces", () => {
      const front = corners(quads).filter(([, , z]) => Math.abs(z - (BAY + COURSE)) < 1e-6);
      expect(new Set(front.map(([x]) => x.toFixed(3))).size).toBeGreaterThanOrEqual(2);
      expect(Math.min(...front.map(([x]) => x))).toBeLessThan(8.4);
      expect(Math.max(...front.map(([x]) => x))).toBeGreaterThan(11.6);
    });

    it("keeps the line at one height", () => {
      for (const [, h] of corners(quads)) expect([4.5, 4.5 + LEDGE_RISE]).toContainEqual(h);
    });

    it("runs nothing inside it", () => {
      const inside = corners(quads).filter(
        ([x, , z]) => pointInPolygon(x, -z + 1e-3, plan) && pointInPolygon(x, -z - 1e-3, plan),
      );
      expect(inside).toEqual([]);
    });

    it("leaves no open end", () => {
      expect(caps(quads)).toEqual([]);
    });
  });

  describe("with a line across its roof", () => {
    const quads = draw(RECT, undefined, { parts: [part(4.4)] });
    const front = quads.filter(({ corners }) => corners.every(([, , z]) => z <= COURSE + 1e-6));

    it("stops the line at its sides", () => {
      expect(along(front).filter((x) => x > 7.8 + 1e-6 && x < 12.2 - 1e-6)).toEqual([]);
    });

    it("caps both ends", () => {
      const ends = along(caps(quads)).map((x) => Number(x.toFixed(4)));
      expect(ends).toEqual(expect.arrayContaining([7.8, 12.2]));
    });
  });

  describe("with a part below the line", () => {
    const quads = draw(RECT, undefined, { parts: [part(3.5, 4)] });

    it("runs the line straight over it", () => {
      expect(draw(RECT)).toEqual(quads);
    });
  });
});

describe("profileQuads", () => {
  describe("with the cornice profile", () => {
    const quads = profileQuads(
      RECT,
      RECT.map(() => [[0, 1]]),
      10,
      CORNICE,
      { color: TRIM },
    );
    const faces = quads.filter((_, k) => k < CORNICE.length - 1);

    it("steps out twice", () => {
      const reach = faces
        .filter(({ corners }) => corners[0]![1] !== corners[2]![1])
        .map(({ corners }) => -corners[0]![2]);
      expect(reach.filter((z) => z < 0).map((z) => -z)).toEqual([
        expect.closeTo(0.15),
        expect.closeTo(0.15),
        expect.closeTo(0.35),
      ]);
    });

    it("tops out at the parapet rise", () => {
      const tops = quads.flatMap(({ corners }) => corners.map(([, h]) => h));
      expect(Math.max(...tops)).toBeCloseTo(11.05);
    });
  });
});

describe("ledgeColor", () => {
  const style = (kind: FacadeStyle["kind"], wall: string): FacadeStyle => ({
    kind,
    wall,
    trim: "#F6EBD2",
    roof: "#5A5A66",
    windows: 0,
    shops: false,
    sign: 0,
    awning: "#336699",
    cornice: true,
    roofShape: "flat",
    roofDetail: "none",
  });

  describe("with a mid-tone render wall", () => {
    it("steps the wall colour up by 12 %", () => {
      const wall = new Color("#8FB8D8").getRGB(new Color(), SRGBColorSpace);
      const ledge = ledgeColor(style("townhouse", "#8FB8D8")).getRGB(new Color(), SRGBColorSpace);
      expect(Math.max(ledge.r, ledge.g, ledge.b)).toBeCloseTo(
        1.12 * Math.max(wall.r, wall.g, wall.b),
        2,
      );
    });
  });

  describe("with a white render wall", () => {
    it("steps darker rather than clip at white", () => {
      const ledge = ledgeColor(style("stucco", "#FFFFFF")).getRGB(new Color(), SRGBColorSpace);
      for (const channel of [ledge.r, ledge.g, ledge.b]) expect(channel).toBeCloseTo(0.88, 2);
    });
  });

  describe("with a brick wall", () => {
    it("keeps the stone trim", () => {
      expect(ledgeColor(style("brick", "#A0482E")).getHex()).toBe(0xf6ebd2);
    });
  });
});
