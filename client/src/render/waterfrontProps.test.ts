import { describe, expect, it } from "vitest";
import type { Vec2 } from "@taxiworld/shared";
import type { ScatterItem } from "./scatter.ts";
import type { ParapetRun } from "./waterfrontGeometry.ts";
import {
  waterfrontProps,
  type WaterfrontProp,
  type WaterfrontPropOptions,
} from "./waterfrontProps.ts";

function run(a: Vec2, b: Vec2, topA = 5, topB = topA): ParapetRun {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return {
    a,
    b,
    nx: -(b[1] - a[1]) / length,
    ny: (b[0] - a[0]) / length,
    topA,
    topB,
  };
}

function options(overrides: Partial<WaterfrontPropOptions> = {}): WaterfrontPropOptions {
  return {
    lampSpacing: 18,
    density: 1,
    piers: 0,
    waterLevel: -16,
    seed: 1,
    river: strip(-1000, 1000),
    groundAt: () => 3.9,
    blocked: () => false,
    streetLamps: [],
    ...overrides,
  };
}

function strip(south: number, north: number): Vec2[] {
  return [
    [-1000, south],
    [3000, south],
    [3000, north],
    [-1000, north],
  ];
}

const near = (values: readonly number[]) => values.map((value) => expect.closeTo(value, 6));
const lampsOf = (runs: readonly ParapetRun[], overrides: Partial<WaterfrontPropOptions> = {}) =>
  waterfrontProps(runs, options(overrides)).lamps;
const alongX = (lamps: readonly ScatterItem[]) => lamps.map(({ position }) => position[0]);

describe("waterfrontProps", () => {
  describe("with one straight 90 m run", () => {
    const lamps = lampsOf([run([0, 0], [90, 0])]);

    it("places five lamp posts 18 m apart", () => {
      expect(alongX(lamps)).toEqual(near([9, 27, 45, 63, 81]));
      for (const { kind } of lamps) expect(kind).toBe("lamp_post");
    });

    it("stands them 1 m on the land side", () => {
      const { ny } = run([0, 0], [90, 0]);
      for (const { position } of lamps) expect(position[1]).toBeCloseTo(ny * 1);
      expect(ny).toBe(1);
    });

    it("faces them toward the wall", () => {
      for (const { heading } of lamps) expect(heading).toBeCloseTo(-Math.PI / 2);
    });
  });

  it("with a run heading west stands lamps south", () => {
    const lamps = lampsOf([run([90, 0], [0, 0])]);
    for (const { position } of lamps) expect(position[1]).toBeCloseTo(-1);
  });

  it("with density 0.35 spaces lamps wider", () => {
    const lamps = lampsOf([run([0, 0], [300, 0])], { density: 0.35 });
    const spacing = 18 / 0.35;
    expect(lamps).toHaveLength(6);
    lamps.forEach(({ position }, k) => expect(position[0]).toBeCloseTo(spacing / 2 + k * spacing));
  });

  it("with a run under one spacing has none", () => {
    expect(lampsOf([run([0, 0], [17, 0])])).toEqual([]);
  });

  it("with joined runs carries the spacing", () => {
    expect(alongX(lampsOf([run([0, 0], [10, 0]), run([10, 0], [50, 0])]))).toEqual(
      near([9, 27, 45]),
    );
  });

  it("keeps lamps 2 m from a chain end", () => {
    expect(alongX(lampsOf([run([0, 0], [46, 0])]))).toEqual(near([9, 27]));
  });

  describe("with the ground at the post", () => {
    it("asks for the ground at the post", () => {
      const asked: Vec2[] = [];
      lampsOf([run([0, 0], [46, 0])], {
        groundAt: (x, y) => {
          asked.push([x, y]);
          return 3.9;
        },
      });
      expect(asked).toEqual([
        [expect.closeTo(9, 6), expect.closeTo(1, 6)],
        [expect.closeTo(27, 6), expect.closeTo(1, 6)],
      ]);
    });

    it("when 1 m under the wall base keeps it", () => {
      expect(lampsOf([run([0, 0], [46, 0])], { groundAt: () => 2.9 + 1e-9 })).toHaveLength(2);
    });

    it("when deeper than 1 m skips it", () => {
      const lamps = lampsOf([run([0, 0], [46, 0])], {
        groundAt: (x) => (x > 20 ? 2.8 : 3.9),
      });
      expect(alongX(lamps)).toEqual(near([9]));
    });

    it("when higher than the wall keeps it", () => {
      expect(lampsOf([run([0, 0], [46, 0])], { groundAt: () => 9 })).toHaveLength(2);
    });

    it("with a sloping wall follows the base", () => {
      const lamps = lampsOf([run([0, 0], [90, 0], 5, 14)], {
        groundAt: (x) => 3.9 + x * 0.1 - 0.95,
      });
      expect(alongX(lamps)).toEqual(near([9, 27, 45, 63, 81]));
    });
  });

  it("with a wall 0.5 m off skips the post", () => {
    const lamps = lampsOf([run([0, 0], [45.5, 0]), run([45.5, 0], [45.5, 40])]);
    expect(lamps.map(({ position }) => position)).toEqual([
      near([9, 1]),
      near([27, 1]),
      near([44.5, 17.5]),
      near([44.5, 35.5]),
    ]);
  });

  it("when on a carriageway skips the post", () => {
    const lamps = lampsOf([run([0, 0], [90, 0])], { blocked: (x) => x > 40 && x < 50 });
    expect(alongX(lamps)).toEqual(near([9, 27, 63, 81]));
  });

  describe("with a street lamp nearby", () => {
    it("when under 4 m away skips the post", () => {
      const lamps = lampsOf([run([0, 0], [90, 0])], { streetLamps: [[45, 4.9]] });
      expect(alongX(lamps)).toEqual(near([9, 27, 63, 81]));
    });

    it("when 4 m away keeps the post", () => {
      const lamps = lampsOf([run([0, 0], [90, 0])], { streetLamps: [[45, 5]] });
      expect(lamps).toHaveLength(5);
    });
  });

  it("without runs returns nothing", () => {
    expect(waterfrontProps([], options())).toEqual({ lamps: [], standing: [] });
  });

  describe("with piers", () => {
    const shore = (length: number, top = 5): ParapetRun[] => [run([0, 0], [length, 0], top)];
    const ofKind = ({ standing }: { standing: WaterfrontProp[] }, kind: WaterfrontProp["kind"]) =>
      standing.filter((prop) => prop.kind === kind);
    const spread = (sites: WaterfrontProp[]) =>
      sites.flatMap(({ position: p }, k) =>
        sites.slice(k + 1).map(({ position: q }) => Math.hypot(p[0] - q[0], p[1] - q[1])),
      );

    describe("when the chain is long and level", () => {
      const props = waterfrontProps(shore(1200), options({ piers: 3 }));
      const piers = ofKind(props, "pier");

      it("places three piers", () => {
        expect(piers).toHaveLength(3);
      });

      it("keeps them 150 m apart", () => {
        for (const gap of spread(piers)) expect(gap).toBeGreaterThanOrEqual(150);
      });

      it("points them away from land", () => {
        for (const { heading } of piers) expect(heading).toBeCloseTo(-Math.PI / 2);
      });

      it("seats them on the coping middle", () => {
        for (const { position, base } of piers) {
          expect(position[1]).toBeCloseTo(-0.24);
          expect(base).toBe(5);
        }
      });

      it("moors one boat per pier", () => {
        const boats = ofKind(props, "boat_sail");
        expect(boats).toHaveLength(3);
        piers.forEach((pier, k) => {
          const boat = boats[k]!;
          expect(boat.base).toBe(-16);
          expect(boat.position[1]).toBeCloseTo(-0.24 - 13);
          expect(Math.abs(boat.position[0] - pier.position[0])).toBeCloseTo(4);
          expect(Math.abs(Math.cos(boat.heading))).toBeCloseTo(1);
        });
      });
    });

    describe("with lamps every 2 m", () => {
      const dense = options({ lampSpacing: 2 });
      const props = waterfrontProps(shore(1200), { ...dense, piers: 3 });
      const piers = ofKind(props, "pier");
      const clear = ({ position }: ScatterItem) =>
        piers.every((pier) => Math.hypot(position[0] - pier.position[0], 1.24) >= 3);

      it("keeps lamps 3 m off the pier line", () => {
        expect(props.lamps.every(clear)).toBe(true);
      });

      it("keeps every other lamp in place", () => {
        const { lamps: plain } = waterfrontProps(shore(1200), dense);
        expect(props.lamps).toEqual(plain.filter(clear));
        expect(plain.filter(clear).length).toBeLessThan(plain.length);
      });
    });

    it("with one seed twice repeats itself", () => {
      const first = waterfrontProps(shore(1200), options({ piers: 3, seed: 4 }));
      expect(waterfrontProps(shore(1200), options({ piers: 3, seed: 4 }))).toEqual(first);
    });

    it("with another seed moves a pier", () => {
      const sites = (seed: number) =>
        ofKind(waterfrontProps(shore(1200), options({ piers: 3, seed })), "pier").map(
          ({ position }) => position[0],
        );
      expect(sites(9)).not.toEqual(sites(4));
    });

    it("with a few candidates returns those", () => {
      const props = waterfrontProps(shore(200), options({ piers: 3 }));
      expect(ofKind(props, "pier")).toHaveLength(1);
    });

    it("with a chain under 64 m has none", () => {
      const props = waterfrontProps(shore(63), options({ piers: 3 }));
      expect(ofKind(props, "pier")).toEqual([]);
      expect(ofKind(waterfrontProps(shore(64), options({ piers: 3 })), "pier")).toHaveLength(1);
    });

    it("with only curved chains has none", () => {
      const bend = Array.from({ length: 40 }, (_, k): ParapetRun => {
        const at = (j: number): Vec2 => [
          80 * Math.sin((j * 4 * Math.PI) / 180),
          80 * (1 - Math.cos((j * 4 * Math.PI) / 180)),
        ];
        return run(at(k), at(k + 1));
      });
      const props = waterfrontProps(bend, options({ piers: 3 }));
      expect(props.lamps.length).toBeGreaterThan(0);
      expect(ofKind(props, "pier")).toEqual([]);
    });

    it("with a 1 m step keeps piers off it", () => {
      const props = waterfrontProps(
        [run([0, 0], [32, 0], 5), run([32, 0], [33, 0], 5, 6), run([33, 0], [66, 0], 6)],
        options({ piers: 3 }),
      );
      expect(ofKind(props, "pier")).toEqual([]);
    });

    it("with a gentle ramp places one", () => {
      const props = waterfrontProps([run([0, 0], [66, 0], 5, 5.8)], options({ piers: 3 }));
      expect(ofKind(props, "pier")).toHaveLength(1);
    });

    it("with piers 0 keeps the dropped lamps", () => {
      const dense = options({ lampSpacing: 2 });
      const { lamps: plain } = waterfrontProps(shore(1200), dense);
      const props = waterfrontProps(shore(1200), { ...dense, piers: 3 });
      const piers = ofKind(props, "pier");
      const kept = (lamp: ScatterItem) =>
        props.lamps.some((other) => other.position[0] === lamp.position[0]);
      const dropped = plain.filter((lamp) => !kept(lamp));
      expect(plain.filter(kept)).toEqual(props.lamps);
      expect(dropped.length).toBeGreaterThan(0);
      for (const { position } of dropped) {
        expect(piers.some((pier) => Math.abs(position[0] - pier.position[0]) < 3)).toBe(true);
      }
    });

    it("with an open bank at 12 m has no boat", () => {
      const props = waterfrontProps(shore(300), options({ piers: 3, river: strip(-12, 0) }));
      expect(ofKind(props, "pier").length).toBeGreaterThan(0);
      expect(ofKind(props, "boat_sail")).toEqual([]);
    });

    it("with a wall by the hull has no boat", () => {
      const props = waterfrontProps(
        [run([0, 0], [300, 0]), run([300, -15], [0, -15])],
        options({ piers: 3 }),
      );
      expect(ofKind(props, "pier").length).toBeGreaterThan(0);
      expect(ofKind(props, "boat_sail")).toEqual([]);
    });

    it("with a 6 m inlet has no pier", () => {
      const props = waterfrontProps(
        [run([0, 0], [300, 0]), run([300, -6], [0, -6])],
        options({ piers: 3 }),
      );
      expect(ofKind(props, "pier")).toEqual([]);
    });

    it("with an open bank at 6 m has no pier", () => {
      const props = waterfrontProps(shore(300), options({ piers: 3, river: strip(-6, 0) }));
      expect(ofKind(props, "pier")).toEqual([]);
    });

    describe("with a corner beside the pier", () => {
      const walls = [run([0, 0], [64, 0]), run([40, 0], [40, -30])];
      const hull = ({ position, heading }: WaterfrontProp): Vec2[] =>
        [-3, 0, 3].map((out) => [
          position[0] + Math.cos(heading) * out,
          position[1] + Math.sin(heading) * out,
        ]);
      const gap = ([x, y]: Vec2) =>
        Math.min(
          ...walls.map(({ a, b }) =>
            a[0] === b[0]
              ? Math.hypot(x - a[0], Math.max(0, y - a[1], b[1] - y))
              : Math.hypot(Math.max(0, a[0] - x, x - b[0]), y - a[1]),
          ),
        );

      for (const seed of [1, 2, 3, 4, 5, 6]) {
        it(`with seed ${seed} moors on the open side`, () => {
          const props = waterfrontProps(walls, options({ piers: 1, seed }));
          expect(ofKind(props, "pier")).toHaveLength(1);
          const boats = ofKind(props, "boat_sail");
          expect(boats).toHaveLength(1);
          expect(boats[0]!.position[0]).toBeCloseTo(28);
          for (const point of hull(boats[0]!)) expect(gap(point)).toBeGreaterThanOrEqual(3);
        });
      }
    });

    it("without a river places no boat", () => {
      const props = waterfrontProps(shore(1200), options({ piers: 3, river: [] }));
      expect(ofKind(props, "pier")).toHaveLength(3);
      expect(ofKind(props, "boat_sail")).toEqual([]);
    });
  });
});
