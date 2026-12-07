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
  return { lampSpacing: 18, density: 1, ...overrides };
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
});
