import { describe, expect, it } from "vitest";
import type { Vec2 } from "@taxiworld/shared";
import { innerSpawnPoints } from "./spawns.ts";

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
