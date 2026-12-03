import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CollisionWorld, decodeHeights, type CityData } from "@taxiworld/shared";
import { cityDefects } from "./cityCheck.ts";
import { FULL_DETAIL, type CitySurface } from "./cityGeometry.ts";
import { meshHeight } from "./terrainGeometry.ts";

const city = JSON.parse(
  readFileSync(new URL("../../../shared/data/london.json", import.meta.url), "utf8"),
) as CityData;
const world = new CollisionWorld(city);
const heights = decodeHeights(city.terrain.heights);
const surface: CitySurface = {
  surfaceHeight: (x, y) => meshHeight(city.terrain, heights, x, y),
  terrainHeight: (x, y) => world.terrainHeight(x, y),
  deckHeight: (x, y) => world.groundHeight(x, y),
  waterLevel: () => city.terrain.waterLevel,
};
const inWindow = ({ footprint }: CityData["buildings"][number]) =>
  footprint.every(([x, y]) => x >= -256 && x < 256 && y >= 512 && y < 1024);
const blocks = {
  ...city,
  buildings: city.buildings.map((building) =>
    inWindow(building) ? building : { ...building, footprint: [] },
  ),
};

describe("cityDefects on London blocks", () => {
  describe("with desktop detail", () => {
    it("finds nothing loose on the roofs", () => {
      expect(cityDefects(blocks, surface, { detail: FULL_DETAIL })).toEqual({});
    }, 20_000);
  });

  describe("with phone detail", () => {
    it("finds nothing loose on the roofs", () => {
      const detail = { ...FULL_DETAIL, roofDetail: false, roadSpan: 3.5 };
      expect(cityDefects(blocks, surface, { detail })).toEqual({});
    }, 20_000);
  });

  describe("with low detail", () => {
    it("finds nothing loose on the roofs", () => {
      const detail = {
        cornices: false,
        awnings: false,
        roofShapes: false,
        roofDetail: false,
        roadSpan: 5,
      };
      expect(cityDefects(blocks, surface, { detail })).toEqual({});
    }, 20_000);
  });
});
