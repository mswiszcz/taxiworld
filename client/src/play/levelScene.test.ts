import { encodeHeights, type CityData } from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import { cachedCollisionWorld } from "./levelScene.ts";

const base: CityData = {
  id: "london",
  name: "Flat Town",
  attribution: "synthetic",
  origin: { lat: 51.5, lon: -0.12 },
  bounds: { minX: -100, minY: -100, maxX: 100, maxY: 100 },
  roads: [
    {
      kind: "pedestrian",
      width: 4,
      bridge: true,
      points: [
        [-20, 0],
        [20, 0],
      ],
    },
  ],
  buildings: [],
  areas: [],
  landmarks: [],
  spawnPoints: [],
  terrain: {
    cellSize: 200,
    cols: 2,
    rows: 2,
    minX: -100,
    minY: -100,
    waterLevel: 0,
    heights: encodeHeights([0, 0, 0, 0]),
  },
  props: [],
  perimeter: [],
  adSlots: [],
};

describe("cachedCollisionWorld", () => {
  it("demotes a bridge over flat ground", () => {
    const { city, world } = cachedCollisionWorld(base, []);
    expect(city.roads[0]!.bridge).toBe(false);
    expect(world.groundHeight(0, 0)).toBe(world.terrainHeight(0, 0));
  });
});
