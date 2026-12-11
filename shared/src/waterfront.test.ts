import { describe, expect, it } from "vitest";
import london from "../data/london.json" with { type: "json" };
import type { Area, CityData, Road, Terrain, Vec2 } from "./city.ts";
import {
  bridgeSpans,
  CollisionWorld,
  createCarState,
  DECK_STEP,
  IDLE_INPUT,
  pointInPolygon,
  stepCar,
} from "./physics.ts";
import { CARS } from "./roster.ts";
import { distanceToSegment } from "./perimeter.ts";
import { encodeHeights } from "./terrain.ts";
import { openShore, PARAPET_CLEARANCE, SHORE_PARAPET, Waterfront } from "./waterfront.ts";

const bounds = { minX: -60, minY: -60, maxX: 100, maxY: 60 };
const river: Area = {
  kind: "water",
  polygon: [
    [0, -60],
    [40, -60],
    [40, 60],
    [0, 60],
  ],
};

function shoreOf(roads: Road[], heightAt = (x: number): number => (x < 0 || x > 40 ? 2 : 0)) {
  const waterfront = new Waterfront(river, bounds, roads, heightAt);
  const sample = { height: 0, gx: 0, gy: 0 };
  const shore = openShore(
    waterfront.edges,
    bridgeSpans(
      roads.filter((road) => road.bridge),
      heightAt,
    ),
    (x, y) => (waterfront.sample(x, y, sample) ? sample.height : heightAt(x)),
  );
  return { edges: waterfront.edges, shore };
}

function flatBanks(): Terrain {
  const cellSize = 1;
  const cols = 161;
  const rows = 121;
  const heights = Array.from({ length: cols * rows }, (_, i) => {
    const x = -60 + (i % cols) * cellSize;
    return x < 0 || x > 40 ? 2 : 0;
  });
  return {
    cellSize,
    cols,
    rows,
    minX: -60,
    minY: -60,
    waterLevel: 0,
    heights: encodeHeights(heights),
  };
}

const bridge = (points: Vec2[]): Road => ({ kind: "major", bridge: true, width: 8, points });
const lengthOf = ({ a, b }: { a: Vec2; b: Vec2 }) => Math.hypot(b[0] - a[0], b[1] - a[1]);

describe("openShore", () => {
  describe("with a bridge over the shore", () => {
    const { edges, shore } = shoreOf([
      bridge([
        [-8, 0],
        [48, 0],
      ]),
    ]);
    const open = shore.filter((edge) => edge.open);

    it("opens the deck plus a margin", () => {
      for (const bank of [0, 40]) {
        const ys = open.filter(({ a }) => a[0] === bank).flatMap(({ a, b }) => [a[1], b[1]]);
        expect(Math.min(...ys)).toBeLessThan(-4.5);
        expect(Math.max(...ys)).toBeGreaterThan(4.5);
        expect(Math.min(...ys)).toBeGreaterThan(-12);
        expect(Math.max(...ys)).toBeLessThan(12);
      }
    });

    it("adds half a metre past the deck", () => {
      const road = bridge([
        [-8, 0],
        [48, 0],
      ]);
      const world = new CollisionWorld({
        bounds,
        buildings: [],
        roads: [road],
        areas: [river],
        terrain: flatBanks(),
      });
      const floorAt = (x: number, y: number) => world.groundAt(x, y, -Infinity).height;
      const crossable = (y: number) =>
        world.groundAt(0, y, floorAt(0, y) + SHORE_PARAPET + PARAPET_CLEARANCE - DECK_STEP - 1e-6)
          .onDeck;
      const west = openShore(
        world.waterfront!.edges,
        bridgeSpans([road], (x, y) => world.terrainHeight(x, y)),
        floorAt,
      ).filter(({ open, a }) => open && a[0] === 0);
      const ys = west.flatMap(({ a, b }) => [a[1], b[1]]);
      const [from, to] = [Math.min(...ys), Math.max(...ys)];
      expect(crossable(from + 0.45)).toBe(false);
      expect(crossable(from + 0.7)).toBe(true);
      expect(crossable(to - 0.45)).toBe(false);
      expect(crossable(to - 0.7)).toBe(true);
    });

    it("keeps the shore length", () => {
      const total = (list: readonly { a: Vec2; b: Vec2 }[]) =>
        list.reduce((sum, edge) => sum + lengthOf(edge), 0);
      expect(total(shore)).toBeCloseTo(total(edges), 6);
    });
  });

  describe("without roads", () => {
    it("walls every edge", () => {
      const { edges, shore } = shoreOf([]);
      expect(shore).toEqual(edges.map((edge) => ({ ...edge, open: false })));
    });
  });

  describe("with a road parallel to the shore", () => {
    it("opens nothing", () => {
      const { shore } = shoreOf([
        bridge([
          [-20, -40],
          [-20, 40],
        ]),
      ]);
      expect(shore.some((edge) => edge.open)).toBe(false);
    });
  });

  describe("with a deck high over the shore", () => {
    it("keeps the wall under it", () => {
      const quay = (x: number) => (x < -20 || x > 60 ? 14 : x < 0 || x > 40 ? 2 : 0);
      const { shore } = shoreOf(
        [
          bridge([
            [-40, 0],
            [80, 0],
          ]),
        ],
        quay,
      );
      expect(shore.some((edge) => edge.open)).toBe(false);
    });
  });
});

describe("Waterfront", () => {
  const inlet: Vec2[] = [
    [0, 2],
    [-12, 2],
    [-12, -2],
    [0, -2],
  ];
  const spit: Vec2[] = [
    [0, 2],
    [12, 2],
    [12, -2],
    [0, -2],
  ];
  const bank = (cut: Vec2[] = []): Area => ({
    kind: "water",
    polygon: [[0, -60], [40, -60], [40, 60], [0, 60], ...cut],
  });
  const carved =
    ({ polygon }: Area, slope = 0) =>
    (x: number, y: number): number => {
      if (pointInPolygon(x, y, polygon)) return 0;
      const shore = Math.min(
        ...polygon.map((a, i) => distanceToSegment(x, y, a, polygon[(i + 1) % polygon.length]!)),
      );
      return slope * y + Math.min(20, shore * 5);
    };
  const heightOf = (water: Area, heightAt = carved(water)) => {
    const waterfront = new Waterfront(water, bounds, [], heightAt);
    const out = { height: 0, gx: 0, gy: 0 };
    return (x: number, y: number): number => {
      expect(waterfront.sample(x, y, out)).toBe(true);
      return out.height;
    };
  };

  describe("with an inlet in the bank", () => {
    it("lifts its corners to the bank", () => {
      const height = heightOf(bank(inlet));
      for (const [x, y] of inlet) {
        expect(height(x, y)).toBeGreaterThan(height(-14, y) - 0.5);
      }
    });
  });

  describe("with a spit into the river", () => {
    it("lifts its tip to the bank", () => {
      const height = heightOf(bank(spit));
      expect(height(12, 0)).toBeGreaterThan(height(-2, 0) - 0.5);
    });
  });

  describe("with high ground under the water", () => {
    it("never lowers the bank", () => {
      const water = bank(spit);
      const height = heightOf(water, (x, y) =>
        !pointInPolygon(x, y, water.polygon) ? 20 : x < 24 && Math.abs(y) < 16 ? 25 : 0,
      );
      for (const [x, y] of spit) expect(height(x, y)).toBeCloseTo(25, 6);
      expect(height(6, -2)).toBeCloseTo(25, 6);
    });
  });

  describe("with a straight bank", () => {
    it("keeps its heights", () => {
      const straight = bank();
      const height = heightOf(straight, carved(straight, 0.1));
      expect([
        height(0, 10),
        height(3, -15),
        height(-10, 30),
        height(-13, 0),
        height(-1, 40),
      ]).toEqual([21, 18.283396, 23, 20, 24].map((value) => expect.closeTo(value, 5)));
    });
  });

  describe("with low land", () => {
    it("keeps the bank low", () => {
      for (const cut of [inlet, spit]) {
        const water = bank(cut);
        const height = heightOf(water, (x, y) => (pointInPolygon(x, y, water.polygon) ? 0 : 1));
        for (const [x, y] of cut) expect(height(x, y)).toBeLessThanOrEqual(1);
      }
    });
  });
});

describe("the london promenade", () => {
  // Probe the promenade ground mesh without boundary closure walls blocking historical spots.
  const world = new CollisionWorld({
    ...(london as CityData),
    props: [],
    closureRibbons: [],
  });
  const drive = (route: Vec2[]): number => {
    const [[ax, ay], [bx, by]] = route as [Vec2, Vec2];
    const car = createCarState([ax, ay], Math.atan2(by - ay, bx - ax), world);
    let worst = 0;
    let next = 1;
    for (let step = 0; step < 30 * 30 && next < route.length; step++) {
      const [tx, ty] = route[next]!;
      const turn = Math.atan2(ty - car.y, tx - car.x) - car.heading;
      const steer = Math.max(-1, Math.min(1, 2 * Math.atan2(Math.sin(turn), Math.cos(turn))));
      stepCar(car, { ...IDLE_INPUT, throttle: 0.5, steer }, CARS.cabbie, world, 1 / 30);
      const ahead = (reach: number) =>
        world.groundHeight(
          car.x + Math.cos(car.heading) * reach,
          car.y + Math.sin(car.heading) * reach,
        );
      worst = Math.max(worst, Math.abs(car.z - (ahead(-4) + ahead(4)) / 2));
      const [px, py] = route[next - 1]!;
      if ((tx - car.x) * (tx - px) + (ty - car.y) * (ty - py) <= 0) next++;
    }
    expect(next).toBe(route.length);
    return worst;
  };

  it.each([
    [
      "dip 2",
      [
        [255.5, 25],
        [254, 11.5],
        [238, 9.5],
      ],
    ],
    [
      "dip 3",
      [
        [1000, 542.7],
        [955, 542.7],
      ],
    ],
    [
      "the palace notch",
      [
        [403.5, -729],
        [403.8, -680],
      ],
    ],
  ] as [string, Vec2[]][])("drives level past %s", (_, route) => {
    expect(drive(route)).toBeLessThan(0.3);
  });
});
