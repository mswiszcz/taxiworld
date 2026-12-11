import { describe, expect, it } from "vitest";
import type { Road, Vec2 } from "./city.ts";
import { mainStreetSpawns } from "./roadNetwork.ts";

const road = (overrides: Partial<Road> & Pick<Road, "kind" | "points">): Road => ({
  width: 10,
  bridge: false,
  ...overrides,
});

describe("mainStreetSpawns", () => {
  it("keeps only spawn points on open major roads", () => {
    const roads: Road[] = [
      road({
        kind: "major",
        points: [
          [-200, 0],
          [200, 0],
        ],
      }),
      road({
        kind: "major",
        deadEnd: true,
        points: [
          [0, 100],
          [100, 100],
        ],
      }),
      road({
        kind: "major",
        bridge: true,
        cantilever: "start",
        points: [
          [0, 200],
          [100, 200],
        ],
      }),
      road({
        kind: "minor",
        points: [
          [-200, -50],
          [200, -50],
        ],
      }),
    ];
    const points: Vec2[] = [
      [0, 0],
      [120, 0.4],
      [50, 100],
      [50, 200],
      [0, -50],
    ];
    expect(mainStreetSpawns(points, roads)).toEqual([
      [0, 0],
      [120, 0.4],
    ]);
  });

  describe("without matching major-road spawns", () => {
    it("falls back to all spawn points on service-only maps", () => {
      const roads: Road[] = [
        road({
          kind: "service",
          points: [
            [-50, 0],
            [50, 0],
          ],
        }),
      ];
      const points: Vec2[] = [
        [-20, 0],
        [20, 0],
      ];
      expect(mainStreetSpawns(points, roads)).toEqual(points);
    });
  });
});
