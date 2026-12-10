import { describe, expect, it } from "vitest";
import { Color, type BufferGeometry } from "three";
import type { Area } from "@taxiworld/shared";
import {
  NODE_PARK,
  NODE_WATER,
  bankDistance,
  buildTerrainGeometry,
  classifyNodes,
  createWaterLevel,
  meshHeight,
  waterSurfaceLevel,
} from "./terrainGeometry.ts";
import { hazeRings, setHaze } from "./skyline.ts";

const grid = { cellSize: 10, cols: 3, rows: 3, minX: 0, minY: 0 };
const heights = Float32Array.from([0, 1, 2, 3, 4, 5, 6, 7, 8]);

function square(x0: number, y0: number, x1: number, y1: number): [number, number][] {
  return [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ];
}

function vertex(geometry: BufferGeometry, index: number): [number, number, number] {
  const position = geometry.getAttribute("position");
  return [position.getX(index), position.getY(index), position.getZ(index)];
}

function colorAt(geometry: BufferGeometry, index: number): Color {
  const color = geometry.getAttribute("color");
  return new Color(color.getX(index), color.getY(index), color.getZ(index));
}

describe("buildTerrainGeometry", () => {
  const geometry = buildTerrainGeometry(grid, heights, []);

  it("emits one vertex per grid node", () => {
    expect(geometry.getAttribute("position").count).toBe(9);
  });

  it("emits two triangles per cell", () => {
    expect(geometry.index!.count / 3).toBe(8);
  });

  it("raises nodes to their heights", () => {
    expect(vertex(geometry, 5)).toEqual([20, 5, -10]);
  });

  it("faces upward", () => {
    const normal = geometry.getAttribute("normal");
    for (let i = 0; i < normal.count; i++) expect(normal.getY(i)).toBeGreaterThan(0);
  });

  describe("with a skirt", () => {
    const skirted = buildTerrainGeometry(grid, heights, [], [100]);

    it("adds a ring of vertices", () => {
      expect(skirted.getAttribute("position").count).toBe(25);
    });

    it("extends the edge height outward", () => {
      expect(vertex(skirted, 0)).toEqual([-100, 0, 100]);
      expect(vertex(skirted, 24)).toEqual([120, 8, -120]);
    });
  });

  describe("with a park", () => {
    const park: Area = { kind: "park", polygon: square(-1, -1, 11, 11) };
    const painted = buildTerrainGeometry(grid, heights, [park]);

    it("paints park nodes green", () => {
      const green = colorAt(painted, 0);
      expect(green.g).toBeGreaterThan(green.r);
    });

    it("leaves other nodes as paving", () => {
      expect(colorAt(painted, 8).equals(colorAt(geometry, 8))).toBe(true);
    });
  });

  describe("with a plaza", () => {
    const plaza: Area = { kind: "plaza", polygon: square(-1, -1, 11, 11) };
    const painted = buildTerrainGeometry(grid, heights, [plaza]);
    const surface = (g: BufferGeometry, i: number) =>
      Array.from({ length: 4 }, (_, k) => g.getAttribute("surface").getComponent(i, k));

    it("paves plaza nodes like the pavement", () => {
      expect(colorAt(painted, 0).equals(colorAt(geometry, 8))).toBe(true);
      expect(surface(painted, 0)).toEqual(surface(geometry, 8));
    });
  });

  describe("with water nearby", () => {
    it("darkens the bank", () => {
      const pond: Area = { kind: "water", polygon: square(-1, -1, 1, 1) };
      const banked = buildTerrainGeometry(grid, heights, [pond]);
      expect(colorAt(banked, 1).getHSL({ h: 0, s: 0, l: 0 }).l).toBeLessThan(
        colorAt(geometry, 1).getHSL({ h: 0, s: 0, l: 0 }).l,
      );
    });
  });
});

describe("classifyNodes", () => {
  it("lets water win over parks", () => {
    const areas: Area[] = [
      { kind: "park", polygon: square(-1, -1, 21, 21) },
      { kind: "water", polygon: square(-1, -1, 1, 1) },
    ];
    const classes = classifyNodes(grid, areas);
    expect(classes[0]).toBe(NODE_WATER);
    expect(classes[4]).toBe(NODE_PARK);
  });
});

describe("bankDistance", () => {
  it("counts cells to the nearest water", () => {
    const classes = classifyNodes(grid, [{ kind: "water", polygon: square(-1, -1, 1, 1) }]);
    expect(Array.from(bankDistance(grid, classes))).toEqual([0, 1, 2, 1, 1, 2, 2, 2, 2]);
  });
});

describe("waterSurfaceLevel", () => {
  it("is the lowest node inside", () => {
    expect(waterSurfaceLevel(grid, heights, square(5, 5, 25, 25), 99)).toBe(4);
  });

  describe("without nodes inside", () => {
    it("uses the fallback", () => {
      expect(waterSurfaceLevel(grid, heights, square(1, 1, 2, 2), 99)).toBe(99);
    });
  });
});

describe("createWaterLevel", () => {
  it("raises plaza fountain basins cleanly above uphill perimeter terrain while leaving open water unchanged", () => {
    const plaza: Area = { kind: "plaza", polygon: square(0, 0, 20, 20) };
    const basin: Area = { kind: "water", polygon: square(6, 6, 16, 16) };
    const lake: Area = { kind: "water", polygon: square(0, 0, 20, 20) };
    const basinResolver = createWaterLevel(grid, heights, [plaza, basin], 99);
    const lakeResolver = createWaterLevel(grid, heights, [lake], 99);
    // Corner (16, 16) sits around h=5.8 on sloped grid vs min inside ~3.6; basin level sits cleanly above maxGround.
    expect(basinResolver(basin.polygon)).toBeGreaterThan(5.0);
    expect(lakeResolver(lake.polygon)).toBe(0);
  });

  it("raises interior paved basins without a plaza area while leaving park ponds low", () => {
    const basin: Area = { kind: "water", polygon: square(6, 6, 16, 16) };
    const park: Area = { kind: "park", polygon: square(0, 0, 20, 20) };
    const urbanResolver = createWaterLevel(grid, heights, [basin], 99);
    const parkResolver = createWaterLevel(grid, heights, [park, basin], 99);
    expect(urbanResolver(basin.polygon)).toBeGreaterThan(meshHeight(grid, heights, 16, 16));
    expect(parkResolver(basin.polygon)).toBeLessThan(5.0);
  });
});

describe("meshHeight", () => {
  it("matches node heights", () => {
    expect(meshHeight(grid, heights, 10, 20)).toBe(7);
  });

  it("is planar inside a triangle", () => {
    expect(meshHeight(grid, heights, 7, 2)).toBeCloseTo(0.7 + 0.2 * 3);
  });

  it("lies on the rendered diagonal", () => {
    expect(meshHeight(grid, heights, 5, 5)).toBeCloseTo((0 + 4) / 2);
  });

  describe("when outside the grid", () => {
    it("clamps to the edge", () => {
      expect(meshHeight(grid, heights, 500, -40)).toBe(2);
    });
  });
});

describe("buildTerrainGeometry skirt rings", () => {
  const skirted = buildTerrainGeometry(grid, heights, [], [40, 100]);

  it("adds one ring per offset", () => {
    expect(skirted.getAttribute("position").count).toBe(49);
  });

  it("places rings at their offsets", () => {
    expect(vertex(skirted, 0)).toEqual([-100, 0, 100]);
    expect(vertex(skirted, 8)).toEqual([-40, 0, 40]);
    expect(vertex(skirted, 48)).toEqual([120, 8, -120]);
  });
});

describe("ground haze on a skirted terrain", () => {
  const bounds = { minX: 0, minY: 0, maxX: 20, maxY: 20 };
  const band = 300;
  const ground = buildTerrainGeometry(grid, heights, [], [...hazeRings(band), 900]);
  setHaze(ground, bounds, band);
  const position = ground.getAttribute("position");
  const haze = ground.getAttribute("haze");
  const vertices = Array.from({ length: position.count }, (_, i) => ({
    x: position.getX(i),
    y: -position.getZ(i),
    haze: haze.getX(i),
  }));
  const inside = ({ x, y }: { x: number; y: number }) =>
    x >= bounds.minX && x <= bounds.maxX && y >= bounds.minY && y <= bounds.maxY;

  it("stays clear inside the play area", () => {
    expect(vertices.filter(inside).map((v) => v.haze)).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0]);
  });

  it("rises ring by ring outside it", () => {
    const east = vertices
      .filter(({ y, x }) => y === 10 && x > bounds.maxX)
      .sort((a, b) => a.x - b.x)
      .map((v) => v.haze);
    expect(east.length).toBeGreaterThan(5);
    expect(east.at(-1)).toBeGreaterThan(0.85);
    east.slice(1).forEach((value, k) => expect(value).toBeGreaterThanOrEqual(east[k]!));
    expect(east.slice(1, -1).every((value, k) => value > east[k]!)).toBe(true);
  });
});
