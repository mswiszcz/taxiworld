import {
  SMASHABLE_RADIUS,
  type Area,
  type Building,
  type Landmark,
  type Prop,
  type RampProp,
  type Road,
  type SmashableProp,
  type Vec2,
} from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import { generateProps, longestAxis, type PropSite, type Sourced } from "./props.ts";
import { flatTerrain } from "./testing/factories.ts";
import { CLEARANCE, createSiteChecks, propReach } from "./validate.ts";

const bounds = { minX: -500, minY: -500, maxX: 500, maxY: 500 };

const rect = (cx: number, cy: number, w: number, h: number): Vec2[] => [
  [cx - w / 2, cy - h / 2],
  [cx + w / 2, cy - h / 2],
  [cx + w / 2, cy + h / 2],
  [cx - w / 2, cy + h / 2],
];

const road = (points: Vec2[], overrides: Partial<Road> = {}): Road => ({
  kind: "minor",
  width: 8,
  bridge: false,
  points,
  ...overrides,
});

interface SiteInput {
  roads?: Sourced<Road>[];
  areas?: Sourced<Area>[];
  buildings?: Building[];
  spawnPoints?: Vec2[];
  landmarks?: Landmark[];
}

const sourced = <T>(items: T[]): Sourced<T>[] => items.map((item, i) => ({ item, osmId: i + 1 }));

function site(input: SiteInput): PropSite {
  const roads = input.roads ?? [];
  const areas = input.areas ?? [];
  const { isClear } = createSiteChecks({
    bounds,
    buildings: input.buildings ?? [],
    areas: areas.map((a) => a.item),
    roads: roads.map((r) => r.item),
    terrain: flatTerrain(bounds),
  });
  return {
    roads,
    areas,
    landmarks: input.landmarks ?? [],
    spawnPoints: input.spawnPoints ?? [],
    isClear,
  };
}

const ramps = (props: Prop[]): RampProp[] => props.filter((p): p is RampProp => p.kind === "ramp");
const park = (polygon: Vec2[]): Area => ({ kind: "park", polygon });

describe("longestAxis", () => {
  it("finds the long side of a rectangle", () => {
    const { angle, extent } = longestAxis(rect(0, 0, 40, 200));
    expect(angle).toBeCloseTo(Math.PI / 2);
    expect(extent).toBeCloseTo(200);
  });
});

describe("generateProps", () => {
  describe("with a long park", () => {
    const props = generateProps(site({ areas: sourced([park(rect(0, 0, 160, 50))]) }));

    it("places a ramp along its long axis", () => {
      const [ramp] = ramps(props);
      expect(ramp).toBeDefined();
      expect(Math.abs(Math.sin(ramp!.heading))).toBeLessThan(1e-3);
      expect(Math.abs(ramp!.position[0])).toBeLessThan(80);
      expect(ramp!.height / ramp!.length).toBeGreaterThan(0.15);
    });
  });

  describe("with a small park", () => {
    it("places no ramp", () => {
      const props = generateProps(site({ areas: sourced([park(rect(0, 0, 30, 30))]) }));
      expect(ramps(props)).toEqual([]);
    });
  });

  describe("without a clear run-up", () => {
    it("places no ramp", () => {
      const buildings = [
        { height: 10, base: 0, footprint: rect(-30, 0, 60, 60) },
        { height: 10, base: 0, footprint: rect(80, 0, 60, 60) },
      ];
      const props = generateProps(site({ areas: sourced([park(rect(0, 0, 100, 40))]), buildings }));
      expect(ramps(props)).toEqual([]);
    });
  });

  describe("with a long straight road", () => {
    const line = road([
      [-300, 0],
      [300, 0],
    ]);

    it("adds a kicker in a lane", () => {
      const [kicker] = ramps(generateProps(site({ roads: sourced([line]) })));
      expect(kicker).toMatchObject({ kind: "ramp", length: 6 });
      expect(Math.abs(kicker!.position[1])).toBeCloseTo(2);
      expect(Math.abs(kicker!.position[0])).toBeLessThan(270);
    });

    describe("when it is a bridge", () => {
      it("adds no kicker", () => {
        const bridge = { ...line, bridge: true };
        expect(ramps(generateProps(site({ roads: sourced([bridge]) })))).toEqual([]);
      });
    });

    describe("with a junction", () => {
      it("keeps the kicker clear of it", () => {
        const side = road([
          [0, 0],
          [0, 50],
        ]);
        const [kicker] = ramps(generateProps(site({ roads: sourced([line, side]) })));
        expect(Math.hypot(...kicker!.position)).toBeGreaterThanOrEqual(30);
      });
    });

    describe("with spawn points and a landmark", () => {
      it("keeps props away from them", () => {
        const spawnPoints: Vec2[] = Array.from({ length: 17 }, (_, i) => [-280 + i * 35, 0]);
        const landmarks = [{ id: "l", name: "L", position: [0, 0] as Vec2 }];
        const props = generateProps(site({ roads: sourced([line]), spawnPoints, landmarks }));
        expect(props.length).toBeGreaterThan(0);
        for (const prop of props) {
          const reach = propReach(prop);
          const near = (p: Vec2) => Math.hypot(p[0] - prop.position[0], p[1] - prop.position[1]);
          expect(near([0, 0])).toBeGreaterThanOrEqual(10 + reach);
          for (const spawn of spawnPoints)
            expect(near(spawn)).toBeGreaterThanOrEqual(CLEARANCE + reach);
        }
      });
    });
  });

  describe("with a plaza and a pedestrian street", () => {
    const plaza: Area = { kind: "plaza", polygon: rect(0, 200, 60, 40) };
    const street = road(
      [
        [-200, -100],
        [200, -100],
      ],
      { kind: "pedestrian", width: 6 },
    );
    const input = {
      areas: sourced([plaza, { ...plaza, polygon: rect(-200, 200, 50, 50) }]),
      roads: sourced([
        street,
        {
          ...street,
          points: [
            [-200, -300],
            [200, -300],
          ] as Vec2[],
        },
        road([
          [-300, 100],
          [300, 100],
        ]),
      ]),
    };
    const props = generateProps(site(input));

    it("puts market stalls in the plaza", () => {
      const stalls = props.filter((p) => p.kind === "stall");
      expect(stalls.length).toBeGreaterThan(0);
      for (const { position } of stalls.filter((s) => s.position[0] > -100)) {
        expect(Math.abs(position[0])).toBeLessThanOrEqual(30);
        expect(Math.abs(position[1] - 200)).toBeLessThanOrEqual(20);
      }
    });

    it("lines the street with bins and bollards", () => {
      const kinds = props.filter((p) => Math.abs(p.position[1] + 100) < 5).map((p) => p.kind);
      expect(kinds).toContain("bin");
      expect(kinds.filter((k) => k === "bollard")).toHaveLength(6);
    });

    it("keeps every smashable off the carriageway", () => {
      const avenue = road(
        [
          [0, -250],
          [0, 250],
        ],
        { kind: "major", width: 14 },
      );
      const lane = road(
        [
          [7, 50],
          [150, 50],
        ],
        { kind: "pedestrian", width: 6 },
      );
      const crossing = road(
        [
          [-153, -120],
          [147, -120],
        ],
        { kind: "pedestrian", width: 6 },
      );
      const placed = generateProps(site({ roads: sourced([avenue, lane, crossing]) })).filter(
        (p): p is SmashableProp => p.kind in SMASHABLE_RADIUS,
      );
      expect(placed.map((p) => p.kind)).toEqual(expect.arrayContaining(["bin", "bollard"]));
      for (const { kind, position } of placed) {
        expect(Math.abs(position[0])).toBeGreaterThanOrEqual(7 + SMASHABLE_RADIUS[kind]);
      }
    });

    it("is deterministic regardless of order", () => {
      const reversed = site({
        areas: [...input.areas].reverse(),
        roads: [...input.roads].reverse(),
      });
      expect(generateProps(reversed)).toEqual(props);
    });
  });
});
