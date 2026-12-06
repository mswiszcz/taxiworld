import type { BufferGeometry } from "three";
import { describe, expect, it } from "vitest";
import { pointInPolygon, type Vec2 } from "@taxiworld/shared";
import type { FacadeStyle } from "../../facades.ts";
import type { RoofEnvelope } from "../envelope.ts";
import { roofFaces, roofOutline, surfaceUnder } from "../roofShape.ts";
import { boxRing, roofBoxes } from "./roofDetail.ts";
import {
  OVERLOOKED_RISE,
  VISIBLE_RISE,
  roofClutter,
  type ClutterRoof,
  type RoofKit,
} from "./roofClutter.ts";

const FULL: RoofKit = { chimneys: 1, pots: 1, units: 1 };
const HALF: RoofKit = { chimneys: 0.5, pots: 0.5, units: 0.5 };
const NONE: RoofKit = { chimneys: 0, pots: 0, units: 0 };

const RING: Vec2[] = [
  [40, 60],
  [58, 60],
  [58, 74],
  [40, 74],
];

const style = (overrides: Partial<FacadeStyle> = {}): FacadeStyle => ({
  kind: "brick",
  wall: "#B5543F",
  trim: "#F6EBD2",
  roof: "#5A6272",
  windows: 0,
  shops: false,
  sign: 0,
  awning: "#A44636",
  cornice: true,
  roofShape: "flat",
  roofDetail: "chimneys",
  ...overrides,
});

const flatRoof = (top: number): RoofEnvelope => ({
  shape: "flat",
  eaves: top,
  rise: 0,
  crest: top,
  heightAt: () => top,
});

const shapedRoof = (shape: "pitched" | "mansard", top: number): RoofEnvelope => {
  const { ring: inner, rise } = roofOutline(RING, new Set(), shape)!;
  return {
    shape,
    eaves: top,
    rise,
    inner,
    crest: top + rise,
    heightAt: surfaceUnder(roofFaces(RING, new Set(), inner, top, top + rise)),
  };
};

const roof = (overrides: Partial<ClutterRoof> = {}): ClutterRoof => ({
  ring: RING,
  style: style(),
  start: 0,
  top: 14,
  roof: flatRoof(14),
  joints: [],
  covered: false,
  ...overrides,
});

const centres = (geometries: readonly BufferGeometry[]) =>
  geometries.map((geometry) => {
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox!;
    return [(min.x + max.x) / 2, (min.y + max.y) / 2, (min.z + max.z) / 2]
      .map((c) => c.toFixed(3))
      .join();
  });

const points = (geometries: readonly BufferGeometry[]): [number, number, number][] =>
  geometries.flatMap((geometry) => {
    const position = geometry.getAttribute("position");
    return Array.from({ length: position.count }, (_, i): [number, number, number] => [
      position.getX(i),
      -position.getZ(i),
      position.getY(i),
    ]);
  });

describe("roofClutter", () => {
  describe("with a flat brick roof on a full kit", () => {
    const parts = roofClutter(roof(), FULL);

    it("stands two chimneys with pots", () => {
      expect(parts.chimney).toHaveLength(2);
      expect(parts.pot).toHaveLength(4);
    });

    it("dresses the deck with units", () => {
      expect(parts.roofUnit.length).toBeGreaterThan(0);
    });

    it("keeps every unit a metre inside the parapet", () => {
      const inner: Vec2[] = [
        [41, 61],
        [57, 61],
        [57, 73],
        [41, 73],
      ];
      for (const [x, y] of points(parts.roofUnit)) expect(pointInPolygon(x, y, inner)).toBe(true);
    });

    it("stands the units on the deck", () => {
      expect(Math.min(...points(parts.roofUnit).map(([, , h]) => h))).toBeCloseTo(14);
    });

    it("is the same on every call", () => {
      expect(centres(roofClutter(roof(), FULL).roofUnit)).toEqual(centres(parts.roofUnit));
    });
  });

  describe("with plant and a lift on a big roof", () => {
    it("keeps every chimney off the boxes", () => {
      for (let i = 0; i < 40; i++) {
        const ring: Vec2[] = [
          [i * 97, 0],
          [i * 97 + 32, 0],
          [i * 97 + 32, 24],
          [i * 97, 24],
        ];
        const blocks = roofBoxes(ring, style(), 14, undefined)
          .filter((box) => box.size[1] > 0.1)
          .map((box) => boxRing(box.at, box.angle, box.size));
        const parts = roofClutter(roof({ ring }), FULL);
        for (const chimney of points(parts.chimney))
          for (const block of blocks)
            expect(pointInPolygon(chimney[0], chimney[1], block)).toBe(false);
      }
    });
  });

  describe("with a lower kit", () => {
    const full = roofClutter(roof(), FULL);
    const half = roofClutter(roof(), HALF);

    it("drops items without moving the rest", () => {
      for (const kind of ["chimney", "pot", "roofUnit", "aerial"] as const) {
        const kept = centres(half[kind]);
        expect(kept.length).toBeLessThanOrEqual(full[kind].length);
        for (const centre of kept) expect(centres(full[kind])).toContain(centre);
      }
    });

    it("draws nothing on an empty kit", () => {
      expect(Object.values(roofClutter(roof(), NONE)).flat()).toEqual([]);
    });
  });

  describe("with a roof above the eye of every camera", () => {
    const top = OVERLOOKED_RISE + 1;
    const parts = roofClutter(roof({ top, roof: flatRoof(top) }), FULL);

    it("keeps no units that hide behind the parapet", () => {
      const low = points(parts.roofUnit).filter(([, , h]) => h > top && h < top + 1.3);
      expect(low).toEqual([]);
    });
  });

  describe("with a roof above the visibility cut", () => {
    const top = VISIBLE_RISE + 1;
    const parts = roofClutter(roof({ top, roof: flatRoof(top) }), FULL);

    it("keeps the chimneys and drops the rest", () => {
      expect(parts.chimney).toHaveLength(2);
      expect([...parts.pot, ...parts.roofUnit, ...parts.aerial]).toEqual([]);
    });
  });

  describe("with a roof under a bridge deck", () => {
    const parts = roofClutter(roof({ covered: true }), FULL);

    it("adds no pots or units", () => {
      expect([...parts.pot, ...parts.roofUnit, ...parts.aerial]).toEqual([]);
    });
  });

  describe("with a pitched roof", () => {
    const parts = roofClutter(
      roof({ style: style({ roofShape: "pitched" }), roof: shapedRoof("pitched", 14) }),
      FULL,
    );

    it("puts pots on the chimneys and nothing on the slopes", () => {
      expect(parts.pot.length).toBeGreaterThan(0);
      expect([...parts.roofUnit, ...parts.aerial]).toEqual([]);
    });
  });

  describe("with a mansard", () => {
    const shape = shapedRoof("mansard", 10);
    const parts = roofClutter(
      roof({ style: style({ roofShape: "mansard", roofDetail: "plant" }), top: 10, roof: shape }),
      FULL,
    );

    it("stands the units on the deck inside the break line", () => {
      const units = points([...parts.roofUnit, ...parts.aerial]);
      expect(units.length).toBeGreaterThan(0);
      for (const [x, y, h] of units) {
        expect(pointInPolygon(x, y, shape.inner!)).toBe(true);
        expect(h).toBeGreaterThanOrEqual(shape.crest - 1e-6);
      }
    });
  });

  describe("with a gothic roof", () => {
    it("adds nothing", () => {
      const parts = roofClutter(
        roof({ style: style({ kind: "gothic", roofDetail: "none" }) }),
        FULL,
      );
      expect(Object.values(parts).flat()).toEqual([]);
    });
  });
});
