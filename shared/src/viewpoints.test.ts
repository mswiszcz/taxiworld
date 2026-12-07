import { describe, expect, it } from "vitest";
import type { CityData, Road, Vec2 } from "./city.ts";
import { CUSTOMERS } from "./constants.ts";
import { RoadGraph } from "./roadGraph.ts";
import { projectLatLon } from "./landmarkSolids.ts";
import { passesFacing, viewpointApproaches, type LandmarkViewpoint } from "./viewpoints.ts";

const ORIGIN = { lat: 0, lon: 0 };
const METRES_PER_DEGREE = projectLatLon(ORIGIN, { lat: 1, lon: 0 })[1];

function road(points: Vec2[]): Road {
  return { kind: "major", width: 10, bridge: false, points };
}

function latLonAt([x, y]: Vec2) {
  return { lat: y / METRES_PER_DEGREE, lon: x / METRES_PER_DEGREE };
}

function viewpoint(overrides: Partial<LandmarkViewpoint> = {}): LandmarkViewpoint {
  return { landmark: "tower", at: latLonAt([0, 0]), heading: 0, ...overrides };
}

function city(spawnPoints: Vec2[]): Pick<CityData, "origin" | "landmarks" | "spawnPoints"> {
  return {
    origin: ORIGIN,
    landmarks: [{ id: "tower", name: "Tower", position: [300, 30] }],
    spawnPoints,
  };
}

const graph = new RoadGraph([
  road([
    [-600, 0],
    [600, 0],
  ]),
]);
const DROPOFF: Vec2 = [300, 0];

function approaches(spawnPoints: Vec2[], viewpoints = [viewpoint()], dropoff = DROPOFF) {
  return viewpointApproaches(city(spawnPoints), graph, [dropoff], viewpoints);
}

describe("viewpointApproaches", () => {
  describe("with stops behind the viewpoint", () => {
    it("picks the nearest in the lead window", () => {
      expect(
        approaches([
          [60, 0],
          [-100, 0],
          [-140, 0],
          [-200, 0],
        ]),
      ).toEqual([{ landmark: 0, stop: 2 }]);
    });

    it("ignores stops past the window", () => {
      expect(
        approaches([
          [-260, 0],
          [-100, 0],
        ]),
      ).toEqual([]);
    });
  });

  describe("with a stop too close to the drop-off", () => {
    it("takes the next one back", () => {
      const dropoff: Vec2 = [10, 0];
      const near: Vec2 = [-130, 0];
      const far: Vec2 = [-160, 0];
      expect(Math.hypot(near[0] - dropoff[0], near[1])).toBeLessThan(CUSTOMERS.minFareDistance);
      expect(approaches([near, far], [viewpoint()], dropoff)).toEqual([{ landmark: 0, stop: 1 }]);
    });
  });

  describe("when the heading faces away", () => {
    it("finds no stop", () => {
      expect(
        approaches(
          [
            [-140, 0],
            [140, 0],
          ],
          [viewpoint({ heading: 180 })],
        ),
      ).toEqual([]);
    });
  });

  describe("without the landmark in the city", () => {
    it("skips the viewpoint", () => {
      expect(approaches([[-140, 0]], [viewpoint({ landmark: "eye" })])).toEqual([]);
    });
  });

  describe("without a drop-off", () => {
    it("skips the viewpoint", () => {
      expect(viewpointApproaches(city([[-140, 0]]), graph, [null], [viewpoint()])).toEqual([]);
    });
  });

  describe("with the point off the road", () => {
    it("skips the viewpoint", () => {
      const kerbside: Vec2 = [300, 40];
      const off = viewpoint({ at: latLonAt([300, 20]), heading: 90 });
      expect(approaches([[130, 0]], [off], kerbside)).toEqual([]);
    });
  });
});

describe("passesFacing", () => {
  const route: Vec2[] = [
    [-100, 0],
    [0, 0],
    [0, 100],
  ];

  it("accepts travel within the turn limit", () => {
    expect(passesFacing(route, [-10, 5], 25)).toBe(true);
  });

  it("rejects travel past the turn limit", () => {
    expect(passesFacing(route, [-50, 0], 35)).toBe(false);
  });

  it("rejects a route that misses the point", () => {
    expect(passesFacing(route, [-50, 20], 0)).toBe(false);
  });
});
