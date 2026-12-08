import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CollisionWorld, PICKUP_RADIUS, type CityData, type Road } from "@taxiworld/shared";
import { kerbGroup, kerbside } from "./kerbside.ts";

function road(overrides: Partial<Road> = {}): Road {
  return {
    kind: "major",
    width: 10,
    bridge: false,
    points: [
      [0, 0],
      [200, 0],
    ],
    ...overrides,
  };
}

const open = () => true;

describe("kerbside", () => {
  describe("with a stop on the centreline", () => {
    it("moves to the pavement past the edge", () => {
      const [x, y] = kerbside([100, 0], [road()], open, 0);
      expect(x).toBeCloseTo(100);
      expect(Math.abs(y)).toBeCloseTo(6.2);
    });

    it("prefers the seeded side", () => {
      const even = kerbside([100, 0], [road()], open, 0)[1];
      const odd = kerbside([100, 0], [road()], open, 1)[1];
      expect(Math.sign(even)).toBe(-Math.sign(odd));
    });

    it("falls back when the first side is blocked", () => {
      const first = kerbside([100, 0], [road()], open, 0)[1];
      const [, y] = kerbside([100, 0], [road()], (_x, cy) => Math.sign(cy) !== Math.sign(first), 0);
      expect(Math.sign(y)).toBe(-Math.sign(first));
    });

    it("stays put when both sides are blocked", () => {
      expect(kerbside([100, 0], [road()], () => false, 0)).toEqual([100, 0]);
    });

    it("steps onto a corner at a junction", () => {
      const cross = road({
        width: 4,
        points: [
          [100, -100],
          [100, 100],
        ],
      });
      const [x, y] = kerbside([100, 0], [road(), cross], open, 0);
      expect(Math.abs(x - 100)).toBeGreaterThan(2);
      expect(Math.abs(y)).toBeGreaterThan(5);
      expect(Math.hypot(x - 100, y)).toBeLessThanOrEqual(6.2 + 1e-9);
    });

    it("keeps to the road edge beside another", () => {
      const cross = [
        road(),
        road({
          points: [
            [0, 6],
            [200, 6],
          ],
        }),
        road({
          points: [
            [0, -6],
            [200, -6],
          ],
        }),
      ];
      const [x, y] = kerbside([100, 0], cross, open, 0);
      expect(x).toBeCloseTo(100);
      expect(Math.abs(y)).toBeCloseTo(4.5);
    });

    it("stays within the pickup radius", () => {
      const [x, y] = kerbside([100, 3], [road({ width: 14 })], open, 1);
      expect(Math.hypot(x - 100, y - 3)).toBeLessThan(PICKUP_RADIUS);
      expect(y).toBeGreaterThan(7);
    });
  });

  describe("with a stop already on the pavement", () => {
    it("stays put", () => {
      expect(kerbside([100, 8], [road()], open, 0)).toEqual([100, 8]);
    });
  });

  describe("with a road wider than 14 m", () => {
    it("moves to the pavement", () => {
      const [x, y] = kerbside([100, 0], [road({ width: 15 })], open, 0);
      expect(Math.abs(y)).toBeGreaterThan(7.5);
      expect(Math.hypot(x - 100, y)).toBeLessThanOrEqual(PICKUP_RADIUS);
    });
  });

  describe("with the pavement out of reach", () => {
    it("keeps within the pickup radius", () => {
      const [x, y] = kerbside([100, 0], [road({ width: 24 })], open, 0);
      expect(x).toBeCloseTo(100);
      expect(Math.abs(y)).toBeCloseTo(8.5);
    });
  });

  describe("without a clear kerb on either side", () => {
    it("finds pavement round the corner", () => {
      const side = road({
        width: 6,
        points: [
          [104, 0],
          [104, 100],
        ],
      });
      const wall = (x: number, y: number) => x >= 108 || x <= 100 || y < 0;
      const [x, y] = kerbside([102, 3], [road(), side], (cx, cy) => !wall(cx, cy), 0);
      expect(x).toBeGreaterThan(100);
      expect(x).toBeLessThan(108);
      expect(y).toBeGreaterThan(5);
    });
  });

  describe("with a footpath", () => {
    it("ignores roads cars cannot drive", () => {
      expect(kerbside([100, 0], [road({ kind: "pedestrian" })], open, 0)).toEqual([100, 0]);
    });
  });

  describe("with the London map", () => {
    const city = JSON.parse(
      readFileSync(new URL("../../../shared/data/london.json", import.meta.url), "utf8"),
    ) as CityData;
    const world = new CollisionWorld(city);
    const isClear = (x: number, y: number) => !world.isBlocked(x, y, 0.4) && !world.isInWater(x, y);
    const drivable = city.roads.filter((r) => ["major", "minor", "service"].includes(r.kind));
    const stops = city.spawnPoints;
    const moved = stops.map((stop, i) => kerbside(stop, city.roads, isClear, i));

    it("moves nearly every stop off the road", () => {
      const clear = moved.filter(
        ([x, y]) =>
          !drivable.some((r) =>
            r.points.some((p, i) => {
              const a = r.points[i - 1];
              if (!a) return false;
              const dx = p[0] - a[0];
              const dy = p[1] - a[1];
              const t = Math.max(
                0,
                Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)),
              );
              return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t) <= r.width / 2;
            }),
          ),
      );
      expect(clear.length / moved.length).toBeGreaterThanOrEqual(0.9);
    });

    it("never moves a stop beyond the pickup radius", () => {
      for (let i = 0; i < stops.length; i++) {
        expect(
          Math.hypot(moved[i]![0] - stops[i]![0], moved[i]![1] - stops[i]![1]),
        ).toBeLessThanOrEqual(PICKUP_RADIUS);
      }
    });
  });
});

describe("kerbGroup", () => {
  const GAP = 0.8;
  const kerb = kerbside([100, 0], [road()], open, 0);

  it("is the kerb alone for one rider", () => {
    expect(kerbGroup(kerb, 1, [road()], open, 0, GAP)).toEqual([kerb]);
  });

  it("lines a group up along the kerb", () => {
    const spots = kerbGroup(kerb, 3, [road()], open, 0, GAP);
    expect(spots).toHaveLength(3);
    for (const [, y] of spots) expect(y).toBeCloseTo(kerb[1]);
  });

  it("spaces the members apart", () => {
    const spots = kerbGroup(kerb, 3, [road()], open, 0, GAP);
    for (const [i, a] of spots.entries()) {
      for (const b of spots.slice(i + 1)) {
        expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeGreaterThanOrEqual(GAP * 0.9);
      }
    }
  });

  describe("with a wall along the kerb", () => {
    it("steps around it off the road", () => {
      const wall = (x: number) => Math.abs(x - kerb[0]) < GAP / 2 || x > kerb[0];
      const spots = kerbGroup(kerb, 3, [road()], (x) => !wall(x) || x === kerb[0], 0, GAP);
      expect(spots).toHaveLength(3);
      for (const [x, y] of spots.slice(1)) {
        expect(x).toBeLessThan(kerb[0]);
        expect(Math.abs(y)).toBeGreaterThan(5);
      }
    });
  });

  describe("with nowhere to stand", () => {
    it("stacks the group on the kerb", () => {
      const spots = kerbGroup(kerb, 3, [road()], () => false, 0, GAP);
      expect(spots).toEqual([kerb, kerb, kerb]);
    });
  });
});
