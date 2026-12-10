import { describe, expect, it } from "vitest";
import type { AdSlotKind, CityData, Shortcut, Vec2 } from "@taxiworld/shared";
import { createSiteChecks, createSpotCheck, validateCity } from "./validate.ts";
import { flatTerrain, square, waterTerrain } from "./testing/factories.ts";

const ring = (cx: number, cy: number, half: number): Vec2[] => square(cx, cy, half).slice(0, 4);

const BOUNDS = { minX: -500, minY: -500, maxX: 500, maxY: 500 };
const RIVER = ring(300, 300, 100);
const THROUGH_RIVER: Vec2[] = [
  [200, -500],
  [400, -500],
  [400, 500],
  [200, 500],
];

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
    areas: [{ kind: "water", polygon: RIVER }],
    landmarks: [{ id: "square", name: "Square", position: [-200, 0] }],
    spawnPoints: [
      [-200, 10],
      [-200, 20],
    ],
    terrain: waterTerrain(BOUNDS, RIVER, -20),
    props: [
      { kind: "ramp", position: [-300, -300], heading: 0, length: 10, width: 6, height: 2 },
      { kind: "bin", position: [-250, -250], heading: 0 },
    ],
    perimeter: [],
    adSlots: [],
    nextAdSlotId: 10,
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

  describe("when a bank sits under the water", () => {
    it("reports the lowest bank of the body", () => {
      const terrain = waterTerrain(BOUNDS, THROUGH_RIVER, -1);
      expect(
        validateCity(
          buildCity({ areas: [{ kind: "water", polygon: THROUGH_RIVER }], terrain }),
          true,
        ),
      ).toEqual(["Water body 0 bank at 196,-500 is 0.0 m, under its -1.0 m water plus 1.5 m"]);
    });

    describe("with a small pool", () => {
      it("accepts a bank level with the water", () => {
        const pool = ring(300, 300, 20);
        const city = buildCity({
          areas: [{ kind: "water", polygon: pool }],
          terrain: waterTerrain(BOUNDS, pool, 0),
        });
        expect(validateCity(city, false)).toEqual([]);
      });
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
      const roads = [...buildCity().roads, bridge];
      expect(validateCity(buildCity({ roads }), true)).toEqual([]);
    });

    describe("when the deck skims the water", () => {
      it("reports it", () => {
        const roads = [...buildCity().roads, bridge];
        const terrain = waterTerrain(BOUNDS, THROUGH_RIVER, -2);
        expect(
          validateCity(
            buildCity({ areas: [{ kind: "water", polygon: THROUGH_RIVER }], roads, terrain }),
            true,
          ),
        ).toEqual(["Bridge deck at 200,306 is under 3.5 m above the water"]);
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
      expect(validateCity(buildCity({ roads }), true)).toEqual([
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
          [420, 300],
        ]),
        bridge("South", [
          [180, 312],
          [420, 400],
        ]),
      ];
      expect(validateCity(buildCity({ roads }), true)).toEqual([
        'Bridge road 1 "North" strays from its span axis by more than its width',
        'Bridge road 2 "South" strays from its span axis by more than its width',
      ]);
    });
  });

  describe("with open and railed roads on one span", () => {
    it("reports the open road", () => {
      const carriageway = (y: number) => ({
        kind: "minor" as const,
        width: 8,
        bridge: true,
        points: [
          [180, y],
          [420, y],
        ] as Vec2[],
      });
      const roads = [
        ...buildCity().roads,
        carriageway(300),
        { ...carriageway(308), parapets: false as const },
      ];
      expect(validateCity(buildCity({ roads }), true)).toContain(
        "Bridge road 2 has no parapets but shares its span with railed roads",
      );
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
      const errors = validateCity(buildCity({ roads }), true);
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

describe("validateCity shortcuts", () => {
  const gate = ([x, y]: Vec2) => ({ left: [x - 4, y] as Vec2, right: [x + 4, y] as Vec2 });
  const shortcut = (path: Vec2[], id = "lane-dash"): Shortcut => ({
    id,
    name: "Lane Dash",
    path,
    gates: [gate(path[0]!), gate(path.at(-1)!)],
    maxSeconds: 40,
  });
  const lane = shortcut([
    [-150, -200],
    [-150, 200],
  ]);

  it("accepts a clear path", () => {
    expect(validateCity(buildCity({ shortcuts: [lane] }), false)).toEqual([]);
  });

  describe("when a building blocks the path", () => {
    it("reports it", () => {
      const through = shortcut([
        [-150, 0],
        [-20, 0],
      ]);
      expect(validateCity(buildCity({ shortcuts: [through] }), false)).toEqual([
        'Shortcut "lane-dash" is not drivable at -51,0',
      ]);
    });
  });

  describe("with deep water on the path", () => {
    const swim = shortcut([
      [300, 180],
      [300, 420],
    ]);

    it("reports it without a deck", () => {
      expect(validateCity(buildCity({ shortcuts: [swim] }), false)).toEqual([
        'Shortcut "lane-dash" is not drivable at 300,201',
      ]);
    });

    it("accepts an open deck", () => {
      const deck = {
        kind: "pedestrian" as const,
        width: 2.5,
        bridge: true,
        parapets: false as const,
        points: swim.path,
      };
      const roads = [...buildCity().roads, deck];
      expect(validateCity(buildCity({ roads, shortcuts: [swim] }), false)).toEqual([]);
    });

    it("accepts a one-way jump shortcut over deep water when both ends are dry", () => {
      expect(validateCity(buildCity({ shortcuts: [{ ...swim, oneWay: true }] }), false)).toEqual(
        [],
      );
    });

    it("accepts a two-way jump shortcut over deep water when all gates are dry", () => {
      expect(validateCity(buildCity({ shortcuts: [{ ...swim, jump: true }] }), false)).toEqual([]);
    });

    it("rejects a one-way shortcut whose end gate sits in deep water", () => {
      const wetEnd = shortcut([
        [300, 180],
        [300, 260],
      ]);
      expect(validateCity(buildCity({ shortcuts: [{ ...wetEnd, oneWay: true }] }), false)).toEqual([
        'Shortcut "lane-dash" is not drivable at 300,260',
      ]);
    });

    it("accepts a ramp mounted on a cantilevered bridge deck", () => {
      const pier = {
        kind: "pedestrian" as const,
        width: 5,
        bridge: true,
        parapets: false as const,
        cantilever: "end" as const,
        points: [
          [300, 180],
          [300, 280],
        ] as Vec2[],
      };
      const deckRamp = {
        kind: "ramp" as const,
        style: "plaza" as const,
        position: [300, 274] as Vec2,
        heading: Math.PI / 2,
        length: 10,
        width: 6.8,
        height: 5,
      };
      const roads = [...buildCity().roads, pier];
      expect(validateCity(buildCity({ roads, props: [deckRamp] }), false)).toEqual([]);
    });
  });

  describe("when a gate leaves the perimeter", () => {
    it("reports it", () => {
      const edge = shortcut([
        [-497, -200],
        [-150, -200],
      ]);
      expect(validateCity(buildCity({ shortcuts: [edge] }), false)).toContain(
        'Shortcut "lane-dash" has a gate outside the perimeter',
      );
    });
  });

  describe("with one gate", () => {
    it("reports it", () => {
      const single = { ...lane, gates: [lane.gates[0]!] };
      expect(validateCity(buildCity({ shortcuts: [single] }), false)).toEqual([
        'Shortcut "lane-dash" has 1 gates (needs both ends)',
      ]);
    });
  });

  describe("without time to run it", () => {
    it("reports it", () => {
      const instant = { ...lane, maxSeconds: 0 };
      expect(validateCity(buildCity({ shortcuts: [instant] }), false)).toEqual([
        'Shortcut "lane-dash" has maxSeconds 0 (must be > 0)',
      ]);
    });
  });

  describe("with a gate off the path", () => {
    it("reports it", () => {
      const aside = { ...lane, gates: [lane.gates[0]!, gate([-147, 200])] };
      expect(validateCity(buildCity({ shortcuts: [aside] }), false)).toEqual([
        'Shortcut "lane-dash" gate 1 is 3.0 m off its path',
      ]);
    });
  });

  describe("with checkpoints out of order", () => {
    it("reports it", () => {
      const [start, end] = lane.gates;
      const shuffled = { ...lane, gates: [start!, gate([-150, 100]), gate([-150, -100]), end!] };
      expect(validateCity(buildCity({ shortcuts: [shuffled] }), false)).toEqual([
        'Shortcut "lane-dash" gates are not in path order',
      ]);
    });
  });

  describe("when ids repeat", () => {
    it("reports them", () => {
      expect(validateCity(buildCity({ shortcuts: [lane, lane] }), false)).toEqual([
        'Shortcut id "lane-dash" repeats',
      ]);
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
      roads: [...buildCity().roads, street],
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
        roads: [...buildCity().roads, street],
        adSlots: [{ id: 0, kind: "billboard", position: [-100, -146], heading: -1.571 }],
      });
      expect(validateCity(city, false)).toEqual([
        "Ad slot 0 (billboard) at -100,-146 stands on a road",
      ]);
    });
  });

  it.each([
    ["post", "is blocked", [-50.5, 0], 0],
    ["post", "crowds a landmark", [-190, -10], 0],
    ["post", "sits on a spawn point", [-194, 22], 0],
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
      expect(validateCity(city, false)).toEqual(["Ad slot ids repeat"]);
    });
  });

  describe("when an id reaches the next id", () => {
    it("reports it", () => {
      const city = buildCity({
        adSlots: [{ kind: "post", heading: 0, id: 10, position: [-100, -100] }],
      });
      expect(validateCity(city, false)).toEqual(["Ad slot ids fall outside 0..9"]);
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
