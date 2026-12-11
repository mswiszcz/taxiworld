import { describe, expect, it } from "vitest";
import { PERIMETER_INSET, type BlockadeProp, type Road, type Vec2 } from "@taxiworld/shared";
import {
  BANK_MARGIN,
  PAVEMENT,
  ROAD_STOP,
  buildPerimeter,
  buildSmartClosures,
  findCrossings,
  innerRect,
  insertRoadStops,
  mergeIntervals,
  perimeterLines,
  placeBlockades,
  uncoveredCrossings,
} from "./perimeter.ts";

const BOUNDS = { minX: -100, minY: -100, maxX: 100, maxY: 100 };
const RECT = innerRect(BOUNDS);
const EDGE = 100 - PERIMETER_INSET;

function road(points: Vec2[], width = 8): Road {
  return { kind: "minor", width, bridge: false, points };
}

const sourced = (item: Road, osmId = 1) => ({ item, osmId });

const lineLength = (lines: Vec2[][]): number =>
  lines.reduce(
    (sum, line) =>
      sum +
      line.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - line[i]![0], p[1] - line[i]![1]), 0),
    0,
  );

describe("findCrossings", () => {
  it("finds a road leaving through the east", () => {
    const [crossing] = findCrossings(
      [
        road([
          [0, 0],
          [100, 0],
        ]),
      ],
      RECT,
    );
    expect(crossing).toMatchObject({ road: 0, segment: 1, side: 1 });
    expect(crossing!.t).toBeCloseTo(EDGE / 100);
  });

  it("ignores roads inside the perimeter", () => {
    const inner = road([
      [-50, 0],
      [50, 0],
    ]);
    expect(findCrossings([inner], RECT)).toEqual([]);
  });

  it("ignores roads running outside it", () => {
    const outside = road([
      [-100, 98],
      [100, 98],
    ]);
    expect(findCrossings([outside], RECT)).toEqual([]);
  });

  describe("with an oblique road", () => {
    it("widens the span across the line", () => {
      const [crossing] = findCrossings(
        [
          road([
            [0, 0],
            [100, 100],
          ]),
        ],
        RECT,
      );
      expect(crossing!.halfSpan).toBeCloseTo((4 + PAVEMENT) * Math.SQRT2);
    });
  });
});

describe("mergeIntervals", () => {
  it("joins overlapping and close spans", () => {
    expect(
      mergeIntervals([
        [10, 20],
        [0, 5],
        [19, 30],
        [30.5, 32],
      ]),
    ).toEqual([
      [0, 5],
      [10, 32],
    ]);
  });
});

describe("placeBlockades", () => {
  it("spans the road plus pavements", () => {
    const crossings = findCrossings(
      [
        road([
          [0, 0],
          [0, -100],
        ]),
      ],
      RECT,
    );
    expect(placeBlockades(crossings, RECT)).toEqual([
      { kind: "blockade", position: [0, -EDGE], heading: 1.571, width: 8 + 2 * PAVEMENT },
    ]);
  });

  describe("with a dual carriageway", () => {
    it("places one wide blockade", () => {
      const roads = [-5, 5].map((x) =>
        road([
          [x, 0],
          [x, 100],
        ]),
      );
      const blockades = placeBlockades(findCrossings(roads, RECT), RECT);
      expect(blockades).toHaveLength(1);
      expect(blockades[0]!.width).toBeCloseTo(10 + 8 + 2 * PAVEMENT);
    });
  });

  it("faces into the city on every side", () => {
    const roads: Road[] = [
      [100, 0],
      [-100, 0],
      [0, 100],
      [0, -100],
    ].map((end) => road([[0, 0], end as Vec2]));
    const headings = placeBlockades(findCrossings(roads, RECT), RECT).map((b) => b.heading);
    expect(headings.sort()).toEqual([-1.571, 0, 1.571, 3.142].sort());
  });
});

describe("insertRoadStops", () => {
  it("adds a stop on each side of the line", () => {
    const line = road([
      [0, 0],
      [80, 0],
      [100, 0],
    ]);
    const stopped = insertRoadStops(line, findCrossings([line], RECT));
    expect(stopped.points).toEqual([
      [0, 0],
      [80, 0],
      [EDGE - ROAD_STOP, 0],
      [100, 0],
    ]);
  });

  it("keeps roads without crossings", () => {
    const line = road([
      [0, 0],
      [50, 0],
    ]);
    expect(insertRoadStops(line, [])).toEqual(line);
  });
});

describe("perimeterLines", () => {
  describe("without gaps", () => {
    const lines = perimeterLines(RECT, [], []);

    it("closes into one loop", () => {
      expect(lines).toHaveLength(1);
      expect(lines[0]![0]).toEqual(lines[0]!.at(-1));
    });

    it("runs the full perimeter", () => {
      expect(lineLength(lines)).toBeCloseTo(8 * EDGE);
    });
  });

  describe("with a blockade", () => {
    const blockade: BlockadeProp = {
      kind: "blockade",
      position: [EDGE, 0],
      heading: 3.142,
      width: 10,
    };

    it("leaves a gap the blockade fills", () => {
      const lines = perimeterLines(RECT, [blockade], []);
      expect(lineLength(lines)).toBeCloseTo(8 * EDGE - 10);
      expect(lines.flat()).toContainEqual([EDGE, -5]);
      expect(lines.flat()).toContainEqual([EDGE, 5]);
    });
  });

  describe("with water across the line", () => {
    it("stops a cell short of the banks", () => {
      const river: Vec2[] = [
        [-20, -200],
        [20, -200],
        [20, 200],
        [-20, 200],
      ];
      const lines = perimeterLines(RECT, [], [river]);
      expect(lines).toHaveLength(2);
      expect(Math.abs(lineLength(lines) - (8 * EDGE - 80 - 4 * BANK_MARGIN))).toBeLessThanOrEqual(
        2,
      );
    });
  });
});

describe("buildPerimeter", () => {
  const roads = [
    sourced(
      road([
        [0, 0],
        [100, 0],
      ]),
    ),
  ];
  const perimeter = buildPerimeter(BOUNDS, roads, []);

  it("blockades every crossing", () => {
    expect(perimeter.blockades).toHaveLength(1);
    const city = { roads: perimeter.roads.map((r) => r.item), props: perimeter.blockades };
    expect(uncoveredCrossings({ ...city, bounds: BOUNDS })).toEqual([]);
  });

  it("keeps the source ids", () => {
    expect(perimeter.roads.map((r) => r.osmId)).toEqual([1]);
  });
});

describe("uncoveredCrossings", () => {
  it("reports a road without a blockade", () => {
    const city = {
      roads: [
        road([
          [0, 0],
          [100, 0],
        ]),
      ],
      props: [],
      bounds: BOUNDS,
    };
    expect(uncoveredCrossings(city)).toEqual([[EDGE, 0]]);
  });

  it("treats a crossing sealed upstream by an inward facing blockade as covered", () => {
    const city = {
      roads: [
        road([
          [0, 0],
          [100, 0],
        ]),
      ],
      props: [
        { kind: "blockade" as const, position: [40, 0] as Vec2, heading: Math.PI, width: 12 },
      ],
      bounds: BOUNDS,
    };
    expect(uncoveredCrossings(city)).toEqual([]);
  });
});

describe("buildSmartClosures", () => {
  const loopRoads = (): Road[] => [
    road([
      [-40, -40],
      [40, -40],
    ]),
    road([
      [40, -40],
      [40, 40],
    ]),
    road([
      [40, 40],
      [-40, 40],
    ]),
    road([
      [-40, 40],
      [-40, -40],
    ]),
  ];

  it("pulls long boundary stubs back to the last cross-street and seals open flanks with ribbons", () => {
    const stub = road([
      [40, 0],
      [100, 0],
    ]);
    // Split east side of loop at [40, 0] so [40, 0] is a real junction on the 2-core.
    const roads: Road[] = [
      road([
        [-40, -40],
        [40, -40],
      ]),
      road([
        [40, -40],
        [40, 0],
        [40, 40],
      ]),
      road([
        [40, 40],
        [-40, 40],
      ]),
      road([
        [-40, 40],
        [-40, -40],
      ]),
      stub,
    ];
    const result = buildSmartClosures({ bounds: BOUNDS, roads, water: [] });
    expect(result.blockades).toHaveLength(1);
    const [blockade] = result.blockades;
    expect(blockade!.position[0]).toBeGreaterThan(44);
    expect(blockade!.position[0]).toBeLessThan(60);
    expect(Math.abs(blockade!.heading)).toBeCloseTo(Math.PI, 2);
    expect(result.ribbons.length).toBeGreaterThan(0);
    expect(
      uncoveredCrossings({ roads: result.roads, props: result.blockades, bounds: BOUNDS }),
    ).toEqual([]);
  });

  it("stretches pulled-back strips to flanking buildings without adding ribbons", () => {
    const roads: Road[] = [
      road([
        [-40, -40],
        [40, -40],
      ]),
      road([
        [40, -40],
        [40, 0],
        [40, 40],
      ]),
      road([
        [40, 40],
        [-40, 40],
      ]),
      road([
        [-40, 40],
        [-40, -40],
      ]),
      road([
        [40, 0],
        [100, 0],
      ]),
    ];
    const buildings = [
      {
        footprint: [
          [46, 7],
          [80, 7],
          [80, 20],
          [46, 20],
        ] as Vec2[],
      },
      {
        footprint: [
          [46, -20],
          [80, -20],
          [80, -7],
          [46, -7],
        ] as Vec2[],
      },
    ];
    const result = buildSmartClosures({ bounds: BOUNDS, roads, water: [], buildings });
    expect(result.blockades).toHaveLength(1);
    expect(result.blockades[0]!.width).toBeGreaterThanOrEqual(14);
    expect(result.ribbons).toEqual([]);
  });

  it("leaves interior dead-ends open by default, and closes only unconnectable service alleys when closeInteriorDeadEnds is enabled", () => {
    const roads: Road[] = [
      ...loopRoads(),
      // Dead-end service bay off south edge
      {
        kind: "service",
        width: 5,
        bridge: false,
        points: [
          [0, -40],
          [0, -70],
        ],
      },
      // Through-service alley connecting south to north
      {
        kind: "service",
        width: 5,
        bridge: false,
        points: [
          [-15, -40],
          [-15, 40],
        ],
      },
      // Protected iconic dead-end
      {
        kind: "minor",
        width: 8,
        bridge: false,
        name: "Downing Street",
        points: [
          [20, -40],
          [20, -75],
        ],
      },
    ];
    // Add matching junction vertices along south and north edges
    roads[0] = road([
      [-40, -40],
      [-15, -40],
      [0, -40],
      [20, -40],
      [40, -40],
    ]);
    roads[2] = road([
      [40, 40],
      [-15, 40],
      [-40, 40],
    ]);
    const defaultResult = buildSmartClosures({
      bounds: BOUNDS,
      roads,
      water: [],
      protectedNames: new Set(["Downing Street"]),
    });
    expect(defaultResult.blockades).toEqual([]);

    const result = buildSmartClosures({
      bounds: BOUNDS,
      roads,
      water: [],
      protectedNames: new Set(["Downing Street"]),
      closeInteriorDeadEnds: true,
    });
    expect(result.blockades).toHaveLength(1);
    expect(result.blockades[0]!.interior).toBe(true);
    expect(result.blockades[0]!.position[0]).toBeCloseTo(0, 1);
    expect(result.blockades[0]!.position[1]).toBeLessThan(-44);
  });

  it("prefers pinching a flank ribbon to a close adjacent building corner over angling forward across a plaza", () => {
    const roads: Road[] = [
      road([
        [-40, -40],
        [40, -40],
      ]),
      road([
        [40, -40],
        [40, 0],
        [40, 40],
      ]),
      road([
        [40, 40],
        [-40, 40],
      ]),
      road([
        [-40, 40],
        [-40, -40],
      ]),
      road([
        [40, 0],
        [100, 0],
      ]),
    ];
    // South flank pinches directly; north flank has an adjacent corner just behind stripEnd
    // and a further building ahead across a plaza gap.
    const buildings = [
      {
        footprint: [
          [46, -20],
          [80, -20],
          [80, -7],
          [46, -7],
        ] as Vec2[],
      },
      {
        footprint: [
          [40.5, 8.5],
          [46.5, 8.5],
          [46.5, 16],
          [40.5, 16],
        ] as Vec2[],
      },
      {
        footprint: [
          [55, 12],
          [68, 12],
          [68, 22],
          [55, 22],
        ] as Vec2[],
      },
    ];
    const result = buildSmartClosures({ bounds: BOUNDS, roads, water: [], buildings });
    expect(result.blockades).toHaveLength(1);
    expect(result.ribbons).toHaveLength(1);
    const [, target] = result.ribbons[0]!;
    // Ribbon attaches to the adjacent northwest building corner (~x=45), not across the plaza (x>=55).
    expect(target![0]).toBeLessThan(48);
    expect(target![1]).toBeLessThan(12);
  });

  it("falls back to an outer perimeter blockade when a pulled-back flank cannot reach an anchor", () => {
    const bigBounds = { minX: -200, minY: -200, maxX: 200, maxY: 200 };
    // Inner loop on x=-40..40 plus a parallel 2-core cross-street at y=16 that blocks north-flank rays.
    const roads: Road[] = [
      road([
        [-40, -40],
        [40, -40],
      ]),
      road([
        [40, -40],
        [40, 0],
        [40, 16],
        [40, 40],
      ]),
      road([
        [40, 40],
        [-40, 40],
      ]),
      road([
        [-40, 40],
        [-40, -40],
      ]),
      // Closed parallel loop at y=16..40 blocking north-flank ribbon rays past y=16.
      road([
        [40, 16],
        [150, 16],
        [150, 40],
        [40, 40],
      ]),
      // Boundary stub going east along y=0 (cannot reach north rect=195 due to y=16 road).
      road([
        [40, 0],
        [200, 0],
      ]),
    ];
    // South flank reaches rect=-195? Wait: 0 -> -195 is > 75m! So neither south nor north can anchor cleanly.
    const result = buildSmartClosures({ bounds: bigBounds, roads, water: [] });
    expect(result.blockades).toHaveLength(1);
    expect(result.blockades[0]!.position[0]).toBeCloseTo(195, 1);
    expect(result.ribbons).toEqual([]);
    expect(
      uncoveredCrossings({ roads: result.roads, props: result.blockades, bounds: bigBounds }),
    ).toEqual([]);
  });
});
