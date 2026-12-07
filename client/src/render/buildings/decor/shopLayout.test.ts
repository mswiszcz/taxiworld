import { describe, expect, it } from "vitest";
import type { Road, Vec2 } from "@taxiworld/shared";
import { SpatialGrid } from "../../cityMath.ts";
import { facadeStyle } from "../../facades.ts";
import { RoadIndex, buildEnvelope } from "../envelope.ts";
import { frontageBays } from "../frontage.ts";
import { planShopfronts } from "./shopLayout.ts";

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
