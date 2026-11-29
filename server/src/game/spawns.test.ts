import { describe, expect, it } from "vitest";
import type { Vec2 } from "@taxiworld/shared";
import { farthestPoint, innerSpawnPoints } from "./spawns.ts";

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
