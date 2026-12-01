import { describe, expect, it } from "vitest";
import type { CityData } from "@taxiworld/shared";
import { buildCityGeometry, type CitySurface } from "./cityGeometry.ts";
import { CameraObstacles, buildingWalls, type Point3 } from "./cameraObstacles.ts";

const square = (x: number, y: number, size: number, height: number, base = 0) => ({
  footprint: [
    [x, y],
    [x + size, y],
    [x + size, y + size],
    [x, y + size],
  ] as [number, number][],
  base,
  height,
});

const point = (x: number, y: number, z: number): Point3 => ({ x, y, z });

describe("CameraObstacles", () => {
  const obstacles = new CameraObstacles(buildingWalls([square(5, -5, 10, 12)], new Map([[0, 12]])));

  describe("clearFraction", () => {
    it("is 1 with nothing in the way", () => {
      expect(obstacles.clearFraction(point(0, 0, 2), point(0, 9, 4), 1)).toBe(1);
    });

    it("stops a radius short of a wall", () => {
      const fraction = obstacles.clearFraction(point(0, 0, 2), point(9, 0, 4), 1);
      expect(fraction * 9).toBeCloseTo(4, 5);
    });

    it("is 0 when the wall is closer than the radius", () => {
      expect(obstacles.clearFraction(point(4.5, 0, 2), point(9, 0, 4), 1)).toBe(0);
    });

    describe("when the ray passes over a low building", () => {
      it("ignores it", () => {
        const low = new CameraObstacles(buildingWalls([square(5, -5, 10, 1)], new Map([[0, 1]])));
        expect(low.clearFraction(point(0, 0, 4), point(9, 0, 6), 1)).toBe(1);
      });
    });

    describe("with a zero-length ray", () => {
      it("is fully clear", () => {
        expect(obstacles.clearFraction(point(0, 0, 2), point(0, 0, 4), 1)).toBe(1);
      });
    });
  });

  describe("pushOut", () => {
    it("moves a point out to the radius", () => {
      const camera = point(4.6, 0, 3);
      obstacles.pushOut(camera, 1);
      expect(camera.x).toBeCloseTo(4, 5);
      expect(camera.y).toBeCloseTo(0, 5);
    });

    it("leaves a clear point alone", () => {
      const camera = point(2, 0, 3);
      obstacles.pushOut(camera, 1);
      expect(camera).toEqual(point(2, 0, 3));
    });

    describe("when the point is above the roof", () => {
      it("leaves it alone", () => {
        const camera = point(4.6, 0, 20);
        obstacles.pushOut(camera, 1);
        expect(camera.x).toBe(4.6);
      });
    });
  });
});

describe("buildingWalls", () => {
  describe("with a drawn top", () => {
    it("rises to the drawn top", () => {
      const walls = buildingWalls([square(0, 0, 4, 1, 2)], new Map([[0, 5]]));
      expect(walls).toHaveLength(4);
      expect(walls[0]).toMatchObject({ bottom: 2, top: 5 });
    });
  });

  describe("without a drawn top", () => {
    it("adds no walls", () => {
      expect(buildingWalls([square(0, 0, 4, 1, 2)], new Map())).toHaveLength(0);
    });
  });

  describe("with a building on a sloped terrace", () => {
    const slope: CitySurface = {
      surfaceHeight: (x) => x * 0.5,
      terrainHeight: (x) => x * 0.5,
      deckHeight: (x) => x * 0.5,
      waterLevel: () => 2,
    };
    const building = square(0, 0, 40, 12);
    const city: Pick<CityData, "buildings" | "roads" | "areas"> = {
      buildings: [building],
      roads: [
        {
          kind: "minor",
          width: 8,
          bridge: false,
          points: [
            [-30, -5],
            [50, -5],
          ],
        },
      ],
      areas: [],
    };

    it("tops the wall at the drawn roof", () => {
      const { drawnTops } = buildCityGeometry(city, slope);
      const drawn = drawnTops.get(0)!;
      expect(drawn).toBeGreaterThan(building.height);
      const walls = buildingWalls(city.buildings, drawnTops);
      expect(walls.every((wall) => wall.top === drawn)).toBe(true);
    });
  });
});
