import { describe, expect, it } from "vitest";
import type { CityData, Vec2 } from "@taxiworld/shared";
import { createSiteChecks, createSpotCheck, validateCity } from "./validate.ts";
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
    roads: [
      {
        kind: "minor",
        width: 8,
        bridge: false,
        points: [
          [-200, -300],
          [-200, 300],
        ],
      },
    ],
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

    it("keeps spots off the raised deck", () => {
      expect(bridged([300, 300])).toBe(false);
    });

    it("frees the abutment at street level", () => {
      expect(bridged([140, 300])).toBe(true);
    });
  });
});

describe("isSpawnSite", () => {
  const minor = (points: Vec2[]) => ({ kind: "minor" as const, width: 8, bridge: false, points });
  const base = buildCity();
  const { isSpawnSite } = createSiteChecks(
    buildCity({
      roads: [
        minor([
          [-200, -300],
          [-200, -210],
          [-200, -190],
          [-200, 100],
          [-200, 300],
        ]),
        minor([
          [-200, 100],
          [-150, 100],
        ]),
        minor([
          [100, -300],
          [100, -150],
        ]),
      ],
      buildings: [...base.buildings, { height: 10, base: 0, footprint: ring(-200, -200, 6) }],
      areas: [...base.areas, { kind: "plaza", polygon: ring(-200, 200, 20) }],
    }),
  );

  it("accepts an open street", () => {
    expect(isSpawnSite([-200, 0])).toBe(true);
  });

  it.each([
    ["inside a footprint", [-200, -200]],
    ["in a dead-end court", [-170, 100]],
    ["off the main network", [100, -225]],
    ["on a plaza", [-200, 200]],
  ] as [string, Vec2][])("rejects a point %s", (_, point) => {
    expect(isSpawnSite(point)).toBe(false);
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
              [-200, 100],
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

  describe("with a bridge over the water", () => {
    const bridge = {
      kind: "minor" as const,
      width: 8,
      bridge: true,
      points: [
        [180, 300],
        [420, 300],
      ] as Vec2[],
    };

    it("accepts a high deck", () => {
      const terrain = { ...flatTerrain(BOUNDS), waterLevel: -20 };
      const roads = [...buildCity().roads, bridge];
      expect(validateCity(buildCity({ roads, terrain }), true)).toEqual([]);
    });

    describe("when the deck skims the water", () => {
      it("reports it", () => {
        const roads = [...buildCity().roads, bridge];
        expect(validateCity(buildCity({ roads }), true)).toEqual([
          "Bridge deck at 200,306 is under 12 m above the water",
        ]);
      });
    });
  });

  describe("with a bridge stub", () => {
    it("reports the bridges without a deck", () => {
      const bridge = (points: Vec2[]) => ({
        kind: "minor" as const,
        width: 8,
        bridge: true,
        points,
      });
      const terrain = { ...flatTerrain(BOUNDS), waterLevel: -20 };
      const roads = [
        ...buildCity().roads,
        bridge([
          [180, 300],
          [300, 300],
        ]),
        bridge([
          [300, 300],
          [230, 320],
        ]),
      ];
      expect(validateCity(buildCity({ roads, terrain }), true)).toEqual([
        "Bridge road 1 has no deck (no outer end on one side of its crossing)",
        "Bridge road 2 has no deck (no outer end on one side of its crossing)",
      ]);
    });
  });

  describe("with splayed bridge carriageways", () => {
    it("reports the roads off the axis", () => {
      const bridge = (name: string, points: Vec2[]) => ({
        kind: "minor" as const,
        width: 8,
        bridge: true,
        name,
        points,
      });
      const terrain = { ...flatTerrain(BOUNDS), waterLevel: -20 };
      const street = {
        kind: "minor" as const,
        width: 8,
        bridge: false,
        points: [-300, -100, 100, 300].map((y): Vec2 => [-200, y]),
      };
      const roads = [
        street,
        bridge("North", [
          [180, 300],
          [380, 300],
        ]),
        bridge("South", [
          [180, 312],
          [380, 385],
        ]),
      ];
      expect(validateCity(buildCity({ roads, terrain }), true)).toEqual([
        'Bridge road 1 "North" strays from its span axis by more than its width',
        'Bridge road 2 "South" strays from its span axis by more than its width',
      ]);
    });
  });

  describe("with viaducts crossing level", () => {
    it("reports rails across the roads", () => {
      const bridge = (points: Vec2[]) => ({
        kind: "minor" as const,
        width: 8,
        bridge: true,
        points,
      });
      const terrain = { ...flatTerrain(BOUNDS), waterLevel: -20 };
      const roads = [
        ...buildCity().roads,
        bridge([
          [180, 300],
          [420, 300],
        ]),
        bridge([
          [300, 180],
          [300, 420],
        ]),
      ];
      const errors = validateCity(buildCity({ roads, terrain }), true);
      expect(errors.some((error) => error.endsWith("crosses road 1"))).toBe(true);
      expect(errors.some((error) => error.endsWith("crosses road 2"))).toBe(true);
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
