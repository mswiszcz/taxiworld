import fs from "node:fs";
import { describe, expect, it } from "vitest";
import {
  pointInPolygon,
  type CityData,
  type Road,
  type Shortcut,
  type Vec2,
} from "@taxiworld/shared";
import { distanceToSegment } from "./cityMath.ts";
import { findLaneGapStrips, insideFilledGap } from "./laneGaps.ts";
import { scatterStreetLife, type ScatterCity } from "./scatter.ts";

function square(x: number, y: number, size: number): Vec2[] {
  return [
    [x, y],
    [x + size, y],
    [x + size, y + size],
    [x, y + size],
  ];
}

const avenue: Road = {
  kind: "major",
  width: 12,
  bridge: false,
  points: [
    [4, 0],
    [600, 0],
  ],
};

const bareAvenue: Road = {
  ...avenue,
  points: [
    [0, 0],
    [600, 0],
  ],
};

const isTree = (item: { kind: string }) => item.kind.startsWith("tree");

const empty: ScatterCity = {
  roads: [],
  areas: [],
  buildings: [],
  props: [],
  landmarks: [],
  spawnPoints: [],
};

const open = { isFree: () => true };

describe("scatterStreetLife", () => {
  describe("with a major road", () => {
    const items = scatterStreetLife({ ...empty, roads: [avenue] }, open);

    it("lines it with lamps and trees", () => {
      const kinds = new Set(items.map((item) => item.kind));
      expect(kinds.has("lamp_post")).toBe(true);
      expect(kinds.has("tree_round") || kinds.has("tree_small")).toBe(true);
    });

    it("keeps every item off the carriageway", () => {
      for (const { position } of items) {
        expect(distanceToSegment(position[0], position[1], [0, 0], [600, 0])).toBeGreaterThan(6.3);
      }
    });

    it("turns bus stops to the road", () => {
      for (const item of items.filter((entry) => entry.kind === "bus_stop")) {
        const facing = Math.sin(item.heading);
        expect(Math.sign(facing)).toBe(-Math.sign(item.position[1]));
      }
    });

    it("is deterministic", () => {
      expect(scatterStreetLife({ ...empty, roads: [avenue] }, open)).toEqual(items);
    });
  });

  describe("with one street", () => {
    it("mostly plants a single species", () => {
      const trees = scatterStreetLife({ ...empty, roads: [avenue] }, open).filter((item) =>
        item.kind.startsWith("tree"),
      );
      const counts = new Map<string, number>();
      for (const { kind } of trees) counts.set(kind, (counts.get(kind) ?? 0) + 1);
      expect(Math.max(...counts.values()) / trees.length).toBeGreaterThan(0.6);
    });
  });

  describe("with shopfronts along the road", () => {
    const shopSide = (front: number) =>
      scatterStreetLife(
        {
          ...empty,
          roads: [avenue],
          buildings: [{ height: 10, base: 0, footprint: square(0, front, 600) }],
        },
        open,
      ).filter((item) => item.position[1] > 0 && ["planter", "bench"].includes(item.kind));

    it("lines wide pavements with props", () => {
      const props = shopSide(15);
      expect(props.length).toBeGreaterThan(10);
      for (const { position } of props) expect(position[1]).toBeCloseTo(13.7, 1);
    });

    it("leaves narrow pavements clear", () => {
      expect(shopSide(9)).toEqual([]);
    });

    it("adds a middle row on very wide ones", () => {
      const middle = shopSide(22).filter((item) => Math.abs(item.position[1] - 14) < 0.1);
      expect(middle.length).toBeGreaterThan(5);
    });
  });

  describe("without buildings beside the road", () => {
    it("fills the open pavement with a row", () => {
      const items = scatterStreetLife({ ...empty, roads: [avenue] }, open);
      expect(
        items.filter((item) => Math.abs(Math.abs(item.position[1]) - 14) < 0.1).length,
      ).toBeGreaterThan(10);
    });
  });

  describe("with a plaza", () => {
    it("fills its interior", () => {
      const plaza = square(0, 0, 100);
      const items = scatterStreetLife(
        { ...empty, areas: [{ kind: "plaza", polygon: plaza }] },
        open,
      );
      const inner = items.filter(({ position: [x, y] }) => x > 10 && x < 90 && y > 10 && y < 90);
      expect(inner.length).toBeGreaterThan(5);
      expect(new Set(inner.map((item) => item.kind)).has("bench")).toBe(true);
    });
  });

  describe("with a street not picked as tree-lined", () => {
    it("leaves its pavements without trees", () => {
      const items = scatterStreetLife({ ...empty, roads: [bareAvenue] }, open);
      expect(items.filter(isTree)).toEqual([]);
    });
  });

  describe("with a park beside a tree-lined street", () => {
    it("plants the park closer together", () => {
      const park = square(0, 40, 600);
      const trees = scatterStreetLife(
        { ...empty, roads: [avenue], areas: [{ kind: "park", polygon: park }] },
        open,
      ).filter(isTree);
      const inPark = trees.filter(({ position: [x, y] }) => pointInPolygon(x, y, park));
      const onStreet = trees.filter((tree) => !inPark.includes(tree));
      const meanGap = (group: typeof trees) =>
        group
          .map((tree) =>
            Math.min(
              ...group
                .filter((other) => other !== tree)
                .map((other) =>
                  Math.hypot(
                    other.position[0] - tree.position[0],
                    other.position[1] - tree.position[1],
                  ),
                ),
            ),
          )
          .reduce((sum, gap) => sum + gap, 0) / group.length;
      expect(meanGap(inPark)).toBeLessThan(meanGap(onStreet));
    });
  });

  describe("with lower density", () => {
    it("places fewer trees", () => {
      const trees = (density: number) =>
        scatterStreetLife({ ...empty, roads: [avenue] }, open, density).filter((item) =>
          item.kind.startsWith("tree"),
        ).length;
      expect(trees(0.35)).toBeLessThan(trees(1));
    });
  });

  describe("with a building beside the road", () => {
    it("places nothing inside it", () => {
      const footprint = square(100, 6.5, 200);
      const items = scatterStreetLife(
        { ...empty, roads: [avenue], buildings: [{ height: 10, base: 0, footprint }] },
        open,
      );
      expect(
        items.some(({ position }) => pointInPolygon(position[0], position[1], footprint)),
      ).toBe(false);
    });
  });

  describe("with a landmark and a smashable", () => {
    it("keeps clear of both", () => {
      const items = scatterStreetLife(
        {
          ...empty,
          roads: [avenue],
          landmarks: [{ id: "x", name: "X", position: [300, 9] }],
          props: [{ kind: "bin", position: [150, 8.6], heading: 0 }],
        },
        open,
      );
      for (const { position } of items) {
        expect(Math.hypot(position[0] - 300, position[1] - 9)).toBeGreaterThan(9);
        expect(Math.hypot(position[0] - 150, position[1] - 8.6)).toBeGreaterThan(1.5);
      }
    });
  });

  describe("when the world blocks a spot", () => {
    it("skips it", () => {
      const items = scatterStreetLife({ ...empty, roads: [avenue] }, { isFree: (x) => x > 300 });
      expect(items.every(({ position }) => position[0] > 300)).toBe(true);
    });
  });

  describe("with a park", () => {
    const park = square(0, 0, 120);

    it("plants trees inside it", () => {
      const items = scatterStreetLife({ ...empty, areas: [{ kind: "park", polygon: park }] }, open);
      const trees = items.filter((item) => item.kind.startsWith("tree"));
      expect(trees.length).toBeGreaterThan(20);
      for (const { position } of trees)
        expect(pointInPolygon(position[0], position[1], park)).toBe(true);
    });

    it("leaves ramp run-ups clear", () => {
      const items = scatterStreetLife(
        {
          ...empty,
          areas: [{ kind: "park", polygon: park }],
          props: [
            { kind: "ramp", position: [60, 60], heading: 0, length: 10, width: 6, height: 2 },
          ],
        },
        open,
      );
      const inLane = items.filter(
        ({ position }) => Math.abs(position[1] - 60) < 6 && position[0] > 15 && position[0] < 85,
      );
      expect(inLane).toEqual([]);
    });
  });

  describe("with a shortcut across a park", () => {
    const park: ScatterCity = {
      ...empty,
      roads: [avenue],
      areas: [{ kind: "park", polygon: square(0, 10, 120) }],
    };
    const shortcut = (path: Vec2[]): Shortcut => ({
      id: "park-dash",
      name: "Park Dash",
      path,
      gates: [],
      maxSeconds: 20,
    });
    const crossing: Vec2[] = [
      [10, -20],
      [60, 70],
      [110, 140],
    ];

    it("keeps every item 4 m off the path", () => {
      const before = scatterStreetLife(park, open);
      const items = scatterStreetLife({ ...park, shortcuts: [shortcut(crossing)] }, open);
      const offPath = ({ position: [x, y] }: { position: Vec2 }) =>
        Math.min(
          distanceToSegment(x, y, crossing[0]!, crossing[1]!),
          distanceToSegment(x, y, crossing[1]!, crossing[2]!),
        );
      expect(before.filter((item) => offPath(item) < 4).length).toBeGreaterThan(5);
      expect(items.filter((item) => offPath(item) < 4)).toEqual([]);
    });

    it("scatters as before without one in reach", () => {
      const far = shortcut([
        [900, 900],
        [990, 990],
      ]);
      expect(scatterStreetLife({ ...park, shortcuts: [far] }, open)).toEqual(
        scatterStreetLife(park, open),
      );
    });
  });

  describe("with parallel dual carriageways", () => {
    it("places nothing on filled lane gaps or narrow central medians", () => {
      const nb: Road = {
        kind: "major",
        width: 7,
        oneway: true,
        bridge: false,
        points: [
          [0, 0],
          [300, 0],
        ],
      };
      const sb: Road = {
        kind: "major",
        width: 7,
        oneway: true,
        bridge: false,
        points: [
          [300, 10],
          [0, 10],
        ],
      };
      const items = scatterStreetLife({ ...empty, roads: [nb, sb] }, open);
      const inMedian = items.filter(({ position: [, y] }) => y > -3.5 && y < 13.5);
      expect(inMedian).toEqual([]);
    });

    it("keeps every prop in london clear of filled lane gaps", () => {
      const london = JSON.parse(
        fs.readFileSync(new URL("../../../shared/data/london.json", import.meta.url), "utf8"),
      ) as CityData;
      const items = scatterStreetLife(london, open, 1);
      const { gaps } = findLaneGapStrips(london.roads);
      const onGap = items.filter(({ position: [x, y] }) => insideFilledGap(x, y, gaps, 0.25));
      expect(onGap).toEqual([]);
    });
  });
});
