import {
  CARS,
  CollisionWorld,
  SMASHABLE_RADIUS,
  TICK_DT,
  createCarState,
  pointInPolygon,
  stepCar,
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
  heightAt?: (x: number, y: number) => number;
}

const sourced = <T>(items: T[]): Sourced<T>[] => items.map((item, i) => ({ item, osmId: i + 1 }));

function site(input: SiteInput): PropSite {
  const roads = input.roads ?? [];
  const areas = input.areas ?? [];
  const { isClear, isAirClear } = createSiteChecks({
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
    isAirClear,
    ...(input.heightAt ? { heightAt: input.heightAt } : {}),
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
  describe("with a sloped downhill park", () => {
    const polygon = rect(0, 0, 160, 50);
    const props = generateProps(
      site({
        areas: sourced([park(polygon)]),
        heightAt: (x) => -0.08 * x,
      }),
    );

    it("places a styled park ramp aimed downhill wholly inside the park", () => {
      const [ramp] = ramps(props);
      expect(ramp).toBeDefined();
      expect(ramp!.style).toBe("park");
      expect(Math.cos(ramp!.heading)).toBeGreaterThan(0.95);
      expect(Math.abs(ramp!.position[0])).toBeLessThan(80);
      expect(ramp!.height / ramp!.length).toBeGreaterThan(0.15);
      const cos = Math.cos(ramp!.heading);
      const sin = Math.sin(ramp!.heading);
      for (const u of [-ramp!.length / 2, ramp!.length / 2]) {
        for (const v of [-ramp!.width / 2, ramp!.width / 2]) {
          const cx = ramp!.position[0] + u * cos - v * sin;
          const cy = ramp!.position[1] + u * sin + v * cos;
          expect(pointInPolygon(cx, cy, polygon)).toBe(true);
        }
      }
    });
  });

  describe("with a flat isolated park", () => {
    it("places no pointless ramp", () => {
      const props = generateProps(site({ areas: sourced([park(rect(0, 0, 160, 50))]) }));
      expect(ramps(props)).toEqual([]);
    });
  });

  describe("with a plaza and splash pool", () => {
    it("aims a plaza ramp across a small splash pool toward dry ground", () => {
      const plaza = rect(0, 0, 140, 60);
      const pool: Area = { kind: "water", polygon: rect(0, 0, 6, 3.2) };
      const [ramp] = ramps(
        generateProps(
          site({
            areas: sourced([{ kind: "plaza", polygon: plaza }, pool]),
          }),
        ),
      );
      expect(ramp).toBeDefined();
      expect(ramp!.style).toBe("plaza");
      // Lip aims toward the pool centre at [0, 0]
      const toPoolX = -ramp!.position[0];
      const toPoolY = -ramp!.position[1];
      const dot = toPoolX * Math.cos(ramp!.heading) + toPoolY * Math.sin(ramp!.heading);
      expect(dot).toBeGreaterThan(0);
    });

    it("refuses to launch a plaza ramp into a solid fountain monument", () => {
      const plaza = rect(0, 0, 140, 60);
      const fountain: Area = { kind: "water", polygon: rect(0, 0, 16, 16) };
      const generated = ramps(
        generateProps(
          site({
            areas: sourced([{ kind: "plaza", polygon: plaza }, fountain]),
          }),
        ),
      );
      expect(generated).toEqual([]);
    });
  });

  describe("with a park beside a cross street", () => {
    it("places a styled park ramp launching toward the street", () => {
      const polygon = rect(0, 0, 120, 40);
      const street = road([
        [45, -100],
        [45, 100],
      ]);
      const [ramp] = ramps(
        generateProps(site({ areas: sourced([park(polygon)]), roads: sourced([street]) })),
      );
      expect(ramp).toBeDefined();
      expect(ramp!.style).toBe("park");
      expect(Math.cos(ramp!.heading)).toBeGreaterThan(0.95);
    });

    it("rejects launching across the street into a building wall right after landing", () => {
      const polygon = rect(0, 0, 120, 40);
      const street = road([
        [45, -100],
        [45, 100],
      ]);
      const wall = { height: 14, base: 0, footprint: rect(75, 0, 20, 120) };
      const placed = ramps(
        generateProps(
          site({
            areas: sourced([park(polygon)]),
            roads: sourced([street]),
            buildings: [wall],
          }),
        ),
      );
      expect(placed.some((r) => Math.cos(r.heading) > 0.5)).toBe(false);
    });
  });

  describe("with a large sloped park holding multiple ramps", () => {
    it("deconflicts ramp corridors so no jump launches into another ramp wall", () => {
      const polygon = rect(0, 0, 240, 160);
      const areas = sourced([park(polygon)]);
      const placed = ramps(
        generateProps(
          site({
            areas,
            heightAt: (x) => -0.08 * x,
          }),
        ),
      );
      expect(placed.length).toBeGreaterThanOrEqual(2);

      const terrain = {
        minX: bounds.minX,
        minY: bounds.minY,
        cellSize: 8,
        cols: 126,
        rows: 126,
        waterLevel: -10,
        heights: Buffer.from(
          new Int16Array(
            Array.from({ length: 126 * 126 }, (_, idx) => {
              const col = idx % 126;
              const x = bounds.minX + col * 8;
              return Math.round(-0.08 * x * 10);
            }),
          ).buffer,
        ).toString("base64"),
      };
      const world = new CollisionWorld({
        bounds,
        buildings: [],
        areas: areas.map((a) => a.item),
        roads: [],
        terrain,
        props: placed,
      });

      for (const ramp of placed) {
        const cos = Math.cos(ramp.heading);
        const sin = Math.sin(ramp.heading);
        const car = createCarState(
          [ramp.position[0] - 26 * cos, ramp.position[1] - 26 * sin],
          ramp.heading,
          world,
        );
        car.vx = 30 * cos;
        car.vy = 30 * sin;
        let launched = false;
        let landed = false;
        let landAlong = 0;
        let rolledOut = 0;
        for (let tick = 0; tick < 180; tick++) {
          const step = stepCar(
            car,
            { throttle: 0.15, steer: 0, handbrake: false, nitro: false },
            CARS.cabbie,
            world,
            TICK_DT,
          );
          expect(step.hitWall).toBe(false);
          expect(step.splashed).toBe(false);
          const along = (car.x - ramp.position[0]) * cos + (car.y - ramp.position[1]) * sin;
          if (step.launched && !launched) launched = true;
          if (step.landed && launched && !landed) {
            landed = true;
            landAlong = along;
          }
          if (landed) {
            rolledOut = along - landAlong;
            if (rolledOut >= 20) break;
          }
        }
        expect(launched).toBe(true);
        expect(landed).toBe(true);
        expect(rolledOut).toBeGreaterThanOrEqual(20);
      }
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

  describe("with a long major straightaway", () => {
    const line = road(
      [
        [-300, 0],
        [300, 0],
      ],
      { kind: "major" },
    );

    it("adds a centered full-width speed bump on the carriageway", () => {
      const [bump] = ramps(generateProps(site({ roads: sourced([line]) })));
      expect(bump).toMatchObject({ kind: "ramp", style: "bump", length: 8, width: 7 });
      expect(bump!.height).toBeGreaterThanOrEqual(1.25);
      expect(bump!.position[1]).toBe(0);
      expect(Math.abs(bump!.position[0])).toBeLessThan(270);
    });

    describe("when it is a bridge", () => {
      it("adds no speed bump", () => {
        const bridge = { ...line, bridge: true };
        expect(ramps(generateProps(site({ roads: sourced([bridge]) })))).toEqual([]);
      });
    });

    describe("with a junction", () => {
      it("keeps the speed bump clear of it", () => {
        const side = road([
          [0, 0],
          [0, 50],
        ]);
        const [bump] = ramps(generateProps(site({ roads: sourced([line, side]) })));
        expect(Math.hypot(...bump!.position)).toBeGreaterThanOrEqual(30);
      });
    });

    describe("with a T-junction wall past the end of the block", () => {
      it("places no speed bump when jumping would hit the far wall", () => {
        const shortAvenue = road(
          [
            [-35, 0],
            [35, 0],
          ],
          { kind: "major" },
        );
        const farWall = { height: 14, base: 0, footprint: rect(55, 0, 20, 80) };
        expect(
          ramps(generateProps(site({ roads: sourced([shortAvenue]), buildings: [farWall] }))),
        ).toEqual([]);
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

  describe("with a downhill minor street and a flat minor street", () => {
    const lane = road([
      [-100, 0],
      [100, 0],
    ]);

    it("places a bump on the upper hill of a steep street and none on a flat street", () => {
      const [bump] = ramps(
        generateProps(
          site({
            roads: sourced([lane]),
            heightAt: (x) => -0.09 * x,
          }),
        ),
      );
      expect(bump).toMatchObject({ kind: "ramp", style: "bump" });
      expect(bump!.position[0]).toBeLessThan(0);
      expect(ramps(generateProps(site({ roads: sourced([lane]) })))).toEqual([]);
    });

    it("places a bump beside a pedestrian crossing on a minor street", () => {
      const crossed = road(
        [
          [-100, 0],
          [100, 0],
        ],
        { crossings: [100] },
      );
      const [bump] = ramps(generateProps(site({ roads: sourced([crossed]) })));
      expect(bump).toMatchObject({ kind: "ramp", style: "bump" });
      expect(Math.abs(bump!.position[0])).toBeLessThanOrEqual(12);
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

    it("places bollards at minor dead-end forecourts", () => {
      const mainRoad = road(
        [
          [-200, -100],
          [-200, 100],
        ],
        { kind: "major", width: 12 },
      );
      const culdesac = road(
        [
          [-200, 0],
          [-120, 0],
        ],
        { kind: "minor", width: 8, deadEnd: true },
      );
      const placed = generateProps(site({ roads: sourced([mainRoad, culdesac]) })).filter(
        (p) => p.kind === "bollard",
      );
      expect(placed).toHaveLength(3);
      for (const bollard of placed) {
        expect(bollard.position[0]).toBeGreaterThan(-120 + 4);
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
