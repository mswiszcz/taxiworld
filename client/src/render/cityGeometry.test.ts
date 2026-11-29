import { describe, expect, it } from "vitest";
import { Color, type BufferGeometry } from "three";
import { pointInPolygon, type CityData, type RampProp, type Vec2 } from "@taxiworld/shared";
import { facadeStyle } from "./facades.ts";
import {
  CHUNK_SIZE,
  DRAPE_STEP,
  KERB_FOOT,
  KERB_RISE,
  KERB_STEP,
  MARKING_LIFT,
  MIN_BUILDING_HEIGHT,
  PARAPET_RISE,
  ROAD_LIFT,
  PARAPET_OVERHANG,
  ROAD_SPAN,
  WATER_LIFT,
  buildCityGeometry,
  drapeLine,
  parapetRing,
  roofFurniture,
  roofPatches,
  roofOutline,
  streetFacingEdges,
  type BuildingDecor,
  type CitySurface,
} from "./cityGeometry.ts";

type CityFixture = Pick<CityData, "buildings" | "roads" | "areas"> &
  Partial<Pick<CityData, "props">>;

const DECK = 25;
const slope: CitySurface = {
  surfaceHeight: (x) => x * 0.1,
  deckHeight: (x, y) => (y >= 200 ? DECK : x * 0.1),
  waterLevel: () => 2,
};

function square(x: number, y: number, size: number): [number, number][] {
  return [
    [x, y],
    [x + size, y],
    [x + size, y + size],
    [x, y + size],
  ];
}

function triangles(geometry: BufferGeometry): number {
  return (geometry.index?.count ?? geometry.getAttribute("position").count) / 3;
}

function vertices(geometry: BufferGeometry): [number, number, number][] {
  const position = geometry.getAttribute("position");
  return Array.from({ length: position.count }, (_, i) => [
    position.getX(i),
    position.getY(i),
    position.getZ(i),
  ]);
}

const emptyCity: CityFixture = { buildings: [], roads: [], areas: [] };
const bare: BuildingDecor = {
  detail: { cornices: false, awnings: false, roofDetail: false, roadSpan: ROAD_SPAN },
};

describe("buildCityGeometry", () => {
  describe("with buildings", () => {
    const city: CityFixture = {
      ...emptyCity,
      buildings: [
        { height: 20, base: 0, footprint: square(10, 10, 10) },
        { height: 12, base: 0, footprint: square(20, 30, 5) },
        { height: 30, base: 0, footprint: square(CHUNK_SIZE * 2, 0, 10) },
      ],
    };
    const { buildingChunks } = buildCityGeometry(city, slope, bare);

    it("merges buildings per chunk", () => {
      expect(buildingChunks).toHaveLength(2);
    });

    it("emits walls and roof, no floor", () => {
      const total = buildingChunks.reduce((sum, chunk) => sum + triangles(chunk), 0);
      expect(total).toBe(30);
    });

    it("maps north to negative z", () => {
      const points = buildingChunks.flatMap(vertices);
      expect(Math.min(...points.map(([, , z]) => z))).toBeCloseTo(-35);
    });

    it("adds vertex colours", () => {
      for (const chunk of buildingChunks) expect(chunk.getAttribute("color")).toBeDefined();
    });
  });

  describe("with a building on a slope", () => {
    it("stands on its base", () => {
      const city = {
        ...emptyCity,
        buildings: [{ height: 10, base: 7.5, footprint: square(0, 0, 4) }],
      };
      const heights = vertices(buildCityGeometry(city, slope, bare).buildingChunks[0]!).map(
        ([, y]) => y,
      );
      expect(Math.min(...heights)).toBeCloseTo(7.5);
      expect(Math.max(...heights)).toBeCloseTo(17.5);
    });
  });

  describe("with degenerate buildings", () => {
    it("skips footprints under 3 points", () => {
      const city = {
        ...emptyCity,
        buildings: [{ height: 5, base: 0, footprint: square(0, 0, 4).slice(0, 2) }],
      };
      expect(buildCityGeometry(city, slope).buildingChunks).toHaveLength(0);
    });

    it("raises very low buildings", () => {
      const city = {
        ...emptyCity,
        buildings: [{ height: 0, base: 0, footprint: square(0, 0, 4) }],
      };
      const heights = vertices(buildCityGeometry(city, slope, bare).buildingChunks[0]!).map(
        ([, y]) => y,
      );
      expect(Math.max(...heights)).toBeCloseTo(MIN_BUILDING_HEIGHT);
    });
  });

  describe("with roads", () => {
    const city: CityFixture = {
      ...emptyCity,
      roads: [
        {
          kind: "major",
          width: 10,
          bridge: false,
          points: [
            [0, 0],
            [100, 0],
            [100, 50],
          ],
        },
        {
          kind: "major",
          width: 12,
          bridge: true,
          points: [
            [0, 200],
            [0, 300],
          ],
        },
      ],
    };
    const geometry = buildCityGeometry(city, slope);

    it("subdivides along and across", () => {
      const rows = Math.ceil(100 / DRAPE_STEP) + Math.ceil(50 / DRAPE_STEP);
      const kerbRows = Math.ceil(100 / KERB_STEP) + Math.ceil(50 / KERB_STEP);
      const asphalt = rows * Math.ceil(10 / ROAD_SPAN) * 2;
      const kerbs = kerbRows * 4 * 2;
      expect(triangles(geometry.roads!)).toBe(asphalt + kerbs);
    });

    it("drapes every vertex on the ground", () => {
      const lifts = [ROAD_LIFT.major, ROAD_LIFT.major + KERB_RISE, KERB_FOOT];
      for (const [x, y] of vertices(geometry.roads!)) {
        expect(lifts.some((h) => Math.abs(y - x * 0.1 - h) < 1e-4)).toBe(true);
      }
    });

    it("raises kerbs above the carriageway", () => {
      const lifts = vertices(geometry.roads!).map(([x, y]) => y - x * 0.1);
      expect(Math.max(...lifts)).toBeCloseTo(ROAD_LIFT.major + KERB_RISE, 4);
    });

    it("slopes kerbs down to the pavement", () => {
      const lifts = vertices(geometry.roads!).map(([x, y]) => y - x * 0.1);
      expect(Math.min(...lifts)).toBeCloseTo(KERB_FOOT, 4);
    });

    it("paints markings above the road", () => {
      const lifts = vertices(geometry.markings!)
        .filter(([, , z]) => z > -100)
        .map(([x, y]) => y - x * 0.1);
      for (const lift of lifts) expect(lift).toBeCloseTo(ROAD_LIFT.major + MARKING_LIFT, 4);
    });

    it("keeps bridges out of road ribbons", () => {
      const zs = vertices(geometry.roads!).map(([, , z]) => z);
      expect(Math.min(...zs)).toBeGreaterThan(-100);
    });

    it("lays bridge decks at deck height", () => {
      const heights = vertices(geometry.bridges!).map(([, y]) => y);
      expect(Math.max(...heights)).toBeGreaterThan(DECK);
      expect(
        heights.filter((h) => Math.abs(h - DECK - ROAD_LIFT.major) < 1e-4).length,
      ).toBeGreaterThan(4);
    });

    it("extends abutments past both ends", () => {
      const zs = vertices(geometry.bridges!).map(([, , z]) => z);
      expect(Math.max(...zs)).toBeCloseTo(-200 + 16);
      expect(Math.min(...zs)).toBeCloseTo(-300 - 16);
    });
  });

  describe("with a junction", () => {
    const crossing = (kind: "major" | "minor", points: [number, number][]) => ({
      kind,
      width: 8,
      bridge: false,
      points,
    });
    const { roads } = buildCityGeometry(
      {
        ...emptyCity,
        roads: [
          crossing("major", [
            [-20, 0],
            [20, 0],
          ]),
          crossing("minor", [
            [0, -20],
            [0, 20],
          ]),
        ],
      },
      slope,
    );

    it("draws major asphalt last", () => {
      const color = roads!.getAttribute("color");
      const last = roads!.index!.getX(roads!.index!.count - 1);
      const painted = new Color(color.getX(last), color.getY(last), color.getZ(last));
      expect(painted.getHexString()).toBe("4a4e5a");
    });

    it("draws kerbs before any asphalt", () => {
      const color = roads!.getAttribute("color");
      const first = roads!.index!.getX(0);
      const painted = new Color(color.getX(first), color.getY(first), color.getZ(first));
      expect(painted.getHexString()).toBe("9a9488");
    });
  });

  describe("with water", () => {
    const city: CityFixture = {
      ...emptyCity,
      areas: [
        { kind: "park", polygon: square(0, 0, 50) },
        { kind: "water", polygon: square(0, 100, 50) },
      ],
    };
    const { water } = buildCityGeometry(city, slope);

    it("draws only water bodies", () => {
      expect(triangles(water!)).toBe(2);
    });

    it("floats at the body's level", () => {
      for (const [, y] of vertices(water!)) expect(y).toBeCloseTo(2 + WATER_LIFT, 5);
    });
  });

  describe("with a ramp", () => {
    const ramp: RampProp = {
      kind: "ramp",
      position: [50, 0],
      heading: 0,
      length: 10,
      width: 6,
      height: 2,
    };
    const { ramps } = buildCityGeometry({ ...emptyCity, props: [ramp] }, slope);

    it("rises to its height at the front", () => {
      const top = Math.max(...vertices(ramps!).map(([, y]) => y));
      expect(top).toBeCloseTo(55 * 0.1 + 2);
    });

    it("splits stripes from sides", () => {
      expect(ramps!.groups.map((group) => group.count)).toEqual([12, 6]);
    });
  });

  describe("with full detail", () => {
    const city = {
      ...emptyCity,
      buildings: [{ height: 12, base: 0, footprint: square(0, 0, 10) }],
    };

    it("caps walls with a parapet", () => {
      const geometry = buildCityGeometry(city, slope, {
        detail: { cornices: true, awnings: false, roofDetail: false, roadSpan: ROAD_SPAN },
      });
      const top = Math.max(...vertices(geometry.buildingChunks[0]!).map(([, y]) => y));
      expect(top).toBeCloseTo(12 + PARAPET_RISE);
    });
  });

  describe("with an uncorniced flat roof", () => {
    const glassy: BuildingDecor = {
      restyled: new Map([[0, { facade: "glass", height: 50, pinnacles: false }]]),
    };
    const city = {
      ...emptyCity,
      buildings: [{ height: 12, base: 0, footprint: square(0, 0, 10) }],
    };
    const top = (decor: BuildingDecor) =>
      Math.max(
        ...vertices(buildCityGeometry(city, slope, decor).buildingChunks[0]!).map((v) => v[1]),
      );

    it("trims the roof edge", () => {
      expect(top(glassy)).toBeGreaterThan(50);
      expect(top(glassy)).toBeLessThan(51);
    });

    describe("without roof detail", () => {
      it("leaves the edge bare", () => {
        const detail = { cornices: true, awnings: true, roofDetail: false, roadSpan: ROAD_SPAN };
        expect(top({ ...glassy, detail })).toBeCloseTo(50);
      });
    });
  });

  describe("with a pitched roof", () => {
    const pitched = Array.from({ length: 200 }, (_, i) => square(i * 23, 7, 8)).find(
      (footprint) => facadeStyle({ height: 12, base: 0, footprint }).roofShape === "pitched",
    )!;

    it("rises above the cornice", () => {
      const city = { ...emptyCity, buildings: [{ height: 12, base: 0, footprint: pitched }] };
      const geometry = buildCityGeometry(city, slope);
      const top = Math.max(...vertices(geometry.buildingChunks[0]!).map(([, y]) => y));
      expect(top).toBeGreaterThan(12 + PARAPET_RISE + 1);
    });

    describe("without roof detail", () => {
      it("stays flat", () => {
        const city = { ...emptyCity, buildings: [{ height: 12, base: 0, footprint: pitched }] };
        const geometry = buildCityGeometry(city, slope, {
          detail: { cornices: true, awnings: true, roofDetail: false, roadSpan: ROAD_SPAN },
        });
        const top = Math.max(...vertices(geometry.buildingChunks[0]!).map(([, y]) => y));
        expect(top).toBeCloseTo(12 + PARAPET_RISE);
      });
    });
  });

  describe("with landmark decor", () => {
    const city = {
      ...emptyCity,
      buildings: [
        { height: 12, base: 0, footprint: square(0, 0, 10) },
        { height: 12, base: 0, footprint: square(40, 0, 10) },
      ],
    };

    it("drops hidden footprints", () => {
      const { buildingChunks } = buildCityGeometry(city, slope, {
        ...bare,
        hidden: new Set([0, 1]),
      });
      expect(buildingChunks).toEqual([]);
    });

    it("raises restyled buildings", () => {
      const restyled = new Map([[0, { facade: "gothic" as const, height: 30, pinnacles: false }]]);
      const { buildingChunks } = buildCityGeometry(city, slope, { ...bare, restyled });
      const top = Math.max(...vertices(buildingChunks[0]!).map(([, y]) => y));
      expect(top).toBeCloseTo(30);
    });

    it("adds extra blocks", () => {
      const extras = [
        { building: { height: 9, base: 0, footprint: square(80, 0, 5) }, facade: "civic" as const },
      ];
      const { buildingChunks } = buildCityGeometry(emptyCity, slope, { ...bare, extras });
      expect(buildingChunks).toHaveLength(1);
    });
  });

  describe("without any features", () => {
    it("returns empty geometry", () => {
      const geometry = buildCityGeometry(emptyCity, slope);
      expect(geometry.buildingChunks).toEqual([]);
      expect(geometry.roads).toBeUndefined();
      expect(geometry.bridges).toBeUndefined();
      expect(geometry.ramps).toBeUndefined();
    });
  });
});

describe("streetFacingEdges", () => {
  it("picks walls whose outside is a street", () => {
    const edges = streetFacingEdges(square(0, 0, 10), (_x, y) => y < 0);
    expect(edges).toEqual([
      [
        [0, 0],
        [10, 0],
      ],
    ]);
  });

  describe("with short walls", () => {
    it("skips them", () => {
      expect(streetFacingEdges(square(0, 0, 3), () => true)).toEqual([]);
    });
  });

  describe("with a party wall", () => {
    it("skips it", () => {
      expect(streetFacingEdges(square(0, 0, 10), (_x, y) => y < 0, new Set([0]))).toEqual([]);
    });
  });
});

describe("parapetRing", () => {
  const ring = square(0, 0, 10);

  it("overhangs every open wall", () => {
    const outer = parapetRing(ring, new Set());
    expect(outer[0]![0]).toBeCloseTo(-PARAPET_OVERHANG);
    expect(outer[0]![1]).toBeCloseTo(-PARAPET_OVERHANG);
    expect(outer[2]![0]).toBeCloseTo(10 + PARAPET_OVERHANG);
  });

  describe("with a party wall", () => {
    it("stays flush with it", () => {
      const outer = parapetRing(ring, new Set([1]));
      expect(outer[1]![0]).toBeCloseTo(10);
      expect(outer[2]![0]).toBeCloseTo(10);
      expect(outer[1]![1]).toBeCloseTo(-PARAPET_OVERHANG);
      expect(outer[2]![1]).toBeCloseTo(10 + PARAPET_OVERHANG);
    });
  });
});

describe("roofOutline", () => {
  const house: Vec2[] = [
    [0, 0],
    [6, 0],
    [6, 12],
    [0, 12],
  ];

  it("insets every open wall", () => {
    const roof = roofOutline(house, new Set(), "mansard")!;
    for (const [x, y] of roof.ring) {
      expect(Math.min(x, 6 - x, y, 12 - y)).toBeGreaterThan(0.5);
    }
  });

  it("stays inside the footprint", () => {
    const roof = roofOutline(house, new Set(), "pitched")!;
    expect(roof.ring.every(([x, y]) => pointInPolygon(x, y, house))).toBe(true);
    expect(roof.rise).toBeGreaterThan(1);
  });

  describe("with party walls", () => {
    it("keeps gable ends on them", () => {
      const roof = roofOutline(house, new Set([1, 3]), "pitched")!;
      const xs = roof.ring.map(([x]) => x);
      expect(Math.min(...xs)).toBeCloseTo(0);
      expect(Math.max(...xs)).toBeCloseTo(6);
    });
  });

  describe("with a flat roof", () => {
    it("adds nothing", () => {
      expect(roofOutline(house, new Set(), "flat")).toBeUndefined();
    });
  });

  describe("with a sliver corner", () => {
    it("adds nothing", () => {
      const sliver: Vec2[] = [
        [0, 0],
        [11.4, 7.6],
        [1, 23.4],
        [1.9, 24],
        [0, 26.9],
      ];
      expect(roofOutline(sliver, new Set(), "mansard")).toBeUndefined();
    });
  });

  describe("with a small triangle", () => {
    it("keeps every edge facing its wall", () => {
      const triangle: Vec2[] = [
        [0, 0],
        [3.2, -6.1],
        [14.9, 0],
      ];
      const roof = roofOutline(triangle, new Set(), "pitched")!;
      triangle.forEach(([ax, ay], i) => {
        const [bx, by] = triangle[(i + 1) % 3]!;
        const [px, py] = roof.ring[i]!;
        const [qx, qy] = roof.ring[(i + 1) % 3]!;
        expect((qx - px) * (bx - ax) + (qy - py) * (by - ay)).toBeGreaterThan(0);
      });
    });
  });

  describe("with only party walls", () => {
    it("adds nothing", () => {
      expect(roofOutline(house, new Set([0, 1, 2, 3]), "pitched")).toBeUndefined();
    });
  });

  describe("with a concave footprint", () => {
    it("keeps the roof inside", () => {
      const ell: Vec2[] = [
        [0, 0],
        [10, 0],
        [10, 4],
        [4, 4],
        [4, 10],
        [0, 10],
      ];
      const roof = roofOutline(ell, new Set(), "pitched")!;
      expect(roof.ring.every(([x, y]) => pointInPolygon(x, y, ell))).toBe(true);
    });
  });
});

describe("drapeLine", () => {
  it("keeps short segments whole", () => {
    expect(
      drapeLine([
        [0, 0],
        [2, 0],
      ]),
    ).toEqual([
      [0, 0],
      [2, 0],
    ]);
  });

  it("splits into steps no longer than max", () => {
    const line = drapeLine(
      [
        [0, 0],
        [10, 0],
      ],
      4,
    );
    expect(line).toHaveLength(4);
    expect(line[1]![0]).toBeCloseTo(10 / 3);
  });

  describe("with repeated points", () => {
    it("drops duplicates", () => {
      expect(
        drapeLine([
          [0, 0],
          [0, 0],
          [1, 0],
        ]),
      ).toHaveLength(2);
    });
  });
});

const ROOF = "#7C7770";

describe("roofFurniture", () => {
  const block = square(100, 40, 40);
  const corners = (box: ReturnType<typeof roofFurniture>[number]): Vec2[] => {
    const [ux, uy] = [Math.cos(box.angle), Math.sin(box.angle)];
    const [hu, hv] = [box.size[0] / 2, box.size[2] / 2];
    return [
      [-hu, -hv],
      [hu, -hv],
      [hu, hv],
      [-hu, hv],
    ].map(([u, v]) => [box.at[0] + u! * ux - v! * uy, box.at[1] + u! * uy + v! * ux]);
  };

  it("furnishes a big flat roof", () => {
    expect(roofFurniture(block, ROOF).length).toBeGreaterThan(1);
  });

  it("is stable for the same footprint", () => {
    expect(roofFurniture(block, ROOF)).toEqual(roofFurniture(square(100, 40, 40), ROOF));
  });

  it("keeps every box on the roof", () => {
    const ell: Vec2[] = [
      [0, 0],
      [60, 0],
      [60, 15],
      [15, 15],
      [15, 50],
      [0, 50],
    ];
    for (const ring of [block, ell]) {
      const boxes = roofFurniture(ring, ROOF);
      expect(boxes.length).toBeGreaterThan(0);
      for (const box of boxes) {
        expect(corners(box).every(([x, y]) => pointInPolygon(x, y, ring))).toBe(true);
      }
    }
  });

  it("never stacks boxes", () => {
    const roofs = Array.from({ length: 20 }, (_, i) => square(i * 53, i * 29, 22 + i));
    for (const ring of roofs) {
      const boxes = roofFurniture(ring, ROOF);
      boxes.forEach((a, i) =>
        boxes.slice(i + 1).forEach((b) => {
          const [ux, uy] = [Math.cos(a.angle), Math.sin(a.angle)];
          const [dx, dy] = [b.at[0] - a.at[0], b.at[1] - a.at[1]];
          const apart =
            Math.abs(dx * ux + dy * uy) >= (a.size[0] + b.size[0]) / 2 ||
            Math.abs(-dx * uy + dy * ux) >= (a.size[2] + b.size[2]) / 2;
          expect(apart).toBe(true);
        }),
      );
    }
  });

  describe("with a small roof", () => {
    it("adds nothing", () => {
      expect(roofFurniture(square(0, 0, 12), ROOF)).toEqual([]);
    });
  });

  describe("with a banded roof", () => {
    it("adds a ridge between bands", () => {
      const ridges = roofFurniture(square(0, 0, 60), ROOF).filter((box) => box.size[0] < 1);
      expect(ridges.length).toBe(roofPatches(square(0, 0, 60), ROOF).length - 1);
    });
  });
});

describe("roofPatches", () => {
  const ell: Vec2[] = [
    [0, 0],
    [80, 0],
    [80, 20],
    [20, 20],
    [20, 60],
    [0, 60],
  ];

  it("splits a big roof into bands", () => {
    expect(roofPatches(square(0, 0, 60), ROOF).length).toBeGreaterThan(1);
  });

  it("grows bands with the roof area", () => {
    const small = roofPatches(square(0, 0, 30), ROOF).length;
    expect(roofPatches(square(0, 0, 80), ROOF).length).toBeGreaterThan(small);
  });

  it("alternates tones", () => {
    const tones = new Set(roofPatches(square(0, 0, 60), ROOF).map((box) => box.color));
    expect(tones.size).toBeGreaterThan(1);
  });

  it("keeps patches on the roof", () => {
    for (const box of roofPatches(ell, ROOF)) {
      const [ux, uy] = [Math.cos(box.angle), Math.sin(box.angle)];
      const [hu, hv] = [box.size[0] / 2, box.size[2] / 2];
      for (const [u, v] of [
        [-hu, -hv],
        [hu, -hv],
        [hu, hv],
        [-hu, hv],
      ]) {
        const x = box.at[0] + u! * ux - v! * uy;
        const y = box.at[1] + u! * uy + v! * ux;
        expect(pointInPolygon(x, y, ell)).toBe(true);
      }
    }
  });

  it("is stable for the same footprint", () => {
    expect(roofPatches(ell, ROOF)).toEqual(roofPatches([...ell], ROOF));
  });

  describe("with a small roof", () => {
    it("adds nothing", () => {
      expect(roofPatches(square(0, 0, 20), ROOF)).toEqual([]);
    });
  });
});
