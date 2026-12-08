import type { Building, Road } from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import { distanceToSegment } from "./cityMath.ts";
import { scatterStreetLife, type ScatterCity, type ScatterItem } from "./scatter.ts";
import { emptyScatterCity, openWorld } from "./scatterWorlds.ts";

const block = (fromY: number, toY: number): Building => ({
  height: 10,
  base: 0,
  footprint: [
    [0, fromY],
    [600, fromY],
    [600, toY],
    [0, toY],
  ],
});

const street = (kind: Road["kind"], width: number): Road => ({
  kind,
  width,
  bridge: false,
  points: [
    [0, 0],
    [600, 0],
  ],
});

const ofKinds = (items: readonly ScatterItem[], kinds: readonly string[]) =>
  items.filter(({ kind }) => kinds.includes(kind));

const KERB_FURNITURE = ["planter", "flower_planter", "bike_rack"];
const TREES = ["tree_round", "tree_tall", "tree_small", "tree_autumn"];

describe("service lane fill", () => {
  const lane = street("service", 5);
  const city = (roads: Road[], extra: Partial<ScatterCity> = {}): ScatterCity => ({
    ...emptyScatterCity,
    roads,
    ...extra,
  });

  describe("with a narrow lane", () => {
    const items = scatterStreetLife(city([lane]), openWorld);

    it("lights it", () => {
      expect(ofKinds(items, ["lamp_post"]).length).toBeGreaterThan(15);
    });

    it("sets kerb furniture beside it", () => {
      expect(ofKinds(items, KERB_FURNITURE).length).toBeGreaterThan(3);
    });

    it("keeps everything off the lane", () => {
      for (const { position } of items) {
        expect(distanceToSegment(position[0], position[1], [0, 0], [600, 0])).toBeGreaterThan(3);
      }
    });
  });

  describe("with a wide training track", () => {
    it("leaves it bare", () => {
      expect(scatterStreetLife(city([street("service", 24)]), openWorld)).toEqual([]);
    });
  });

  describe("with plazas on both sides", () => {
    it("leaves the plaza sides to the plaza", () => {
      const plazas = [
        { kind: "plaza" as const, polygon: block(2.5, 40).footprint },
        { kind: "plaza" as const, polygon: block(-40, -2.5).footprint },
      ];
      const items = scatterStreetLife(
        city([lane], { areas: plazas }),
        openWorld,
        1,
        [],
        [],
        [],
        false,
      );
      const plain = scatterStreetLife(city([], { areas: plazas }), openWorld, 1, [], [], [], false);
      expect(ofKinds(items, ["lamp_post"])).toEqual(ofKinds(plain, ["lamp_post"]));
    });
  });
});

describe("kerb planters", () => {
  const avenue: Road = {
    ...street("major", 12),
    points: [
      [6, 0],
      [600, 0],
    ],
  };

  describe("with a deep pavement", () => {
    it("sets planters at the kerb", () => {
      const items = scatterStreetLife(
        { ...emptyScatterCity, roads: [avenue], buildings: [block(12, 30)] },
        openWorld,
      );
      const kerbside = ofKinds(items, ["planter", "flower_planter"]).filter(
        ({ position }) => position[1] > 0 && position[1] < 8,
      );
      expect(kerbside.length).toBeGreaterThan(2);
    });
  });

  describe("with a shallow pavement", () => {
    it("sets none", () => {
      const items = scatterStreetLife(
        { ...emptyScatterCity, roads: [avenue], buildings: [block(9, 30)] },
        openWorld,
      );
      expect(
        ofKinds(items, ["planter", "flower_planter"]).filter(({ position }) => position[1] > 0),
      ).toEqual([]);
    });
  });
});

describe("open ground beside a street", () => {
  const avenue = street("minor", 8);
  const farRow = (items: readonly ScatterItem[]) =>
    items.filter(({ position }) => Math.abs(Math.abs(position[1]) - 20) < 0.1);

  describe("without buildings", () => {
    const items = scatterStreetLife({ ...emptyScatterCity, roads: [avenue] }, openWorld);

    it("plants a near row of trees", () => {
      const near = items.filter(({ position }) => Math.abs(Math.abs(position[1]) - 12) < 0.1);
      expect(ofKinds(near, TREES).length).toBeGreaterThan(10);
    });

    it("plants a far row of trees and bushes", () => {
      expect(ofKinds(farRow(items), TREES).length).toBeGreaterThan(5);
      expect(ofKinds(farRow(items), ["bush"]).length).toBeGreaterThan(5);
    });
  });

  describe("with buildings", () => {
    it("plants no far row", () => {
      const items = scatterStreetLife(
        { ...emptyScatterCity, roads: [avenue], buildings: [block(10, 30), block(-30, -10)] },
        openWorld,
      );
      expect(farRow(items)).toEqual([]);
    });
  });

  describe("with a park there", () => {
    it("leaves the park to its own rules", () => {
      const park = { kind: "park" as const, polygon: block(14, 60).footprint };
      const withStreet = scatterStreetLife(
        { ...emptyScatterCity, roads: [avenue], areas: [park] },
        openWorld,
      );
      expect(farRow(withStreet).filter(({ position }) => position[1] > 0)).toEqual([]);
    });
  });
});
