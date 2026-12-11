import { describe, expect, it } from "vitest";
import type { BlockadeProp, CityEvent, Vec2 } from "@taxiworld/shared";
import {
  BARRIER_LENGTH,
  PANEL_LENGTH,
  blockadeLayout,
  cityClosures,
  hoardingLayout,
  outwardEnds,
  permanentBlockades,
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

  it("places no cones, which are smashable props instead", () => {
    expect(new Set(layout.map((placement) => placement.model))).toEqual(
      new Set(["road_barrier", "road_closed_sign"]),
    );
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

  it("is flat for signs", () => {
    expect(slopeAcross({ ...panel, model: "road_closed_sign" }, (x) => x)).toBe(0);
  });
});

describe("outwardEnds", () => {
  const shut: CityEvent = {
    kind: "protest",
    street: null,
    path: [
      [0, 0],
      [24, 0],
    ],
    roadWidth: 8,
    ends: [
      { kind: "blockade", position: [0, 0], heading: 0, width: 12 },
      { kind: "blockade", position: [24, 0], heading: 0, width: 12 },
    ],
    obstacles: [],
  };

  it("puts each sign outside the stretch", () => {
    const [first, last] = outwardEnds(shut).map(
      (end) => of(blockadeLayout(end), "road_closed_sign")[0]!,
    );
    expect(first!.position[0]).toBeLessThan(0);
    expect(last!.position[0]).toBeGreaterThan(24);
  });
});

describe("cityClosures", () => {
  const shut: CityEvent = {
    kind: "protest",
    street: null,
    path: [
      [0, 0],
      [24, 0],
    ],
    roadWidth: 8,
    ends: [
      { kind: "blockade", position: [0, 0], heading: 0, width: 12 },
      { kind: "blockade", position: [24, 0], heading: 0, width: 12 },
    ],
    obstacles: [],
  };

  describe("when the city props hold the event ends as copies", () => {
    it("places each end's sign once, outside the stretch, and excludes permanent blockades and perimeter hoardings", () => {
      const props = [BLOCKADE, ...structuredClone(shut.ends)];
      const perimeter: Vec2[][] = [
        [
          [0, 10],
          [20, 10],
        ],
      ];
      const placements = cityClosures(props, structuredClone([shut]), perimeter);
      const signs = of(placements, "road_closed_sign");
      expect(signs).toHaveLength(2);
      expect(of(placements, "hoarding_panel")).toEqual([]);
      expect(signs.map((sign) => sign.position[0]).sort((a, b) => a - b)[0]).toBeLessThan(0);
      expect(signs.map((sign) => sign.position[0]).sort((a, b) => a - b)[1]).toBeGreaterThan(24);
      expect(permanentBlockades(props, structuredClone([shut]))).toEqual([BLOCKADE]);
    });
  });
});
