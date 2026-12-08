import { readFileSync } from "node:fs";
import type { CityData, CityId } from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import { cachedCollisionWorld } from "./levelScene.ts";

const load = (id: CityId | "school"): CityData =>
  JSON.parse(
    readFileSync(new URL(`../../../shared/data/${id}.json`, import.meta.url), "utf8"),
  ) as CityData;

describe("cachedCollisionWorld", () => {
  describe("with London", () => {
    const base = load("london");
    const { city } = cachedCollisionWorld(base, []);

    it("keeps every named bridge a bridge", () => {
      const named = city.roads.filter(
        (road, k) => base.roads[k]!.bridge && road.name?.endsWith(" Bridge"),
      );
      expect(named.length).toBeGreaterThan(0);
      expect(named.every((road) => road.bridge)).toBe(true);
    });

    it("demotes only bridge roads", () => {
      city.roads.forEach((road, k) => {
        if (road.bridge !== base.roads[k]!.bridge) expect(base.roads[k]!.bridge).toBe(true);
      });
    });
  });

  describe("with the school", () => {
    it("leaves its roads unchanged", () => {
      const base = load("school");
      expect(cachedCollisionWorld(base, []).city.roads).toEqual(base.roads);
    });
  });
});
