import { describe, expect, it } from "vitest";
import type { Road } from "@taxiworld/shared";
import { CrowdSpots, crowdLod, NEAR_DISTANCE } from "./crowd.ts";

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

  describe("with the same street as major and minor", () => {
    const count = (overrides: Partial<Road>) =>
      new CrowdSpots(
        [
          road(
            [
              [0, 0],
              [3000, 0],
            ],
            overrides,
          ),
        ],
        open,
        { density: 0.25, spacing: 4 },
      ).near(1500, 0, 1600, 5000).length;

    it("puts more people on the major road", () => {
      expect(count({ kind: "major" })).toBeGreaterThan(count({ kind: "minor" }) * 1.2);
    });

    it("keeps pedestrian streets as busy as minor roads", () => {
      expect(count({ kind: "pedestrian" })).toBe(count({ kind: "minor" }));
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

    it("forms groups of up to three", () => {
      const sizes = new Set(spots.map((spot) => spot.members.length));
      expect([...sizes].sort()).toEqual([1, 2, 3]);
    });

    it("gives every member its own id", () => {
      const ids = spots.flatMap((spot) => spot.members.map((member) => member.id));
      expect(new Set(ids).size).toBe(ids.length);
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
      const people = nearest.reduce((total, spot) => total + spot.members.length, 0);
      expect(people).toBeLessThanOrEqual(4);
      expect(people).toBeGreaterThan(1);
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
