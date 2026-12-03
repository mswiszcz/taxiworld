import { AD_FACES, type AdSlot, type Building, type Road, type Vec2 } from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import { advertisingNodes, generateAdSlots, type AdvertisingNode } from "./adSlots.ts";
import { buildNode, flatTerrain, toLatLon } from "./testing/factories.ts";
import { createSiteChecks } from "./validate.ts";

const bounds = { minX: -500, minY: -500, maxX: 500, maxY: 500 };

const rect = (cx: number, cy: number, w: number, h: number): Vec2[] => [
  [cx - w / 2, cy - h / 2],
  [cx + w / 2, cy - h / 2],
  [cx + w / 2, cy + h / 2],
  [cx - w / 2, cy + h / 2],
];

const road = (points: Vec2[], overrides: Partial<Road> = {}): Road => ({
  kind: "major",
  width: 12,
  bridge: false,
  points,
  ...overrides,
});

const eastWest = (y = 0, overrides: Partial<Road> = {}): Road =>
  road(
    [
      [-300, y],
      [300, y],
    ],
    overrides,
  );

interface Input {
  roads?: Road[];
  buildings?: Building[];
  solids?: Vec2[][];
  advertising?: AdvertisingNode[];
}

function slots({ roads = [], buildings = [], solids = [], advertising = [] }: Input): AdSlot[] {
  const { isClear } = createSiteChecks({
    bounds,
    buildings,
    areas: [],
    roads,
    terrain: flatTerrain(bounds),
  });
  return generateAdSlots({
    roads,
    buildings,
    solids,
    landmarks: [],
    spawnPoints: [],
    props: [],
    isClear,
    advertising,
  });
}

const ofKind = (list: AdSlot[], kind: AdSlot["kind"]): AdSlot[] =>
  list.filter((s) => s.kind === kind);
const gap = (a: Vec2, b: Vec2): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
const degrees = (d: number): number => (d * Math.PI) / 180;
const faceEnds = ({ position, heading }: AdSlot): Vec2[] =>
  [-1, 1].map((k): Vec2 => {
    const half = (k * AD_FACES.billboard.width) / 2;
    return [position[0] - half * Math.sin(heading), position[1] + half * Math.cos(heading)];
  });

describe("generateAdSlots", () => {
  describe("with a major road", () => {
    const billboards = ofKind(slots({ roads: [eastWest()] }), "billboard");

    it("lines it with billboards", () => {
      expect(billboards.length).toBeGreaterThanOrEqual(4);
    });

    it("uses both sides of the road", () => {
      expect(new Set(billboards.map((b) => Math.sign(b.position[1])))).toEqual(new Set([1, -1]));
    });

    describe("with a billboard on the north side", () => {
      it("turns it 35° towards westerly traffic", () => {
        for (const b of billboards.filter((b) => b.position[1] > 0)) {
          expect(b.heading).toBeCloseTo(degrees(-125), 2);
        }
      });
    });

    describe("with a billboard on the south side", () => {
      it("turns it 35° towards easterly traffic", () => {
        for (const b of billboards.filter((b) => b.position[1] < 0)) {
          expect(b.heading).toBeCloseTo(degrees(55), 2);
        }
      });
    });

    it("keeps the whole face off the road", () => {
      for (const b of billboards) {
        for (const [, y] of faceEnds(b)) {
          expect(Math.abs(y)).toBeGreaterThan(6 + 1.5);
          expect(Math.sign(y)).toBe(Math.sign(b.position[1]));
        }
      }
    });

    describe("when it is a bridge", () => {
      it("places no billboard", () => {
        expect(slots({ roads: [eastWest(0, { bridge: true })] })).toEqual([]);
      });
    });
  });

  describe("with a minor road", () => {
    it("places no billboard", () => {
      expect(slots({ roads: [eastWest(0, { kind: "minor", width: 8 })] })).toEqual([]);
    });
  });

  describe("with two close major roads", () => {
    it("keeps billboards 80 m apart", () => {
      const billboards = ofKind(slots({ roads: [eastWest(0), eastWest(40)] }), "billboard");
      expect(billboards.length).toBeGreaterThan(0);
      for (const a of billboards) {
        for (const b of billboards) {
          if (a !== b) expect(gap(a.position, b.position)).toBeGreaterThanOrEqual(80);
        }
      }
    });
  });

  describe("with a three-way junction", () => {
    const arms: Vec2[] = [
      [200, 0],
      [-200, 0],
      [0, 200],
    ];
    const roads = arms.map((end) => road([[0, 0], end], { kind: "minor", width: 8 }));

    it("puts one post on a corner", () => {
      const posts = ofKind(slots({ roads }), "post");
      expect(posts).toHaveLength(1);
      expect(gap(posts[0]!.position, [0, 0])).toBeCloseTo(Math.hypot(12, 6));
      expect(Math.abs(Math.sin(2 * posts[0]!.heading))).toBeLessThan(1e-3);
    });

    describe("without the third arm", () => {
      it("places no post", () => {
        expect(ofKind(slots({ roads: roads.slice(0, 2) }), "post")).toEqual([]);
      });
    });
  });

  describe("with a tall building facing a road", () => {
    const street = eastWest(0, { kind: "minor", width: 8 });
    const building = (overrides: Partial<Building> = {}): Building => ({
      height: 20,
      base: 0,
      footprint: rect(0, 30, 40, 20),
      ...overrides,
    });

    it("puts a wall ad on the road side", () => {
      expect(ofKind(slots({ roads: [street], buildings: [building()] }), "wall")).toEqual([
        { id: 0, kind: "wall", position: [0, 20], heading: -1.571 },
      ]);
    });

    describe("when that wall is a party wall", () => {
      it("places no wall ad", () => {
        const party = building({ party: [0] });
        expect(slots({ roads: [street], buildings: [party] })).toEqual([]);
      });
    });

    describe("when the building is a landmark solid", () => {
      it("places no wall ad", () => {
        const solids = [rect(0, 30, 42, 22)];
        expect(slots({ roads: [street], buildings: [building()], solids })).toEqual([]);
      });
    });

    describe("when the building is low", () => {
      it("places no wall ad", () => {
        expect(slots({ roads: [street], buildings: [building({ height: 13 })] })).toEqual([]);
      });
    });

    describe("when its walls are short", () => {
      it("places no wall ad", () => {
        const narrow = building({ footprint: rect(0, 14, 7, 7) });
        expect(slots({ roads: [street], buildings: [narrow] })).toEqual([]);
      });
    });
  });

  describe("with OSM advertising nodes", () => {
    it("sets a billboard back, turned to traffic", () => {
      const advertising: AdvertisingNode[] = [{ kind: "billboard", position: [0, 15] }];
      const placed = ofKind(slots({ roads: [eastWest()], advertising }), "billboard");
      expect(placed).toContainEqual({
        id: expect.any(Number),
        kind: "billboard",
        position: [0, 11],
        heading: Math.round(degrees(-125) * 1000) / 1000,
      });
    });

    it("keeps a post where it stands", () => {
      const advertising: AdvertisingNode[] = [{ kind: "post", position: [50, 9] }];
      const posts = ofKind(slots({ roads: [eastWest()], advertising }), "post");
      expect(posts).toEqual([
        { id: expect.any(Number), kind: "post", position: [50, 9], heading: -1.571 },
      ]);
    });

    describe("when the node stands on the road", () => {
      it("drops a post", () => {
        const advertising: AdvertisingNode[] = [{ kind: "post", position: [50, 3] }];
        expect(ofKind(slots({ roads: [eastWest()], advertising }), "post")).toEqual([]);
      });
    });
  });

  it("is deterministic", () => {
    const input = {
      roads: [
        eastWest(),
        eastWest(40, { kind: "minor", width: 8 }),
        road([
          [0, -200],
          [0, 0],
        ]),
      ],
      buildings: [{ height: 20, base: 0, footprint: rect(150, 70, 40, 20) }],
    };
    expect(slots(input)).toEqual(slots(input));
  });

  it("numbers slots by kind then position", () => {
    const list = slots({
      roads: [
        eastWest(),
        road([
          [0, -200],
          [0, 0],
        ]),
      ],
      buildings: [{ height: 20, base: 0, footprint: rect(150, 30, 40, 20) }],
    });
    expect(list.map((s) => s.id)).toEqual(list.map((_, i) => i));
    const kinds = list.map((s) => s.kind);
    expect(kinds).toEqual([...kinds].sort());
  });
});

describe("advertisingNodes", () => {
  it("maps OSM advertising tags to kinds", () => {
    const project = (p: { lat: number; lon: number }): Vec2 => [p.lon, p.lat];
    const nodes = advertisingNodes(
      [
        buildNode(1, { advertising: "billboard" }, [10, 0]),
        buildNode(2, { advertising: "column" }, [20, 0]),
        buildNode(3, { advertising: "poster_box" }, [30, 0]),
        buildNode(4, { advertising: "sign" }, [40, 0]),
        buildNode(5, {}, [50, 0]),
      ],
      project,
    );
    expect(nodes.map((n) => [n.kind, n.position])).toEqual([
      ["billboard", [toLatLon([10, 0]).lon, 0]],
      ["post", [toLatLon([20, 0]).lon, 0]],
      ["post", [toLatLon([30, 0]).lon, 0]],
    ]);
  });
});
