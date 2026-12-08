import { describe, expect, it } from "vitest";
import type { Road, Vec2 } from "@taxiworld/shared";
import {
  DASH_LENGTH,
  DASH_PERIOD,
  ZEBRA_LENGTH,
  findJunctions,
  freeIntervals,
  hasZebra,
  outgoingArms,
  roadMarkings as layoutMarkings,
  type MarkingStrip,
} from "./streetMarkings.ts";

const roadMarkings = (roads: Road[]) => layoutMarkings(roads).strips;

function road(kind: Road["kind"], points: Vec2[], width = kind === "major" ? 12 : 8): Road {
  return { kind, width, bridge: false, points };
}

function oneway(kind: Road["kind"], width: number): Road {
  return {
    ...road(
      kind,
      [
        [0, 0],
        [80, 0],
      ],
      width,
    ),
    oneway: true,
  };
}

const offsets = (strips: { points: Vec2[] }[]) =>
  [...new Set(strips.map((strip) => strip.points[0]![1]))].sort((a, b) => a - b);

const length = (points: Vec2[]) =>
  points
    .slice(1)
    .reduce((sum, p, i) => sum + Math.hypot(p[0] - points[i]![0], p[1] - points[i]![1]), 0);

describe("findJunctions", () => {
  it("joins roads sharing a node", () => {
    const junctions = findJunctions([
      road("minor", [
        [0, 0],
        [100, 0],
      ]),
      road("minor", [
        [50, -50],
        [100, 0],
      ]),
    ]);
    expect([...junctions.keys()]).toEqual(["100,0"]);
  });

  it("counts a through road as two arms", () => {
    const junctions = findJunctions([
      road("major", [
        [0, 0],
        [50, 0],
        [100, 0],
      ]),
      road("minor", [
        [50, 0],
        [50, 80],
      ]),
    ]);
    expect(junctions.get("50,0")?.arms).toBe(3);
    expect(junctions.get("50,0")?.clearance).toBe(6);
  });

  describe("with pedestrian streets", () => {
    it("ignores them", () => {
      const junctions = findJunctions([
        road("minor", [
          [0, 0],
          [10, 0],
        ]),
        road("pedestrian", [
          [10, 0],
          [10, 10],
        ]),
      ]);
      expect(junctions.size).toBe(0);
    });
  });
});

describe("freeIntervals", () => {
  it("cuts blocked spans out", () => {
    expect(freeIntervals(100, [[40, 60]])).toEqual([
      [0, 40],
      [60, 100],
    ]);
  });

  it("drops slivers shorter than a dash", () => {
    expect(freeIntervals(100, [[2, 98]])).toEqual([]);
  });
});

describe("roadMarkings", () => {
  describe("with a lone minor road", () => {
    const strips = roadMarkings([
      road("minor", [
        [0, 0],
        [60, 0],
      ]),
    ]);

    it("dashes the white centre line", () => {
      expect(strips).toHaveLength(Math.floor((60 + DASH_PERIOD - DASH_LENGTH) / DASH_PERIOD));
      expect(strips.every((strip) => strip.color === "white")).toBe(true);
    });

    it("makes each dash a dash long", () => {
      for (const strip of strips) expect(length(strip.points)).toBeCloseTo(DASH_LENGTH);
    });

    it("draws dashes at least 4 m long", () => {
      for (const strip of strips) expect(length(strip.points)).toBeGreaterThanOrEqual(4.5);
    });
  });

  describe("with a major road", () => {
    const strips = roadMarkings([
      road("major", [
        [0, 0],
        [80, 0],
      ]),
    ]);

    it("draws a double yellow centre", () => {
      const yellow = strips.filter((strip) => strip.color === "yellow");
      const sides = yellow.map((strip) => strip.points[0]![1]).sort((a, b) => a - b);
      expect(sides).toHaveLength(2);
      expect(sides[0]).toBeCloseTo(-sides[1]!);
    });

    it("keeps the two yellow lines apart", () => {
      const [a, b] = strips.filter((strip) => strip.color === "yellow");
      const gap = Math.abs(a!.points[0]![1] - b!.points[0]![1]) - a!.width;
      expect(gap).toBeGreaterThanOrEqual(0.3 - 1e-9);
    });

    it("draws the yellow lines bold", () => {
      for (const strip of strips.filter((s) => s.color === "yellow")) {
        expect(strip.width).toBeGreaterThanOrEqual(0.25);
      }
    });

    it("draws the lane lines bold", () => {
      for (const strip of strips.filter((s) => s.color === "white")) {
        expect(strip.width).toBeGreaterThanOrEqual(0.4);
      }
    });

    it("dashes lane lines on both halves", () => {
      const lanes = strips.filter((strip) => strip.color === "white");
      expect(new Set(lanes.map((strip) => strip.points[0]![1]))).toEqual(new Set([3, -3]));
    });
  });

  describe("with a one-way major road", () => {
    const strips = roadMarkings([oneway("major", 7)]);

    it("draws no yellow", () => {
      expect(strips.filter((strip) => strip.color === "yellow")).toEqual([]);
    });

    it("dashes the line between its lanes", () => {
      expect(offsets(strips)).toEqual([0]);
    });
  });

  describe("with a wide one-way road", () => {
    it("dashes between each pair of lanes", () => {
      const lines = offsets(roadMarkings([oneway("major", 10.5)]));
      expect(lines).toHaveLength(2);
      const [right, left] = lines;
      expect(right).toBeCloseTo(-1.75);
      expect(left).toBeCloseTo(1.75);
    });
  });

  describe("with a single-lane one-way road", () => {
    it("leaves it unmarked", () => {
      expect(roadMarkings([oneway("minor", 4.5)])).toEqual([]);
    });
  });

  describe("when roads meet", () => {
    const crossing = (x: number) => [
      road("minor", [
        [x - 100, 0],
        [x, 0],
        [x + 100, 0],
      ]),
      road("minor", [
        [x, 0],
        [x, 100],
      ]),
    ];
    const zebraAt = Array.from({ length: 50 }, (_, k) => k * 10).find((x) =>
      hasZebra(findJunctions(crossing(x)).get(`${x},0`)!),
    )!;
    const plainAt = Array.from({ length: 50 }, (_, k) => k * 10).find(
      (x) => !hasZebra(findJunctions(crossing(x)).get(`${x},0`)!),
    )!;
    const zebras = (x: number) => roadMarkings(crossing(x)).filter((strip) => strip.width > 0.5);

    it("keeps the junction box clear", () => {
      const lines = roadMarkings(crossing(plainAt));
      const inBox = lines.filter((strip) =>
        strip.points.some(([x, y]) => Math.abs(x - plainAt) < 4 && Math.abs(y) < 4),
      );
      expect(inBox).toEqual([]);
    });

    it("rolls a zebra on most crossings", () => {
      const rolls = Array.from({ length: 300 }, (_, k) => k * 10 + 5).map((x) =>
        hasZebra(findJunctions(crossing(x)).get(`${x},0`)!),
      );
      const share = rolls.filter(Boolean).length / rolls.length;
      expect(share).toBeGreaterThan(0.72);
      expect(share).toBeLessThan(0.88);
    });

    describe("with a short stem", () => {
      it("still paints a zebra on it", () => {
        const stem = (x: number) => [
          road("minor", [
            [x - 100, 0],
            [x, 0],
            [x + 100, 0],
          ]),
          road("minor", [
            [x, 0],
            [x, 12],
          ]),
        ];
        const x = zebraAt;
        const onStem = roadMarkings(stem(x)).filter(
          (strip) => strip.width > 0.5 && strip.points[0]![1] > 4,
        );
        expect(onStem.length).toBeGreaterThan(0);
      });
    });

    describe("with two stems side by side", () => {
      const stems = (x: number, gap: number) => [
        road("minor", [
          [x - 5, 0],
          [x, 0],
          [x + 5, 0],
        ]),
        road("minor", [
          [x, -100],
          [x, 0],
        ]),
        road("minor", [
          [x + gap - 5, 0],
          [x + gap, 0],
          [x + gap + 5, 0],
        ]),
        road("minor", [
          [x + gap, -100],
          [x + gap, 0],
        ]),
      ];
      const rolls = (x: number, gap: number) =>
        [x, x + gap].every((at) => hasZebra(findJunctions(stems(x, gap)).get(`${at},0`)!));
      const atWide = Array.from({ length: 300 }, (_, k) => k * 10).find((x) => rolls(x, 24))!;
      const atNarrow = Array.from({ length: 300 }, (_, k) => k * 10).find((x) => rolls(x, 18))!;

      it("paints both crossings 24 m apart", () => {
        const xs = roadMarkings(stems(atWide, 24))
          .filter((strip) => strip.width > 0.5)
          .map((strip) => strip.points[0]![0]);
        expect(xs.some((x) => Math.abs(x - atWide) < 8)).toBe(true);
        expect(xs.some((x) => Math.abs(x - atWide - 24) < 8)).toBe(true);
      });

      it("paints only one crossing 18 m apart", () => {
        const xs = roadMarkings(stems(atNarrow, 18))
          .filter((strip) => strip.width > 0.5)
          .map((strip) => strip.points[0]![0]);
        const near = xs.some((x) => Math.abs(x - atNarrow) < 8);
        const far = xs.some((x) => Math.abs(x - atNarrow - 18) < 8);
        expect(near || far).toBe(true);
        expect(near && far).toBe(false);
      });
    });

    it("paints zebra stripes across arms", () => {
      const stripes = zebras(zebraAt);
      expect(stripes.length).toBeGreaterThan(0);
      for (const stripe of stripes) expect(length(stripe.points)).toBeCloseTo(ZEBRA_LENGTH);
    });

    describe("with a road forking at a shallow angle", () => {
      it("skips stripes that would land on it", () => {
        const roads = [
          ...crossing(zebraAt),
          road("minor", [
            [zebraAt, 0],
            [zebraAt + 100, 8],
          ]),
        ];
        const stripes = roadMarkings(roads).filter((strip) => strip.width > 0.5);
        expect(stripes.some((stripe) => stripe.points[0]![0] > zebraAt + 4)).toBe(false);
      });
    });

    describe("with an unjoined road beside an arm", () => {
      it("skips stripes that would land on it", () => {
        const roads = [
          ...crossing(zebraAt),
          road("minor", [
            [zebraAt - 100, 12],
            [zebraAt + 100, 12],
          ]),
        ];
        const stripes = roadMarkings(roads).filter((strip) => strip.width > 0.5);
        expect(stripes.some((stripe) => stripe.points[0]![1] > 4)).toBe(false);
      });
    });

    describe("with two junctions close together", () => {
      const gap = 12;
      const pairAt = Array.from({ length: 200 }, (_, k) => k * 10).find(
        (x) =>
          hasZebra(findJunctions(crossing(x)).get(`${x},0`)!) &&
          hasZebra(findJunctions(crossing(x + gap)).get(`${x + gap},0`)!),
      )!;
      const roads = [
        road("minor", [
          [pairAt - 100, 0],
          [pairAt, 0],
          [pairAt + gap, 0],
          [pairAt + 100, 0],
        ]),
        road("minor", [
          [pairAt, 0],
          [pairAt, 100],
        ]),
        road("minor", [
          [pairAt + gap, 0],
          [pairAt + gap, -100],
        ]),
      ];

      it("skips crossings crowding another", () => {
        const middles = roadMarkings(roads)
          .filter((strip) => strip.width > 0.5)
          .map(({ points: [a, b] }) => [(a![0] + b![0]) / 2, (a![1] + b![1]) / 2]);
        expect(middles.length).toBeGreaterThan(0);
        expect(middles.every(([, y]) => y! > -5)).toBe(true);
      });
    });

    describe("without the zebra roll", () => {
      it("paints no stripes", () => {
        expect(zebras(plainAt)).toEqual([]);
      });
    });

    it("skips zebra crossings on tightly curved arcs", () => {
      const curved = [
        road("minor", [
          [zebraAt - 100, 0],
          [zebraAt, 0],
          [zebraAt + 10, 0],
          [zebraAt + 10, 20],
          [zebraAt + 10, 80],
        ]),
        road("minor", [
          [zebraAt, 0],
          [zebraAt, 100],
        ]),
      ];
      const stripes = roadMarkings(curved).filter(
        (strip) => strip.width > 0.5 && strip.points[0]![0] > zebraAt + 4,
      );
      expect(stripes).toEqual([]);
    });
  });

  describe("with service roads", () => {
    it("leaves them unmarked", () => {
      expect(
        roadMarkings([
          road("service", [
            [0, 0],
            [60, 0],
          ]),
        ]),
      ).toEqual([]);
    });
  });

  describe("overlap and collision guards", () => {
    const zebraAt = Array.from({ length: 50 }, (_, k) => k * 10).find((x) =>
      hasZebra(
        findJunctions([
          road("minor", [
            [x - 100, 0],
            [x, 0],
            [x + 100, 0],
          ]),
          road("minor", [
            [x, 0],
            [x, 100],
          ]),
        ]).get(`${x},0`)!,
      ),
    )!;

    it("ends lane lines at zebra stop lines", () => {
      const stem = road("minor", [
        [zebraAt, 0],
        [zebraAt, 100],
      ]);
      const strips = roadMarkings([
        road("major", [
          [zebraAt - 100, 0],
          [zebraAt, 0],
          [zebraAt + 100, 0],
        ]),
        stem,
      ]);
      const stop = strips.find((s) => s.road === stem && Math.abs(s.width - 0.45) < 0.01)!;
      const centre = strips.filter((s) => s.road === stem && s.width === 0.4);
      const nearest = Math.min(...centre.flatMap((s) => s.points.map(([, y]) => y)));
      expect(nearest).toBeCloseTo(stop.points[0]![1] + 0.45 / 2, 2);
    });

    it("clips lower-priority road dashes out of higher-priority carriageways", () => {
      const majorRoad = road(
        "major",
        [
          [0, 0],
          [80, 0],
        ],
        12,
      );
      const convergingMinor = road(
        "minor",
        [
          [0, 1],
          [80, 1],
        ],
        8,
      );
      const minorLines = roadMarkings([majorRoad, convergingMinor]).filter(
        (s) => s.road === convergingMinor && s.width < 0.4,
      );
      expect(minorLines).toEqual([]);
    });

    it("continues lines seamlessly across a collinear continuation node", () => {
      const a = road(
        "minor",
        [
          [-60, 0],
          [0, 0],
        ],
        8,
      );
      const b = road(
        "minor",
        [
          [0, 0],
          [60, 0],
        ],
        6,
      );
      const dashes = roadMarkings([a, b]).filter((s) => s.width < 0.42);
      const nearJoin = dashes.filter((s) => s.points.some(([x]) => Math.abs(x) < 4));
      expect(nearJoin.length).toBeGreaterThan(0);
    });

    it("unifies a crossing across parallel dual carriageways without half-zebras or protruding stop lines", () => {
      const nb = {
        ...oneway("major", 7),
        points: [
          [zebraAt - 100, 0],
          [zebraAt, 0],
          [zebraAt + 100, 0],
        ] as Vec2[],
      };
      const sb = {
        ...oneway("major", 7),
        points: [
          [zebraAt + 100, 10],
          [zebraAt, 10],
          [zebraAt - 100, 10],
        ] as Vec2[],
      };
      const side = road("minor", [
        [zebraAt, -80],
        [zebraAt, 0],
      ]);
      const strips = roadMarkings([nb, sb, side]);
      const zebras = strips.filter((s) => s.width > 0.5);
      const ys = zebras.map((s) => s.points[0]![1]);
      expect(Math.min(...ys)).toBeLessThan(-1);
      expect(Math.max(...ys)).toBeGreaterThan(11);

      // Stop lines on opposite-direction one-way dual carriageways must sit outside the zebra on the
      // approaching carriageway, never between the zebra and the junction
      const stops = strips.filter((s) => Math.abs(s.width - 0.45) < 0.01 && s.road !== side);
      expect(stops.length).toBe(2);
      for (const stop of stops) {
        const sx = (stop.points[0]![0] + stop.points[1]![0]) * 0.5;
        const sy = (stop.points[0]![1] + stop.points[1]![1]) * 0.5;
        expect(Math.abs(sx - zebraAt)).toBeGreaterThan(9);
        if (sx < zebraAt) expect(sy).toBeLessThan(4);
        else expect(sy).toBeGreaterThan(6);
      }
    });
  });
});

describe("decals from roadMarkings", () => {
  const crossing = (x: number, kind: Road["kind"] = "minor", width = 8) => [
    road(
      kind,
      [
        [x - 150, 0],
        [x, 0],
        [x + 150, 0],
      ],
      width,
    ),
    road(
      kind,
      [
        [x, -150],
        [x, 0],
        [x, 150],
      ],
      width,
    ),
  ];
  const kinds = (roads: Road[]) => new Set(layoutMarkings(roads).decals.map((d) => d.kind));
  const zebraAt = Array.from({ length: 50 }, (_, k) => k * 10).find((x) =>
    hasZebra(findJunctions(crossing(x)).get(`${x},0`)!),
  )!;

  describe("with a lone road", () => {
    const decals = layoutMarkings([
      road("minor", [
        [0, 0],
        [300, 0],
      ]),
    ]).decals;

    it("lays manholes and gullies", () => {
      expect(new Set(decals.map((d) => d.kind))).toEqual(new Set(["manhole", "gully"]));
    });

    it("paints no arrows without a junction", () => {
      expect(decals.some((d) => d.kind === "arrow")).toBe(false);
    });
  });

  describe("with a zebra junction", () => {
    const found = kinds(crossing(zebraAt));

    it("adds the crossing furniture", () => {
      for (const kind of ["tactile", "zigzag", "arrow"]) expect(found).toContain(kind);
    });

    it("puts arrows past the zig-zags", () => {
      const { decals } = layoutMarkings(crossing(zebraAt));
      const reach = (d: { centre: Vec2 }) =>
        Math.max(Math.abs(d.centre[0] - zebraAt), Math.abs(d.centre[1]));
      const zigzags = decals.filter((d) => d.kind === "zigzag");
      const arrows = decals.filter((d) => d.kind === "arrow" || d.kind === "arrowTurn");
      expect(arrows.length).toBeGreaterThan(0);
      const farthest = Math.max(...zigzags.map(reach)) + 2;
      for (const arrow of arrows) expect(reach(arrow) - 1.5).toBeGreaterThan(farthest);
    });

    it("writes no LOOK text on two-way roads", () => {
      expect(found.has("lookRight") || found.has("lookLeft")).toBe(false);
    });

    it("keeps manholes and gullies out of the junction", () => {
      const near = layoutMarkings(crossing(zebraAt)).decals.filter(
        (d) =>
          (d.kind === "manhole" || d.kind === "gully") &&
          Math.hypot(d.centre[0] - zebraAt, d.centre[1]) < 8,
      );
      expect(near).toEqual([]);
    });
  });

  describe("with a one-way road through a zebra", () => {
    const build = (x: number): Road[] => [
      {
        ...road(
          "major",
          [
            [x - 150, 0],
            [x, 0],
            [x + 150, 0],
          ],
          10,
        ),
        oneway: true,
      },
      road("minor", [
        [x, -150],
        [x, 0],
        [x, 150],
      ]),
    ];
    const x = Array.from({ length: 50 }, (_, k) => k * 10).find((at) =>
      hasZebra(findJunctions(build(at)).get(`${at},0`)!),
    )!;
    const { decals, strips } = layoutMarkings(build(x));
    const signs = decals.filter((d) => d.kind === "lookRight" || d.kind === "lookLeft");

    it("says which way to look at each kerb", () => {
      const onRoad = signs.filter((d) => Math.abs(d.centre[1]) < 5);
      expect(onRoad.filter((d) => d.centre[1] > 0).every((d) => d.kind === "lookRight")).toBe(true);
      expect(onRoad.filter((d) => d.centre[1] < 0).every((d) => d.kind === "lookLeft")).toBe(true);
      expect(onRoad.length).toBeGreaterThan(0);
    });

    it("keeps the stripes off the text", () => {
      const stripes = strips.filter((s) => s.width === 0.6 && Math.abs(s.points[0]![0] - x) > 5);
      const edge = Math.max(...stripes.map((s) => Math.abs(s.points[0]![1]) + 0.3));
      expect(edge).toBeLessThan(5 - 1.4);
    });
  });

  describe("with two major roads crossing", () => {
    it("hatches the box", () => {
      const tiles = layoutMarkings(crossing(zebraAt, "major", 14)).decals.filter(
        (d) => d.kind === "hatch",
      );
      expect(tiles.length).toBeGreaterThan(0);
      for (const tile of tiles) expect(tile.tint).toBe("yellow");
    });
  });

  describe("with minor roads crossing", () => {
    it("leaves the box unhatched", () => {
      expect(kinds(crossing(zebraAt))).not.toContain("hatch");
    });
  });

  describe("with a T junction of major roads", () => {
    it("leaves the box unhatched", () => {
      const roads = [
        road(
          "major",
          [
            [-150, 0],
            [0, 0],
            [150, 0],
          ],
          14,
        ),
        road(
          "major",
          [
            [0, 0],
            [0, 150],
          ],
          14,
        ),
      ];
      expect(kinds(roads)).not.toContain("hatch");
    });
  });

  describe("with a bridge", () => {
    it("lays no manholes or gullies on the deck", () => {
      const deck = {
        ...road("major", [
          [0, 0],
          [300, 0],
        ]),
        bridge: true,
      };
      expect(layoutMarkings([deck]).decals).toEqual([]);
    });
  });

  describe("without roads", () => {
    it("places nothing", () => {
      expect(layoutMarkings([])).toEqual({ strips: [], decals: [], crossings: [] });
    });
  });

  it("repeats exactly for the same roads", () => {
    expect(layoutMarkings(crossing(zebraAt))).toEqual(layoutMarkings(crossing(zebraAt)));
  });
});

describe("zebra crossings", () => {
  const cross = (x: number) => [
    road("major", [
      [x - 100, 0],
      [x, 0],
      [x + 100, 0],
    ]),
    road("minor", [
      [x, -100],
      [x, 0],
      [x, 100],
    ]),
  ];
  const starts = Array.from({ length: 60 }, (_, k) => k * 10);
  const zebraAt = starts.find((x) => hasZebra(findJunctions(cross(x)).get(`${x},0`)!))!;
  const plainAt = starts.find((x) => !hasZebra(findJunctions(cross(x)).get(`${x},0`)!))!;

  describe("when a junction rolls a zebra", () => {
    const { crossings } = layoutMarkings(cross(zebraAt));

    it("reports each painted crossing with its kerbs", () => {
      expect(crossings.length).toBeGreaterThan(0);
      for (const crossing of crossings) {
        expect(crossing.kerbs[1]).toBeGreaterThan(crossing.kerbs[0]);
        expect(Math.hypot(crossing.tangent[0], crossing.tangent[1])).toBeCloseTo(1);
        expect(Math.hypot(crossing.centre[0] - zebraAt, crossing.centre[1])).toBeGreaterThan(
          ZEBRA_LENGTH / 2,
        );
      }
    });

    it("spans the road from kerb to kerb", () => {
      for (const crossing of crossings) {
        expect(crossing.kerbs[1] - crossing.kerbs[0]).toBeGreaterThanOrEqual(8);
      }
    });
  });

  describe("without a zebra roll", () => {
    it("reports no crossings", () => {
      expect(layoutMarkings(cross(plainAt)).crossings).toEqual([]);
    });
  });
});

describe("outgoingArms", () => {
  const junction = (roads: Road[]) => findJunctions(roads).get("0,0")!;

  describe("with a road bending away from the junction", () => {
    const arms = outgoingArms(
      junction([
        road("major", [
          [-50, 0],
          [0, 0],
          [30, 0],
          [30, 40],
        ]),
        road("minor", [
          [0, 0],
          [0, 50],
        ]),
      ]),
    );

    it("follows the road outward from the junction", () => {
      const east = arms.find((arm) => arm.ux > 0)!;
      expect(east.path).toEqual([
        [0, 0],
        [30, 0],
        [30, 40],
      ]);
    });

    it("starts every path at the junction", () => {
      for (const arm of arms) expect(arm.path[0]).toEqual([0, 0]);
    });

    it("runs the other way for the arm behind", () => {
      const west = arms.find((arm) => arm.ux < 0)!;
      expect(west.path).toEqual([
        [0, 0],
        [-50, 0],
      ]);
    });
  });

  describe("with two-way roads", () => {
    it("lets traffic arrive on every arm", () => {
      const arms = outgoingArms(
        junction([
          road("major", [
            [-50, 0],
            [0, 0],
            [50, 0],
          ]),
          road("minor", [
            [0, 0],
            [0, 50],
          ]),
        ]),
      );
      expect(arms.map((arm) => arm.inbound)).toEqual([true, true, true]);
    });
  });

  describe("with a one-way road leaving the junction", () => {
    const arms = outgoingArms(
      junction([
        {
          ...road("major", [
            [0, 0],
            [50, 0],
          ]),
          oneway: true,
        },
        road("minor", [
          [-50, 0],
          [0, 0],
        ]),
      ]),
    );

    it("lets nothing arrive on that arm", () => {
      expect(arms.find((arm) => arm.ux > 0)!.inbound).toBe(false);
    });

    it("leaves the other arm open", () => {
      expect(arms.find((arm) => arm.ux < 0)!.inbound).toBe(true);
    });
  });

  describe("with a one-way road entering the junction", () => {
    it("lets traffic arrive on that arm", () => {
      const arms = outgoingArms(
        junction([
          {
            ...road("major", [
              [50, 0],
              [0, 0],
            ]),
            oneway: true,
          },
          road("minor", [
            [-50, 0],
            [0, 0],
          ]),
        ]),
      );
      expect(arms.find((arm) => arm.ux > 0)!.inbound).toBe(true);
    });
  });
});

describe("junction lines", () => {
  const giveWays = (strips: MarkingStrip[]) =>
    strips.filter((strip) => strip.width === 0.25 && strip.color === "white");
  const stopLines = (strips: MarkingStrip[]) => strips.filter((strip) => strip.width === 0.45);
  const plain = (build: (x: number) => Road[]) =>
    Array.from({ length: 50 }, (_, k) => k * 10).find(
      (x) => ![...findJunctions(build(x)).values()].some(hasZebra),
    )!;
  const tee = (x: number, kind: Road["kind"] = "minor"): Road[] => [
    road("major", [
      [x - 100, 0],
      [x, 0],
      [x + 100, 0],
    ]),
    road(kind, [
      [x, 0],
      [x, 100],
    ]),
  ];

  describe("with a side road joining a main road", () => {
    const x = plain(tee);
    const roads = tee(x);
    const strips = roadMarkings(roads);
    const lines = giveWays(strips);

    it("gives way on the side road only", () => {
      expect(lines.length).toBeGreaterThan(0);
      expect(lines.every((strip) => strip.road === roads[1])).toBe(true);
    });

    it("covers only the inbound lane", () => {
      for (const [px] of lines.flatMap((strip) => strip.points)) {
        expect(px - x).toBeGreaterThan(0);
        expect(px - x).toBeLessThanOrEqual(4);
      }
    });

    it("sets the line back from the main road", () => {
      for (const [, py] of lines.flatMap((strip) => strip.points)) expect(py).toBeGreaterThan(6);
    });

    it("paints a double broken line", () => {
      expect(new Set(lines.map((strip) => strip.points[0]![1].toFixed(2))).size).toBe(2);
      expect(lines.length).toBeGreaterThan(4);
    });

    it("ends the centre line at the line", () => {
      const centre = strips.filter((strip) => strip.road === roads[1] && strip.width === 0.4);
      const start = Math.min(...centre.flatMap((strip) => strip.points.map(([, py]) => py)));
      const back = Math.max(...lines.map((strip) => strip.points[0]![1])) + 0.25 / 2;
      expect(start).toBeCloseTo(back, 2);
    });

    it("keeps main road lines off the mouth", () => {
      const across = strips.filter(
        (strip) =>
          strip.road === roads[0] && strip.points.some(([px]) => Math.abs(px - x) < 4 + 0.25),
      );
      expect(across).toEqual([]);
    });
  });

  describe("with three main roads", () => {
    it("paints a stop line on every arm", () => {
      const x = plain((at) => tee(at, "major"));
      const lines = stopLines(roadMarkings(tee(x, "major")));
      expect(lines).toHaveLength(3);
      expect(giveWays(roadMarkings(tee(x, "major")))).toEqual([]);
    });
  });

  describe("with a one-way side road leaving", () => {
    it("paints no line on it", () => {
      const build = (at: number): Road[] => [
        tee(at)[0]!,
        {
          ...road("minor", [
            [at, 0],
            [at, 100],
          ]),
          oneway: true,
        },
      ];
      const x = plain(build);
      expect(giveWays(roadMarkings(build(x)))).toEqual([]);
    });
  });

  describe("with two roads meeting at a bend", () => {
    it("paints no line", () => {
      const bend = [
        road("minor", [
          [-100, 0],
          [0, 0],
        ]),
        road("minor", [
          [0, 0],
          [0, 100],
        ]),
      ];
      const strips = roadMarkings(bend);
      expect([...giveWays(strips), ...stopLines(strips)]).toEqual([]);
    });
  });

  describe("with equal roads crossing", () => {
    it("gives way on one road", () => {
      const build = (at: number): Road[] => [
        road("minor", [
          [at - 100, 0],
          [at, 0],
          [at + 100, 0],
        ]),
        road("minor", [
          [at, -100],
          [at, 0],
          [at, 100],
        ]),
      ];
      const x = plain(build);
      const roads = build(x);
      const lines = giveWays(roadMarkings(roads));
      expect(lines.length).toBeGreaterThan(0);
      expect(new Set(lines.map((strip) => strip.road)).size).toBe(1);
      const sides = new Set(
        lines.map((strip) => Math.sign(strip.points[0]![0] - x + strip.points[0]![1])),
      );
      expect(sides.size).toBe(2);
    });
  });
});
