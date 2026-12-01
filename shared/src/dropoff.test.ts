import { describe, expect, it } from "vitest";
import type { Area, Building, Prop, Road, Vec2 } from "./city.ts";
import { DROPOFF_CLEARANCE, dropoffPoints, type DropoffCity } from "./dropoff.ts";
import { BLOCKADE_KEEPOUT, nearBlockade } from "./perimeter.ts";
import { CollisionWorld } from "./physics.ts";
import { RoadGraph } from "./roadGraph.ts";

const HALF_WIDTH = 4;

function road(points: Vec2[]): Road {
  return { kind: "minor", width: HALF_WIDTH * 2, bridge: false, points };
}

function box(minX: number, minY: number, maxX: number, maxY: number): Building {
  return {
    height: 10,
    base: 0,
    footprint: [
      [minX, minY],
      [maxX, minY],
      [maxX, maxY],
      [minX, maxY],
    ],
  };
}

type Town = DropoffCity & { buildings: Building[]; areas: Area[]; perimeter: Vec2[][] };

function town(landmark: Vec2, buildings: Building[] = []): Town {
  return {
    bounds: { minX: -500, minY: -500, maxX: 500, maxY: 500 },
    roads: [
      road([
        [-200, 0],
        [0, 0],
        [200, 0],
      ]),
      road([
        [-200, 0],
        [-200, 200],
        [200, 200],
        [200, 0],
      ]),
    ],
    buildings,
    areas: [],
    props: [],
    perimeter: [],
    landmarks: [{ id: "spot", name: "Spot", position: landmark }],
  };
}

function routedGraph(city: Town): RoadGraph {
  const world = new CollisionWorld(city);
  return new RoadGraph(city.roads, (x, y, r) => world.isBlocked(x, y, r) || world.isInWater(x, y));
}

function pointsOf(city: Town): (Vec2 | null)[] {
  const world = new CollisionWorld(city);
  const graph = new RoadGraph(
    city.roads,
    (x, y, r) => world.isBlocked(x, y, r) || world.isInWater(x, y),
  );
  return dropoffPoints(city, world, graph);
}

function water(minX: number, minY: number, maxX: number, maxY: number): Area {
  return { kind: "water", polygon: box(minX, minY, maxX, maxY).footprint };
}

describe("dropoffPoints", () => {
  describe("with a landmark inside a building", () => {
    const city = town([0, 25], [box(-20, 10, 20, 40)]);
    const [point] = pointsOf(city);

    it("stops on the nearest road", () => {
      expect(point![0]).toBeCloseTo(0, 5);
      expect(Math.abs(point![1])).toBeLessThanOrEqual(HALF_WIDTH);
    });

    it("takes the kerb nearest the landmark", () => {
      expect(point![1]).toBeGreaterThan(0);
    });

    it("stays clear of the building", () => {
      expect(new CollisionWorld(city).isBlocked(point![0], point![1], DROPOFF_CLEARANCE)).toBe(
        false,
      );
    });
  });

  describe("with a landmark in a walled courtyard", () => {
    const walls = [box(-30, 8, 30, 10), box(-30, 30, 30, 32), box(-30, 10, -28, 30)];
    const [point] = pointsOf(town([0, 20], [...walls, box(28, 10, 30, 30)]));

    it("stops on the road outside", () => {
      expect(Math.abs(point![1])).toBeLessThanOrEqual(HALF_WIDTH);
    });
  });

  describe("with a landmark on an open spot", () => {
    it("keeps the landmark position", () => {
      expect(pointsOf(town([0, 15]))).toEqual([[0, 15]]);
    });
  });

  describe("with a building on the near kerb", () => {
    it("stops on the far kerb", () => {
      const city = town([0, 40], [box(-20, 2, 20, 60)]);
      const [point] = pointsOf(city);
      expect(point![1]).toBeLessThan(0);
      expect(new CollisionWorld(city).isBlocked(point![0], point![1], DROPOFF_CLEARANCE)).toBe(
        false,
      );
    });
  });

  it("is deterministic", () => {
    const city = town([0, 40], [box(-20, 20, 20, 60)]);
    expect(pointsOf(city)).toEqual(pointsOf(structuredClone(city)));
  });

  describe("with a road cut off from the network", () => {
    it("stops on the routed network", () => {
      const city = town([0, 245]);
      city.roads.push(
        road([
          [-50, 250],
          [50, 250],
        ]),
      );
      const [point] = pointsOf(city);
      expect(routedGraph(city).snap(point![0], point![1])!.distance).toBeLessThanOrEqual(
        HALF_WIDTH,
      );
    });
  });

  describe("with no road within 60 m", () => {
    it("has no drop-off", () => {
      expect(pointsOf(town([0, 100]))).toEqual([null]);
    });
  });

  describe("with deep water before the road", () => {
    it("has no drop-off", () => {
      const city = town([0, 40]);
      city.areas.push(water(-100, 10, 100, 30));
      expect(pointsOf(city)).toEqual([null]);
    });
  });

  describe("with a fountain before the road", () => {
    it("stops on the road behind it", () => {
      const city = town([0, 40]);
      city.areas.push(water(-20, 10, 20, 30));
      const [point] = pointsOf(city);
      expect(Math.abs(point![1])).toBeLessThanOrEqual(HALF_WIDTH);
    });
  });

  describe("with a blockade by the landmark", () => {
    it("stops clear of the blockade", () => {
      const blockade: Prop = {
        kind: "blockade",
        position: [100, 12],
        heading: Math.PI / 2,
        width: 12,
      };
      const city = town([100, 20]);
      city.props.push(blockade);
      const [point] = pointsOf(city);
      expect(point).not.toBeNull();
      expect(nearBlockade([blockade], point![0], point![1], BLOCKADE_KEEPOUT)).toBe(false);
    });
  });

  describe("with the hoarding by the road", () => {
    it("has no drop-off", () => {
      const city = town([200, 100]);
      city.bounds.maxX = 215;
      expect(pointsOf(city)).toEqual([null]);
    });
  });
});
