import { describe, expect, it } from "vitest";
import type { Vec2 } from "@taxiworld/shared";
import { BAY_METRES, BAY_WINDOWS, edgeLayout } from "../../facadeAtlas.ts";
import { ATLAS_ROWS, type FacadeStyle } from "../../facades.ts";
import type { Edge } from "../envelope.ts";
import type { EdgeExposure, Stretch } from "../exposure.ts";
import { frontageBays } from "../frontage.ts";
import {
  PORTICO,
  SHOP_PIECES,
  streetTrims,
  type TrimFrame,
  type TrimPlacement,
} from "./streetTrims.ts";

const RING: Vec2[] = [
  [0, 0],
  [12, 0],
  [12, 10],
  [0, 10],
];

const STYLE: FacadeStyle = {
  kind: "townhouse",
  wall: "#C8553D",
  trim: "#F6EBD2",
  roof: "#5A6272",
  windows: ATLAS_ROWS.sash,
  cornice: true,
  roofShape: "flat",
  roofDetail: "none",
};

const stretch = (
  kind: "street" | "nothing" | "solid",
  from = 0,
  to = 1,
  clearance = Infinity,
): Stretch => ({
  from,
  to,
  contact: kind === "solid" ? { kind: "solid", sibling: false } : { kind },
  hiddenTo: -Infinity,
  clearance,
});

function frame(overrides: Partial<TrimFrame> = {}, streets = [0]): TrimFrame {
  const edges = RING.map((_, i): Edge => ({
    kind: "open",
    source: i,
    street: streets.includes(i),
    low: 0,
    high: 0,
  }));
  const style = overrides.style ?? STYLE;
  return {
    slice: { ring: RING, edges, start: 0, grid: { origin: 0, storey: 3.5, rows: 3 } },
    exposure: RING.map((a, i): EdgeExposure => {
      const b = RING[(i + 1) % RING.length]!;
      return { length: Math.hypot(b[0] - a[0], b[1] - a[1]), stretches: [stretch("street")] };
    }),
    style,
    frontage: frontageBays(RING, edges, style.windows),
    keepOuts: [],
    groundAt: () => -0.5,
    ...overrides,
  };
}

const porticos = (placements: TrimPlacement[]) =>
  placements.filter(({ piece }) => piece === "trim_portico");
const modillions = (placements: TrimPlacement[]) =>
  placements.filter(({ piece }) => piece === "trim_modillions");
const shops = (placements: TrimPlacement[]) =>
  placements.filter(({ piece }) => (SHOP_PIECES as readonly string[]).includes(piece));

describe("streetTrims porticos", () => {
  it("puts one on each street wall", () => {
    const placed = porticos(streetTrims(frame({}, [0, 2])));
    const layout = edgeLayout(RING, 0);
    const [centre] = BAY_WINDOWS[STYLE.windows]![0]!;
    const middle = Math.floor(layout.bays / 2) + centre / BAY_METRES;
    const x = layout.margin + middle * layout.width;
    expect(placed.map(({ x, y }) => [x, y])).toEqual([
      [expect.closeTo(x), 0],
      [expect.closeTo(12 - x), 10],
    ]);
  });

  it("faces the portico out of the wall", () => {
    const { yaw } = porticos(streetTrims(frame()))[0]!;
    expect([Math.cos(yaw), Math.sin(yaw)].map((v) => Math.round(v) + 0)).toEqual([0, -1]);
  });

  it("stands it on the ground storey line", () => {
    expect(porticos(streetTrims(frame()))[0]!.h).toBe(0);
  });

  it("skips a row without door bays", () => {
    const style = { ...STYLE, windows: ATLAS_ROWS.glass };
    expect(porticos(streetTrims(frame({ style })))).toEqual([]);
  });

  it("skips a door high over the pavement", () => {
    expect(porticos(streetTrims(frame({ groundAt: () => -1.6 })))).toEqual([]);
  });

  it("skips an upper slice", () => {
    const placed = streetTrims(frame({ slice: { ...frame().slice, start: 7 } }));
    expect(porticos(placed)).toEqual([]);
  });

  describe("when the door is not on the street", () => {
    it("skips a covered stretch", () => {
      const exposure = frame().exposure.map((edge) => ({
        ...edge,
        stretches: [stretch("street", 0, 0.3), stretch("nothing", 0.3, 1)],
      }));
      expect(porticos(streetTrims(frame({ exposure })))).toEqual([]);
    });
  });

  describe("with a keep-out over the door", () => {
    it("skips the portico", () => {
      const keepOuts = [{ edge: 0, from: 0.4, to: 0.45, low: 2, high: 4 }];
      expect(porticos(streetTrims(frame({ keepOuts })))).toEqual([]);
    });

    it("keeps it under a high keep-out", () => {
      const keepOuts = [{ edge: 0, from: 0.4, to: 0.45, low: 5, high: 7 }];
      expect(porticos(streetTrims(frame({ keepOuts })))).toHaveLength(1);
    });
  });
});

describe("streetTrims modillions", () => {
  const cornice = { spans: RING.map(() => [[0, 1] as [number, number]]), base: 9 };

  it("runs one per bay under the cornice", () => {
    const placed = modillions(streetTrims(frame({ cornice })));
    expect(placed.map(({ x, h }) => [x, h])).toEqual([
      [2, 9],
      [6, 9],
      [10, 9],
    ]);
  });

  it("stretches pieces to fill the span", () => {
    const spans = RING.map(() => [[0, 0.75] as [number, number]]);
    const placed = modillions(streetTrims(frame({ cornice: { spans, base: 9 } })));
    expect(placed.map(({ scale }) => scale)).toEqual([
      [1, 1, 1.125],
      [1, 1, 1.125],
    ]);
  });

  it("tints them with the trim colour", () => {
    const [first] = modillions(streetTrims(frame({ cornice })));
    expect(first!.color).toBe(0xf6ebd2);
  });

  it("keeps them off back walls", () => {
    const placed = modillions(streetTrims(frame({ cornice })));
    expect(new Set(placed.map(({ y }) => y))).toEqual(new Set([0]));
  });

  it("draws none without a cornice", () => {
    expect(modillions(streetTrims(frame()))).toEqual([]);
  });
});

describe("streetTrims shopfronts", () => {
  const LONG_RING: Vec2[] = [
    [0, 0],
    [40, 0],
    [40, 10],
    [0, 10],
  ];

  function longFrame(overrides: Partial<TrimFrame> = {}): TrimFrame {
    const base = frame(overrides);
    const edges = LONG_RING.map((_, i): Edge => ({
      kind: "open",
      source: i,
      street: i === 0,
      low: 0,
      high: 0,
    }));
    const exposure = LONG_RING.map((a, i): EdgeExposure => {
      const b = LONG_RING[(i + 1) % LONG_RING.length]!;
      return {
        length: Math.hypot(b[0] - a[0], b[1] - a[1]),
        stretches: [stretch(i === 0 ? "street" : "solid")],
      };
    });
    return {
      ...base,
      slice: { ...base.slice, ring: LONG_RING, edges },
      exposure,
      frontage: frontageBays(LONG_RING, edges, (overrides.style ?? STYLE).windows),
      ...overrides,
    };
  }

  it("places 3D shopfronts on the storey origin facing out without colliding with porticos", () => {
    const placed = streetTrims(longFrame());
    const door = porticos(placed)[0]!;
    const fronts = shops(placed);
    expect(door).toBeDefined();
    expect(fronts.length).toBeGreaterThan(0);
    for (const shop of fronts) {
      expect(shop.h).toBe(0);
      expect(shop.y).toBe(0);
      expect(Math.abs(shop.x - door.x)).toBeGreaterThanOrEqual(PORTICO.half + 1.5);
      expect([Math.cos(shop.yaw), Math.sin(shop.yaw)].map((v) => Math.round(v) + 0)).toEqual([
        0, -1,
      ]);
    }
  });

  it("places 3D shopfronts on open pedestrian/plaza frontages and brick mansion blocks while keeping porticos street-only", () => {
    const base = longFrame();
    const edges = base.slice.edges.map((edge) => ({ ...edge, street: false }));
    const exposure = LONG_RING.map((a, i): EdgeExposure => {
      const b = LONG_RING[(i + 1) % LONG_RING.length]!;
      return {
        length: Math.hypot(b[0] - a[0], b[1] - a[1]),
        stretches: [stretch(i === 0 ? "nothing" : "solid")],
      };
    });
    const style: FacadeStyle = { ...STYLE, kind: "brick", windows: ATLAS_ROWS.mansion };
    const placed = streetTrims({
      ...base,
      slice: { ...base.slice, edges },
      exposure,
      style,
      frontage: frontageBays(LONG_RING, edges, style.windows),
    });
    expect(porticos(placed)).toEqual([]);
    expect(shops(placed).length).toBeGreaterThan(0);
  });

  it("skips bays covered by keep-outs, solid exposure, narrow clearance, or steep drops", () => {
    const keepOuts = [{ edge: 0, from: 0, to: 1, low: 1, high: 3 }];
    expect(shops(streetTrims(longFrame({ keepOuts })))).toEqual([]);
    const solidExposure = longFrame().exposure.map((edge) => ({
      ...edge,
      stretches: [stretch("solid", 0, 1, 0.2)],
    }));
    expect(shops(streetTrims(longFrame({ exposure: solidExposure })))).toEqual([]);
    const crampedExposure = longFrame().exposure.map((edge) => ({
      ...edge,
      stretches: [stretch("nothing", 0, 1, 0.5)],
    }));
    expect(shops(streetTrims(longFrame({ exposure: crampedExposure })))).toEqual([]);
    expect(shops(streetTrims(longFrame({ groundAt: () => -1.6 })))).toEqual([]);
  });

  it("skips ineligible glass facade blocks", () => {
    expect(shops(streetTrims(longFrame({ style: { ...STYLE, kind: "glass" } })))).toEqual([]);
  });
});
