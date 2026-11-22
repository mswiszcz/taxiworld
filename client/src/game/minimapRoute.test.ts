import { describe, expect, it } from "vitest";
import { clampToDisc, routeOnMap, toMapPoint, type MapView } from "./minimapRoute.ts";

const view: MapView = { centre: [100, 200], metresPerPixel: 2, size: 200 };

describe("toMapPoint", () => {
  it("puts the centre in the middle", () => {
    expect(toMapPoint(view, [100, 200])).toEqual([100, 100]);
  });

  it("draws north up and east right", () => {
    expect(toMapPoint(view, [120, 240])).toEqual([110, 80]);
  });
});

describe("clampToDisc", () => {
  it("keeps points inside the disc", () => {
    expect(clampToDisc([120, 100], 200, 10)).toEqual([120, 100]);
  });

  describe("with a point outside", () => {
    it("pins it to the rim", () => {
      const [x, y] = clampToDisc([300, 100], 200, 10);
      expect(x).toBeCloseTo(190);
      expect(y).toBeCloseTo(100);
    });
  });
});

describe("routeOnMap", () => {
  describe("with the goal on the map", () => {
    it("runs from the cab to the goal", () => {
      const route = routeOnMap(view, [[100, 260]], 10);
      expect(route.points).toEqual([
        [100, 100],
        [100, 70],
      ]);
      expect(route).toMatchObject({ flag: [100, 70], pinned: false });
    });

    it("passes through waypoints", () => {
      const route = routeOnMap(
        view,
        [
          [140, 200],
          [140, 240],
        ],
        10,
      );
      expect(route.points).toEqual([
        [100, 100],
        [120, 100],
        [120, 80],
      ]);
    });
  });

  describe("with the goal off the map", () => {
    it("stops the line at the rim", () => {
      const route = routeOnMap(view, [[100, 600]], 10);
      expect(route.pinned).toBe(true);
      expect(route.flag[0]).toBeCloseTo(100);
      expect(route.flag[1]).toBeCloseTo(10);
    });

    it("cuts a waypoint leg at the rim", () => {
      const route = routeOnMap(
        view,
        [
          [100, 200 + 400],
          [500, 600],
        ],
        10,
      );
      expect(route.points).toHaveLength(2);
    });
  });
});
