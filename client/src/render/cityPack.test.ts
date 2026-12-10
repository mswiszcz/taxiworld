import { describe, expect, it } from "vitest";
import { BatchedMesh, MeshBasicMaterial } from "three";
import {
  CollisionWorld,
  decodeHeights,
  encodeHeights,
  type CityData,
  type CityEvent,
} from "@taxiworld/shared";
import { buildCityGeometry, type CitySurface } from "./cityGeometry.ts";
import { bakeCityPack, buildTransformedBatchedLayer, unpackCityPack } from "./cityPack.ts";
import { CITY_QUALITY } from "./cityQuality.ts";
import { ShutZones } from "./eventLayout.ts";
import { LONDON_LANDMARKS, planLandmarks } from "./landmarks.ts";
import { RADIUS } from "./scatter.ts";
import { exitRects, hazeRings, outskirtBlocks, blocksGeometry, setHaze } from "./skyline.ts";
import { waterExits, mainRiver } from "./river.ts";
import { placeStreetLife } from "./streetPlacement.ts";
import { meshHeight, waterSurfaceLevel } from "./terrainGeometry.ts";

function syntheticCity(): CityData {
  const cols = 40;
  const rows = 40;
  const cellSize = 10;
  return {
    id: "london",
    name: "Testville",
    attribution: "Test",
    origin: { lat: 51.5, lon: -0.1 },
    bounds: { minX: -180, minY: -180, maxX: 180, maxY: 180 },
    terrain: {
      cellSize,
      cols,
      rows,
      minX: -200,
      minY: -200,
      waterLevel: -2,
      heights: encodeHeights(new Float32Array(cols * rows)),
    },
    roads: [
      {
        kind: "major",
        width: 12,
        bridge: false,
        name: "High Street",
        points: [
          [-160, 0],
          [0, 0],
          [160, 0],
        ],
      },
      {
        kind: "minor",
        width: 8,
        bridge: false,
        name: "Side Lane",
        points: [
          [0, -160],
          [0, 0],
          [0, 160],
        ],
      },
    ],
    buildings: [
      {
        base: 0,
        height: 16,
        footprint: [
          [20, 20],
          [56, 20],
          [56, 48],
          [20, 48],
        ],
      },
      {
        base: 0,
        height: 12,
        footprint: [
          [-60, 20],
          [-24, 20],
          [-24, 44],
          [-60, 44],
        ],
      },
    ],
    areas: [
      {
        kind: "park",
        polygon: [
          [-140, -140],
          [-40, -140],
          [-40, -40],
          [-140, -40],
        ],
      },
      {
        kind: "water",
        polygon: [
          [-180, 120],
          [180, 120],
          [180, 175],
          [-180, 175],
        ],
      },
    ],
    landmarks: [],
    spawnPoints: [
      [10, 0],
      [-40, 0],
    ],
    props: [{ kind: "ramp", position: [80, 0], heading: 0, length: 8, width: 4, height: 2 }],
    perimeter: [],
    adSlots: [{ id: 1, kind: "wall", position: [38, 20], heading: -Math.PI / 2 }],
  };
}

describe("cityPack", () => {
  it("preserves geometry bounds, attributes, street life, and metadata across bake/unpack", () => {
    const city = syntheticCity();
    const world = new CollisionWorld(city);
    const heights = decodeHeights(city.terrain.heights);
    const grid = city.terrain;
    const surface: CitySurface = {
      waterfront: world.waterfront,
      surfaceHeight: (x, y) => meshHeight(grid, heights, x, y),
      terrainHeight: (x, y) => world.terrainHeight(x, y),
      deckHeight: (x, y) => world.groundHeight(x, y),
      waterLevel: (polygon) => waterSurfaceLevel(grid, heights, polygon, grid.waterLevel),
    };
    const plan = planLandmarks(city, LONDON_LANDMARKS, surface.surfaceHeight);
    const procedural = buildCityGeometry(city, surface, {
      hidden: plan.hidden,
      restyled: plan.restyled,
      cutouts: plan.cutouts,
      detail: CITY_QUALITY.desktop.detail,
    });
    const procItems = placeStreetLife(
      city,
      plan,
      world,
      new ShutZones([]),
      procedural,
      CITY_QUALITY.desktop.density,
      true,
    );

    const bytes = bakeCityPack(city, "desktop", "abc123hash");
    const copy = bytes.slice().buffer;
    const pack = unpackCityPack(copy);

    expect(pack.cityId).toBe(city.id);
    expect(pack.cityHash).toBe("abc123hash");
    expect(pack.quality).toBe("desktop");
    expect(pack.buildingChunks).toHaveLength(procedural.buildingChunks.length);
    expect(procedural.trims.length).toBeGreaterThan(0);
    expect(pack.trims).toHaveLength(procedural.trims.length);
    pack.trims.forEach((trim, i) => {
      const { piece, color, scale, ...nums } = procedural.trims[i]!;
      expect([trim.piece, trim.color]).toEqual([piece, color]);
      for (const [key, value] of Object.entries(nums))
        expect(trim[key as keyof typeof nums]).toBeCloseTo(value, 3);
      trim.scale.forEach((value, axis) => expect(value).toBeCloseTo(scale[axis]!, 3));
    });

    let procTris = 0;
    let packTris = 0;
    const procMin = [Infinity, Infinity, Infinity];
    const procMax = [-Infinity, -Infinity, -Infinity];
    const packMin = [Infinity, Infinity, Infinity];
    const packMax = [-Infinity, -Infinity, -Infinity];
    const procSurfaces = new Set<number>();
    const packSurfaces = new Set<number>();
    const procFacades = new Set<string>();
    const packFacades = new Set<string>();
    let procPavSum = 0;
    let packPavSum = 0;

    for (const chunk of procedural.buildingChunks) {
      const pos = chunk.getAttribute("position");
      const surf = chunk.getAttribute("wallSurface");
      const fac = chunk.getAttribute("facade");
      const pav = chunk.getAttribute("pavement");
      procTris += pos.count / 3;
      for (let i = 0; i < pos.count; i++) {
        procMin[0] = Math.min(procMin[0]!, pos.getX(i));
        procMin[1] = Math.min(procMin[1]!, pos.getY(i));
        procMin[2] = Math.min(procMin[2]!, pos.getZ(i));
        procMax[0] = Math.max(procMax[0]!, pos.getX(i));
        procMax[1] = Math.max(procMax[1]!, pos.getY(i));
        procMax[2] = Math.max(procMax[2]!, pos.getZ(i));
        procSurfaces.add(surf.getX(i));
        procFacades.add(`${fac.getX(i)},${fac.getY(i)}`);
        procPavSum += pav.getX(i);
      }
      chunk.dispose();
    }

    for (const { minX, minY, minZ, scale, geometry } of pack.buildingChunks) {
      const pos = geometry.getAttribute("position");
      const surf = geometry.getAttribute("wallSurface");
      const fac = geometry.getAttribute("facade");
      const pav = geometry.getAttribute("pavement");
      const idx = geometry.getIndex()!;
      expect(idx.array).toBeInstanceOf(Uint16Array);
      packTris += idx.count / 3;
      for (let i = 0; i < pos.count; i++) {
        const x = minX + pos.getX(i) * scale;
        const y = minY + pos.getY(i) * scale;
        const z = minZ + pos.getZ(i) * scale;
        packMin[0] = Math.min(packMin[0]!, x);
        packMin[1] = Math.min(packMin[1]!, y);
        packMin[2] = Math.min(packMin[2]!, z);
        packMax[0] = Math.max(packMax[0]!, x);
        packMax[1] = Math.max(packMax[1]!, y);
        packMax[2] = Math.max(packMax[2]!, z);
        packSurfaces.add(surf.getX(i));
        packFacades.add(`${fac.getX(i)},${fac.getY(i)}`);
      }
      for (let i = 0; i < idx.count; i++) {
        packPavSum += pav.getX(idx.getX(i));
      }
      geometry.dispose();
    }

    expect(packTris).toBe(procTris);
    expect(packPavSum).toBeCloseTo(procPavSum, 1);
    for (let k = 0; k < 3; k++) {
      expect(Math.abs(packMin[k]! - procMin[k]!)).toBeLessThanOrEqual(0.005);
      expect(Math.abs(packMax[k]! - procMax[k]!)).toBeLessThanOrEqual(0.005);
    }
    expect(packSurfaces).toEqual(procSurfaces);
    expect(packFacades).toEqual(procFacades);
    expect(pack.drawnTops).toEqual(procedural.drawnTops);
    expect(pack.wallAdMounts).toEqual(procedural.wallAdMounts);
    expect(pack.riverMask).toBeDefined();
    expect(pack.batches.terrain?.length).toBeGreaterThan(0);
    expect(pack.batches.roads?.length).toBeGreaterThan(0);
    expect(pack.singles.ramps).toBeDefined();
    expect(pack.singles.ramps!.groups).toEqual(procedural.ramps!.groups);
    expect(pack.singles.water).toBeDefined();
    expect(pack.outskirtsChunks.length).toBeGreaterThan(0);

    const river = mainRiver(city.areas);
    const exits = exitRects(
      river ? waterExits(river.polygon, city.bounds) : [],
      city.bounds,
      CITY_QUALITY.desktop.outskirts,
    );
    const procOutskirts = blocksGeometry(
      outskirtBlocks(city.bounds, CITY_QUALITY.desktop.outskirts, exits),
      surface.surfaceHeight,
      CITY_QUALITY.desktop.outskirtRoofs,
    )!;
    setHaze(procOutskirts, city.bounds, CITY_QUALITY.desktop.outskirts);
    const procOutTris =
      (procOutskirts.getIndex()?.count ?? procOutskirts.getAttribute("position").count) / 3;
    let packOutTris = 0;
    for (const { geometry } of pack.outskirtsChunks) {
      const idx = geometry.getIndex()!;
      expect(idx.array).toBeInstanceOf(Uint16Array);
      expect(geometry.getAttribute("haze")).toBeDefined();
      expect(geometry.getAttribute("wallSurface")).toBeDefined();
      expect(geometry.getAttribute("facade")).toBeDefined();
      packOutTris += idx.count / 3;
      geometry.dispose();
    }
    procOutskirts.dispose();
    expect(packOutTris).toBe(procOutTris);
    void hazeRings;
    expect(pack.streetItems).toHaveLength(procItems.length);
    for (let i = 0; i < procItems.length; i++) {
      const actual = pack.streetItems[i]!;
      const expected = procItems[i]!;
      expect(actual.kind).toBe(expected.kind);
      expect(actual.signal).toEqual(expected.signal);
      expect(actual.position[0]).toBeCloseTo(expected.position[0], 4);
      expect(actual.position[1]).toBeCloseTo(expected.position[1], 4);
      expect(actual.heading).toBeCloseTo(expected.heading, 4);
    }

    const closedEvent: CityEvent = {
      kind: "protest",
      street: "High Street",
      path: [
        [-40, 0],
        [40, 0],
      ],
      roadWidth: 12,
      ends: [
        { kind: "blockade", position: [-40, 0], heading: 0, width: 12 },
        { kind: "blockade", position: [40, 0], heading: 0, width: 12 },
      ],
      obstacles: [],
    };
    const shut = new ShutZones([closedEvent]);
    const filtered = pack.streetItems.filter(
      (item) => !shut.contains(item.position[0], item.position[1], RADIUS[item.kind]),
    );
    expect(
      filtered.every(
        (item) => !shut.contains(item.position[0], item.position[1], RADIUS[item.kind]),
      ),
    ).toBe(true);
  });

  it("batches unpacked building chunks into a single BatchedMesh preserving Float16 pavement", () => {
    const city = syntheticCity();
    const bytes = bakeCityPack(city, "phone", "batch-test");
    const pack = unpackCityPack(bytes.buffer as ArrayBuffer);
    expect(pack.buildingChunks.length).toBeGreaterThan(0);

    const material = new MeshBasicMaterial();
    const batch = buildTransformedBatchedLayer(pack.buildingChunks, material);
    expect(batch).toBeInstanceOf(BatchedMesh);
    expect(batch.instanceCount).toBe(pack.buildingChunks.length);
    const pav = batch.geometry.getAttribute("pavement") as
      { isFloat16BufferAttribute?: boolean } | undefined;
    expect(pav?.isFloat16BufferAttribute).toBe(true);

    batch.dispose();
    material.dispose();
  });
});
