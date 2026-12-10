import { describe, expect, it } from "vitest";
import type { Road, Vec2 } from "@taxiworld/shared";
import { distanceToSegment } from "./cityMath.ts";
import { disc, occupySameGround, rail } from "./groundFootprint.ts";
import {
  RADIUS,
  scatterStreetLife,
  type Keepout,
  type ScatterCity,
  type ScatterItem,
} from "./scatter.ts";
import { emptyScatterCity, openWorld } from "./scatterWorlds.ts";
import { ZEBRA_LENGTH, findJunctions, hasZebra, roadMarkings } from "./streetMarkings.ts";

function road(kind: Road["kind"], points: Vec2[], extra: Partial<Road> = {}): Road {
  return { kind, width: kind === "major" ? 12 : 8, bridge: false, points, ...extra };
}

const eastWest = (name?: string, kind: Road["kind"] = "major", at = 0) =>
  road(
    kind,
    [
      [at - 200, 0],
      [at, 0],
      [at + 200, 0],
    ],
    name ? { name } : {},
  );
const northSouth = (name?: string, kind: Road["kind"] = "major", at = 0) =>
  road(
    kind,
    [
      [at, -200],
      [at, 0],
      [at, 200],
    ],
    name ? { name } : {},
  );

const lights = (items: ScatterItem[]) => items.filter((item) => item.kind === "traffic_light");
const plates = (items: ScatterItem[]) => items.filter((item) => item.kind === "street_sign");
const rails = (items: ScatterItem[]) => items.filter((item) => item.kind === "guard_rail");

const furnish = (
  roads: Road[],
  extra: Partial<ScatterCity> = {},
  keepouts: Keepout[] = [],
  density = 1,
) =>
  scatterStreetLife(
    { ...emptyScatterCity, roads, ...extra },
    openWorld,
    density,
    keepouts,
    roadMarkings(roads).crossings,
  );

const BARE = 0;

const near = (item: ScatterItem, radius = 25) => Math.hypot(...item.position) < radius;

describe("traffic lights", () => {
  describe("at a four-way crossing of major roads", () => {
    const items = lights(furnish([eastWest(), northSouth()]).filter((item) => near(item)));

    it("stands one on every approach", () => {
      const sides = items.map(({ position: [x, y] }) =>
        Math.abs(x) > Math.abs(y) ? (x > 0 ? "east" : "west") : y > 0 ? "north" : "south",
      );
      expect(sides.sort()).toEqual(["east", "north", "south", "west"]);
    });

    it("keeps each on the kerb beside the driver, off the carriageway", () => {
      for (const {
        position: [x, y],
      } of items) {
        const lateral = Math.abs(x) > Math.abs(y) ? y : x;
        const alongArm = Math.abs(x) > Math.abs(y) ? x : y;
        expect(Math.abs(lateral)).toBeGreaterThan(6);
        expect(Math.sign(lateral)).toBe(
          -Math.sign(alongArm) * (Math.abs(x) > Math.abs(y) ? 1 : -1),
        );
      }
    });

    it("faces the traffic that approaches", () => {
      for (const {
        position: [x, y],
        heading,
      } of items) {
        const outward = Math.atan2(
          Math.abs(x) > Math.abs(y) ? 0 : y,
          Math.abs(x) > Math.abs(y) ? x : 0,
        );
        expect(Math.cos(heading - outward)).toBeCloseTo(1);
      }
    });

    it("stands clear of the zebra and the stop line", () => {
      for (const {
        position: [x, y],
      } of items) {
        expect(Math.max(Math.abs(x), Math.abs(y))).toBeGreaterThan(6 + 2 + ZEBRA_LENGTH);
      }
    });

    it("phases opposing arms together and crossing arms apart", () => {
      const groupOf = (side: "east" | "west" | "north" | "south") =>
        items.find(({ position: [x, y] }) =>
          side === "east" ? x > 8 : side === "west" ? x < -8 : side === "north" ? y > 8 : y < -8,
        )!.signal!.group;
      expect(groupOf("east")).toBe(groupOf("west"));
      expect(groupOf("north")).toBe(groupOf("south"));
      expect(groupOf("east")).not.toBe(groupOf("north"));
    });

    it("runs the whole junction on one clock", () => {
      expect(new Set(items.map((item) => item.signal!.offset)).size).toBe(1);
    });
  });

  describe("whatever order the roads are listed in", () => {
    const arm = (angle: number) =>
      road("major", [
        [0, 0],
        [150 * Math.cos(angle), 150 * Math.sin(angle)],
      ]);
    const quarter = Math.PI / 2;
    const signalsOf = (angles: number[]) =>
      lights(furnish(angles.map(arm))).filter((item) => near(item));
    const sharedAxis = (a: ScatterItem, b: ScatterItem) =>
      Math.abs(Math.cos(a.heading - b.heading)) > 0.7;

    it.each([
      ["east, north, west, south", [0, quarter, 2 * quarter, 3 * quarter]],
      ["north, south, east, west", [quarter, 3 * quarter, 0, 2 * quarter]],
      ["west, east, south, north", [2 * quarter, 0, 3 * quarter, quarter]],
    ])("pairs opposite arms of a crossroads listed %s", (_order, angles) => {
      const items = signalsOf(angles);
      expect(items).toHaveLength(4);
      for (const a of items) {
        for (const b of items) {
          expect(a.signal!.group === b.signal!.group).toBe(sharedAxis(a, b));
        }
      }
    });

    it.each([
      ["north", [quarter, 0, 2 * quarter]],
      ["east", [0, quarter, 3 * quarter]],
      ["south", [3 * quarter, 0, 2 * quarter]],
      ["west", [2 * quarter, 3 * quarter, quarter]],
    ])("sets a T with its stem to the %s against its bar", (_side, angles) => {
      const items = signalsOf(angles);
      const stem = items.find((item) => Math.cos(item.heading - angles[0]!) > 0.99)!;
      const bar = items.filter((item) => item !== stem);
      expect(items).toHaveLength(3);
      expect(bar[0]!.signal!.group).toBe(bar[1]!.signal!.group);
      expect(stem.signal!.group).not.toBe(bar[0]!.signal!.group);
    });

    it("keeps a skewed crossroads paired", () => {
      const items = signalsOf([0, 1.4, Math.PI + 0.1, Math.PI + 1.5]);
      expect(items).toHaveLength(4);
      for (const a of items) {
        for (const b of items) {
          expect(a.signal!.group === b.signal!.group).toBe(sharedAxis(a, b));
        }
      }
    });

    it("signals nothing at a two-arm bend", () => {
      expect(signalsOf([0, quarter])).toEqual([]);
    });

    it("gives every arm of a five-arm junction a group", () => {
      const items = signalsOf([0, 1, 2, 3, 4].map((k) => (k * 2 * Math.PI) / 5));
      expect(items).toHaveLength(5);
      for (const item of items) expect([0, 1]).toContain(item.signal!.group);
    });
  });

  describe("at a T junction", () => {
    it("stands one on each of its three approaches", () => {
      const tee = [
        eastWest(),
        road("major", [
          [0, 0],
          [0, 200],
        ]),
      ];
      expect(lights(furnish(tee)).filter((item) => near(item))).toHaveLength(3);
    });
  });

  describe("at a five-arm junction", () => {
    it("stands one on every approach", () => {
      const star = [0, 1, 2, 3, 4].map((k) =>
        road("major", [
          [0, 0],
          [150 * Math.cos((k * 2 * Math.PI) / 5), 150 * Math.sin((k * 2 * Math.PI) / 5)],
        ]),
      );
      expect(lights(furnish(star)).filter((item) => near(item))).toHaveLength(5);
    });
  });

  describe("at a crossing of minor streets", () => {
    it("leaves it unsignalled", () => {
      const quiet = [eastWest(undefined, "minor"), northSouth(undefined, "minor")];
      expect(lights(furnish(quiet))).toEqual([]);
    });
  });

  describe("at a side street joining a major road", () => {
    it("leaves it unsignalled", () => {
      const side = [
        eastWest(),
        road("minor", [
          [0, 0],
          [0, 200],
        ]),
      ];
      expect(lights(furnish(side))).toEqual([]);
    });
  });

  describe("at a dead end", () => {
    it("places nothing", () => {
      const end = [
        road("major", [
          [0, 0],
          [200, 0],
        ]),
        road("major", [
          [-200, 0],
          [0, 0],
        ]),
      ];
      expect(lights(furnish(end))).toEqual([]);
    });
  });

  describe("with an approach that is too short", () => {
    it("skips only that approach", () => {
      const stub = [
        eastWest(),
        road("major", [
          [0, 0],
          [0, 200],
        ]),
        road("major", [
          [0, 0],
          [0, -9],
        ]),
      ];
      const items = lights(furnish(stub)).filter((item) => near(item));
      expect(items.some((item) => item.position[1] < -8)).toBe(false);
      expect(items.length).toBe(3);
    });
  });

  describe("with an approach drawn as many short segments", () => {
    it("still stands a light on it", () => {
      const steps = Array.from({ length: 40 }, (_, k): Vec2 => [0, 5 * k]);
      const roads = [
        eastWest(),
        road("major", steps),
        road("major", [
          [0, 0],
          [0, -200],
        ]),
      ];
      const items = lights(furnish(roads)).filter((item) => near(item));
      expect(items).toHaveLength(4);
    });
  });

  describe("with a bridge on one arm", () => {
    it("stays off the bridge approach", () => {
      const crossroads = [
        eastWest(),
        road(
          "major",
          [
            [0, -200],
            [0, 0],
          ],
          { bridge: true },
        ),
        road("major", [
          [0, 0],
          [0, 200],
        ]),
      ];
      const items = lights(furnish(crossroads)).filter((item) => near(item));
      expect(items.some((item) => Math.abs(item.position[0]) < 8 && item.position[1] < -8)).toBe(
        false,
      );
      expect(items).toHaveLength(3);
    });
  });

  describe("with a one-way arm leaving the junction", () => {
    it("gives that arm no signal", () => {
      const roads = [
        eastWest(),
        road(
          "major",
          [
            [0, 0],
            [0, 200],
          ],
          { oneway: true },
        ),
        road("major", [
          [0, -200],
          [0, 0],
        ]),
      ];
      const items = lights(furnish(roads)).filter((item) => near(item));
      expect(items.some((item) => Math.abs(item.position[0]) < 8 && item.position[1] > 8)).toBe(
        false,
      );
      expect(items).toHaveLength(3);
    });
  });

  describe("with a building hard against the kerb", () => {
    it("drops the signal there and keeps the others", () => {
      const wall: Vec2[] = [
        [8, -20],
        [40, -20],
        [40, -7.5],
        [8, -7.5],
      ];
      const items = lights(
        furnish([eastWest(), northSouth()], {
          buildings: [{ height: 10, base: 0, footprint: wall }],
        }),
      ).filter((item) => near(item));
      expect(items.length).toBe(3);
      expect(items.some((item) => item.position[0] > 8 && item.position[1] < 0)).toBe(false);
    });
  });

  describe("with a zero-length segment in a road", () => {
    it("still places the signals", () => {
      const roads = [
        road("major", [
          [-200, 0],
          [0, 0],
          [0, 0],
          [200, 0],
        ]),
        northSouth(),
      ];
      expect(lights(furnish(roads)).filter((item) => near(item))).toHaveLength(4);
    });
  });

  it("repeats exactly for the same city", () => {
    const roads = [eastWest(), northSouth()];
    expect(furnish(roads)).toEqual(furnish(roads));
  });
});

describe("street name plates", () => {
  describe("at a crossing of named streets", () => {
    const items = plates(furnish([eastWest("Whitehall"), northSouth("Horse Guards Avenue")]));

    it("stands a plate near the junction", () => {
      expect(items.filter((item) => near(item, 30)).length).toBeGreaterThan(0);
    });

    it("keeps the plate off the carriageway", () => {
      for (const {
        position: [x, y],
      } of items.filter((item) => near(item, 30))) {
        expect(Math.min(Math.abs(x), Math.abs(y))).toBeGreaterThan(5);
      }
    });
  });

  describe("with bridge arms", () => {
    it("never stands on a bridge approach", () => {
      const placed = [0, 40, 80, 120, 160].flatMap((at) => {
        const span = (dy: number) =>
          road(
            "major",
            [
              [at, 0],
              [at, 200 * dy],
            ],
            { name: "Span", bridge: true },
          );
        const roads = [eastWest("Bar", "major", at), span(1), span(-1)];
        return plates(furnish(roads))
          .filter((item) => Math.abs(item.position[0] - at) < 25)
          .map(({ position }) => ({ position, at }));
      });
      expect(placed.length).toBeGreaterThan(0);
      for (const { position, at } of placed) {
        expect(Math.abs(position[0] - at)).toBeGreaterThan(Math.abs(position[1]));
      }
    });
  });

  describe("at a crossing of unnamed streets", () => {
    it("places none", () => {
      expect(plates(furnish([eastWest(), northSouth()]))).toEqual([]);
    });
  });

  describe("at a crossing of minor named streets", () => {
    it("still places one", () => {
      const roads = [eastWest("Lane", "minor"), northSouth("Alley", "minor")];
      expect(plates(furnish(roads)).filter((item) => near(item, 30)).length).toBeGreaterThan(0);
    });
  });
});

describe("zebra guard rails", () => {
  const starts = Array.from({ length: 60 }, (_, k) => k * 10 + 300);
  const roads = (x: number) => [
    eastWest(undefined, "major", x),
    road(
      "minor",
      [
        [x, -200],
        [x, 0],
      ],
      { width: 16 },
    ),
  ];
  const rolled = (at: number) => hasZebra(findJunctions(roads(at)).get(`${at},0`)!);
  const at = starts.find(rolled)!;
  const plainAt = starts.find((x) => !rolled(x))!;

  describe("beside a crossing", () => {
    const layout = roadMarkings(roads(at));
    const items = rails(furnish(roads(at), {}, [], BARE));

    it("stands rails along the kerb on both flanks", () => {
      const west = items.filter((item) => item.position[0] < at - 5 && item.position[0] > at - 40);
      const east = items.filter((item) => item.position[0] > at + 5 && item.position[0] < at + 40);
      expect(west.length).toBeGreaterThan(0);
      expect(east.length).toBeGreaterThan(0);
    });

    it("stops a run at an obstruction on the kerb", () => {
      const run = (list: ScatterItem[]) =>
        list.filter((item) => item.position[0] > at + 11 && item.position[1] > 0);
      const whole = run(items).sort((a, b) => a.position[0] - b.position[0]);
      expect(whole.length).toBeGreaterThanOrEqual(3);
      const blocker = whole[1]!.position;
      const blocked = rails(furnish(roads(at), {}, [{ position: blocker, radius: 0.5 }], BARE));
      const kept = run(blocked);
      expect(kept.length).toBe(1);
      expect(kept[0]!.position[0]).toBeLessThan(blocker[0]);
    });

    describe("with a shortcut mouth near a rail end", () => {
      const eastRun = items
        .filter((item) => item.position[0] > at + 11 && item.position[1] > 0)
        .sort((a, b) => a.position[0] - b.position[0]);
      const mouthX = eastRun[1]!.position[0] + 4.5;
      const shortcuts = [
        {
          id: "mouth",
          name: "Mouth",
          path: [
            [mouthX, -60],
            [mouthX, 60],
          ] as Vec2[],
          gates: [],
          maxSeconds: 20,
        },
      ];
      const kept = rails(furnish(roads(at), { shortcuts }, [], BARE));

      it("keeps every rail end 4 m off the path", () => {
        expect(kept.length).toBeGreaterThan(0);
        for (const item of kept) {
          const { from, to } = rail(item.position, item.heading);
          for (const end of [from, to]) {
            expect(
              distanceToSegment(end[0], end[1], [mouthX, -60], [mouthX, 60]),
            ).toBeGreaterThanOrEqual(4);
          }
        }
      });

      it("drops the rail whose centre is clear but whose end is not", () => {
        const clear = eastRun[1]!.position;
        expect(
          kept.some((item) => item.position[0] === clear[0] && item.position[1] === clear[1]),
        ).toBe(false);
      });
    });

    it("stays off a zebra on a bridge", () => {
      const onBridge = layout.crossings.map((crossing) => ({ ...crossing, bridge: true }));
      const placed = scatterStreetLife(
        { ...emptyScatterCity, roads: roads(at) },
        openWorld,
        1,
        [],
        onBridge,
      );
      expect(layout.crossings.length).toBeGreaterThan(0);
      expect(rails(placed)).toEqual([]);
    });

    it("never blocks the walking path across the zebra", () => {
      expect(layout.crossings.length).toBeGreaterThan(0);
      for (const { centre, tangent } of layout.crossings) {
        for (const item of items) {
          const dx = item.position[0] - centre[0];
          const dy = item.position[1] - centre[1];
          const along = dx * tangent[0] + dy * tangent[1];
          const across = Math.abs(-dx * tangent[1] + dy * tangent[0]);
          if (across < 12) expect(Math.abs(along)).toBeGreaterThan(ZEBRA_LENGTH / 2 + 1);
        }
      }
    });

    it("keeps them on the pavement side of the kerb", () => {
      for (const item of items) {
        const [x, y] = item.position;
        if (Math.abs(x - at) < 60)
          expect(Math.min(Math.abs(x - at), Math.abs(y))).toBeGreaterThan(4);
      }
    });

    it("lays each along the kerb of a crossing it flanks", () => {
      for (const item of items) {
        const flanks = layout.crossings.some(({ centre, tangent, kerbs }) => {
          const dx = item.position[0] - centre[0];
          const dy = item.position[1] - centre[1];
          const along = Math.abs(dx * tangent[0] + dy * tangent[1]);
          const across = -dx * tangent[1] + dy * tangent[0];
          const beyondKerb = Math.max(across - kerbs[1], kerbs[0] - across);
          const parallel = Math.abs(Math.sin(item.heading - Math.atan2(tangent[1], tangent[0])));
          return along < 14 && beyondKerb > 0.3 && beyondKerb < 1.5 && parallel < 0.05;
        });
        expect(flanks).toBe(true);
      }
    });

    it("runs 6 to 10 m away from each end of a crossing", () => {
      for (const { centre, tangent } of layout.crossings) {
        const flank = (sign: number) =>
          items
            .map((item) => {
              const dx = item.position[0] - centre[0];
              const dy = item.position[1] - centre[1];
              return {
                along: sign * (dx * tangent[0] + dy * tangent[1]),
                across: Math.abs(-dx * tangent[1] + dy * tangent[0]),
              };
            })
            .filter(({ along, across }) => across < 12 && along > 0 && along < 14)
            .map(({ along }) => along);
        const outer = [flank(1), flank(-1)].sort((a, b) => b.length - a.length)[0]!;
        expect(Math.max(...outer) - ZEBRA_LENGTH / 2).toBeGreaterThanOrEqual(5);
        expect(Math.max(...outer) - ZEBRA_LENGTH / 2).toBeLessThanOrEqual(11);
      }
    });
  });

  describe("on a tree-lined major road", () => {
    const major = (x: number) => [
      road(
        "major",
        [
          [0, 0],
          [x, 0],
          [x + 200, 0],
        ],
        { name: "A" },
      ),
      northSouth("B", "major", x),
    ];
    const crownsOverRails = (x: number) => {
      const items = furnish(major(x));
      const pieces = rails(items);
      return items.filter(
        (item) =>
          item.kind.startsWith("tree") &&
          pieces.some(
            (rail) =>
              Math.hypot(rail.position[0] - item.position[0], rail.position[1] - item.position[1]) <
              2.4,
          ),
      );
    };

    it("stands rails within a tree crown", () => {
      expect(starts.some((x) => crownsOverRails(x).length > 0)).toBe(true);
    });
  });

  describe("beside the poles on the kerb", () => {
    const POLES = ["lamp_post", "street_sign", "traffic_light", "bus_stop", "phone_box"];
    const bodies = (x: number) => {
      const items = furnish(roads(x));
      return {
        pieces: rails(items).map((item) => rail(item.position, item.heading)),
        poles: items
          .filter((item) => POLES.includes(item.kind))
          .map((item) => disc(item.position, RADIUS[item.kind])),
      };
    };

    it("never stands a pole inside a rail", () => {
      let checked = 0;
      for (const x of starts) {
        const { pieces, poles } = bodies(x);
        checked += pieces.length;
        for (const piece of pieces) {
          for (const pole of poles) expect(occupySameGround(piece, pole)).toBe(false);
        }
      }
      expect(checked).toBeGreaterThan(0);
    });
  });

  describe("beside the rails of a neighbouring crossing", () => {
    const pair = (x: number) => [...roads(x), northSouth(undefined, "minor", x + 9)];

    it("never overlaps two rails", () => {
      let checked = 0;
      for (const x of starts) {
        const pieces = rails(furnish(pair(x), {}, [], BARE)).map((item) =>
          rail(item.position, item.heading),
        );
        checked += pieces.length;
        pieces.forEach((piece, i) => {
          for (const other of pieces.slice(i + 1))
            expect(occupySameGround(piece, other)).toBe(false);
        });
      }
      expect(checked).toBeGreaterThan(0);
    });
  });

  describe("at a junction that rolled no zebra", () => {
    it("places none", () => {
      expect(rails(furnish(roads(plainAt)))).toEqual([]);
    });
  });

  describe("with no crossings given", () => {
    it("places none", () => {
      const items = scatterStreetLife({ ...emptyScatterCity, roads: roads(at) }, openWorld);
      expect(rails(items)).toEqual([]);
    });
  });

  describe("with a building close behind the pavement", () => {
    it("leaves two metres to walk", () => {
      const shopfront: Vec2[] = [
        [at - 60, 8.2],
        [at + 60, 8.2],
        [at + 60, 20],
        [at - 60, 20],
      ];
      const items = rails(
        furnish(roads(at), { buildings: [{ height: 9, base: 0, footprint: shopfront }] }, [], BARE),
      );
      expect(
        items.filter((item) => item.position[1] > 0 && Math.abs(item.position[0] - at) < 40),
      ).toEqual([]);
    });
  });
});

describe("kerbside furniture on a long major road", () => {
  const avenue = road(
    "major",
    [
      [0, 0],
      [900, 0],
    ],
    { name: "Strand" },
  );
  const items = scatterStreetLife({ ...emptyScatterCity, roads: [avenue] }, openWorld);

  it("raises banner poles beside the carriageway", () => {
    const poles = items.filter((item) => item.kind === "banner_pole");
    expect(poles.length).toBeGreaterThan(0);
    for (const { position } of poles) {
      expect(distanceToSegment(position[0], position[1], [0, 0], [900, 0])).toBeGreaterThan(6.4);
    }
  });

  it("parks bike racks on the pavement", () => {
    const racks = items.filter((item) => item.kind === "bike_rack");
    expect(racks.length).toBeGreaterThan(0);
    for (const { position } of racks) {
      expect(distanceToSegment(position[0], position[1], [0, 0], [900, 0])).toBeGreaterThan(6.4);
    }
  });

  describe("beside a bus stop", () => {
    it("keeps clear of it", () => {
      const withStop = scatterStreetLife(
        {
          ...emptyScatterCity,
          roads: [avenue],
          busStops: [{ position: [200, 8], heading: 0, shelter: true }],
        },
        openWorld,
      );
      const stops = withStop.filter((item) => item.kind === "bus_stop");
      const furniture = withStop.filter(
        (item) => item.kind === "bike_rack" || item.kind === "banner_pole",
      );
      expect(stops.length).toBeGreaterThan(0);
      for (const piece of furniture) {
        for (const stop of stops) {
          expect(
            Math.hypot(piece.position[0] - stop.position[0], piece.position[1] - stop.position[1]),
          ).toBeGreaterThanOrEqual(7);
        }
      }
    });
  });

  describe("along a long terrace", () => {
    const long = road("major", [
      [0, 0],
      [1800, 0],
    ]);
    const terrace = Array.from({ length: 150 }, (_, i) => ({
      height: 9,
      base: 0,
      footprint: [
        [i * 12, 11.5],
        [i * 12 + 12, 11.5],
        [i * 12 + 12, 21.5],
        [i * 12, 21.5],
      ] as Vec2[],
    }));
    const placed = scatterStreetLife(
      { ...emptyScatterCity, roads: [long], buildings: terrace },
      openWorld,
    ).filter(
      (item) => item.position[1] > 0 && (item.kind === "bike_rack" || item.kind === "banner_pole"),
    );

    it("places racks and poles along it", () => {
      expect(placed.length).toBeGreaterThan(0);
    });
  });

  describe("with a building close behind the pavement", () => {
    it("leaves no bike racks and no banner poles", () => {
      const frontage: Vec2[] = [
        [-10, 7.8],
        [910, 7.8],
        [910, 30],
        [-10, 30],
      ];
      const behind: Vec2[] = [
        [-10, -30],
        [910, -30],
        [910, -7.8],
        [-10, -7.8],
      ];
      const crowded = scatterStreetLife(
        {
          ...emptyScatterCity,
          roads: [avenue],
          buildings: [
            { height: 9, base: 0, footprint: frontage },
            { height: 9, base: 0, footprint: behind },
          ],
        },
        openWorld,
      );
      expect(
        crowded.filter((item) => item.kind === "bike_rack" || item.kind === "banner_pole"),
      ).toEqual([]);
    });
  });
});
