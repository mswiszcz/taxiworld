import { describe, expect, it } from "vitest";
import type { BufferGeometry } from "three";
import {
  CollisionWorld,
  encodeHeights,
  type CityData,
  type Road,
  type Vec2,
} from "@taxiworld/shared";
import { buildCityGeometry, type CitySurface } from "./cityGeometry.ts";
import { SpatialGrid } from "./cityMath.ts";
import { DECK_SINK } from "./roadSink.ts";
import { buildTerrainGeometry } from "./terrainGeometry.ts";
import { scatterStreetLife } from "./scatter.ts";
import { emptyScatterCity, openWorld } from "./scatterWorlds.ts";
import { pointInPolygon } from "@taxiworld/shared";

type Fixture = Pick<CityData, "buildings" | "roads" | "areas">;

const DECK_TOP = -DECK_SINK;
const ABUTMENT = 16;
const PARAPET_END = 1;
const flat: CitySurface = {
  surfaceHeight: () => 0,
  terrainHeight: () => 0,
  deckHeight: () => 0,
  waterLevel: () => 0,
};

function major(points: Vec2[], bridge = false, width = 10): Road {
  return { kind: "major", width, bridge, points };
}

function walk(points: Vec2[]): Road {
  return { kind: "pedestrian", width: 4, bridge: false, points };
}

function square(x: number, y: number, size: number): Vec2[] {
  return [
    [x, y],
    [x + size, y],
    [x + size, y + size],
    [x, y + size],
  ];
}

function points(
  geometry: BufferGeometry,
): [x: number, height: number, y: number, asphalt: boolean][] {
  const position = geometry.getAttribute("position");
  const surface = geometry.getAttribute("surface");
  return Array.from({ length: position.count }, (_, i) => [
    position.getX(i),
    position.getY(i),
    -position.getZ(i),
    surface.getX(i) > 0.99,
  ]);
}

function asphaltCover(geometry: BufferGeometry): (x: number, y: number) => boolean {
  const position = geometry.getAttribute("position");
  const surface = geometry.getAttribute("surface");
  const index = geometry.getIndex();
  const count = index ? index.count : position.count;
  const grid = new SpatialGrid<number[]>(4);
  for (let k = 0; k < count; k += 3) {
    const corners = [0, 1, 2].map((o) => (index ? index.getX(k + o) : k + o));
    if (!corners.every((v) => surface.getX(v) > 0.99)) continue;
    const t = corners.flatMap((v) => [position.getX(v), -position.getZ(v)]);
    grid.insertBox(
      Math.min(t[0]!, t[2]!, t[4]!),
      Math.min(t[1]!, t[3]!, t[5]!),
      Math.max(t[0]!, t[2]!, t[4]!),
      Math.max(t[1]!, t[3]!, t[5]!),
      t,
    );
  }
  const side = (t: number[], a: number, b: number, x: number, y: number) =>
    (t[b]! - t[a]!) * (y - t[a + 1]!) - (t[b + 1]! - t[a + 1]!) * (x - t[a]!);
  return (x, y) => {
    let inside = false;
    grid.forEachNear(x, y, 0, (t) => {
      const s = [side(t, 0, 2, x, y), side(t, 2, 4, x, y), side(t, 4, 0, x, y)];
      if (s.every((v) => v >= 0) || s.every((v) => v <= 0)) inside = true;
    });
    return inside;
  };
}

function bridgeCity(
  bank: (x: number, y: number) => number,
  approachWidth = 10,
): {
  world: CollisionWorld;
  surface: CitySurface;
  bridges: BufferGeometry;
} {
  const cols = 101;
  const heights = Array.from({ length: cols * cols }, (_, i) =>
    bank(-200 + (i % cols) * 4, -200 + Math.floor(i / cols) * 4),
  );
  const city: Fixture = {
    buildings: [],
    areas: [],
    roads: [
      major(
        [
          [-80, 0],
          [10, 0],
        ],
        false,
        approachWidth,
      ),
      major(
        [
          [10, 0],
          [190, 0],
        ],
        true,
      ),
      major([
        [190, 0],
        [280, 0],
      ]),
    ],
  };
  const world = new CollisionWorld({
    ...city,
    bounds: { minX: -200, minY: -200, maxX: 200, maxY: 200 },
    terrain: {
      cellSize: 4,
      cols,
      rows: cols,
      minX: -200,
      minY: -200,
      waterLevel: 0,
      heights: encodeHeights(heights),
    },
  });
  const surface: CitySurface = {
    surfaceHeight: (x, y) => world.terrainHeight(x, y),
    terrainHeight: (x, y) => world.terrainHeight(x, y),
    deckHeight: (x, y) => world.groundHeight(x, y),
    waterLevel: () => 0,
  };
  return { world, surface, bridges: buildCityGeometry(city, surface).bridges! };
}

describe("bridge joins", () => {
  describe("with a deck landing on a level bank", () => {
    const { surface, bridges } = bridgeCity((x) => (x < 20 || x > 180 ? 10 : 0));
    const all = points(bridges);

    it("blends the landing flush with the street", () => {
      const onStreet = all.filter(
        ([x, , , asphalt]) => asphalt && (x < 10 - PARAPET_END || x > 190 + PARAPET_END),
      );
      expect(onStreet.length).toBeGreaterThan(0);
      for (const [x, height, y] of onStreet) {
        expect(height).toBeLessThanOrEqual(surface.surfaceHeight(x, y) + DECK_TOP + 1e-3);
      }
    });

    it("ends the deck flush with the street", () => {
      const end = all.filter(([x, , y]) => Math.abs(x - 10) < 1e-3 && Math.abs(y) < 5 - 1e-3);
      expect(end.length).toBeGreaterThan(0);
      for (const [x, height, y] of end) {
        expect(height).toBeLessThanOrEqual(surface.surfaceHeight(x, y) + DECK_TOP + 1e-3);
      }
    });
  });

  describe("with a bank that dips behind the deck", () => {
    const bank = (x: number) => {
      if (x >= 20 && x <= 180) return 0;
      if (x > 6) return 9;
      return 7;
    };
    const { world, surface, bridges } = bridgeCity(bank);
    const approach = points(bridges).filter(
      ([x, height, y]) => x < 10 - 1e-3 && height < world.groundHeight(x, y) + 0.5,
    );

    it("builds an abutment over the dip", () => {
      expect(approach.length).toBeGreaterThan(0);
    });

    it("keeps the carriageway as wide as the street", () => {
      const lane = approach.filter(([, , , asphalt]) => asphalt);
      expect(lane.length).toBeGreaterThan(0);
      for (const [, , y] of lane) expect(Math.abs(y)).toBeLessThanOrEqual(5 + 1e-3);
    });

    it("keeps it within the abutment", () => {
      for (const [x] of approach) expect(x).toBeGreaterThanOrEqual(10 - ABUTMENT - 1e-3);
    });

    it("never rises above the physics ground", () => {
      for (const [x, height, y] of approach) {
        expect(height).toBeLessThanOrEqual(world.groundHeight(x, y) + 0.03);
      }
    });

    it("drives the carriageway smoothly down to ground asphalt", () => {
      const lane = approach.filter(
        ([x, , y, asphalt]) => asphalt && Math.abs(y) < 4 && x > 0 && x < 8,
      );
      expect(lane.length).toBeGreaterThan(0);
      for (const [x, height, y] of lane) {
        expect(height).toBeGreaterThanOrEqual(surface.surfaceHeight(x, y) - 0.16);
        expect(height).toBeLessThanOrEqual(world.groundHeight(x, y) + 0.03);
      }
    });
  });
});

describe("bridge tips", () => {
  const tipX = 10 - ABUTMENT;
  const dip = (x: number) => (x >= 20 && x <= 180 ? 0 : x > 6 ? 9 : 7);

  describe("with a street wider than the deck", () => {
    const { bridges } = bridgeCity(dip, 16);
    const tip = points(bridges).filter(([x, , , asphalt]) => asphalt && Math.abs(x - tipX) < 1e-3);

    it("meets the street's kerbs", () => {
      expect(Math.max(...tip.map(([, , y]) => Math.abs(y)))).toBeCloseTo(8, 0);
    });
  });

  describe("with a bank sloping across the road", () => {
    const { world, bridges } = bridgeCity((x, y) => dip(x) - (x <= 6 ? y * 0.1 : 0));
    const tip = points(bridges).filter(([x]) => Math.abs(x - tipX) < 1e-3);

    it("lands the whole tip on the ground", () => {
      expect(tip.length).toBeGreaterThan(0);
      for (const [x, height, y] of tip) {
        expect(height).toBeLessThanOrEqual(world.terrainHeight(x, y) + 0.02);
      }
    });

    it("leaves physics no lip at the tip", () => {
      for (const y of [-6, -3, 0, 3, 6]) {
        expect(world.groundHeight(tipX - 0.5, y)).toBeCloseTo(
          world.terrainHeight(tipX - 0.5, y),
          2,
        );
      }
    });
  });
});

describe("lane gap infill", () => {
  describe("with a footway down a gap", () => {
    const lane = (y: number): Road => ({
      ...major([
        [0, y],
        [60, y],
      ]),
      kind: "service",
      width: 6,
    });
    const footway: Road = {
      ...major([
        [0, 4.5],
        [60, 4.5],
      ]),
      kind: "pedestrian",
      width: 2,
    };
    const coverWith = (roads: Road[]) =>
      asphaltCover(buildCityGeometry({ buildings: [], areas: [], roads }, flat).roads!);

    it("leaves the footway unpaved", () => {
      expect(coverWith([lane(0), lane(9), footway])(30, 4.5)).toBe(false);
    });
  });
});

describe("holes where carriageways meet", () => {
  const lane = (kind: "major" | "service", width: number, points: Vec2[]): Road => ({
    kind,
    width,
    bridge: false,
    oneway: true,
    points,
  });
  const coverOf = (roads: Road[], areas: Fixture["areas"] = []) =>
    asphaltCover(buildCityGeometry({ buildings: [], areas, roads }, flat).roads!);
  const skewed = [
    lane("major", 7, [
      [-6.4, -0.5],
      [-2.6, 3.7],
      [13, 11.5],
    ]),
    lane("major", 7, [
      [-43.2, -21.9],
      [-6.4, -0.5],
    ]),
    lane("major", 7, [
      [-6.4, -0.5],
      [0.3, -4.5],
      [2.3, -8.4],
    ]),
    lane("major", 7, [
      [30, 15.4],
      [8.5, 0.9],
      [4.4, -3.5],
      [2.3, -8.4],
    ]),
    lane("major", 7, [
      [2.3, -8.4],
      [2.3, -13],
      [-1.4, -18.5],
      [-7.5, -22.3],
    ]),
  ];

  describe("with a prop where a hole is filled", () => {
    const avenue = lane("major", 10, [
      [0, 0],
      [200, 0],
    ]);
    const city = { ...emptyScatterCity, roads: [avenue] };
    const before = scatterStreetLife(city, openWorld);
    const [px, py] = before[0]!.position;
    const hole: Vec2[] = square(px - 0.5, py - 0.5, 1);
    const after = scatterStreetLife(city, openWorld, 1, [], [], true, [], [hole]);

    it("keeps props out of the fill", () => {
      expect(after.some(({ position: [x, y] }) => pointInPolygon(x, y, hole))).toBe(false);
    });
  });

  describe("with a skewed three-arm node", () => {
    it("keeps the island walkers use", () => {
      expect(coverOf(skewed)(1.5, 0.25)).toBe(false);
    });

    it("keeps a real island bare", () => {
      const ring: Vec2[] = [
        [0, 0],
        [26, 0],
        [13, 22.5],
      ];
      const loop = ring.map((a, i) => lane("major", 7, [a, ring[(i + 1) % ring.length]!]));
      expect(coverOf(loop)(13, 7.5)).toBe(false);
    });

    it("leaves a plaza in the hole alone", () => {
      const plaza: Fixture["areas"] = [{ kind: "plaza", polygon: square(1, -0.5, 1) }];
      expect(coverOf(skewed, plaza)(1.5, 0.25)).toBe(false);
    });
  });
});

describe("pockets between carriageways", () => {
  const loop = (ring: Vec2[], kind: Road["kind"] = "service"): Road[] =>
    ring.map((a, i) => ({
      ...major([a, ring[(i + 1) % ring.length]!]),
      kind,
      width: 7,
      oneway: true,
    }));
  const coverOf = (roads: Road[], areas: Fixture["areas"] = []) =>
    asphaltCover(buildCityGeometry({ buildings: [], areas, roads }, flat).roads!);

  describe("with a small one-way triangle", () => {
    const ring: Vec2[] = [
      [0, 0],
      [13, 6],
      [-5, 21],
    ];

    it("keeps it where walkers go", () => {
      expect(coverOf(loop(ring, "major"))(2.7, 9)).toBe(false);
    });
  });

  describe("with a block between the streets", () => {
    const ring: Vec2[] = [
      [0, 0],
      [30, 0],
      [15, 26],
    ];

    it("keeps the block unpaved", () => {
      expect(coverOf(loop(ring))(15, 8.7)).toBe(false);
    });
  });

  describe("with a plaza in the triangle", () => {
    const ring: Vec2[] = [
      [0, 0],
      [13, 6],
      [-5, 21],
    ];
    const plaza: Fixture["areas"] = [{ kind: "plaza", polygon: square(1, 6, 3) }];

    it("leaves the plaza alone", () => {
      expect(coverOf(loop(ring), plaza)(2.7, 9)).toBe(false);
    });
  });
});

describe("plazas", () => {
  const plaza: Fixture["areas"] = [{ kind: "plaza", polygon: square(0, 0, 20) }];
  const areas = buildCityGeometry({ buildings: [], areas: plaza, roads: [] }, flat).areas!;
  const pavement = buildTerrainGeometry(
    { cellSize: 10, cols: 2, rows: 2, minX: 100, minY: 100 },
    new Float32Array(4),
    [],
  );
  const look = (g: BufferGeometry) =>
    ["color", "surface"].map((name) => {
      const attribute = g.getAttribute(name);
      return Array.from({ length: attribute.itemSize }, (_, k) => attribute.getComponent(0, k));
    });

  it("look like the pavement they join", () => {
    expect(look(areas)).toEqual(look(pavement));
  });
});

describe("pedestrian walks", () => {
  const across = walk([
    [-30, 20],
    [30, 20],
  ]);

  describe("with a walk over paving", () => {
    it("leaves the paving bare", () => {
      const { roads } = buildCityGeometry({ buildings: [], areas: [], roads: [across] }, flat);
      expect(roads).toBeUndefined();
    });
  });

  describe("with a walk through a park", () => {
    const { roads } = buildCityGeometry(
      { buildings: [], areas: [{ kind: "park", polygon: square(0, 0, 40) }], roads: [across] },
      flat,
    );

    it("draws the path on the grass", () => {
      expect(roads).toBeDefined();
    });

    it("stops at the park edge", () => {
      for (const [x] of points(roads!)) expect(x).toBeGreaterThan(-1e-3);
    });
  });
});
