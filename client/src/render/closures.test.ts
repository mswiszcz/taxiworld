import { describe, expect, it } from "vitest";
import type { BlockadeProp, Vec2 } from "@taxiworld/shared";
import {
  BARRIER_LENGTH,
  CONE_SETBACK,
  PANEL_LENGTH,
  blockadeLayout,
  hoardingLayout,
  slopeAcross,
  type ClosurePlacement,
} from "./closures.ts";

const BLOCKADE: BlockadeProp = {
  kind: "blockade",
  position: [100, 0],
  heading: Math.PI,
  width: 15,
};

const of = (placements: ClosurePlacement[], model: ClosurePlacement["model"]) =>
  placements.filter((placement) => placement.model === model);

describe("blockadeLayout", () => {
  const layout = blockadeLayout(BLOCKADE);
  const barriers = of(layout, "road_barrier");

  it("fills the width with barriers", () => {
    const covered = barriers.reduce((sum, b) => sum + b.stretch * BARRIER_LENGTH, 0);
    expect(covered).toBeCloseTo(15);
  });

  it("lines barriers up across the road", () => {
    for (const barrier of barriers) expect(barrier.position[0]).toBeCloseTo(100);
    const ys = barriers.map((b) => b.position[1]);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(15 - 15 / barriers.length);
  });

  it("puts cones on the city side", () => {
    const cones = of(layout, "traffic_cone");
    expect(cones.length).toBeGreaterThanOrEqual(2);
    for (const cone of cones) expect(cone.position[0]).toBeLessThanOrEqual(100 - CONE_SETBACK);
  });

  it("faces one sign into the city", () => {
    const [sign, ...rest] = of(layout, "road_closed_sign");
    expect(rest).toEqual([]);
    expect(sign!.heading).toBe(Math.PI);
    expect(sign!.position[0]).toBeLessThan(100);
  });
});

describe("hoardingLayout", () => {
  const line: Vec2[] = [
    [0, 0],
    [10, 0],
    [10, 5],
  ];
  const panels = hoardingLayout([line]);

  it("tiles each segment with panels", () => {
    const length = panels.reduce((sum, p) => sum + p.stretch * PANEL_LENGTH, 0);
    expect(length).toBeCloseTo(15);
  });

  it("faces panels to the left of the line", () => {
    expect(panels[0]!.heading).toBeCloseTo(Math.PI / 2);
    expect(panels.at(-1)!.heading).toBeCloseTo(Math.PI);
  });

  it("skips zero-length segments", () => {
    expect(
      hoardingLayout([
        [
          [0, 0],
          [0, 0],
        ],
      ]),
    ).toEqual([]);
  });
});

describe("slopeAcross", () => {
  const panel: ClosurePlacement = {
    model: "hoarding_panel",
    position: [0, 0],
    heading: Math.PI / 2,
    stretch: 1,
  };

  it("measures the rise along the panel", () => {
    expect(slopeAcross(panel, (x) => -0.2 * x)).toBeCloseTo(0.2);
  });

  it("is flat for cones", () => {
    expect(slopeAcross({ ...panel, model: "traffic_cone" }, (x) => x)).toBe(0);
  });
});
