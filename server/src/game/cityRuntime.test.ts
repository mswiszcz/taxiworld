import { describe, expect, it } from "vitest";
import type { Vec2 } from "@taxiworld/shared";
import { SOUTH_ROAD_Y, buildTestCity, stretchEvent } from "../test/fixtures.ts";
import { fareTimeLimit, routeLength } from "./fareTime.ts";
import { insideStretch } from "./roadNetwork.ts";
import { createCityRuntime, type CityRuntime } from "./simulation.ts";

const WEST: Vec2 = [-100, SOUTH_ROAD_Y];
const EAST: Vec2 = [100, SOUTH_ROAD_Y];
const SHUT = stretchEvent("protest", [-14, SOUTH_ROAD_Y], [14, SOUTH_ROAD_Y]);
const ROADWORKS = stretchEvent("roadworks", [-14, SOUTH_ROAD_Y], [14, SOUTH_ROAD_Y]);

function westToEast(runtime: CityRuntime): number {
  return routeLength(runtime.graph, WEST, EAST);
}

function lanePositions(runtime: CityRuntime): Vec2[] {
  return runtime.network.lanes.flatMap(({ points }) =>
    points.slice(1).flatMap((to, i) => {
      const from = points[i]!;
      const steps = Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]));
      return Array.from({ length: steps + 1 }, (_, step): Vec2 => {
        const t = step / steps;
        return [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];
      });
    }),
  );
}

describe("createCityRuntime", () => {
  const base = createCityRuntime("london", buildTestCity());

  it("keeps the base city without events", () => {
    expect(base.events).toEqual([]);
    expect(base.data).toEqual(buildTestCity());
  });

  describe("with a shut street", () => {
    const shut = createCityRuntime("london", buildTestCity(), [SHUT]);

    it("routes around it", () => {
      expect(westToEast(shut)).toBeGreaterThan(westToEast(base) + 100);
    });

    it("gives the fare more time", () => {
      expect(fareTimeLimit(shut.graph, WEST, EAST)).toBeGreaterThan(
        fareTimeLimit(base.graph, WEST, EAST),
      );
    });

    it("keeps traffic lanes out of it", () => {
      expect(lanePositions(shut).filter((point) => insideStretch(point, SHUT))).toEqual([]);
    });
  });

  describe("with roadworks", () => {
    const roadworks = createCityRuntime("london", buildTestCity(), [ROADWORKS]);

    it("keeps the route", () => {
      expect(westToEast(roadworks)).toBeCloseTo(westToEast(base));
    });

    it("keeps traffic lanes out of it", () => {
      expect(lanePositions(base).some((point) => insideStretch(point, ROADWORKS))).toBe(true);
      expect(lanePositions(roadworks).filter((point) => insideStretch(point, ROADWORKS))).toEqual(
        [],
      );
    });
  });
});
