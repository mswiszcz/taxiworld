import { describe, expect, it } from "vitest";
import type { Vec2 } from "@taxiworld/shared";
import type { ParapetRun } from "./waterfrontGeometry.ts";
import { waterfrontProps, type WaterfrontPropOptions } from "./waterfrontProps.ts";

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
  return { lampSpacing: 18, density: 1, waterLevel: 1, seed: 7, ...overrides };
}

function arc(radius: number, step: number, count: number): ParapetRun[] {
  const point = (k: number): Vec2 => [
    radius * Math.cos((k * step) / radius),
    radius * Math.sin((k * step) / radius),
  ];
  return Array.from({ length: count }, (_, k) => run(point(k), point(k + 1)));
}

const near = (values: readonly number[]) => values.map((value) => expect.closeTo(value, 6));

const kinds = (kind: string) => (props: ReturnType<typeof waterfrontProps>) =>
  props.filter((prop) => prop.kind === kind);
const lamps = kinds("embankment_lamp");
const piers = kinds("pier");

describe("waterfrontProps", () => {
  describe("with one straight 90 m run", () => {
    const props = lamps(waterfrontProps([run([0, 0], [90, 0])], options({ density: 1 })));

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
    const props = lamps(waterfrontProps([run([0, 0], [300, 0])], options({ density: 0.35 })));
    const spacing = 18 / 0.35;
    expect(props).toHaveLength(6);
    props.forEach(({ position }, k) => expect(position[0]).toBeCloseTo(spacing / 2 + k * spacing));
  });

  it("with a run under one spacing has none", () => {
    expect(lamps(waterfrontProps([run([0, 0], [17, 0])], options()))).toEqual([]);
  });

  it("with joined runs carries the spacing", () => {
    const props = lamps(waterfrontProps([run([0, 0], [10, 0]), run([10, 0], [50, 0])], options()));
    expect(props.map(({ position }) => position[0])).toEqual(near([9, 27, 45]));
  });

  it("keeps lamps 2 m from a chain end", () => {
    const props = lamps(waterfrontProps([run([0, 0], [46, 0])], options()));
    expect(props.map(({ position }) => position[0])).toEqual(near([9, 27]));
  });

  it("with a sloping run follows the top", () => {
    const props = lamps(waterfrontProps([run([0, 0], [90, 0], 5, 14)], options()));
    expect(props.map(({ base }) => base)).toEqual(near([5.9, 7.7, 9.5, 11.3, 13.1]));
  });

  it("without runs returns an empty list", () => {
    expect(waterfrontProps([], options())).toEqual([]);
  });

  describe("with a long straight chain", () => {
    const shore = [run([0, 0], [500, 0]), run([500, 0], [1200, 0])];
    const props = piers(waterfrontProps(shore, options()));

    it("places three piers", () => {
      expect(props).toHaveLength(3);
    });

    it("keeps piers 150 m apart", () => {
      for (const p of props) {
        for (const q of props) {
          if (p === q) continue;
          expect(Math.abs(p.position[0] - q.position[0])).toBeGreaterThanOrEqual(150);
        }
      }
    });

    it("points piers away from land", () => {
      for (const { heading, position, base } of props) {
        expect(heading).toBeCloseTo(-Math.PI / 2);
        expect(position[1]).toBeCloseTo(-0.4);
        expect(base).toBeCloseTo(1.9);
      }
    });

    it("keeps piers 20 m from the ends", () => {
      for (const { position } of props) {
        expect(position[0]).toBeGreaterThanOrEqual(30);
        expect(position[0]).toBeLessThanOrEqual(1170);
      }
    });

    it("with the same seed repeats itself", () => {
      expect(waterfrontProps(shore, options())).toEqual(waterfrontProps(shore, options()));
    });

    it("with another seed moves a pier", () => {
      const other = piers(waterfrontProps(shore, options({ seed: 8 })));
      expect(other.map(({ position }) => position)).not.toEqual(
        props.map(({ position }) => position),
      );
    });

    it("with phone density places two", () => {
      expect(piers(waterfrontProps(shore, options({ density: 0.6 })))).toHaveLength(2);
    });

    it("with low density places none", () => {
      expect(piers(waterfrontProps(shore, options({ density: 0.35 })))).toEqual([]);
    });
  });

  it("with a short chain places fewer piers", () => {
    expect(piers(waterfrontProps([run([0, 0], [200, 0])], options()))).toHaveLength(1);
  });

  it("with a 50 m chain has no pier", () => {
    expect(piers(waterfrontProps([run([0, 0], [50, 0])], options()))).toEqual([]);
  });

  it("with only curved chains has no pier", () => {
    expect(piers(waterfrontProps(arc(60, 10, 30), options()))).toEqual([]);
  });
});
