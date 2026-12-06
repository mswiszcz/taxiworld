import { describe, expect, it } from "vitest";
import type { Area, Road, Terrain, Vec2 } from "./city.ts";
import { bridgeSpans, CollisionWorld, DECK_STEP } from "./physics.ts";
import { encodeHeights } from "./terrain.ts";
import { openShore, PARAPET_CLEARANCE, SHORE_PARAPET, Waterfront } from "./waterfront.ts";

const bounds = { minX: -60, minY: -60, maxX: 100, maxY: 60 };
const river: Area = {
  kind: "water",
  polygon: [
    [0, -60],
    [40, -60],
    [40, 60],
    [0, 60],
  ],
};

function shoreOf(roads: Road[], heightAt = (x: number): number => (x < 0 || x > 40 ? 2 : 0)) {
  const waterfront = new Waterfront(river, bounds, roads, heightAt);
  const sample = { height: 0, gx: 0, gy: 0 };
  const shore = openShore(
    waterfront.edges,
    bridgeSpans(
      roads.filter((road) => road.bridge),
      heightAt,
    ),
    (x, y) => (waterfront.sample(x, y, sample) ? sample.height : heightAt(x)),
  );
  return { edges: waterfront.edges, shore };
}

function flatBanks(): Terrain {
  const cellSize = 1;
  const cols = 161;
  const rows = 121;
  const heights = Array.from({ length: cols * rows }, (_, i) => {
    const x = -60 + (i % cols) * cellSize;
    return x < 0 || x > 40 ? 2 : 0;
  });
  return {
    cellSize,
    cols,
    rows,
    minX: -60,
    minY: -60,
    waterLevel: 0,
    heights: encodeHeights(heights),
  };
}

const bridge = (points: Vec2[]): Road => ({ kind: "major", bridge: true, width: 8, points });
const lengthOf = ({ a, b }: { a: Vec2; b: Vec2 }) => Math.hypot(b[0] - a[0], b[1] - a[1]);

describe("openShore", () => {
  describe("with a bridge over the shore", () => {
    const { edges, shore } = shoreOf([
      bridge([
        [-8, 0],
        [48, 0],
      ]),
    ]);
    const open = shore.filter((edge) => edge.open);

    it("opens the deck plus a margin", () => {
      for (const bank of [0, 40]) {
        const ys = open.filter(({ a }) => a[0] === bank).flatMap(({ a, b }) => [a[1], b[1]]);
        expect(Math.min(...ys)).toBeLessThan(-4.5);
        expect(Math.max(...ys)).toBeGreaterThan(4.5);
        expect(Math.min(...ys)).toBeGreaterThan(-12);
        expect(Math.max(...ys)).toBeLessThan(12);
      }
    });

    it("adds half a metre past the deck", () => {
      const road = bridge([
        [-8, 0],
        [48, 0],
      ]);
      const world = new CollisionWorld({
        bounds,
        buildings: [],
        roads: [road],
        areas: [river],
        terrain: flatBanks(),
      });
      const floorAt = (x: number, y: number) => world.groundAt(x, y, -Infinity).height;
      const crossable = (y: number) =>
        world.groundAt(0, y, floorAt(0, y) + SHORE_PARAPET + PARAPET_CLEARANCE - DECK_STEP - 1e-6)
          .onDeck;
      const west = openShore(
        world.waterfront!.edges,
        bridgeSpans([road], (x, y) => world.terrainHeight(x, y)),
        floorAt,
      ).filter(({ open, a }) => open && a[0] === 0);
      const ys = west.flatMap(({ a, b }) => [a[1], b[1]]);
      const [from, to] = [Math.min(...ys), Math.max(...ys)];
      expect(crossable(from + 0.45)).toBe(false);
      expect(crossable(from + 0.7)).toBe(true);
      expect(crossable(to - 0.45)).toBe(false);
      expect(crossable(to - 0.7)).toBe(true);
    });

    it("keeps the shore length", () => {
      const total = (list: readonly { a: Vec2; b: Vec2 }[]) =>
        list.reduce((sum, edge) => sum + lengthOf(edge), 0);
      expect(total(shore)).toBeCloseTo(total(edges), 6);
    });
  });

  describe("without roads", () => {
    it("walls every edge", () => {
      const { edges, shore } = shoreOf([]);
      expect(shore).toEqual(edges.map((edge) => ({ ...edge, open: false })));
    });
  });

  describe("with a road parallel to the shore", () => {
    it("opens nothing", () => {
      const { shore } = shoreOf([
        bridge([
          [-20, -40],
          [-20, 40],
        ]),
      ]);
      expect(shore.some((edge) => edge.open)).toBe(false);
    });
  });

  describe("with a deck high over the shore", () => {
    it("keeps the wall under it", () => {
      const quay = (x: number) => (x < -20 || x > 60 ? 14 : x < 0 || x > 40 ? 2 : 0);
      const { shore } = shoreOf(
        [
          bridge([
            [-40, 0],
            [80, 0],
          ]),
        ],
        quay,
      );
      expect(shore.some((edge) => edge.open)).toBe(false);
    });
  });
});
