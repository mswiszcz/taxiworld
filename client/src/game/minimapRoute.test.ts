import { describe, expect, it } from "vitest";
import { cityFrame, type MapFrame } from "./minimapMode.ts";
import { insideDisc, routeOnMap } from "./minimapRoute.ts";

const cab: [number, number] = [100, 200];
const frame: MapFrame = { centre: cab, metresPerPixel: 2, width: 200, height: 200 };

describe("insideDisc", () => {
  it("keeps points inside the rim", () => {
    expect(insideDisc(frame, [185, 100], 10)).toBe(true);
  });

  it("drops points past the rim", () => {
    expect(insideDisc(frame, [195, 100], 10)).toBe(false);
  });
});

describe("routeOnMap", () => {
  describe("with the goal on the map", () => {
    it("runs from the cab to the goal", () => {
      const route = routeOnMap(frame, cab, [[100, 260]], 10);
      expect(route.points).toEqual([
        [100, 100],
        [100, 70],
      ]);
      expect(route).toMatchObject({ flag: [100, 70] });
    });

    it("passes through waypoints", () => {
      const route = routeOnMap(
        frame,
        cab,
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
      const route = routeOnMap(frame, cab, [[100, 600]], 10);
      expect(route.flag[0]).toBeCloseTo(100);
      expect(route.flag[1]).toBeCloseTo(10);
    });

    it("cuts a waypoint leg at the rim", () => {
      const route = routeOnMap(
        frame,
        cab,
        [
          [100, 200 + 400],
          [500, 600],
        ],
        10,
      );
      expect(route.points).toHaveLength(2);
    });
  });

  describe("without a rim margin", () => {
    const city = cityFrame({ minX: 0, minY: 0, maxX: 1000, maxY: 500 }, 540, 290, 20);
    const route = routeOnMap(
      city,
      [100, 100],
      [
        [900, 100],
        [900, 400],
      ],
    );

    it("starts at the cab's point", () => {
      expect(route.points[0]).toEqual([70, 220]);
    });

    it("ends on the destination", () => {
      expect(route.points).toHaveLength(3);
      expect(route.flag).toEqual([470, 70]);
    });
  });
});
