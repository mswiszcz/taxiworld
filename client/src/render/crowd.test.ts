import { describe, expect, it } from "vitest";
import type { Road } from "@taxiworld/shared";
import { buildCityGeometry } from "./cityGeometry.ts";
import { CrowdSpots, GROUP_HALF_WIDTH, NEAR_DISTANCE, STREET_SHARE, crowdLod } from "./crowd.ts";
import { RoadSink } from "./roadSink.ts";
import { CROWD_FIGURES } from "./models/library.ts";

function road(points: [number, number][], overrides: Partial<Road> = {}): Road {
  return { kind: "major", width: 10, bridge: false, points, ...overrides };
}

const open = {
  isFree: () => true,
  isObstructed: () => false,
  onAsphalt: () => false,
  heightAt: () => 2,
};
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

    it("dresses people as every figure", () => {
      const figures = new Set(
        spots.flatMap((spot) =>
          spot.members.map((member) => member.variant % CROWD_FIGURES.length),
        ),
      );
      expect(figures.size).toBe(CROWD_FIGURES.length);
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
      expect(count({ kind: "major" })).toBeGreaterThan(count({ kind: "minor" }) * 1.1);
    });

    it("keeps pedestrian streets as busy as minor roads", () => {
      expect(count({ kind: "pedestrian" })).toBe(count({ kind: "minor" }));
    });
  });

  describe("with the default street share", () => {
    const people = (options: { share?: number }) =>
      new CrowdSpots(
        [
          road([
            [0, 0],
            [4000, 0],
          ]),
          road(
            [
              [0, 200],
              [4000, 200],
            ],
            { kind: "minor" },
          ),
        ],
        open,
        options,
      )
        .near(2000, 100, 2200, 100_000)
        .reduce((total, spot) => total + spot.members.length, 0);

    it("keeps nine in ten pavement people", () => {
      expect(people({}) / people({ share: 1 })).toBeCloseTo(STREET_SHARE, 1);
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
      const site = { ...open, isFree: (_x: number, y: number) => y < 0 };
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

  describe("with a narrow pavement", () => {
    const FREE_TO = 7.7;
    const crowd = new CrowdSpots(
      [
        road([
          [0, 0],
          [200, 0],
        ]),
      ],
      { ...open, isFree: (_x: number, y: number) => Math.abs(y) < FREE_TO },
      everyone,
    );
    const spots = crowd.near(100, 0, 120, 10_000);

    it("stands people off the facade", () => {
      expect(spots.length).toBeGreaterThan(0);
      expect(Math.max(...spots.map((spot) => Math.abs(spot.y)))).toBeLessThanOrEqual(FREE_TO - 0.6);
    });

    it("stands people near the kerb", () => {
      expect(Math.min(...spots.map((spot) => Math.abs(spot.y)))).toBeLessThan(6);
    });
  });

  describe("when a prop stands on a lane line", () => {
    const crowd = new CrowdSpots(
      [
        road([
          [0, 0],
          [200, 0],
        ]),
      ],
      { ...open, isObstructed: (x: number, y: number) => Math.hypot(x - 100, y - 6.6) < 1.4 },
      everyone,
    );

    it("ends the lane before the prop", () => {
      expect(crowd.lane(0, 1, 0, 100)).toBeUndefined();
      expect(crowd.lane(0, 1, 0, 90)).toMatchObject({ to: expect.closeTo(98 - GROUP_HALF_WIDTH) });
    });

    it("starts the lane again past the prop", () => {
      expect(crowd.lane(0, 1, 0, 110)).toMatchObject({
        from: expect.closeTo(102 + GROUP_HALF_WIDTH),
      });
    });

    it("stands nobody in the prop", () => {
      const reach = crowd
        .near(100, 0, 60, 500)
        .map((spot) => Math.hypot(spot.x - 100, spot.y - 6.6));
      expect(Math.min(...reach)).toBeGreaterThanOrEqual(1.4);
    });
  });

  describe("when a prop stands at the kerb", () => {
    it("keeps the lane behind it", () => {
      const crowd = new CrowdSpots(
        [
          road([
            [0, 0],
            [200, 0],
          ]),
        ],
        { ...open, isObstructed: (x: number, y: number) => Math.hypot(x - 100, y - 5.3) < 0.3 },
        everyone,
      );
      expect(crowd.lane(0, 1, 0, 100)).toMatchObject({
        from: GROUP_HALF_WIDTH,
        to: 200 - GROUP_HALF_WIDTH,
      });
    });
  });

  describe("when something stands on the carriageway", () => {
    const site = {
      ...open,
      isObstructed: (x: number, y: number) => Math.hypot(x - 100, y - 2) < 1.5,
    };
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
    const lane = crowd.lane(0, 1, 0, 100)!;

    it("lets nobody cross through it", () => {
      expect(crowd.crossable(lane, 100)).toBe(false);
    });

    it("still lets people cross beside it", () => {
      expect(crowd.crossable(lane, 105)).toBe(true);
    });
  });

  describe("with junction crossings", () => {
    const crossroads = (x: number) => [
      road([
        [x - 200, 0],
        [x, 0],
        [x + 200, 0],
      ]),
      road([
        [x, -200],
        [x, 0],
        [x, 200],
      ]),
    ];
    const crossings = (x: number) => {
      const crowd = new CrowdSpots(crossroads(x), open, everyone);
      return crowd.lane(0, 1, 0, 150)!.crossings;
    };

    it("crosses where a zebra is painted", () => {
      expect(crossings(0)).toHaveLength(1);
    });

    it("never crosses where none is painted", () => {
      expect(crossings(10)).toEqual([]);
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

  describe("with a dual carriageway", () => {
    const flat = {
      surfaceHeight: () => 0,
      terrainHeight: () => 0,
      deckHeight: () => 0,
      waterLevel: () => -5,
    };
    const innerLane = (gap: number) => {
      const roads = [
        road([
          [0, 0],
          [80, 0],
        ]),
        road([
          [80, 10 + gap],
          [0, 10 + gap],
        ]),
      ];
      const sink = new RoadSink(
        buildCityGeometry({ buildings: [], areas: [], roads }, flat).roadMask,
      );
      const crowd = new CrowdSpots(roads, { ...open, onAsphalt: (x, y) => sink.onAsphalt(x, y) });
      return (side: 1 | -1) => crowd.lane(0, side, 0, 40);
    };

    it("walks no paved median", () => {
      expect(innerLane(2)(1)).toBeUndefined();
    });

    it("keeps the outer pavement", () => {
      expect(innerLane(2)(-1)).toBeDefined();
    });

    it("walks a pavement island", () => {
      expect(innerLane(8)(1)).toBeDefined();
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

  it("animates people within a custom near distance", () => {
    expect(crowdLod(30, 30)).toBe("near");
  });

  it("freezes people beyond a custom near distance", () => {
    expect(crowdLod(30.1, 30)).toBe("far");
  });
});
