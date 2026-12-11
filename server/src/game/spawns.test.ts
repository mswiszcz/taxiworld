import { describe, expect, it } from "vitest";
import type { Vec2 } from "@taxiworld/shared";
import {
  farthestPoint,
  innerSpawnPoints,
  pickClusterSpawn,
  selectClusterCenters,
} from "./spawns.ts";

const bounds = { minX: -500, minY: -500, maxX: 500, maxY: 500 };

describe("innerSpawnPoints", () => {
  it("drops points near the city edge", () => {
    const points: Vec2[] = [
      [0, 0],
      [-450, 0],
      [0, 480],
      [300, -300],
    ];
    expect(innerSpawnPoints(points, bounds, 150)).toEqual([
      [0, 0],
      [300, -300],
    ]);
  });

  describe("when every point is near the edge", () => {
    it("keeps them all", () => {
      const points: Vec2[] = [[-490, 0]];
      expect(innerSpawnPoints(points, bounds, 150)).toEqual(points);
    });
  });
});

describe("farthestPoint", () => {
  const line: Vec2[] = [
    [0, 0],
    [10, 0],
    [30, 0],
    [100, 0],
  ];

  it("picks the point farthest from taken", () => {
    expect(
      farthestPoint(
        line,
        [
          [0, 0],
          [100, 0],
        ],
        () => 0,
      ),
    ).toEqual([30, 0]);
  });

  describe("without taken points", () => {
    it("starts at an end of the spread", () => {
      expect(farthestPoint(line, [], () => 0.3)).toEqual([100, 0]);
    });
  });

  describe("without points", () => {
    it("returns nothing", () => {
      expect(farthestPoint([], [], () => 0.5)).toBeUndefined();
    });
  });
});

describe("selectClusterCenters and pickClusterSpawn", () => {
  it("selects well-separated cluster centers while preserving priority order", () => {
    const candidates: Vec2[] = [
      [0, 0],
      [50, 0], // too close to [0, 0]
      [500, 0],
      [0, 500],
      [500, 500],
      [-500, -500],
    ];
    const centers = selectClusterCenters(candidates, 5, 400);
    expect(centers).toEqual([
      [0, 0],
      [500, 0],
      [0, 500],
      [500, 500],
      [-500, -500],
    ]);
  });

  it("picks a spawn inside clusterRadius respecting minSpacing and falls back cleanly", () => {
    const spawns: Vec2[] = [
      [0, 0],
      [15, 0],
      [80, 0],
      [600, 0],
    ];
    const picked = pickClusterSpawn(
      spawns,
      [0, 0],
      [
        [0, 0],
        [15, 0],
      ],
      120,
      10,
      () => 0,
    );
    expect(picked).toEqual([80, 0]);

    // When all cluster points violate minSpacing, picks the widest gap in clusterRadius
    const crowded = pickClusterSpawn(
      spawns,
      [0, 0],
      [
        [0, 0],
        [15, 0],
      ],
      120,
      200,
      () => 0,
    );
    expect(crowded).toEqual([80, 0]);
  });
});
