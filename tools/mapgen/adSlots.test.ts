import { AD_FACES, type AdSlot, type Building, type Road, type Vec2 } from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import {
  advertisingNodes,
  assignSlotIds,
  generateAdSlots,
  type AdPlacement,
  type AdvertisingNode,
} from "./adSlots.ts";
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

function slots({
  roads = [],
  buildings = [],
  solids = [],
  advertising = [],
}: Input): AdPlacement[] {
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

const ofKind = (list: AdPlacement[], kind: AdSlot["kind"]): AdPlacement[] =>
  list.filter((s) => s.kind === kind);
const gap = (a: Vec2, b: Vec2): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
const degrees = (d: number): number => (d * Math.PI) / 180;
const faceEnds = ({ position, heading }: AdPlacement): Vec2[] =>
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

    it("adds mid-block roadside poster stands clear of road ends", () => {
      const posts = ofKind(slots({ roads: [eastWest()] }), "post");
      expect(posts.length).toBeGreaterThanOrEqual(4);
      for (const p of posts) {
        expect(Math.abs(p.position[1])).toBeCloseTo(6 + 2);
      }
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
    it("keeps billboards 60 m apart", () => {
      const billboards = ofKind(slots({ roads: [eastWest(0), eastWest(40)] }), "billboard");
      expect(billboards.length).toBeGreaterThan(0);
      for (const a of billboards) {
        for (const b of billboards) {
          if (a !== b) expect(gap(a.position, b.position)).toBeGreaterThanOrEqual(60);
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
        { kind: "wall", position: [0, 20], heading: -1.571 },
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
        kind: "billboard",
        position: [0, 11],
        heading: Math.round(degrees(-125) * 1000) / 1000,
      });
    });

    it("keeps a post where it stands", () => {
      const minor = eastWest(0, { kind: "minor", width: 8 });
      const advertising: AdvertisingNode[] = [{ kind: "post", position: [50, 9] }];
      const posts = ofKind(slots({ roads: [minor], advertising }), "post");
      expect(posts).toEqual([{ kind: "post", position: [50, 9], heading: -1.571 }]);
    });

    describe("when the node stands on the road", () => {
      it("drops a post", () => {
        const minor = eastWest(0, { kind: "minor", width: 8 });
        const advertising: AdvertisingNode[] = [{ kind: "post", position: [50, 3] }];
        expect(ofKind(slots({ roads: [minor], advertising }), "post")).toEqual([]);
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

  it("orders slots by kind", () => {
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
    const kinds = list.map((s) => s.kind);
    expect(kinds).toEqual([...kinds].sort());
  });
});

describe("assignSlotIds", () => {
  const at = (kind: AdSlot["kind"], x: number): AdPlacement => ({
    kind,
    position: [x, 0],
    heading: 0,
  });
  const previous = {
    adSlots: [
      { id: 0, ...at("billboard", 0) },
      { id: 1, ...at("post", 100) },
      { id: 2, ...at("wall", 200) },
    ],
    nextAdSlotId: 5,
  };
  const idsOf = (placements: AdPlacement[]) =>
    assignSlotIds(placements, previous).adSlots.map((slot) => slot.id);

  describe("without a previous city", () => {
    it("numbers slots from zero", () => {
      const { adSlots, nextAdSlotId } = assignSlotIds([at("post", 0), at("wall", 9)]);
      expect(adSlots.map((slot) => slot.id)).toEqual([0, 1]);
      expect(nextAdSlotId).toBe(2);
    });
  });

  describe("when a slot keeps its place", () => {
    it("keeps its id", () => {
      expect(idsOf([at("post", 101.5), at("billboard", 0)])).toEqual([1, 0]);
    });
  });

  describe("when a slot moves more than 2 m", () => {
    it("retires its id", () => {
      expect(idsOf([at("wall", 203)])).toEqual([5]);
    });
  });

  describe("when the kind changes in place", () => {
    it("gives a new id", () => {
      expect(idsOf([at("post", 0)])).toEqual([5]);
    });
  });

  describe("with two slots near one old slot", () => {
    it("gives the nearest the old id", () => {
      expect(idsOf([at("billboard", 1.5), at("billboard", -0.5)])).toEqual([5, 0]);
    });
  });

  describe("when slots disappear", () => {
    const next = assignSlotIds([at("billboard", 0), at("post", 300)], previous);

    it("never reuses their ids", () => {
      expect(next.adSlots.map((slot) => slot.id)).toEqual([0, 5]);
    });

    it("raises the next id", () => {
      expect(next.nextAdSlotId).toBe(6);
    });
  });

  describe("without a stored next id", () => {
    it("continues above the highest id", () => {
      const legacy = { adSlots: previous.adSlots };
      expect(assignSlotIds([at("post", 300)], legacy).adSlots[0]!.id).toBe(3);
    });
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
