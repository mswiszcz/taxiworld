import type { Road } from "./city.ts";
import { describe, expect, it } from "vitest";
import { CollisionWorld } from "./physics.ts";
import { RoadGraph } from "./roadGraph.ts";

function road(points: Road["points"], kind: Road["kind"] = "minor"): Road {
  return { kind, width: 8, bridge: false, points };
}

const ladder = [
  road([
    [0, 0],
    [100, 0],
    [200, 0],
  ]),
  road([
    [0, 0],
    [0, 100],
    [100, 100],
    [200, 100],
  ]),
  road([
    [200, 0],
    [200, 100],
  ]),
  road([
    [100, 0],
    [100, 100],
  ]),
];

describe("RoadGraph", () => {
  it("finds the shortest route", () => {
    const graph = new RoadGraph(ladder);
    expect(graph.route([0, 0], [100, 100])).toEqual([
      [0, 0],
      [100, 0],
      [100, 100],
    ]);
  });

  it("snaps endpoints to the nearest node", () => {
    const graph = new RoadGraph(ladder);
    expect(graph.route([3, -4], [198, 97])?.at(-1)).toEqual([200, 100]);
  });

  describe("with a blocked road", () => {
    it("routes around it", () => {
      const blocked = (x: number, y: number) => x === 100 && y > 10 && y < 90;
      const graph = new RoadGraph(ladder, blocked);
      expect(graph.route([0, 0], [100, 100])).toEqual([
        [0, 0],
        [0, 100],
        [100, 100],
      ]);
    });
  });

  describe("without drivable roads", () => {
    it("has no route", () => {
      const graph = new RoadGraph([
        road(
          [
            [0, 0],
            [10, 0],
          ],
          "pedestrian",
        ),
      ]);
      expect(graph.route([0, 0], [10, 0])).toBeNull();
    });
  });

  it("keeps only the largest connected network", () => {
    const island = road([
      [500, 500],
      [510, 500],
    ]);
    const graph = new RoadGraph([...ladder, island]);
    expect(graph.nodes).not.toContainEqual([510, 500]);
  });

  describe("snap", () => {
    const graph = new RoadGraph(ladder);

    it("projects onto the nearest edge", () => {
      const snap = graph.snap(40, 7)!;
      expect(snap.point).toEqual([40, 0]);
      expect(snap.distance).toBeCloseTo(7);
    });

    describe("without drivable roads", () => {
      it("finds nothing", () => {
        expect(new RoadGraph([]).snap(0, 0)).toBeUndefined();
      });
    });
  });

  describe("path", () => {
    const graph = new RoadGraph(ladder);

    it("starts and ends on the road", () => {
      const path = graph.path([40, 5], [160, 95])!;
      expect(path[0]).toEqual([40, 0]);
      expect(path.at(-1)).toEqual([160, 100]);
    });

    it("leaves the start edge the short way", () => {
      expect(graph.path([90, 3], [100, 60])).toEqual([
        [90, 0],
        [100, 0],
        [100, 60],
      ]);
    });

    it("picks the cheaper exit of the goal edge", () => {
      expect(graph.path([0, 50], [30, 104])).toEqual([
        [0, 50],
        [0, 100],
        [30, 100],
      ]);
    });

    describe("with both ends on one edge", () => {
      it("goes straight", () => {
        expect(graph.path([20, 1], [70, -1])).toEqual([
          [20, 0],
          [70, 0],
        ]);
      });
    });
  });

  describe("with a blockade on a road", () => {
    const roads = [
      road([
        [0, 0],
        [100, 0],
        [140, 0],
        [160, 0],
      ]),
    ];
    const world = new CollisionWorld({
      bounds: { minX: -500, minY: -500, maxX: 500, maxY: 500 },
      buildings: [],
      areas: [],
      roads,
      props: [{ kind: "blockade", position: [150, 0], heading: Math.PI, width: 12 }],
    });
    const graph = new RoadGraph(roads, (x, y, radius) => world.isBlocked(x, y, radius));

    it("ends the road before the blockade", () => {
      expect(graph.nodes).toEqual([
        [0, 0],
        [100, 0],
        [140, 0],
      ]);
    });

    it("never routes past it", () => {
      expect(graph.path([0, 0], [158, 0])?.at(-1)).toEqual([140, 0]);
    });
  });
});
