import fs from "node:fs";
import { pointInPolygon, type Building, type Road, type Vec2 } from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import type { ShopSite } from "./buildings/decor/shopLayout.ts";
import { distanceToSegment } from "./cityMath.ts";
import { facadeStyle } from "./facades.ts";
import {
  CANOPY_HALF_WIDTH,
  scatterStreetLife,
  type ScatterCity,
  type ScatterItem,
} from "./scatter.ts";
import { emptyScatterCity, openWorld } from "./scatterWorlds.ts";
import { NEAR_ONLY, instanceSize } from "./vegetation.ts";

function square(x: number, y: number, size: number): Vec2[] {
  return [
    [x, y],
    [x + size, y],
    [x + size, y + size],
    [x, y + size],
  ];
}

const edgeDistance = (ring: readonly Vec2[], [x, y]: Vec2): number =>
  Math.min(...ring.map((a, i) => distanceToSegment(x, y, a, ring[(i + 1) % ring.length]!)));

const roadGap = (road: Road, [x, y]: Vec2): number =>
  Math.min(...road.points.slice(1).map((b, i) => distanceToSegment(x, y, road.points[i]!, b))) -
  road.width / 2;

const ofKind = (items: readonly ScatterItem[], kind: string) =>
  items.filter((item) => item.kind === kind);
const nature = (items: readonly ScatterItem[]) => items.filter(({ kind }) => NEAR_ONLY.has(kind));

const parkCity = (park: Vec2[], roads: Road[] = []): ScatterCity => ({
  ...emptyScatterCity,
  roads,
  areas: [{ kind: "park", polygon: park }],
});

const path: Road = {
  kind: "pedestrian",
  width: 3,
  bridge: false,
  points: [
    [0, 150],
    [300, 150],
  ],
};

describe("playground", () => {
  describe("with a big park", () => {
    const park = square(0, 0, 120);
    const items = scatterStreetLife(parkCity(park), openWorld);
    const sets = ["play_slide", "play_swing", "play_seesaw"].map((kind) => ofKind(items, kind));

    it("places one of each piece", () => {
      for (const set of sets) expect(set).toHaveLength(1);
    });

    it("keeps every piece off the park edge", () => {
      for (const [piece] of sets) expect(edgeDistance(park, piece!.position)).toBeGreaterThan(6);
    });
  });

  describe("with a long narrow park", () => {
    const park = square(0, 0, 300).map(([x, y]): Vec2 => [x, y / 15]);
    const pieces = scatterStreetLife(parkCity(park), openWorld).filter(({ kind }) =>
      kind.startsWith("play_"),
    );

    it("fits the set lengthwise", () => {
      expect(pieces).toHaveLength(3);
      for (const { position } of pieces) expect(edgeDistance(park, position)).toBeGreaterThan(6);
    });
  });

  describe("with a path through the park", () => {
    const items = scatterStreetLife(parkCity(square(0, 0, 300), [path]), openWorld);

    it("keeps the set clear of the path", () => {
      const pieces = items.filter(({ kind }) => kind.startsWith("play_"));
      expect(pieces).toHaveLength(3);
      for (const { position } of pieces) expect(roadGap(path, position)).toBeGreaterThan(4);
    });
  });

  describe("with a small park", () => {
    it("places none", () => {
      const items = scatterStreetLife(parkCity(square(0, 0, 60)), openWorld);
      expect(items.filter(({ kind }) => kind.startsWith("play_"))).toEqual([]);
    });
  });
});

describe("park nature", () => {
  const park = square(0, 0, 300);
  const placed = scatterStreetLife(parkCity(park, [path]), openWorld);
  const items = nature(placed);
  const flowers = items.filter(({ kind }) => kind.startsWith("flowers"));
  const neighbours = (list: readonly ScatterItem[], [x, y]: Vec2, within: number) =>
    list.filter(({ position: [ox, oy] }) => Math.hypot(ox - x, oy - y) < within).length - 1;
  const beds = flowers.filter(({ position }) => neighbours(flowers, position, 1.6) >= 5);

  it("grows inside the park", () => {
    expect(items.length).toBeGreaterThan(100);
    for (const { position } of items)
      expect(pointInPolygon(position[0], position[1], park)).toBe(true);
  });

  it("keeps off the path", () => {
    for (const { position } of items) expect(roadGap(path, position)).toBeGreaterThan(0.5);
  });

  it("grows in clusters", () => {
    const lonely = items.filter(
      ({ position: [x, y] }, i) =>
        !items.some(({ position: [ox, oy] }, j) => i !== j && Math.hypot(ox - x, oy - y) < 3.6),
    );
    expect(lonely.length).toBeLessThan(items.length * 0.1);
  });

  it("is denser at edges and paths", () => {
    const busy = ({ position }: ScatterItem) =>
      edgeDistance(park, position) < 8 || roadGap(path, position) < 6;
    const busyArea = 300 * 300 - 284 * 284 + 300 * 12;
    const busyDensity = items.filter(busy).length / busyArea;
    const quietDensity = items.filter((item) => !busy(item)).length / (300 * 300 - busyArea);
    expect(busyDensity).toBeGreaterThan(quietDensity * 1.8);
  });

  it("plants flower beds by paths and edges", () => {
    expect(beds.length).toBeGreaterThan(30);
    for (const { position } of beds) {
      expect(Math.min(roadGap(path, position), edgeDistance(park, position))).toBeLessThan(10);
    }
  });

  it("keeps flower beds out of tree shade", () => {
    for (const { position } of beds) {
      for (const tree of placed.filter(({ kind }) => kind.startsWith("tree"))) {
        const reach = CANOPY_HALF_WIDTH[tree.kind]! * instanceSize(tree.kind, ...tree.position);
        expect(
          Math.hypot(tree.position[0] - position[0], tree.position[1] - position[1]),
        ).toBeGreaterThan(reach);
      }
    }
  });

  it("groups the rocks", () => {
    const rocks = items.filter(({ kind }) => kind.startsWith("rock"));
    const grouped = rocks.filter(({ position }) => neighbours(rocks, position, 2.4) > 0);
    expect(rocks.length).toBeGreaterThan(10);
    expect(grouped.length).toBeGreaterThan(rocks.length * 0.8);
  });

  describe("with lower density", () => {
    it("thins it out", () => {
      const thin = nature(scatterStreetLife(parkCity(park, [path]), openWorld, 0.35));
      expect(thin.length).toBeLessThan(items.length * 0.6);
    });
  });

  describe("with water beside the park", () => {
    const world = { ...openWorld, isWater: (x: number) => x > 300 };
    const reeds = ofKind(scatterStreetLife(parkCity(park), world), "reeds");

    it("puts reeds by the water", () => {
      expect(reeds.length).toBeGreaterThan(5);
      for (const { position } of reeds) expect(position[0]).toBeGreaterThan(280);
    });
  });
});

describe("scaffold", () => {
  const avenue: Road = {
    kind: "major",
    width: 12,
    bridge: false,
    points: [
      [0, 0],
      [3000, 0],
    ],
  };
  const row = (front: number): Building[] =>
    Array.from({ length: 120 }, (_, i) => ({
      height: 10,
      base: 0,
      footprint: [
        [i * 25, front],
        [i * 25 + 20, front],
        [i * 25 + 20, front + 12],
        [i * 25, front + 12],
      ],
    }));
  const street = (buildings: Building[], shops: readonly ShopSite[] = []) =>
    ofKind(
      scatterStreetLife(
        { ...emptyScatterCity, roads: [avenue], buildings },
        openWorld,
        1,
        [],
        [],
        shops,
      ),
      "scaffold",
    );
  const behind = (buildings: Building[], [x, y]: Vec2) =>
    buildings.find(({ footprint }) => pointInPolygon(x, y + 2.5, footprint))!;

  describe("with a wide pavement", () => {
    const buildings = row(13);
    const scaffolds = street(buildings);

    it("puts up a few", () => {
      expect(scaffolds.length).toBeGreaterThan(0);
      expect(scaffolds.length).toBeLessThan(10);
    });

    it("stands against the wall", () => {
      for (const { position } of scaffolds) expect(position[1]).toBeCloseTo(13 - 1.97, 1);
    });

    it("faces the road", () => {
      for (const { heading } of scaffolds) expect(Math.sin(heading)).toBeCloseTo(-1, 5);
    });

    it("leaves shop buildings bare", () => {
      for (const { position } of scaffolds) {
        expect(facadeStyle(behind(buildings, position)).shops).toBe(false);
      }
    });
  });

  describe("with shopfronts along the wall", () => {
    it("puts up none", () => {
      const shops = Array.from({ length: 375 }, (_, i): ShopSite => ({
        position: [i * 8 + 4, 13],
        normal: [0, -1],
        width: 6,
        variant: 0,
      }));
      expect(street(row(13), shops)).toEqual([]);
    });
  });

  describe("with a narrow pavement", () => {
    it("puts up none", () => {
      expect(street(row(10))).toEqual([]);
    });
  });
});

describe("school map", () => {
  const school = JSON.parse(
    fs.readFileSync(new URL("../../../shared/data/school.json", import.meta.url), "utf8"),
  ) as ScatterCity;
  const items = scatterStreetLife(school, openWorld);

  it("grows no nature without parks", () => {
    expect(nature(items)).toEqual([]);
  });

  it("places no playground", () => {
    expect(items.filter(({ kind }) => kind.startsWith("play_"))).toEqual([]);
  });
});
