import { describe, expect, it } from "vitest";
import type { Road } from "@taxiworld/shared";
import { CrowdSpots, crowdLod, NEAR_DISTANCE, type CrowdSpot } from "./crowd.ts";

function road(points: [number, number][], overrides: Partial<Road> = {}): Road {
  return { kind: "major", width: 10, bridge: false, points, ...overrides };
}

const open = { isFree: () => true, heightAt: () => 2 };
const everyone = { density: 4, spacing: 4 };

describe("CrowdSpots", () => {
  describe("with a straight road", () => {
    const crowd = new CrowdSpots(
      [
        road([
          [0, 0],
          [200, 0],
        ]),
      ],
      open,
      { ...everyone, density: 0.6 },
    );
    const spots = crowd.near(100, 0, 60, 500);

    it("puts people on both pavements", () => {
      expect(spots.some((spot) => spot.y > 0)).toBe(true);
      expect(spots.some((spot) => spot.y < 0)).toBe(true);
    });

    it("spreads people across the pavement", () => {
      const depths = spots.map((spot) => Math.abs(spot.y));
      expect(Math.min(...depths)).toBeGreaterThan(5.8);
      expect(Math.max(...depths)).toBeLessThan(10.8);
      expect(Math.max(...depths) - Math.min(...depths)).toBeGreaterThan(2);
    });

    it("samples the ground height", () => {
      expect(spots.every((spot) => spot.z === 2)).toBe(true);
    });

    it("returns the same spots every time", () => {
      expect(crowd.near(100, 0, 60, 500)).toEqual(spots);
    });

    it("keeps only spots inside the radius", () => {
      expect(spots.every((spot) => Math.hypot(spot.x - 100, spot.y) <= 60)).toBe(true);
    });
  });

  describe("with small groups", () => {
    const spots = new CrowdSpots(
      [
        road([
          [0, 0],
          [200, 0],
        ]),
      ],
      open,
      everyone,
    ).near(100, 0, 100, 500);
    const groups = new Map<number, CrowdSpot[]>();
    for (const spot of spots) {
      const key = Math.floor(spot.id / 4);
      groups.set(key, [...(groups.get(key) ?? []), spot]);
    }

    it("forms groups of up to three", () => {
      const sizes = new Set([...groups.values()].map((members) => members.length));
      expect([...sizes].sort()).toEqual([1, 2, 3]);
    });

    it("faces group members to each other", () => {
      for (const members of groups.values()) {
        if (members.length < 2) continue;
        const cx = members.reduce((sum, spot) => sum + spot.x, 0) / members.length;
        const cy = members.reduce((sum, spot) => sum + spot.y, 0) / members.length;
        for (const spot of members) {
          const towards = Math.atan2(cy - spot.y, cx - spot.x);
          expect(Math.cos(towards - spot.yaw)).toBeGreaterThan(0.99);
        }
      }
    });

    it("turns loners along or to the road", () => {
      const loners = [...groups.values()].filter((members) => members.length === 1).flat();
      const along = loners.filter((spot) => Math.abs(Math.cos(spot.yaw)) > 0.99);
      const toRoad = loners.filter(
        (spot) => Math.sin(spot.yaw) * spot.y < -0.99 * Math.abs(spot.y),
      );
      expect(along.length).toBeGreaterThan(0);
      expect(toRoad.length).toBeGreaterThan(0);
      expect(along.length + toRoad.length).toBe(loners.length);
    });
  });

  describe("with a limit", () => {
    it("keeps the nearest spots", () => {
      const crowd = new CrowdSpots(
        [
          road([
            [0, 0],
            [200, 0],
          ]),
        ],
        open,
        everyone,
      );
      const nearest = crowd.near(100, 0, 100, 4);
      expect(nearest).toHaveLength(4);
      expect(nearest.every((spot) => Math.abs(spot.x - 100) < 6)).toBe(true);
    });
  });

  describe("when buildings block the pavement", () => {
    it("places nobody there", () => {
      const site = { isFree: (_x: number, y: number) => y < 0, heightAt: () => 0 };
      const crowd = new CrowdSpots(
        [
          road([
            [0, 0],
            [200, 0],
          ]),
        ],
        site,
        everyone,
      );
      expect(crowd.near(100, 0, 100, 500).every((spot) => spot.y < 0)).toBe(true);
    });
  });

  describe("when a spot lands on another road", () => {
    it("skips it", () => {
      const roads = [
        road([
          [0, 0],
          [200, 0],
        ]),
        road(
          [
            [0, 7],
            [200, 7],
          ],
          { kind: "service" },
        ),
      ];
      const crowd = new CrowdSpots(roads, open, everyone);
      expect(crowd.near(100, 0, 100, 500).every((spot) => spot.y < 0)).toBe(true);
    });
  });

  describe("with bridges and service roads", () => {
    it("adds no pavement crowd", () => {
      const roads = [
        road(
          [
            [0, 0],
            [200, 0],
          ],
          { bridge: true },
        ),
        road(
          [
            [0, 100],
            [200, 100],
          ],
          { kind: "service" },
        ),
      ];
      expect(new CrowdSpots(roads, open, everyone).near(100, 50, 200, 500)).toEqual([]);
    });
  });

  describe("without roads nearby", () => {
    it("returns nobody", () => {
      const crowd = new CrowdSpots(
        [
          road([
            [0, 0],
            [200, 0],
          ]),
        ],
        open,
        everyone,
      );
      expect(crowd.near(5000, 5000, 100, 500)).toEqual([]);
    });
  });
});

describe("crowdLod", () => {
  it("animates people close by", () => {
    expect(crowdLod(NEAR_DISTANCE)).toBe("near");
  });

  it("freezes people further away", () => {
    expect(crowdLod(NEAR_DISTANCE + 0.1)).toBe("far");
  });
});
