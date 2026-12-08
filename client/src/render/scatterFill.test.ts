import type { Building, Road } from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import type { ZebraCrossing } from "./streetMarkings.ts";
import { distanceToSegment } from "./cityMath.ts";
import { scatterStreetLife, type ScatterCity, type ScatterItem } from "./scatter.ts";
import { emptyScatterCity, openWorld } from "./scatterWorlds.ts";

const block = (fromY: number, toY: number): Building => ({
  height: 10,
  base: 0,
  footprint: [
    [0, fromY],
    [600, fromY],
    [600, toY],
    [0, toY],
  ],
});

const street = (kind: Road["kind"], width: number): Road => ({
  kind,
  width,
  bridge: false,
  points: [
    [0, 0],
    [600, 0],
  ],
});

const ofKinds = (items: readonly ScatterItem[], kinds: readonly string[]) =>
  items.filter(({ kind }) => kinds.includes(kind));

const KERB_FURNITURE = ["planter", "flower_planter", "bike_rack"];
const TREES = ["tree_round", "tree_tall", "tree_small", "tree_autumn"];

describe("service lane fill", () => {
  const lane = street("service", 5);
  const city = (roads: Road[], extra: Partial<ScatterCity> = {}): ScatterCity => ({
    ...emptyScatterCity,
    roads,
    ...extra,
  });

  describe("with a narrow lane", () => {
    const items = scatterStreetLife(city([lane]), openWorld);

    it("lights it", () => {
      expect(ofKinds(items, ["lamp_post"]).length).toBeGreaterThan(15);
    });

    it("sets kerb furniture beside it", () => {
      expect(ofKinds(items, KERB_FURNITURE).length).toBeGreaterThan(3);
    });

    it("keeps everything off the lane", () => {
      for (const { position } of items) {
        expect(distanceToSegment(position[0], position[1], [0, 0], [600, 0])).toBeGreaterThan(3);
      }
    });
  });

  describe("with a wide training track", () => {
    it("leaves it bare without dressing", () => {
      const items = scatterStreetLife(
        city([street("service", 24)]),
        openWorld,
        1,
        [],
        [],
        [],
        false,
      );
      expect(items).toEqual([]);
    });
  });

  describe("with plazas on both sides", () => {
    it("leaves the plaza sides to the plaza", () => {
      const plazas = [
        { kind: "plaza" as const, polygon: block(2.5, 40).footprint },
        { kind: "plaza" as const, polygon: block(-40, -2.5).footprint },
      ];
      const items = scatterStreetLife(
        city([lane], { areas: plazas }),
        openWorld,
        1,
        [],
        [],
        [],
        false,
      );
      const plain = scatterStreetLife(city([], { areas: plazas }), openWorld, 1, [], [], [], false);
      expect(ofKinds(items, ["lamp_post"])).toEqual(ofKinds(plain, ["lamp_post"]));
    });
  });
});

describe("kerb planters", () => {
  const avenue: Road = {
    ...street("major", 12),
    points: [
      [6, 0],
      [600, 0],
    ],
  };

  describe("with a deep pavement", () => {
    it("sets planters at the kerb", () => {
      const items = scatterStreetLife(
        { ...emptyScatterCity, roads: [avenue], buildings: [block(12, 30)] },
        openWorld,
      );
      const kerbside = ofKinds(items, ["planter", "flower_planter"]).filter(
        ({ position }) => position[1] > 0 && position[1] < 8,
      );
      expect(kerbside.length).toBeGreaterThan(2);
    });
  });

  describe("with a shallow pavement", () => {
    it("sets none", () => {
      const items = scatterStreetLife(
        { ...emptyScatterCity, roads: [avenue], buildings: [block(9, 30)] },
        openWorld,
      );
      expect(
        ofKinds(items, ["planter", "flower_planter"]).filter(
          ({ position }) => position[1] > 0 && position[1] < 7,
        ),
      ).toEqual([]);
    });
  });
});

describe("open ground beside a street", () => {
  const avenue = street("minor", 8);
  const islands = (items: readonly ScatterItem[]) =>
    items.filter(({ position }) => Math.abs(position[1]) > 13);

  describe("without buildings", () => {
    const items = scatterStreetLife({ ...emptyScatterCity, roads: [avenue] }, openWorld);

    it("plants a near row of trees", () => {
      const near = items.filter(({ position }) => Math.abs(Math.abs(position[1]) - 12) < 0.1);
      expect(ofKinds(near, TREES).length).toBeGreaterThan(10);
    });

    it("backs benches onto a tree", () => {
      const trees = ofKinds(islands(items), TREES);
      const benches = ofKinds(islands(items), ["bench"]);
      const backed = benches.filter(({ position, heading }) =>
        trees.some(
          (tree) =>
            Math.abs(tree.position[0] - position[0]) < 0.01 &&
            Math.abs(Math.abs(tree.position[1] - position[1]) - 2.4) < 0.01 &&
            Math.sign(Math.sin(heading)) === -Math.sign(tree.position[1] - position[1]),
        ),
      );
      expect(backed.length).toBeGreaterThan(10);
      expect(backed).toEqual(benches);
    });

    it("faces every island bench to the street", () => {
      for (const { position, heading } of ofKinds(islands(items), ["bench"])) {
        expect(Math.sign(Math.sin(heading))).toBe(-Math.sign(position[1]));
      }
    });

    it("lights the islands", () => {
      expect(ofKinds(islands(items), ["lamp_post"]).length).toBeGreaterThan(10);
    });

    it("leaves 6 m lanes between islands", () => {
      const row = islands(items)
        .filter(({ position }) => position[1] > 0 && position[1] < 26)
        .map(({ position }) => position[0])
        .sort((a, b) => a - b);
      const gaps = row.slice(1).map((x, k) => x - row[k]!);
      expect(gaps.filter((gap) => gap > 6).length).toBeGreaterThan(10);
      expect(gaps.every((gap) => gap < 4.5 || gap > 6)).toBe(true);
    });
  });

  describe("with dressing off", () => {
    it("sets out no islands", () => {
      const items = scatterStreetLife(
        { ...emptyScatterCity, roads: [avenue] },
        openWorld,
        1,
        [],
        [],
        [],
        false,
      );
      expect(islands(items)).toEqual([]);
    });
  });

  describe("with a spawn point and a landmark", () => {
    const spawn: [number, number] = [151, 20];
    const landmark = { id: "l", name: "L", position: [301, 50] as [number, number] };
    const items = scatterStreetLife(
      {
        ...emptyScatterCity,
        roads: [avenue],
        spawnPoints: [spawn],
        landmarks: [landmark],
      } as ScatterCity,
      openWorld,
    );

    it("keeps a 6 m lane to the spawn", () => {
      for (const { position } of islands(items)) {
        expect(Math.hypot(position[0] - spawn[0], position[1] - spawn[1])).toBeGreaterThan(3);
      }
    });

    it("keeps a 6 m lane to the landmark", () => {
      for (const { position } of islands(items)) {
        if (position[1] > 4 && position[1] < 50)
          expect(Math.abs(position[0] - 301)).toBeGreaterThan(3);
      }
    });
  });

  describe("with crossings at the islands", () => {
    it("keeps every landing clear", () => {
      const crossings: ZebraCrossing[] = Array.from({ length: 43 }, (_, k) => ({
        centre: [7 + k * 14, 20],
        tangent: [1, 0],
        kerbs: [1.5, -1.5],
        bridge: false,
      }));
      const items = scatterStreetLife(
        { ...emptyScatterCity, roads: [avenue] },
        openWorld,
        1,
        [],
        crossings,
      );
      const blocking = ofKinds(islands(items), ["bench", "lamp_post", "planter", ...TREES]).filter(
        ({ position }) =>
          crossings.some(
            ({ centre }) => Math.hypot(centre[0] - position[0], centre[1] - position[1]) < 2.4,
          ),
      );
      expect(blocking).toEqual([]);
    });
  });

  describe("with a building beside the islands", () => {
    it("keeps 3.5 m off its walls", () => {
      const shed: Building = {
        height: 6,
        base: 0,
        footprint: [
          [0, 17],
          [600, 17],
          [600, 30],
          [0, 30],
        ],
      };
      const items = scatterStreetLife(
        { ...emptyScatterCity, roads: [avenue], buildings: [shed] },
        openWorld,
      );
      const near = islands(items).filter(({ position }) => position[1] > 10 && position[1] < 17);
      expect(ofKinds(near, ["lamp_post", ...TREES])).toEqual([]);
    });
  });

  describe("with buildings close by", () => {
    it("sets out no islands", () => {
      const items = scatterStreetLife(
        { ...emptyScatterCity, roads: [avenue], buildings: [block(10, 30), block(-30, -10)] },
        openWorld,
      );
      expect(islands(items)).toEqual([]);
    });
  });

  describe("with a plaza there", () => {
    it("sets tree islands in the plaza", () => {
      const plaza = { kind: "plaza" as const, polygon: block(6, 60).footprint };
      const items = scatterStreetLife(
        { ...emptyScatterCity, roads: [avenue], areas: [plaza] },
        openWorld,
      );
      const lit = ofKinds(islands(items), ["lamp_post"]).filter(({ position }) => position[1] > 0);
      expect(lit.length).toBeGreaterThan(10);
    });
  });

  describe("with a park there", () => {
    it("leaves the park to its own rules", () => {
      const park = { kind: "park" as const, polygon: block(14, 60).footprint };
      const plain = scatterStreetLife({ ...emptyScatterCity, areas: [park] }, openWorld);
      const withStreet = scatterStreetLife(
        { ...emptyScatterCity, roads: [avenue], areas: [park] },
        openWorld,
      );
      const inPark = (items: readonly ScatterItem[]) =>
        ofKinds(items, ["bench", "lamp_post", "bike_rack", "barrel"]).filter(
          ({ position }) => position[1] > 16,
        );
      expect(inPark(withStreet).length).toBeLessThanOrEqual(inPark(plain).length);
    });
  });
});

describe("yards behind a service lane", () => {
  const barrelsOf = (items: readonly ScatterItem[]) =>
    ofKinds(items, ["barrel"]).filter(({ position }) => Math.abs(position[1]) > 9);

  describe("without a back wall", () => {
    it("sets no barrels", () => {
      const items = scatterStreetLife(
        { ...emptyScatterCity, roads: [street("service", 5)] },
        openWorld,
      );
      expect(barrelsOf(items)).toEqual([]);
    });
  });

  it("stacks crates and barrels", () => {
    const items = scatterStreetLife(
      {
        ...emptyScatterCity,
        roads: [street("service", 5)],
        buildings: [block(24, 40), block(-40, -24)],
      },
      openWorld,
    );
    const barrels = ofKinds(items, ["barrel"]).filter(({ position }) => Math.abs(position[1]) > 9);
    const paired = barrels.filter(({ position }) =>
      barrels.some(
        (other) =>
          other.position !== position &&
          Math.hypot(other.position[0] - position[0], other.position[1] - position[1]) < 1,
      ),
    );
    expect(paired.length).toBeGreaterThan(10);
  });
});

describe("forecourts by shops", () => {
  it("sets out cafe tables", () => {
    const shops = Array.from({ length: 40 }, (_, k) => ({
      position: [7 + k * 14, 28] as [number, number],
      normal: [0, -1] as [number, number],
      width: 6,
      variant: 0,
    }));
    const items = scatterStreetLife(
      { ...emptyScatterCity, roads: [street("minor", 8)] },
      openWorld,
      1,
      [],
      [],
      shops,
    );
    const cafes = ofKinds(items, ["cafe_set"]).filter(
      ({ position }) => Math.abs(position[1] - 14) < 0.1,
    );
    expect(cafes.length).toBeGreaterThan(4);
  });
});

describe("forecourt kit by context", () => {
  const items = scatterStreetLife({ ...emptyScatterCity, roads: [street("minor", 8)] }, openWorld);

  it("sets no crates or barrels by a street", () => {
    expect(ofKinds(items, ["crate_stack", "barrel"])).toEqual([]);
  });

  it("sets no flower cart away from shops", () => {
    expect(ofKinds(items, ["flower_cart"])).toEqual([]);
  });
});

describe("plaza islands", () => {
  const angle = Math.PI / 6;
  const axis: [number, number] = [Math.cos(angle), Math.sin(angle)];
  const corner = (along: number, out: number): [number, number] => [
    500 + axis[0] * along - axis[1] * out,
    500 + axis[1] * along + axis[0] * out,
  ];
  const plaza = {
    kind: "plaza" as const,
    polygon: [corner(0, 0), corner(140, 0), corner(140, 60), corner(0, 60)],
  };
  const items = scatterStreetLife({ ...emptyScatterCity, areas: [plaza] }, openWorld);
  const lamps = ofKinds(items, ["lamp_post"]);

  it("sets lamps in the plaza", () => {
    expect(lamps.length).toBeGreaterThan(5);
  });

  it("aligns them with the long axis", () => {
    const phases = lamps.map(({ position }) => {
      const along = (position[0] - 500) * axis[0] + (position[1] - 500) * axis[1];
      return (((along % 14) + 14) % 14).toFixed(1);
    });
    const common = Math.max(
      ...[...new Set(phases)].map((p) => phases.filter((q) => q === p).length),
    );
    expect(common / phases.length).toBeGreaterThan(0.6);
  });

  it("sets no crates or barrels", () => {
    expect(ofKinds(items, ["crate_stack", "barrel"])).toEqual([]);
  });
});

describe("nooks in a narrow lane", () => {
  const lane = (wall: number) =>
    scatterStreetLife(
      {
        ...emptyScatterCity,
        roads: [street("service", 4)],
        buildings: [block(wall, 30), block(-30, -wall)],
      },
      openWorld,
    );
  const nooksOf = (items: readonly ScatterItem[], wall: number) =>
    ofKinds(items, ["planter", "bench"])
      .filter(({ position }) => wall - Math.abs(position[1]) < 1.2)
      .sort((a, b) => a.position[0] - b.position[0]);
  const nooks = nooksOf(lane(6), 6);

  it("sets pieces against the wall", () => {
    expect(nooks.length).toBeGreaterThan(5);
  });

  it("sets at most one every 20 m", () => {
    const gaps = nooks.slice(1).map(({ position }, k) => position[0] - nooks[k]!.position[0]);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(19.9);
  });

  describe("without room to walk past", () => {
    it("sets none", () => {
      expect(nooksOf(lane(4.5), 4.5)).toEqual([]);
    });
  });
});
