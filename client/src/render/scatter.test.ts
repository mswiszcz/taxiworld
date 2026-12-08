import fs from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import {
  pointInPolygon,
  type Building,
  type CityData,
  type Road,
  type Shortcut,
  type Vec2,
} from "@taxiworld/shared";
import { buildCityGeometry, type CitySurface } from "./cityGeometry.ts";
import { distanceToSegment, SpatialGrid } from "./cityMath.ts";
import { rail } from "./groundFootprint.ts";
import { findLaneGapStrips, insideFilledGap } from "./laneGaps.ts";
import { facadeStyle } from "./facades.ts";
import { NEAR_ONLY, propVariation } from "./vegetation.ts";
import {
  CANOPY_HALF_WIDTH,
  CROWN_WALL_OVERLAP,
  RADIUS,
  scatterStreetLife,
  type ScatterCity,
  type ScatterItem,
  type ScatterKind,
  type ScatterWorld,
} from "./scatter.ts";
import { emptyScatterCity, openWorld } from "./scatterWorlds.ts";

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
    [6, 0],
    [600, 0],
  ],
};

const isTree = (item: { kind: string }) => item.kind.startsWith("tree");

const terraces = (front: number): Building[] => [
  { height: 10, base: 0, footprint: square(0, front, 600) },
  { height: 10, base: 0, footprint: square(0, -front - 600, 600) },
];

describe("scatterStreetLife", () => {
  describe("with a major road", () => {
    const items = scatterStreetLife({ ...emptyScatterCity, roads: [avenue] }, openWorld);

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
      expect(scatterStreetLife({ ...emptyScatterCity, roads: [avenue] }, openWorld)).toEqual(items);
    });
  });

  describe("with one street", () => {
    it("mostly plants a single species", () => {
      const trees = scatterStreetLife({ ...emptyScatterCity, roads: [avenue] }, openWorld).filter(
        (item) => item.kind.startsWith("tree"),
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
          ...emptyScatterCity,
          roads: [avenue],
          buildings: [{ height: 10, base: 0, footprint: square(0, front, 600) }],
        },
        openWorld,
      ).filter((item) => item.position[1] > 0 && ["planter", "bench"].includes(item.kind));

    it("lines wide pavements with props", () => {
      const props = shopSide(15);
      expect(props.length).toBeGreaterThan(10);
      for (const { kind, position } of props) {
        expect(kind === "bench" ? [7.4, 14.4] : [7.5, 13.7]).toContainEqual(
          Number(position[1].toFixed(1)),
        );
      }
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
      const items = scatterStreetLife({ ...emptyScatterCity, roads: [avenue] }, openWorld);
      expect(
        items.filter((item) => Math.abs(Math.abs(item.position[1]) - 14) < 0.1).length,
      ).toBeGreaterThan(10);
    });
  });

  describe("with a plaza", () => {
    it("fills its interior", () => {
      const plaza = square(0, 0, 100);
      const items = scatterStreetLife(
        { ...emptyScatterCity, areas: [{ kind: "plaza", polygon: plaza }] },
        openWorld,
      );
      const inner = items.filter(({ position: [x, y] }) => x > 10 && x < 90 && y > 10 && y < 90);
      expect(inner.length).toBeGreaterThan(5);
    });

    it("keeps its benches to edges and trees", () => {
      const plaza = square(0, 0, 100);
      const items = scatterStreetLife(
        { ...emptyScatterCity, areas: [{ kind: "plaza", polygon: plaza }] },
        openWorld,
      );
      const benches = items.filter((item) => item.kind === "bench");
      const trees = items.filter((item) => item.kind.startsWith("tree"));
      expect(benches.length).toBeGreaterThan(3);
      for (const { position, heading } of benches) {
        const edge = Math.min(...position, ...position.map((v) => 100 - v));
        const faced = trees.some(
          (tree) =>
            Math.hypot(tree.position[0] - position[0], tree.position[1] - position[1]) < 2.5 &&
            Math.cos(heading) * (tree.position[0] - position[0]) +
              Math.sin(heading) * (tree.position[1] - position[1]) >
              2,
        );
        expect(Math.abs(edge - 1.2) < 0.01 || faced).toBe(true);
      }
    });
  });

  describe("with a terrain step across a park", () => {
    const park = { kind: "park" as const, polygon: square(0, 0, 100) };
    const stepped = scatterStreetLife(
      { ...emptyScatterCity, areas: [park] },
      { ...openWorld, heightAt: (x) => (x > 50 ? 3 : 0) },
    );

    it("plants both sides", () => {
      expect(stepped.some(({ position }) => position[0] < 45)).toBe(true);
      expect(stepped.some(({ position }) => position[0] > 55)).toBe(true);
    });

    it("stands nothing across the step", () => {
      const flat = scatterStreetLife({ ...emptyScatterCity, areas: [park] }, openWorld);
      const across = (items: ScatterItem[]) =>
        items.filter(({ position }) => Math.abs(position[0] - 50) < 0.3);
      expect(across(flat).length).toBeGreaterThan(0);
      expect(across(stepped)).toEqual([]);
    });
  });

  describe("with a street not picked as tree-lined", () => {
    it("leaves its pavements without trees", () => {
      const items = scatterStreetLife(
        { ...emptyScatterCity, roads: [bareAvenue], buildings: terraces(12) },
        openWorld,
      );
      expect(items.filter(isTree)).toEqual([]);
    });
  });

  describe("with a park beside a tree-lined street", () => {
    it("plants the park closer together", () => {
      const park = square(0, 40, 600);
      const trees = scatterStreetLife(
        { ...emptyScatterCity, roads: [avenue], areas: [{ kind: "park", polygon: park }] },
        openWorld,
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
        scatterStreetLife({ ...emptyScatterCity, roads: [avenue] }, openWorld, density).filter(
          (item) => item.kind.startsWith("tree"),
        ).length;
      expect(trees(0.35)).toBeLessThan(trees(1));
    });
  });

  describe("with a building beside the road", () => {
    it("places nothing inside it", () => {
      const footprint = square(100, 6.5, 200);
      const items = scatterStreetLife(
        { ...emptyScatterCity, roads: [avenue], buildings: [{ height: 10, base: 0, footprint }] },
        openWorld,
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
          ...emptyScatterCity,
          roads: [avenue],
          landmarks: [{ id: "x", name: "X", position: [300, 9] }],
          props: [{ kind: "bin", position: [150, 8.6], heading: 0 }],
        },
        openWorld,
      );
      for (const { position } of items) {
        expect(Math.hypot(position[0] - 300, position[1] - 9)).toBeGreaterThan(9);
        expect(Math.hypot(position[0] - 150, position[1] - 8.6)).toBeGreaterThan(1.5);
      }
    });
  });

  describe("when the world blocks a spot", () => {
    it("skips it", () => {
      const items = scatterStreetLife(
        { ...emptyScatterCity, roads: [avenue] },
        { isFree: (x) => x > 300 },
      );
      expect(items.every(({ position }) => position[0] > 300)).toBe(true);
    });
  });

  describe("with a park", () => {
    const park = square(0, 0, 120);

    it("plants trees inside it", () => {
      const items = scatterStreetLife(
        { ...emptyScatterCity, areas: [{ kind: "park", polygon: park }] },
        openWorld,
      );
      const trees = items.filter((item) => item.kind.startsWith("tree"));
      expect(trees.length).toBeGreaterThan(20);
      for (const { position } of trees)
        expect(pointInPolygon(position[0], position[1], park)).toBe(true);
    });

    it("leaves ramp run-ups clear", () => {
      const items = scatterStreetLife(
        {
          ...emptyScatterCity,
          areas: [{ kind: "park", polygon: park }],
          props: [
            { kind: "ramp", position: [60, 60], heading: 0, length: 10, width: 6, height: 2 },
          ],
        },
        openWorld,
      );
      const inLane = items.filter(
        ({ position }) => Math.abs(position[1] - 60) < 6 && position[0] > 15 && position[0] < 85,
      );
      expect(inLane).toEqual([]);
    });
  });

  describe("with a shortcut across a park", () => {
    const park: ScatterCity = {
      ...emptyScatterCity,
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
      const before = scatterStreetLife(park, openWorld);
      const items = scatterStreetLife({ ...park, shortcuts: [shortcut(crossing)] }, openWorld);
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
      expect(scatterStreetLife({ ...park, shortcuts: [far] }, openWorld)).toEqual(
        scatterStreetLife(park, openWorld),
      );
    });
  });

  describe("with a shortcut beside a street tree", () => {
    const city = { ...emptyScatterCity, roads: [avenue] };
    const tree = scatterStreetLife(city, openWorld).find(
      (item) => isTree(item) && item.position[1] > 0,
    )!;
    const [tx, ty] = tree.position;
    const shortcut = (path: Vec2[], gates: Shortcut["gates"]): Shortcut => ({
      id: "tree-lane",
      name: "Tree Lane",
      path,
      gates,
      maxSeconds: 20,
    });
    const survives = (item: { position: Vec2 }) =>
      item.position[0] === tx && item.position[1] === ty;

    it("removes a tree whose trunk reaches into the 4 m lane", () => {
      const path: Vec2[] = [
        [tx + 4.2, ty - 30],
        [tx + 4.2, ty + 30],
      ];
      const items = scatterStreetLife({ ...city, shortcuts: [shortcut(path, [])] }, openWorld);
      expect(items.some(survives)).toBe(false);
    });

    it("keeps a tree whose trunk is clear of the lane", () => {
      const path: Vec2[] = [
        [tx + 4.6, ty - 30],
        [tx + 4.6, ty + 30],
      ];
      const items = scatterStreetLife({ ...city, shortcuts: [shortcut(path, [])] }, openWorld);
      expect(items.some(survives)).toBe(true);
    });

    it("keeps a tree off a gate cone beside the lane", () => {
      const path: Vec2[] = [
        [tx + 6, ty - 30],
        [tx + 6, ty + 30],
      ];
      const gate = { left: [tx + 2.5, ty] as Vec2, right: [tx + 9.5, ty] as Vec2 };
      const items = scatterStreetLife({ ...city, shortcuts: [shortcut(path, [gate])] }, openWorld);
      expect(items.some(survives)).toBe(false);
      for (const end of [gate.left, gate.right]) {
        for (const item of items.filter(isTree)) {
          const gap = Math.hypot(item.position[0] - end[0], item.position[1] - end[1]);
          expect(gap).toBeGreaterThanOrEqual(RADIUS[item.kind]);
        }
      }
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
      const items = scatterStreetLife({ ...emptyScatterCity, roads: [nb, sb] }, openWorld);
      const inMedian = items.filter(({ position: [, y] }) => y > -3.5 && y < 13.5);
      expect(inMedian).toEqual([]);
    });
  });
});

const PLANTS = ["bush", "hedge", "flower_planter"];

function parallelRoads(count: number, kind: Road["kind"], width: number): Road[] {
  return Array.from({ length: count }, (_, i) => ({
    kind,
    width,
    bridge: false,
    points: [
      [3 + i * 1.7, i * 80],
      [403 + i * 1.7, i * 80],
    ],
  }));
}

function litShare(roads: Road[], kerbRow: number): number {
  const items = scatterStreetLife({ ...emptyScatterCity, roads }, openWorld);
  const row = roads[0]!.width / 2 + kerbRow;
  const lined = roads.filter((_, i) =>
    items.some((item) => isTree(item) && Math.abs(Math.abs(item.position[1] - i * 80) - row) < 0.4),
  );
  return lined.length / roads.length;
}

describe("tree-lined share", () => {
  it("lines about 60 percent of major roads", () => {
    expect(litShare(parallelRoads(120, "major", 12), 2.6)).toBeGreaterThan(0.5);
    expect(litShare(parallelRoads(120, "major", 12), 2.6)).toBeLessThan(0.7);
  });

  it("lines a minority of minor roads", () => {
    expect(litShare(parallelRoads(120, "minor", 6), 2.2)).toBeGreaterThan(0.2);
    expect(litShare(parallelRoads(120, "minor", 6), 2.2)).toBeLessThan(0.5);
  });

  it("lines more major roads than minor ones", () => {
    expect(litShare(parallelRoads(120, "major", 12), 2.6)).toBeGreaterThan(
      litShare(parallelRoads(120, "minor", 6), 2.2),
    );
  });
});

describe("autumn trees", () => {
  it("make up about one tree in ten", () => {
    const trees = scatterStreetLife(
      { ...emptyScatterCity, roads: parallelRoads(150, "major", 12) },
      openWorld,
    ).filter(isTree);
    const share = trees.filter((tree) => tree.kind === "tree_autumn").length / trees.length;
    expect(share).toBeGreaterThan(0.05);
    expect(share).toBeLessThan(0.16);
  });
});

describe("with degenerate roads", () => {
  it.each([
    [
      "a zero-length segment",
      [
        [5, 5],
        [5, 5],
      ],
    ],
    ["a single point", [[5, 5]]],
    [
      "a stub shorter than the first spacing",
      [
        [0, 0],
        [3, 0],
      ],
    ],
  ] as const)("places nothing on %s", (_name, points) => {
    const road: Road = {
      kind: "major",
      width: 12,
      bridge: false,
      points: points.map((p) => [...p]),
    };
    expect(scatterStreetLife({ ...emptyScatterCity, roads: [road] }, openWorld)).toEqual([]);
  });

  it("places nothing on a bridge", () => {
    expect(
      scatterStreetLife({ ...emptyScatterCity, roads: [{ ...avenue, bridge: true }] }, openWorld),
    ).toEqual([]);
  });
});

describe("plants", () => {
  const park = square(0, 0, 120);
  const inPark = (kind: string) =>
    scatterStreetLife(
      { ...emptyScatterCity, areas: [{ kind: "park", polygon: park }] },
      openWorld,
    ).filter((item) => item.kind === kind);

  describe("with a park", () => {
    it.each(["bush", "hedge"])("plants %s inside it", (kind) => {
      const found = inPark(kind);
      expect(found.length).toBeGreaterThan(3);
      for (const { position } of found) {
        expect(pointInPolygon(position[0], position[1], park)).toBe(true);
      }
    });

    it("runs hedges along the park edge", () => {
      for (const { position } of inPark("hedge")) {
        const edge = Math.min(position[0], position[1], 120 - position[0], 120 - position[1]);
        expect(edge).toBeLessThan(8);
      }
    });

    it("plants none at zero density", () => {
      const items = scatterStreetLife(
        { ...emptyScatterCity, areas: [{ kind: "park", polygon: park }] },
        openWorld,
        0,
      );
      expect(items.filter((item) => PLANTS.includes(item.kind))).toEqual([]);
    });
  });

  describe("with a built-up street", () => {
    it("plants no bushes or hedges", () => {
      const items = scatterStreetLife(
        { ...emptyScatterCity, roads: [avenue], buildings: terraces(12) },
        openWorld,
      );
      expect(items.filter((item) => ["bush", "hedge"].includes(item.kind))).toEqual([]);
    });
  });

  describe("with a front garden", () => {
    const street: Road = {
      kind: "minor",
      width: 8,
      bridge: false,
      points: [
        [0, 0],
        [300, 0],
      ],
    };
    const terrace = (front: number): Building[] =>
      Array.from({ length: 25 }, (_, i) => ({
        height: 9,
        base: 0,
        footprint: [
          [i * 12, front],
          [i * 12 + 12, front],
          [i * 12 + 12, front + 10],
          [i * 12, front + 10],
        ],
      }));
    const houses = terrace(20);
    const withHouses = (
      front: number,
      options: { world?: ScatterWorld; extraRoads?: Road[] } = {},
    ) =>
      scatterStreetLife(
        {
          ...emptyScatterCity,
          roads: [street, ...(options.extraRoads ?? [])],
          buildings: terrace(front),
        },
        options.world ?? openWorld,
      ).filter((item) => item.kind === "hedge" && item.position[1] > 0);
    const clusters = (hedges: { position: Vec2 }[]) => {
      const xs = hedges.map((hedge) => hedge.position[0]).sort((a, b) => a - b);
      const sizes: number[] = [];
      xs.forEach((x, i) => {
        if (i > 0 && x - xs[i - 1]! < 2.5) sizes[sizes.length - 1]!++;
        else sizes.push(1);
      });
      return sizes;
    };
    const buildingOf = (x: number) => Math.floor(x / 12);

    it("hedges the house line on a deep pavement", () => {
      const hedges = withHouses(20);
      expect(hedges.length).toBeGreaterThan(3);
      for (const { position } of hedges) expect(position[1]).toBeGreaterThan(15);
    });

    it("runs hedges parallel to the road", () => {
      for (const { heading } of withHouses(20)) expect(Math.sin(heading)).toBeCloseTo(0, 6);
    });

    it("leaves a shallow pavement clear", () => {
      expect(withHouses(9)).toEqual([]);
    });

    it("places hedges in whole runs only when part of a run is blocked", () => {
      const blocked = withHouses(20, { world: { isFree: (x) => x < 100 || x > 103 } });
      expect(blocked.length).toBeGreaterThan(3);
      for (const size of clusters(blocked)) expect(size % 4).toBe(0);
    });

    it("drops a run that would cross a driveway", () => {
      const driveway: Road = {
        kind: "service",
        width: 4,
        bridge: false,
        points: [
          [150, 4],
          [150, 30],
        ],
      };
      const hedges = withHouses(20, { extraRoads: [driveway] });
      expect(hedges.length).toBeGreaterThan(3);
      for (const size of clusters(hedges)) expect(size % 4).toBe(0);
      for (const { position } of hedges) expect(Math.abs(position[0] - 150)).toBeGreaterThan(2.5);
    });

    it("keeps hedges off buildings with shopfronts", () => {
      const shops = new Set(houses.flatMap((b, i) => (facadeStyle(b).shops ? [i] : [])));
      expect(shops.size).toBeGreaterThan(0);
      expect(shops.size).toBeLessThan(houses.length);
      const hedges = withHouses(20);
      for (const { position } of hedges) expect(shops.has(buildingOf(position[0]))).toBe(false);
    });
  });

  describe("with a bus stop on the road beside a park", () => {
    it("keeps hedges away from the stop", () => {
      const park = square(0, 12, 600);
      const items = scatterStreetLife(
        { ...emptyScatterCity, roads: [avenue], areas: [{ kind: "park", polygon: park }] },
        openWorld,
      );
      const stops = items.filter((item) => item.kind === "bus_stop");
      expect(stops.length).toBeGreaterThan(0);
      for (const hedge of items.filter((item) => item.kind === "hedge")) {
        for (const stop of stops) {
          expect(
            Math.hypot(hedge.position[0] - stop.position[0], hedge.position[1] - stop.position[1]),
          ).toBeGreaterThanOrEqual(7);
        }
      }
    });
  });

  describe("with shopfronts", () => {
    it("sets flower planters among the props", () => {
      const items = scatterStreetLife(
        {
          ...emptyScatterCity,
          roads: [avenue],
          buildings: [{ height: 10, base: 0, footprint: square(0, 15, 600) }],
        },
        openWorld,
      );
      expect(items.some((item) => item.kind === "flower_planter")).toBe(true);
    });
  });

  describe("on any street", () => {
    it("keeps plants off the carriageway and out of junctions", () => {
      const cross: Road = {
        ...avenue,
        points: [
          [300, -300],
          [300, 300],
        ],
      };
      const items = scatterStreetLife(
        {
          ...emptyScatterCity,
          roads: [avenue, cross],
          buildings: [{ height: 10, base: 0, footprint: square(0, 15, 250) }],
        },
        openWorld,
      ).filter((item) => PLANTS.includes(item.kind));
      for (const { position } of items) {
        expect(distanceToSegment(position[0], position[1], [0, 0], [600, 0])).toBeGreaterThan(6);
        expect(Math.hypot(position[0] - 300, position[1])).toBeGreaterThan(7);
      }
    });
  });
});

describe("canopy trees on minor roads", () => {
  const minors = parallelRoads(120, "minor", 6);

  it("plants round and autumn trees beside a minor road with room", () => {
    const kerbRow = scatterStreetLife({ ...emptyScatterCity, roads: minors }, openWorld).filter(
      (item) => Math.abs(item.position[1] - Math.round(item.position[1] / 80) * 80) < 6.5,
    );
    const kinds = new Set(kerbRow.map((item) => item.kind));
    expect(kinds.has("tree_round")).toBe(true);
    expect(kinds.has("tree_autumn")).toBe(true);
  });

  it("never lets a canopy tree's trunk stand within clearance of the carriageway", () => {
    const trees = scatterStreetLife({ ...emptyScatterCity, roads: minors }, openWorld).filter(
      (item) => item.kind === "tree_round" || item.kind === "tree_autumn",
    );
    for (const { position } of trees) {
      const lane = Math.round(position[1] / 80);
      expect(Math.abs(position[1] - lane * 80)).toBeGreaterThan(3 + 2.4);
    }
  });

  it("plants none where a wall leaves no room", () => {
    const walls = [square(-10, 4.2, 1000), square(-10, -1004.2, 1000)];
    const items = scatterStreetLife(
      {
        ...emptyScatterCity,
        roads: [
          {
            kind: "minor",
            width: 6,
            bridge: false,
            points: [
              [3, 0],
              [403, 0],
            ],
          },
        ],
        buildings: walls.map((footprint) => ({ height: 9, base: 0, footprint })),
      },
      openWorld,
    );
    expect(items.filter((item) => item.kind.startsWith("tree"))).toEqual([]);
  });
});

describe("tree clearance from a keepout", () => {
  const city = { ...emptyScatterCity, roads: [avenue] };

  it("keeps a whole crown away from the marked spot", () => {
    const tree = scatterStreetLife(city, openWorld).find(isTree)!;
    const keepout = { position: [tree.position[0] + 1.5, tree.position[1]] as Vec2, radius: 0.1 };
    const trees = scatterStreetLife(city, openWorld, 1, [keepout]).filter(isTree);
    expect(trees.length).toBeGreaterThan(0);
    for (const item of trees) {
      const gap = Math.hypot(
        item.position[0] - keepout.position[0],
        item.position[1] - keepout.position[1],
      );
      expect(gap).toBeGreaterThanOrEqual(RADIUS[item.kind] + keepout.radius);
    }
  });
});

const DRESSING_KINDS = ["cafe_set", "parasol", "a_board", "crate_stack", "barrel", "flower_cart"];
const DRESSED_ONLY = [...DRESSING_KINDS, ...NEAR_ONLY];

function countKinds(items: { kind: string }[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const { kind } of items) counts[kind] = (counts[kind] ?? 0) + 1;
  return counts;
}

describe("block dressing switch", () => {
  const school = JSON.parse(
    fs.readFileSync(new URL("../../../shared/data/school.json", import.meta.url), "utf8"),
  ) as CityData;

  describe("with dressing on", () => {
    it("dresses the school plazas", () => {
      const plain = scatterStreetLife(school, openWorld, 1, [], [], [], false);
      expect(scatterStreetLife(school, openWorld).length).toBeGreaterThan(plain.length);
    });
  });

  describe("with dressing off", () => {
    const undressed = countKinds(scatterStreetLife(school, openWorld, 1, [], [], [], false));

    it("places no dressing kind", () => {
      for (const kind of DRESSED_ONLY) expect(undressed[kind]).toBeUndefined();
    });

    it("keeps every undressed item", () => {
      const dressed = scatterStreetLife(school, openWorld);
      const plain = scatterStreetLife(school, openWorld, 1, [], [], [], false);
      expect(dressed).toEqual(expect.arrayContaining(plain));
    });
  });
});

describe("tree canopies", () => {
  const crown = ({ kind, position }: { kind: ScatterKind; position: Vec2 }) =>
    CANOPY_HALF_WIDTH[kind]! * propVariation(kind, position[0], position[1]).size;

  describe("with a building facing the road", () => {
    const wallY = 11;
    const items = scatterStreetLife(
      {
        ...emptyScatterCity,
        roads: [avenue],
        buildings: [{ height: 10, base: 0, footprint: square(0, wallY, 600) }],
      },
      openWorld,
    );
    const trees = items.filter(isTree);

    it("still plants the other side", () => {
      expect(trees.filter((tree) => tree.position[1] < 0).length).toBeGreaterThan(10);
    });

    it("keeps every crown off the facade", () => {
      for (const tree of trees.filter((entry) => entry.position[1] > 0)) {
        expect(wallY - tree.position[1]).toBeGreaterThanOrEqual(crown(tree) - CROWN_WALL_OVERLAP);
      }
    });
  });

  describe("with poles beside many roads", () => {
    const poles = ["lamp_post", "street_sign", "traffic_light", "banner_pole"];
    const items = scatterStreetLife(
      { ...emptyScatterCity, roads: parallelRoads(30, "major", 12) },
      openWorld,
    );
    const trees = items.filter(isTree);
    const swallowed = items
      .filter((item) => poles.includes(item.kind))
      .filter((pole) =>
        trees.some(
          (tree) =>
            Math.hypot(pole.position[0] - tree.position[0], pole.position[1] - tree.position[1]) <
            crown(tree),
        ),
      );

    it("plants trees and poles", () => {
      expect(trees.length).toBeGreaterThan(100);
      expect(items.filter((item) => poles.includes(item.kind)).length).toBeGreaterThan(100);
    });

    it("keeps every pole outside every crown", () => {
      expect(swallowed).toEqual([]);
    });
  });
});

describe("london at city scale", () => {
  const WHOLE_CITY_TIMEOUT = 60_000;
  const FLAT: CitySurface = {
    surfaceHeight: () => 0,
    terrainHeight: () => 0,
    deckHeight: () => 0,
    waterLevel: () => 2,
  };
  const POLES: ScatterKind[] = ["lamp_post", "traffic_light", "street_sign", "banner_pole"];
  const london = JSON.parse(
    fs.readFileSync(new URL("../../../shared/data/london.json", import.meta.url), "utf8"),
  ) as CityData;
  let items: ScatterItem[] = [];
  let neighbours: SpatialGrid<ScatterItem>;

  beforeAll(() => {
    const { crossings, shops } = buildCityGeometry(london, FLAT);
    items = scatterStreetLife(london, openWorld, 1, [], crossings, shops);
    neighbours = new SpatialGrid<ScatterItem>(16);
    for (const item of items) {
      neighbours.insertBox(
        item.position[0],
        item.position[1],
        item.position[0],
        item.position[1],
        item,
      );
    }
  }, WHOLE_CITY_TIMEOUT);

  const near = ([x, y]: Vec2, reach: number) => neighbours.near(x, y, reach);

  it("dresses the blocks", { timeout: WHOLE_CITY_TIMEOUT }, () => {
    const kinds = new Set<string>(items.map((item) => item.kind));
    for (const kind of DRESSING_KINDS) expect(kinds.has(kind)).toBe(true);
  });

  it("keeps every prop clear of filled lane gaps", { timeout: WHOLE_CITY_TIMEOUT }, () => {
    const { gaps } = findLaneGapStrips(london.roads);
    expect(items.filter(({ position: [x, y] }) => insideFilledGap(x, y, gaps, 0.25))).toEqual([]);
  });

  it("keeps every prop off the carriageways", { timeout: WHOLE_CITY_TIMEOUT }, () => {
    const lanes = new SpatialGrid<[Vec2, Vec2, number]>(32);
    for (const road of london.roads) {
      if (road.bridge || road.kind === "pedestrian") continue;
      road.points.slice(1).forEach((b, i) => {
        const a = road.points[i]!;
        lanes.insertBox(
          Math.min(a[0], b[0]),
          Math.min(a[1], b[1]),
          Math.max(a[0], b[0]),
          Math.max(a[1], b[1]),
          [a, b, road.width / 2],
        );
      });
    }
    const onRoad = items.filter(({ position: [x, y] }) =>
      [...lanes.near(x, y, 0)].some(([a, b, half]) => distanceToSegment(x, y, a, b) < half),
    );
    expect(onRoad).toEqual([]);
  });

  it("keeps every prop off the shortcuts", { timeout: WHOLE_CITY_TIMEOUT }, () => {
    const paths = london.shortcuts!.flatMap(({ path }) =>
      path.slice(1).map((b, i): [Vec2, Vec2] => [path[i]!, b]),
    );
    expect(paths.length).toBeGreaterThan(10);
    const onPath = items.filter(({ position: [x, y] }) =>
      paths.some(([a, b]) => distanceToSegment(x, y, a, b) < 4),
    );
    expect(onPath).toEqual([]);
  });

  it("stands nothing within a guard rail", { timeout: WHOLE_CITY_TIMEOUT }, () => {
    const rails = items.filter((item) => item.kind === "guard_rail");
    expect(rails.length).toBeGreaterThan(100);
    const crowded = rails.flatMap((item) => {
      const { from, to } = rail(item.position, item.heading);
      return [...near(item.position, 4)].filter(
        (other) =>
          other !== item && distanceToSegment(other.position[0], other.position[1], from, to) < 0.2,
      );
    });
    expect(crowded).toEqual([]);
  });

  it("keeps crowns off facades and poles", { timeout: WHOLE_CITY_TIMEOUT }, () => {
    const trees = items.filter(isTree);
    const crown = ({ kind, position }: ScatterItem) =>
      CANOPY_HALF_WIDTH[kind]! * propVariation(kind, position[0], position[1]).size;
    const poked = trees.filter((tree) => {
      const reach = crown(tree) - CROWN_WALL_OVERLAP;
      return london.buildings.some(({ footprint }) =>
        footprint.some(
          (a, i) =>
            distanceToSegment(
              tree.position[0],
              tree.position[1],
              a,
              footprint[(i + 1) % footprint.length]!,
            ) < reach,
        ),
      );
    });
    const swallowed = trees.flatMap((tree) =>
      [...near(tree.position, 4)].filter(
        (other) =>
          POLES.includes(other.kind) &&
          Math.hypot(other.position[0] - tree.position[0], other.position[1] - tree.position[1]) <
            crown(tree),
      ),
    );
    expect(trees.length).toBeGreaterThan(1000);
    expect(poked).toEqual([]);
    expect(swallowed).toEqual([]);
  });
});
