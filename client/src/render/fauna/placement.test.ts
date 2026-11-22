import { describe, expect, it } from "vitest";
import type { Area, Landmark, Road, Vec2 } from "@taxiworld/shared";
import {
  RoadIndex,
  ballGames,
  cavalryPatrols,
  chainNamed,
  doorstepCats,
  foxRoutes,
  parkSquirrels,
  pigeonFlocks,
  sentries,
  waterBirds,
  type FaunaCity,
  type FaunaSite,
} from "./placement.ts";

function road(points: Vec2[], overrides: Partial<Road> = {}): Road {
  return { kind: "major", width: 10, bridge: false, points, ...overrides };
}

function rect(kind: Area["kind"], x0: number, y0: number, x1: number, y1: number): Area {
  return {
    kind,
    polygon: [
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
    ],
  };
}

function inside(area: Area, [x, y]: Vec2): boolean {
  const xs = area.polygon.map((p) => p[0]);
  const ys = area.polygon.map((p) => p[1]);
  return (
    x >= Math.min(...xs) && x <= Math.max(...xs) && y >= Math.min(...ys) && y <= Math.max(...ys)
  );
}

function city(overrides: Partial<FaunaCity> = {}): FaunaCity {
  return { roads: [], areas: [], landmarks: [], ...overrides };
}

const open: FaunaSite = { isFree: () => true, isWater: () => false };

describe("RoadIndex", () => {
  const roads = new RoadIndex([
    road([
      [0, 0],
      [100, 0],
    ]),
  ]);

  it("finds points on the carriageway", () => {
    expect(roads.onRoad(50, 4)).toBe(true);
  });

  it("leaves the pavement free", () => {
    expect(roads.onRoad(50, 7)).toBe(false);
  });
});

describe("pigeonFlocks", () => {
  describe("with a big plaza", () => {
    const plaza = rect("plaza", 0, 0, 60, 60);
    const flocks = pigeonFlocks(city({ areas: [plaza] }), open, new RoadIndex([]), 1);

    it("keeps every bird inside the plaza", () => {
      for (const flock of flocks)
        for (const spot of flock.spots) expect(inside(plaza, spot)).toBe(true);
    });

    it("keeps birds close to home", () => {
      for (const flock of flocks) {
        for (const spot of flock.spots) {
          expect(Math.hypot(spot[0] - flock.home[0], spot[1] - flock.home[1])).toBeLessThan(4.1);
        }
      }
    });
  });

  describe("with Trafalgar Square", () => {
    const square = rect("plaza", 0, 0, 40, 40);
    const landmarks: Landmark[] = [
      { id: "trafalgar-square", name: "Trafalgar Square", position: [20, 20] },
    ];
    const flocks = pigeonFlocks(city({ areas: [square], landmarks }), open, new RoadIndex([]), 0);

    it("always fills the square", () => {
      expect(flocks).toHaveLength(3);
      expect(flocks.every((flock) => flock.spots.length === 12)).toBe(true);
    });
  });

  describe("with blocked ground", () => {
    const plaza = rect("plaza", 0, 0, 60, 60);
    const walls: FaunaSite = { isFree: (x) => x < 30, isWater: () => false };

    it("never puts birds on it", () => {
      const flocks = pigeonFlocks(city({ areas: [plaza] }), walls, new RoadIndex([]), 1);
      for (const flock of flocks) for (const [x] of flock.spots) expect(x).toBeLessThan(30);
    });
  });

  describe("with a long street", () => {
    const street = road([
      [0, 0],
      [3000, 0],
    ]);
    const flocks = pigeonFlocks(city({ roads: [street] }), open, new RoadIndex([street]), 1);

    it("puts small flocks on the pavement", () => {
      expect(flocks.length).toBeGreaterThan(0);
      for (const flock of flocks) {
        for (const [, y] of flock.spots) expect(Math.abs(y)).toBeGreaterThan(5.6);
      }
    });
  });
});

describe("doorstepCats", () => {
  const street = road(
    [
      [0, 0],
      [5000, 0],
    ],
    { kind: "minor" },
  );
  const terrace: FaunaSite = { isFree: (_, y) => Math.abs(y) < 9, isWater: () => false };

  describe("with houses along the street", () => {
    const cats = doorstepCats(city({ roads: [street] }), terrace, new RoadIndex([street]), 1);

    it("sits cats against the house fronts", () => {
      expect(cats.length).toBeGreaterThan(0);
      for (const cat of cats) expect(Math.abs(cat.position[1])).toBeGreaterThan(8);
    });

    it("faces cats towards the street", () => {
      for (const cat of cats)
        expect(Math.sign(Math.sin(cat.heading))).toBe(-Math.sign(cat.position[1]));
    });
  });

  describe("without any walls", () => {
    it("places no cats", () => {
      expect(doorstepCats(city({ roads: [street] }), open, new RoadIndex([street]), 1)).toEqual([]);
    });
  });
});

describe("foxRoutes", () => {
  const lanes = Array.from({ length: 200 }, (_, i) =>
    road(
      [
        [0, i * 50],
        [120, i * 50],
      ],
      { kind: "minor", width: 8 },
    ),
  );

  it("walks quiet streets on the pavement", () => {
    const foxes = foxRoutes(city({ roads: lanes }), open, 1);
    expect(foxes.length).toBeGreaterThan(0);
    for (const fox of foxes) {
      const lane = Math.round(fox.route.points[0]![1] / 50) * 50;
      expect(Math.abs(fox.route.points[1]![1] - lane)).toBeCloseTo(4.7);
    }
  });

  it("avoids busy roads", () => {
    const majors = lanes.map((lane) => ({ ...lane, kind: "major" as const }));
    expect(foxRoutes(city({ roads: majors }), open, 1)).toEqual([]);
  });
});

describe("chainNamed", () => {
  const pieces = [
    road(
      [
        [100, 0],
        [200, 0],
      ],
      { name: "The Mall" },
    ),
    road(
      [
        [0, 0],
        [100, 0],
      ],
      { name: "The Mall" },
    ),
    road(
      [
        [300, 0],
        [200, 0],
      ],
      { name: "The Mall" },
    ),
    road(
      [
        [0, 50],
        [40, 50],
      ],
      { name: "The Mall" },
    ),
    road(
      [
        [0, 0],
        [0, 100],
      ],
      { name: "Elsewhere" },
    ),
  ];

  it("joins touching pieces into one line", () => {
    const chain = chainNamed(pieces, "The Mall")!;
    expect(chain.line.map(([x]) => x).sort((a, b) => a - b)).toEqual([0, 100, 200, 300]);
  });

  it("returns nothing for unknown roads", () => {
    expect(chainNamed(pieces, "Whitehall")).toBeUndefined();
  });
});

describe("cavalryPatrols", () => {
  it("rides the left lane of The Mall", () => {
    const mall = road(
      [
        [0, 0],
        [400, 0],
      ],
      { name: "The Mall", width: 12 },
    );
    const [patrol] = cavalryPatrols(city({ roads: [mall] }), 4);
    expect(patrol!.riders).toBe(4);
    expect(patrol!.route.points[0]).toEqual([0, 4.4]);
  });

  it("skips a short stub", () => {
    const stub = road(
      [
        [0, 0],
        [40, 0],
      ],
      { name: "Whitehall" },
    );
    expect(cavalryPatrols(city({ roads: [stub] }), 4)).toEqual([]);
  });
});

describe("sentries", () => {
  const whitehall = road(
    [
      [0, -100],
      [0, 100],
    ],
    { name: "Whitehall", width: 12 },
  );
  const landmarks: Landmark[] = [{ id: "horse-guards", name: "Horse Guards", position: [-30, 0] }];

  it("posts two guards outside the building", () => {
    const posts = sentries(city({ roads: [whitehall], landmarks }), open);
    expect(posts).toHaveLength(2);
    for (const post of posts) {
      expect(post.position[0]).toBeCloseTo(-10);
      expect(Math.cos(post.heading)).toBeCloseTo(1);
    }
  });

  it("stays home without the landmark", () => {
    expect(sentries(city({ roads: [whitehall] }), open)).toEqual([]);
  });
});

describe("waterBirds", () => {
  const lake = rect("water", 0, 0, 200, 100);
  const wet: FaunaSite = { isFree: () => true, isWater: (x, y) => inside(lake, [x, y]) };
  const birds = waterBirds([lake], wet, 1);

  it("paddles inside the water", () => {
    expect(birds.length).toBeGreaterThan(0);
    for (const bird of birds) expect(inside(lake, bird.centre)).toBe(true);
  });

  it("keeps near the bank", () => {
    for (const bird of birds) {
      const [x, y] = bird.centre;
      expect(Math.min(x, y, 200 - x, 100 - y)).toBeLessThan(7);
    }
  });

  it("skips fountain pools", () => {
    const pool = rect("water", 0, 0, 20, 20);
    const pools = [rect("water", 0, 0, 300, 300), pool];
    const all = waterBirds(pools, { isFree: () => true, isWater: () => true }, 1);
    expect(all.some((bird) => bird.water === 1)).toBe(false);
  });
});

describe("parkSquirrels", () => {
  const park = rect("park", 0, 0, 100, 100);
  const trees: Vec2[] = Array.from({ length: 100 }, (_, i) => [
    (i % 10) * 10 + 5,
    Math.floor(i / 10) * 10 + 5,
  ]);

  it("lives only in park trees", () => {
    const street: Vec2[] = trees.map(([x, y]) => [x + 500, y]);
    expect(parkSquirrels(street, [park], 1)).toEqual([]);
    expect(parkSquirrels(trees, [park], 1).length).toBeGreaterThan(0);
  });
});

describe("ballGames", () => {
  const park = rect("park", 0, 0, 80, 80);

  it("throws inside the park", () => {
    const games = ballGames([park], open, 1);
    for (const game of games) {
      expect(inside(park, game.from)).toBe(true);
      expect(inside(park, game.to)).toBe(true);
    }
  });

  it("skips small gardens", () => {
    expect(ballGames([rect("park", 0, 0, 20, 20)], open, 1)).toEqual([]);
  });
});
