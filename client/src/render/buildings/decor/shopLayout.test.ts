import { describe, expect, it } from "vitest";
import type { Road, Vec2 } from "@taxiworld/shared";
import { SpatialGrid } from "../../cityMath.ts";
import { SHOP_TINTS, SHOPS, facadeStyle, shopBay } from "../../facades.ts";
import { RoadIndex, buildEnvelope } from "../envelope.ts";
import { frontageBays } from "../frontage.ts";
import { planShopfronts, type ShopBay, type ShopFrontage } from "./shopLayout.ts";

const box = (x: number): Vec2[] => [
  [x, 10],
  [x + 40, 10],
  [x + 40, 22],
  [x, 22],
];
const offset = Array.from({ length: 400 }, (_, k) => k * 61).find(
  (x) => facadeStyle({ height: 15, base: 0, footprint: box(x) }).shops,
)!;
const road: Road = {
  kind: "minor",
  width: 8,
  bridge: false,
  points: [
    [offset - 20, 4],
    [offset + 60, 4],
  ],
};
const buildings = [{ height: 15, base: 0, footprint: box(offset) }];
const roads = new RoadIndex([road]);
const env = buildEnvelope({ buildings, roads, heightAt: () => 0 });
const footprints = new SpatialGrid<Vec2[]>(32);
footprints.insertBox(offset, 10, offset + 40, 22, buildings[0]!.footprint);

function shopBays(run: number): number {
  const frontage = new Map(
    env.slices.map((slice) => [
      slice.id,
      frontageBays(slice.ring, slice.edges).map((edge) => ({ ...edge, run })),
    ]),
  );
  return [...planShopfronts(env, roads, buildings, footprints, frontage).values()]
    .flat(2)
    .filter(Boolean).length;
}

describe("planShopfronts", () => {
  describe("with the slice frontage it is given", () => {
    it("shops a facet outside any run", () => {
      expect(shopBays(-1)).toBeGreaterThan(0);
    });

    it("keeps shops off a folded facet", () => {
      expect(shopBays(0)).toBe(0);
    });
  });
});

function streetFrontages(length: number): ShopFrontage[] {
  const box = (x: number): Vec2[] => [
    [x, 10],
    [x + length, 10],
    [x + length, 22],
    [x, 22],
  ];
  const x = Array.from({ length: 400 }, (_, k) => k * 61).find(
    (at) => facadeStyle({ height: 15, base: 0, footprint: box(at) }).shops,
  )!;
  const street: Road = {
    kind: "minor",
    width: 8,
    bridge: false,
    points: [
      [x - 20, 4],
      [x + length + 20, 4],
    ],
  };
  const row = [{ height: 15, base: 0, footprint: box(x) }];
  const index = new RoadIndex([street]);
  const envelope = buildEnvelope({ buildings: row, roads: index, heightAt: () => 0 });
  const grid = new SpatialGrid<Vec2[]>(32);
  grid.insertBox(x, 10, x + length, 22, row[0]!.footprint);
  const frontage = new Map(
    envelope.slices.map((slice) => [
      slice.id,
      frontageBays(slice.ring, slice.edges).map((edge) => ({ ...edge, run: -1 })),
    ]),
  );
  return [...planShopfronts(envelope, index, row, grid, frontage).values()].flat();
}

const streetShops = (length: number) =>
  streetFrontages(length)
    .flat()
    .filter((bay): bay is ShopBay => bay !== undefined);

describe("shop identity", () => {
  describe("with a long shopping street", () => {
    const shops = streetShops(160);

    it("resolves every shop to a bay and tint", () => {
      expect(shops.length).toBeGreaterThan(SHOP_TINTS.length);
      for (const { variant, tint } of shops) {
        expect(SHOPS[variant]).toBeDefined();
        expect(shopBay(variant)).toBeGreaterThanOrEqual(0);
        expect(SHOP_TINTS[tint]).toBeDefined();
      }
    });

    it("never repeats a name on the street", () => {
      expect(new Set(shops.map(({ variant }) => variant)).size).toBe(shops.length);
    });

    it("uses every tint", () => {
      expect(new Set(shops.map(({ tint }) => tint)).size).toBe(SHOP_TINTS.length);
    });

    it("never paints next-door shops alike", () => {
      const pairs = streetFrontages(160).flatMap((bays) =>
        bays.slice(1).map((bay, k) => [bays[k], bay] as const),
      );
      const neighbours = pairs.filter(([a, b]) => a && b);
      expect(neighbours.length).toBeGreaterThan(SHOP_TINTS.length);
      for (const [a, b] of neighbours) expect(a!.tint).not.toBe(b!.tint);
    });
  });

  describe("with a street of eight shops or fewer", () => {
    it("gives every shop its own tint", () => {
      const shops = streetShops(28);
      expect(shops.length).toBeGreaterThan(1);
      expect(shops.length).toBeLessThanOrEqual(SHOP_TINTS.length);
      expect(new Set(shops.map(({ tint }) => tint)).size).toBe(shops.length);
    });
  });
});
