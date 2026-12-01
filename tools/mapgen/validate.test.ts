import { describe, expect, it } from "vitest";
import type { AdSlotKind, CityData, Vec2 } from "@taxiworld/shared";
import { createSpotCheck, validateCity } from "./validate.ts";
import { flatTerrain, square } from "./testing/factories.ts";

const ring = (cx: number, cy: number, half: number): Vec2[] => square(cx, cy, half).slice(0, 4);

const BOUNDS = { minX: -500, minY: -500, maxX: 500, maxY: 500 };

function buildCity(overrides: Partial<CityData> = {}): CityData {
  return {
    id: "testville",
    name: "Testville",
    attribution: "© OpenStreetMap contributors, ODbL",
    origin: { lat: 0, lon: 0 },
    bounds: BOUNDS,
    roads: [],
    buildings: [{ height: 20, base: 0, footprint: ring(0, 0, 50) }],
    areas: [{ kind: "water", polygon: ring(300, 300, 100) }],
    landmarks: [{ id: "square", name: "Square", position: [-200, 0] }],
    spawnPoints: [
      [-200, 10],
      [-200, 20],
    ],
    terrain: flatTerrain(BOUNDS),
    props: [
      { kind: "ramp", position: [-300, -300], heading: 0, length: 10, width: 6, height: 2 },
      { kind: "bin", position: [-250, -250], heading: 0 },
    ],
    perimeter: [],
    adSlots: [],
    ...overrides,
  };
}

describe("createSpotCheck", () => {
  const isFree = createSpotCheck(buildCity());

  it.each([
    ["open street", [-200, 0], true],
    ["deep inside a building", [0, 0], false],
    ["hugging a wall", [-51, 0], false],
    ["in water", [300, 300], false],
  ] as [string, Vec2, boolean][])("judges %s", (_, point, free) => {
    expect(isFree(point)).toBe(free);
  });

  describe("with a blockade", () => {
    const blocked = createSpotCheck(
      buildCity({
        props: [{ kind: "blockade", position: [-300, 0], heading: 0, width: 12 }],
      }),
    );

    it("rejects spots within 15 m of it", () => {
      expect(blocked([-288, 0])).toBe(false);
    });

    it("accepts spots further in", () => {
      expect(blocked([-280, 0])).toBe(true);
    });
  });

  it("rejects spots beyond the perimeter", () => {
    expect(isFree([-496, 0])).toBe(false);
  });

  describe("with a bridge over water", () => {
    it("treats the deck as free", () => {
      const bridged = createSpotCheck(
        buildCity({
          roads: [
            {
              kind: "major",
              width: 12,
              bridge: true,
              points: [
                [150, 300],
                [450, 300],
              ],
            },
          ],
        }),
      );
      expect(bridged([300, 300])).toBe(true);
    });
  });
});

describe("validateCity", () => {
  it("accepts a clean city", () => {
    expect(validateCity(buildCity(), true)).toEqual([]);
  });

  describe("when a landmark is inside a building", () => {
    it("reports it", () => {
      const city = buildCity({ landmarks: [{ id: "x", name: "X", position: [0, 0] }] });
      expect(validateCity(city, false)).toEqual(['Landmark "X" at 0,0 is blocked or in water']);
    });
  });

  describe("when over 5% of spawns are blocked", () => {
    it("reports the share", () => {
      const city = buildCity({
        spawnPoints: [
          [-200, 0],
          [0, 0],
        ],
      });
      expect(validateCity(city, false)).toEqual(["Only 50.0% of spawn points are free (need 95%)"]);
    });
  });

  describe("without spawn points", () => {
    it("reports zero share", () => {
      expect(validateCity(buildCity({ spawnPoints: [] }), false)).toHaveLength(1);
    });
  });

  describe("when water is expected", () => {
    it("rejects a city with only a fountain", () => {
      const city = buildCity({ areas: [{ kind: "water", polygon: ring(300, 300, 5) }] });
      expect(validateCity(city, true)).toEqual([
        "Expected a water body of at least 10000 m², found none",
      ]);
    });
  });
});

describe("validateCity props", () => {
  describe("when a ramp overlaps a building", () => {
    it("reports it", () => {
      const city = buildCity({
        props: [{ kind: "ramp", position: [52, 0], heading: 0, length: 10, width: 6, height: 2 }],
      });
      expect(validateCity(city, false)).toEqual([
        "Prop 0 (ramp) at 52,0 overlaps a building, water or a bridge",
      ]);
    });
  });

  describe("when a ramp overlaps water", () => {
    it("reports it", () => {
      const city = buildCity({
        props: [
          { kind: "ramp", position: [205, 300], heading: 0, length: 10, width: 6, height: 2 },
        ],
      });
      expect(validateCity(city, false)).toHaveLength(1);
    });
  });

  describe("when a prop crowds a landmark", () => {
    it("reports it", () => {
      const city = buildCity({ props: [{ kind: "bollard", position: [-200, -8], heading: 0 }] });
      expect(validateCity(city, false)).toEqual([
        "Prop 0 (bollard) at -200,-8 is within 10 m of a landmark",
      ]);
    });
  });

  describe("when a prop sits on a spawn point", () => {
    it("reports it", () => {
      const city = buildCity({ props: [{ kind: "stall", position: [-198, 20], heading: 0 }] });
      expect(validateCity(city, false)).toEqual([
        "Prop 0 (stall) at -198,20 sits on a spawn point",
      ]);
    });
  });

  describe("when buildings overlap", () => {
    it("reports the pair", () => {
      const city = buildCity({
        buildings: [
          { height: 20, base: 0, footprint: ring(0, 0, 50) },
          { height: 10, base: 0, footprint: ring(60, 0, 20) },
        ],
      });
      expect(validateCity(city, false)).toEqual(["Buildings 0 and 1 overlap by 400.0 m²"]);
    });
  });

  describe("when a road leaves unblocked", () => {
    it("reports the crossing", () => {
      const city = buildCity({
        roads: [
          {
            kind: "minor",
            width: 8,
            bridge: false,
            points: [
              [-200, -100],
              [-200, -500],
            ],
          },
        ],
      });
      expect(validateCity(city, false)).toEqual([
        "Road crosses the perimeter at -200,-495 without a blockade",
      ]);
    });
  });

  describe("when the terrain misses the bounds", () => {
    it("reports it", () => {
      const terrain = flatTerrain({ ...BOUNDS, maxX: 0 });
      expect(validateCity(buildCity({ terrain }), false)).toContain(
        "Terrain grid does not cover the city bounds",
      );
    });
  });
});

describe("validateCity ad slots", () => {
  const street = {
    kind: "major" as const,
    width: 12,
    bridge: false,
    points: [
      [-400, -150],
      [400, -150],
    ] as Vec2[],
  };

  it("accepts slots clear of the road", () => {
    const city = buildCity({
      roads: [street],
      adSlots: [
        { id: 0, kind: "billboard", position: [-100, -140], heading: -1.571 },
        { id: 1, kind: "wall", position: [0, -50], heading: -1.571 },
      ],
    });
    expect(validateCity(city, false)).toEqual([]);
  });

  describe("when a billboard stands on the road", () => {
    it("reports it", () => {
      const city = buildCity({
        roads: [street],
        adSlots: [{ id: 0, kind: "billboard", position: [-100, -146], heading: -1.571 }],
      });
      expect(validateCity(city, false)).toEqual([
        "Ad slot 0 (billboard) at -100,-146 stands on a road",
      ]);
    });
  });

  it.each([
    ["post", "is blocked", [-50.5, 0], 0],
    ["post", "crowds a landmark", [-200, -12], 0],
    ["post", "sits on a spawn point", [-195, 25], 0],
    ["post", "crowds a prop", [-250, -247], 0],
    ["post", "blocks a ramp run-up", [-330, -300], 0],
    ["wall", "faces a blocked spot", [0, -50], 1.571],
  ] as [AdSlotKind, string, Vec2, number][])(
    "rejects a %s that %s",
    (kind, problem, position, heading) => {
      const city = buildCity({ adSlots: [{ id: 0, kind, position, heading }] });
      expect(validateCity(city, false)).toEqual([`Ad slot 0 (${kind}) at ${position} ${problem}`]);
    },
  );

  describe("when ids repeat", () => {
    it("reports them", () => {
      const post = { kind: "post" as const, heading: 0 };
      const city = buildCity({
        adSlots: [
          { ...post, id: 0, position: [-100, -100] },
          { ...post, id: 0, position: [-100, 100] },
        ],
      });
      expect(validateCity(city, false)).toEqual(["Ad slot ids are not exactly 0..n-1"]);
    });
  });

  describe("when a wall slot is off any wall", () => {
    it("reports it", () => {
      const city = buildCity({
        adSlots: [{ id: 0, kind: "wall", position: [-100, -60], heading: 0 }],
      });
      expect(validateCity(city, false)).toEqual([
        "Ad slot 0 (wall) at -100,-60 is not on a building wall",
      ]);
    });
  });

  describe("with a wall slot on a building", () => {
    const wallOn = (building: CityData["buildings"][number], position: Vec2): string[] =>
      validateCity(
        buildCity({
          buildings: [building],
          adSlots: [{ id: 0, kind: "wall", position, heading: -1.571 }],
        }),
        false,
      );

    describe("when the building is low", () => {
      it("reports it", () => {
        expect(wallOn({ height: 13, base: 0, footprint: ring(0, 0, 50) }, [0, -50])).toEqual([
          "Ad slot 0 (wall) at 0,-50 is on a building lower than 14 m",
        ]);
      });
    });

    describe("when the edge is narrower than the face", () => {
      it("reports it", () => {
        expect(wallOn({ height: 20, base: 0, footprint: ring(0, 0, 2.5) }, [0, -2.5])).toEqual([
          "Ad slot 0 (wall) at 0,-2.5 is on a wall shorter than 6 m",
        ]);
      });
    });

    describe("when the edge is a party wall", () => {
      it("reports it", () => {
        const building = { height: 20, base: 0, footprint: ring(0, 0, 50), party: [0] };
        expect(wallOn(building, [0, -50])).toEqual([
          "Ad slot 0 (wall) at 0,-50 is on a party wall",
        ]);
      });
    });
  });
});
