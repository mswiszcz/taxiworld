import { describe, expect, it } from "vitest";
import londonJson from "../data/london.json" with { type: "json" };
import type { CityData, Road, Vec2 } from "./city.ts";
import { CITY_HOTSPOTS, type CityId } from "./constants.ts";
import { applyDistrict, districtVisualCity, packLevelId, type DistrictId } from "./districts.ts";
import { dropoffPoints } from "./dropoff.ts";
import { innerRect, insidePerimeter, perimeterLines, uncoveredCrossings } from "./perimeter.ts";
import { CollisionWorld, pointInPolygon } from "./physics.ts";
import { RoadGraph } from "./roadGraph.ts";
import { throughRiver } from "./waterfront.ts";

const london = londonJson as unknown as CityData;

const DISTRICTS: DistrictId[] = ["london-westminster", "london-covent-garden", "london-soho"];

function segmentMidpoints(lines: readonly Vec2[][]): Vec2[] {
  return lines.flatMap((line) =>
    line.slice(1).map((b, i): Vec2 => {
      const a = line[i]!;
      return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    }),
  );
}

function road(points: Vec2[], extra: Partial<Road> = {}): Road {
  return { kind: "minor", width: 6, bridge: false, points, ...extra };
}

function syntheticCity(extra: Partial<CityData> = {}): CityData {
  return {
    id: "london",
    name: "London",
    attribution: "",
    origin: { lat: 51.4985, lon: -0.1305 },
    bounds: { minX: -200, minY: -200, maxX: 1200, maxY: 1200 },
    roads: [],
    buildings: [],
    areas: [],
    landmarks: [],
    spawnPoints: [],
    terrain: { cellSize: 1, cols: 0, rows: 0, minX: 0, minY: 0, waterLevel: 0, heights: "" },
    props: [],
    perimeter: [],
    adSlots: [],
    ...extra,
  };
}

describe("perimeterLines", () => {
  it("clips hoarding out of buildings and water", () => {
    const bounds = { minX: 0, minY: 0, maxX: 100, maxY: 100 };
    const rect = innerRect(bounds);
    const building: Vec2[] = [
      [40, 0],
      [60, 0],
      [60, 10],
      [40, 10],
    ];
    const water: Vec2[] = [
      [90, 40],
      [100, 40],
      [100, 60],
      [90, 60],
    ];
    const blockades = [
      { kind: "blockade" as const, position: [50, 95] as Vec2, heading: -Math.PI / 2, width: 20 },
    ];
    const lines = perimeterLines(rect, blockades, [water], [{ footprint: building }]);
    expect(lines.length).toBeGreaterThan(0);
    for (const [x, y] of segmentMidpoints(lines)) {
      expect(pointInPolygon(x, y, building)).toBe(false);
      expect(pointInPolygon(x, y, water)).toBe(false);
    }
    const south = lines.filter((line) => line.every(([, y]) => y === bounds.minY + 5));
    for (const line of south) {
      for (const point of line) expect(point[0]! < 39.7 || point[0]! > 60.3).toBe(true);
    }
  });
});

describe("applyDistrict", () => {
  it("returns the base city for a public city", () => {
    expect(applyDistrict(london, "london")).toBe(london);
  });

  it("memoizes repeated calls for the same base and district", () => {
    const base = syntheticCity();
    const first = applyDistrict(base, "london-westminster");
    expect(applyDistrict(base, "london-westminster")).toBe(first);
  });

  it("seals crossings, drops outside roads and preserves bridge endpoints", () => {
    const base = syntheticCity({
      roads: [
        road([
          [-100, 100],
          [300, 100],
        ]),
        road(
          [
            [-100, 2000],
            [300, 2000],
          ],
          { name: "outside" },
        ),
        road(
          [
            [100, -100],
            [100, 2000],
          ],
          { bridge: true, name: "bridge" },
        ),
      ],
    });
    const derived = applyDistrict(base, "london-westminster");
    expect(uncoveredCrossings(derived)).toEqual([]);
    expect(derived.roads.some((r) => r.name === "outside")).toBe(false);
    const bridge = derived.roads.find((r) => r.bridge);
    expect(bridge).toBeDefined();
    expect(bridge!.points[0]).toEqual([100, -100]);
    expect(bridge!.points.at(-1)).toEqual([100, 2000]);
  });

  it("preserves the waterfront via sourceBounds while clamping to derived bounds", () => {
    const river: Vec2[] = [
      [-200, -200],
      [1200, -200],
      [1200, -260],
      [-200, -260],
    ];
    const base = syntheticCity({
      areas: [{ kind: "water", polygon: river }],
      roads: [
        road([
          [-100, 100],
          [300, 100],
        ]),
      ],
    });
    const derived = applyDistrict(base, "london-westminster");
    expect(derived.sourceBounds).toEqual(base.bounds);
    expect(throughRiver(derived.areas, derived.sourceBounds!)).toBeDefined();
    const world = new CollisionWorld(derived);
    expect(world.bounds).toEqual(derived.bounds);
    expect(world.waterfront).toBeDefined();
    expect(world.waterfront!.bounds).toEqual(derived.sourceBounds);
  });
});

describe("applyDistrict on london", () => {
  it("gives every hotspot a dropoff", () => {
    for (const id of DISTRICTS) {
      const derived = applyDistrict(london, id);
      const world = new CollisionWorld(derived);
      const graph = new RoadGraph(derived.roads, (x, y, r) => world.isBlocked(x, y, r));
      const dropoffs = dropoffPoints(derived, world, graph);
      const indexById = new Map(derived.landmarks.map((landmark, i) => [landmark.id, i]));
      for (const hotspot of CITY_HOTSPOTS[id as CityId]) {
        const index = indexById.get(hotspot);
        expect(index, `${id} hotspot ${hotspot}`).toBeDefined();
        expect(dropoffs[index!], `${id} hotspot ${hotspot}`).not.toBeNull();
      }
    }
  });

  for (const id of DISTRICTS) {
    describe(id, () => {
      it("seals every road crossing", () => {
        const derived = applyDistrict(london, id);
        expect(uncoveredCrossings(derived)).toEqual([]);
      });

      it("keeps hoarding midpoints out of buildings and water", () => {
        const derived = applyDistrict(london, id);
        const water = derived.areas.filter((a) => a.kind === "water").map((a) => a.polygon);
        for (const [x, y] of segmentMidpoints(derived.perimeter)) {
          for (const building of derived.buildings) {
            expect(pointInPolygon(x, y, building.footprint)).toBe(false);
          }
          for (const polygon of water) {
            expect(pointInPolygon(x, y, polygon)).toBe(false);
          }
        }
      });

      it("keeps every hotspot landmark", () => {
        const derived = applyDistrict(london, id);
        const held = new Set(derived.landmarks.map((landmark) => landmark.id));
        for (const hotspot of CITY_HOTSPOTS[id as CityId]) expect(held.has(hotspot)).toBe(true);
      });

      it("keeps spawn points inside the perimeter", () => {
        const derived = applyDistrict(london, id);
        expect(derived.spawnPoints.length).toBeGreaterThan(0);
        for (const [x, y] of derived.spawnPoints) {
          expect(insidePerimeter(derived.bounds, x, y)).toBe(true);
        }
      });
    });
  }
});

describe("packLevelId and districtVisualCity", () => {
  it("routes london-westminster to its own compact pack while mapping other districts to london", () => {
    expect(packLevelId("london-westminster")).toBe("london-westminster");
    expect(packLevelId("london-soho")).toBe("london");
    expect(packLevelId("london")).toBe("london");
    expect(packLevelId("school")).toBe("school");
  });

  it("crops london-westminster visuals substantially while keeping landmarks and Thames water", () => {
    const visual = districtVisualCity(london, "london-westminster");
    expect(visual).toBe(districtVisualCity(london, "london-westminster"));
    expect(visual.buildings.length).toBeLessThan(london.buildings.length * 0.5);
    expect(visual.roads.length).toBeLessThan(london.roads.length * 0.6);
    expect(visual.landmarks.some((l) => l.id === "big-ben")).toBe(true);
    expect(visual.areas.some((a) => a.kind === "water")).toBe(true);
  });
});
