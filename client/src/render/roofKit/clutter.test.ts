import { describe, expect, it } from "vitest";
import { pointInPolygon, type Vec2 } from "@taxiworld/shared";
import { ATLAS_ROWS } from "../facades.ts";
import { boxRing } from "../buildings/decor/roofDetail.ts";
import { quadGeometry } from "../buildings/quads.ts";
import {
  CLUTTER_GAP,
  UNIT_SIZE,
  apart,
  roofUnits,
  unitQuads,
  type ClutterDeck,
  type RoofUnit,
} from "./clutter.ts";

const square = (x: number, y: number, size: number): Vec2[] => [
  [x, y],
  [x + size, y],
  [x + size, y + size],
  [x, y + size],
];

const deck = (overrides: Partial<ClutterDeck> = {}): ClutterDeck => ({
  ring: square(100, 200, 14),
  margin: 1,
  base: 15,
  keepOuts: [],
  joints: [],
  hut: true,
  ...overrides,
});

const footprint = (unit: RoofUnit, grow = 0): Vec2[] => {
  const [width, height, depth] = UNIT_SIZE[unit.kind];
  return boxRing(unit.at, unit.angle, [width + grow * 2, height, depth + grow * 2]);
};

const kinds = (units: readonly RoofUnit[]) => units.map(({ kind }) => kind).sort();

const hutted = (() => {
  for (let i = 0; i < 400; i++) {
    const ring = square(100 + i * 31, 200, 12);
    if (roofUnits(deck({ ring })).some(({ kind }) => kind === "hut")) return ring;
  }
  throw new Error("no roof rolls a hut");
})();

describe("roofUnits", () => {
  describe("with a 24 m flat roof", () => {
    const ring = square(100, 200, 24);
    const units = roofUnits(deck({ ring }));

    it("dresses it with AC units and vents", () => {
      expect(kinds(units)).toEqual(expect.arrayContaining(["ac", "ac", "vent"]));
    });

    it("keeps every unit a margin inside the roof edge", () => {
      for (const unit of units)
        for (const [x, y] of footprint(unit, 1)) expect(pointInPolygon(x, y, ring)).toBe(true);
    });

    it("keeps units apart", () => {
      const onDeck = units.filter(({ base }) => base === 15);
      onDeck.forEach((a, i) =>
        onDeck.slice(i + 1).forEach((b) => {
          const row = a.kind === "ac" && b.kind === "ac" && a.at[1] === b.at[1];
          if (!row) expect(apart(footprint(a), footprint(b), CLUTTER_GAP - 1e-6)).toBe(true);
        }),
      );
    });

    it("is the same on every call", () => {
      expect(roofUnits(deck({ ring: square(100, 200, 24) }))).toEqual(units);
    });
  });

  describe("with a roof that rolls a stair hut", () => {
    const units = roofUnits(deck({ ring: hutted }));

    it("stands the aerial on the hut roof", () => {
      const hut = units.find(({ kind }) => kind === "hut")!;
      const aerial = units.find(({ kind }) => kind === "aerial")!;
      expect(aerial.at).toEqual(hut.at);
      expect(aerial.base).toBeCloseTo(15 + UNIT_SIZE.hut[1]);
      expect(aerial.rank).toBe(hut.rank);
    });

    describe("when a lift housing stands there", () => {
      it("leaves the hut out", () => {
        expect(kinds(roofUnits(deck({ ring: hutted, hut: false })))).not.toContain("hut");
      });
    });
  });

  describe("with a roof under 20 m²", () => {
    it("gives nothing", () => {
      expect(roofUnits(deck({ ring: square(0, 0, 4.4) }))).toEqual([]);
    });
  });

  describe("with a plot joint across the roof", () => {
    const joint = { through: [112, 200] as Vec2, along: [1, 0] as Vec2 };
    const units = roofUnits(deck({ ring: square(100, 200, 24), joints: [joint] }));

    it("never straddles the joint", () => {
      expect(units.length).toBeGreaterThan(0);
      for (const unit of units.filter(({ base }) => base === 15)) {
        const sides = footprint(unit, CLUTTER_GAP).map(([x]) => x - 112);
        expect(Math.min(...sides) * Math.max(...sides)).toBeGreaterThanOrEqual(0);
      }
    });
  });

  describe("with a chimney on the roof", () => {
    const chimney = boxRing([112, 212], 0, [6, 1.5, 6]);
    const units = roofUnits(deck({ ring: square(100, 200, 24), keepOuts: [chimney] }));

    it("keeps clear of it", () => {
      for (const unit of units)
        expect(apart(footprint(unit), chimney, CLUTTER_GAP - 1e-6)).toBe(true);
    });
  });
});

describe("unitQuads", () => {
  const unit = (kind: RoofUnit["kind"]): RoofUnit => ({
    kind,
    at: [5, 5],
    angle: 0.3,
    base: 15,
    rank: 0,
  });
  const triangles = (quads: ReturnType<typeof unitQuads>) =>
    quads.reduce((sum, { corners }) => sum + corners.length - 2, 0);

  it("keeps boxes within 40 triangles", () => {
    for (const kind of ["ac", "hut", "vent"] as const)
      expect(triangles(unitQuads(unit(kind), 0))).toBeLessThanOrEqual(40);
  });

  it("keeps the aerial within 12 triangles", () => {
    expect(triangles(unitQuads(unit("aerial"), 0))).toBeLessThanOrEqual(12);
  });

  it("stands every unit on its base", () => {
    for (const kind of ["ac", "hut", "vent", "aerial"] as const) {
      const heights = unitQuads(unit(kind), 0).flatMap(({ corners }) => corners.map(([, h]) => h));
      expect(Math.min(...heights)).toBeCloseTo(15);
      expect(Math.max(...heights)).toBeCloseTo(15 + UNIT_SIZE[kind][1]);
    }
  });

  it("gives the hut a louvre face", () => {
    expect(unitQuads(unit("hut"), 0).some(({ facade }) => facade[0] === ATLAS_ROWS.louvre)).toBe(
      true,
    );
  });

  it("faces the aerial's sides outwards", () => {
    const geometry = quadGeometry(unitQuads(unit("aerial"), 0).slice(0, 3))!;
    const position = geometry.getAttribute("position");
    const normal = geometry.getAttribute("normal");
    for (let i = 0; i < position.count; i++) {
      const out = [position.getX(i) - 5, position.getZ(i) + 5];
      expect(normal.getX(i) * out[0]! + normal.getZ(i) * out[1]!).toBeGreaterThan(0);
    }
  });
});
