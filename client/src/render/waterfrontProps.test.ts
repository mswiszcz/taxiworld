import { describe, expect, it } from "vitest";
import type { Vec2 } from "@taxiworld/shared";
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

describe("waterfrontProps", () => {
  describe("with one straight 90 m run", () => {
    const props = waterfrontProps([run([0, 0], [90, 0])], options({ density: 1 }));

    it("places five lamps 18 m apart", () => {
      expect(props.map(({ position }) => position[0])).toEqual(near([9, 27, 45, 63, 81]));
    });

    it("stands them on the coping middle", () => {
      for (const { position, base } of props) {
        expect(position[1]).toBeCloseTo(-0.24);
        expect(base).toBe(5);
      }
    });
  });

  it("with density 0.35 spaces lamps wider", () => {
    const props = waterfrontProps([run([0, 0], [300, 0])], options({ density: 0.35 }));
    const spacing = 18 / 0.35;
    expect(props).toHaveLength(6);
    props.forEach(({ position }, k) => expect(position[0]).toBeCloseTo(spacing / 2 + k * spacing));
  });

  it("with a run under one spacing has none", () => {
    expect(waterfrontProps([run([0, 0], [17, 0])], options())).toEqual([]);
  });

  it("with joined runs carries the spacing", () => {
    const props = waterfrontProps([run([0, 0], [10, 0]), run([10, 0], [50, 0])], options());
    expect(props.map(({ position }) => position[0])).toEqual(near([9, 27, 45]));
  });

  it("keeps lamps 2 m from a chain end", () => {
    const props = waterfrontProps([run([0, 0], [46, 0])], options());
    expect(props.map(({ position }) => position[0])).toEqual(near([9, 27]));
  });

  it("with a sloping run follows the top", () => {
    const props = waterfrontProps([run([0, 0], [90, 0], 5, 14)], options());
    expect(props.map(({ base }) => base)).toEqual(near([5.9, 7.7, 9.5, 11.3, 13.1]));
  });

  it("with a 14 % ramp keeps every lamp", () => {
    const props = waterfrontProps([run([0, 0], [90, 0], 5, 17.6)], options());
    expect(props.map(({ position }) => position[0])).toEqual(near([9, 27, 45, 63, 81]));
  });

  it("with a V-shaped dip skips its lamp", () => {
    const props = waterfrontProps(
      [
        run([0, 0], [40, 0]),
        run([40, 0], [45, 0], 5, 1),
        run([45, 0], [50, 0], 1, 5),
        run([50, 0], [90, 0]),
      ],
      options(),
    );
    expect(props.map(({ position }) => position[0])).toEqual(near([9, 27, 63, 81]));
  });

  it("with a lamp on a notch flank skips it", () => {
    const props = waterfrontProps(
      [
        run([0, 0], [36, 0], 5, 3),
        run([36, 0], [44, 0], 3, 0),
        run([44, 0], [46, 0], 0, 5.5),
        run([46, 0], [90, 0], 5.5),
      ],
      options(),
    );
    expect(props.map(({ position }) => position[0])).toEqual(near([9, 27, 63, 81]));
  });

  it("with a sawtooth of notches skips it", () => {
    const props = waterfrontProps(
      [
        run([0, 0], [34, 0]),
        run([34, 0], [36, 0], 5, 2),
        run([36, 0], [38, 0], 2, 5),
        run([38, 0], [42, 0]),
        run([42, 0], [43, 0], 5, 0),
        run([43, 0], [44, 0], 0, 3.5),
        run([44, 0], [47, 0], 3.5, 4),
        run([47, 0], [50, 0], 4, 5.5),
        run([50, 0], [53, 0], 5.5),
        run([53, 0], [54, 0], 5.5, 2),
        run([54, 0], [56, 0], 2, 5.5),
        run([56, 0], [90, 0], 5.5),
      ],
      options(),
    );
    expect(props.map(({ position }) => position[0])).toEqual(near([9, 27, 63, 81]));
  });

  it("with a notch beside a lamp keeps it", () => {
    const props = waterfrontProps(
      [
        run([0, 0], [49, 0]),
        run([49, 0], [51, 0], 5, 1),
        run([51, 0], [53, 0], 1, 5),
        run([53, 0], [90, 0]),
      ],
      options(),
    );
    expect(props.map(({ position }) => position[0])).toEqual(near([9, 27, 45, 63, 81]));
  });

  it("without runs returns an empty list", () => {
    expect(waterfrontProps([], options())).toEqual([]);
  });

  describe("with piers", () => {
    const shore = (length: number, top = 5): ParapetRun[] => [run([0, 0], [length, 0], top)];
    const ofKind = (props: WaterfrontProp[], kind: WaterfrontProp["kind"]) =>
      props.filter((prop) => prop.kind === kind);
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
      const clear = ({ position }: WaterfrontProp) =>
        piers.every((pier) => Math.abs(position[0] - pier.position[0]) >= 3);

      it("keeps lamps off the pier line", () => {
        expect(ofKind(props, "embankment_lamp").every(clear)).toBe(true);
      });

      it("keeps every other lamp in place", () => {
        const plain = waterfrontProps(shore(1200), dense);
        expect(ofKind(props, "embankment_lamp")).toEqual(plain.filter(clear));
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
      expect(ofKind(props, "embankment_lamp").length).toBeGreaterThan(0);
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
      const plain = waterfrontProps(shore(1200), dense);
      const props = waterfrontProps(shore(1200), { ...dense, piers: 3 });
      const piers = ofKind(props, "pier");
      const lamps = ofKind(props, "embankment_lamp");
      const kept = (lamp: WaterfrontProp) =>
        lamps.some((other) => other.position[0] === lamp.position[0]);
      const dropped = plain.filter((lamp) => !kept(lamp));
      expect(plain.every(({ kind }) => kind === "embankment_lamp")).toBe(true);
      expect(plain.filter(kept)).toEqual(lamps);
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
