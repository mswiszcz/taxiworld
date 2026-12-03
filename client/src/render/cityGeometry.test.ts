import { describe, expect, it } from "vitest";
import { Color, Vector3, type BufferGeometry } from "three";
import {
  CollisionWorld,
  bridgeSpans,
  distanceToSegment,
  encodeHeights,
  pointInPolygon,
  type CityData,
  type Building,
  type RampProp,
  type Vec2,
} from "@taxiworld/shared";
import {
  ATLAS_ROWS,
  NO_ATLAS,
  WALL_SURFACE,
  facadeStyle,
  readGroundBand,
  roofSurface,
  type FacadeKind,
  type FacadeStyle,
} from "./facades.ts";
import { FLOOR_METRES, GOTHIC_STOREY_METRES, GROUND_FLOOR_METRES } from "./facadeAtlas.ts";
import { cityDefects } from "./cityCheck.ts";
import {
  CHUNK_SIZE,
  DRAPE_STEP,
  FULL_DETAIL,
  KERB_BEVEL,
  KERB_FOOT,
  KERB_RISE,
  KERB_STEP,
  MARKING_LIFT,
  AWNING_TOP,
  MIN_BUILDING_HEIGHT,
  BASEMENT_SILL,
  PLINTH_MIN,
  PLINTH_SINK,
  PARAPET_DROP,
  PARAPET_RISE,
  ROAD_LIFT,
  PARAPET_OVERHANG,
  PITCH_SLOPE,
  ROAD_SPAN,
  WATER_LIFT,
  buildCityGeometry,
  drapeLine,
  kerbProfiles,
  parapetRing,
  roofFurniture,
  roofPatches,
  roofOutline,
  streetFacingEdges,
  terraceSlices,
  type BuildingDecor,
  type CitySurface,
} from "./cityGeometry.ts";

type CityFixture = Pick<CityData, "buildings" | "roads" | "areas"> &
  Partial<Pick<CityData, "props">>;

const DECK = 25;
const slope: CitySurface = {
  surfaceHeight: (x) => x * 0.1,
  terrainHeight: (x) => x * 0.1,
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

const flat: CitySurface = { ...slope, surfaceHeight: () => 0 };

interface Face {
  points: Vector3[];
  normal: Vector3;
  surface: number;
  color: Color;
  uvs: [number, number][];
}

function faces(geometry: BufferGeometry): Face[] {
  const position = geometry.getAttribute("position");
  const uv = geometry.getAttribute("uv");
  const surface = geometry.getAttribute("wallSurface");
  const color = geometry.getAttribute("color");
  return Array.from({ length: position.count / 3 }, (_, f) => {
    const corners = [0, 1, 2].map((k) => 3 * f + k);
    const points = corners.map((i) => new Vector3().fromBufferAttribute(position, i));
    const normal = points[1]!.clone().sub(points[0]!).cross(points[2]!.clone().sub(points[0]!));
    return {
      points,
      normal: normal.normalize(),
      surface: surface.getX(3 * f),
      color: new Color().fromBufferAttribute(color, 3 * f),
      uvs: corners.map((i): [number, number] => [uv.getX(i), uv.getY(i)]),
    };
  });
}

function heightsWhere(geometry: BufferGeometry, keep: (facade: number) => boolean): number[] {
  const position = geometry.getAttribute("position");
  const facade = geometry.getAttribute("facade");
  return Array.from({ length: position.count }, (_, i) => i)
    .filter((i) => keep(facade.getX(i)))
    .map((i) => position.getY(i));
}

function wholeStoreys(building: Building, body: number, attic = PARAPET_DROP): boolean {
  const ground = facadeStyle(building).shops ? GROUND_FLOOR_METRES : 0;
  const storeys = (body - attic - ground) / FLOOR_METRES;
  return storeys > -1e-3 && Math.abs(storeys - Math.round(storeys)) < 1e-3;
}

const emptyCity: CityFixture = { buildings: [], roads: [], areas: [] };

function styledFootprint(
  kind: FacadeKind,
  height: number,
  ring: (i: number) => Vec2[],
  keep: (style: FacadeStyle) => boolean = () => true,
): Vec2[] {
  for (let i = 0; i < 4000; i++) {
    const footprint = ring(i);
    const style = facadeStyle({ height, base: 0, footprint });
    if (style.kind === kind && keep(style)) return footprint;
  }
  throw new Error(`no ${kind} footprint`);
}

const cityOf = (...buildings: Building[]): CityFixture => ({ ...emptyCity, buildings });
const bare: BuildingDecor = {
  detail: {
    cornices: false,
    awnings: false,
    roofShapes: false,
    roofDetail: false,
    roadSpan: ROAD_SPAN,
  },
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
    const { buildingChunks } = buildCityGeometry(city, flat, bare);

    it("merges buildings per chunk", () => {
      expect(buildingChunks).toHaveLength(2);
    });

    it("emits walls, roof and edge, no floor", () => {
      const total = buildingChunks.reduce((sum, chunk) => sum + triangles(chunk), 0);
      expect(total).toBe(78);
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
    const city = {
      ...emptyCity,
      buildings: [{ height: 10, base: 0, footprint: square(0, 0, 20) }],
    };
    const chunk = buildCityGeometry(city, slope, bare).buildingChunks[0]!;
    const heights = vertices(chunk).map(([, y]) => y);

    it("sinks its plinth below the ground", () => {
      expect(Math.min(...heights)).toBeCloseTo(-PLINTH_SINK);
    });

    it("starts the facade at the top ground", () => {
      expect(Math.min(...heightsWhere(chunk, (facade) => facade >= 0))).toBeCloseTo(2 + PLINTH_MIN);
    });

    it("keeps the plinth top level", () => {
      const plain = heightsWhere(chunk, (facade) => facade === NO_ATLAS).filter((y) => y < 5);
      expect([...new Set(plain.map((y) => y.toFixed(2)))].sort()).toEqual(["-0.30", "2.15"]);
    });

    it("measures pavement from the ground", () => {
      const uv = chunk.getAttribute("uv");
      const pavement = chunk.getAttribute("pavement");
      const facade = chunk.getAttribute("facade");
      const walls = vertices(chunk).flatMap(([x, y], i) =>
        facade.getX(i) >= 0 ? [y - x * 0.1 - uv.getY(i) - pavement.getX(i)] : [],
      );
      expect(walls.length).toBeGreaterThan(0);
      for (const gap of walls) expect(gap).toBeCloseTo(0);
    });

    it("snaps its roof to whole storeys", () => {
      const top = Math.max(...heightsWhere(chunk, (facade) => facade >= 0));
      expect(wholeStoreys(city.buildings[0]!, top - 2 - PLINTH_MIN, 0)).toBe(true);
      expect(Math.abs(top - 10)).toBeLessThanOrEqual(FLOOR_METRES / 2);
    });
  });

  describe("with a dip between the corners", () => {
    it("reaches down into the dip", () => {
      const dip: CitySurface = { ...flat, surfaceHeight: (x) => -2 * Math.sin((x / 20) * Math.PI) };
      const city = {
        ...emptyCity,
        buildings: [{ height: 10, base: 0, footprint: square(0, 0, 20) }],
      };
      const heights = vertices(buildCityGeometry(city, dip, bare).buildingChunks[0]!);
      expect(Math.min(...heights.map(([, y]) => y))).toBeCloseTo(-2 - PLINTH_SINK);
    });
  });

  describe("with a floating base", () => {
    it("reaches down to the ground", () => {
      const city = {
        ...emptyCity,
        buildings: [{ height: 10, base: 7.5, footprint: square(0, 0, 4) }],
      };
      const heights = vertices(buildCityGeometry(city, flat, bare).buildingChunks[0]!);
      expect(Math.min(...heights.map(([, y]) => y))).toBeCloseTo(-PLINTH_SINK);
    });
  });

  describe("with a storey of rise or more", () => {
    const steep: CitySurface = { ...flat, surfaceHeight: (x) => x * 0.3 };
    const city = {
      ...emptyCity,
      buildings: [{ height: 20, base: 0, footprint: square(0, 0, 20) }],
    };
    const chunk = buildCityGeometry(city, steep, bare).buildingChunks[0]!;
    const facade = chunk.getAttribute("facade");
    const windows = vertices(chunk).filter((_, i) => facade.getX(i) >= 0);

    it("shows basement storeys downhill", () => {
      expect(Math.min(...windows.map(([, y]) => y))).toBeCloseTo(6 + PLINTH_MIN - 3.5);
    });

    it("keeps every window above the ground", () => {
      const basement = windows.filter(([, y]) => y < 6 + PLINTH_MIN - 1e-3);
      expect(basement.length).toBeGreaterThan(0);
      for (const [x, y] of basement) expect(y).toBeGreaterThanOrEqual(x * 0.3 + BASEMENT_SILL);
    });
  });

  describe("with the street on the low side", () => {
    it("starts the facade at the street", () => {
      const rising: CitySurface = { ...flat, surfaceHeight: (_x, y) => y * 0.2 };
      const city: CityFixture = {
        ...emptyCity,
        buildings: [{ height: 20, base: 0, footprint: square(0, 10, 20) }],
        roads: [
          {
            kind: "minor",
            width: 8,
            bridge: false,
            points: [
              [-30, 5],
              [50, 5],
            ],
          },
        ],
      };
      const chunk = buildCityGeometry(city, rising, bare).buildingChunks[0]!;
      const windows = heightsWhere(chunk, (facade) => facade >= 0);
      expect(Math.min(...windows)).toBeCloseTo(2 + PLINTH_MIN);
    });
  });

  describe("with a long terrace on a hill", () => {
    const city: CityFixture = {
      ...emptyCity,
      buildings: [
        {
          height: 15,
          base: 0,
          footprint: [
            [0, 10],
            [40, 10],
            [40, 22],
            [0, 22],
          ],
        },
      ],
      roads: [
        {
          kind: "minor",
          width: 8,
          bridge: false,
          points: [
            [-30, 5],
            [70, 5],
          ],
        },
      ],
    };
    const chunk = buildCityGeometry(city, slope, bare).buildingChunks[0]!;
    const facade = chunk.getAttribute("facade");
    const windows = vertices(chunk).filter((_, i) => facade.getX(i) >= 0);

    it("steps the facade down the hill", () => {
      const downhill = windows.filter(([x]) => x < 1).map(([, y]) => y);
      expect(Math.min(...downhill)).toBeCloseTo(1 + PLINTH_MIN);
    });

    it("steps the roof down with it", () => {
      const roofs = (keep: (x: number) => boolean) =>
        Math.max(...windows.filter(([x]) => keep(x)).map(([, y]) => y));
      expect(roofs((x) => x < 1)).toBeLessThan(roofs((x) => x > 39));
    });

    const body = (keep: (x: number) => boolean) => {
      const heights = windows.filter(([x]) => keep(x)).map(([, y]) => y);
      return Math.max(...heights) - Math.min(...heights);
    };

    it("gives every slice one body height", () => {
      expect(body((x) => x < 1)).toBeCloseTo(body((x) => x > 39));
    });

    it("ends the top row at the wall top", () => {
      expect(
        wholeStoreys(
          city.buildings[0]!,
          body((x) => x < 1),
          0,
        ),
      ).toBe(true);
    });

    describe("with a civic style", () => {
      it("keeps one level roofline", () => {
        const footprint = styledFootprint("civic", 15, (i) =>
          city.buildings[0]!.footprint.map(([x, y]): Vec2 => [x, y + i * 13]),
        );
        const civic = buildCityGeometry(
          { ...city, buildings: [{ height: 15, base: 0, footprint }] },
          slope,
          bare,
        );
        const roofs = vertices(civic.buildingChunks[0]!).filter(([, y]) => y > 10);
        const top = (keep: (x: number) => boolean) =>
          Math.max(...roofs.filter(([x]) => keep(x)).map(([, y]) => y));
        expect(top((x) => x < 1)).toBeCloseTo(top((x) => x > 39));
      });
    });
  });

  describe("with a tall plinth under a shop", () => {
    const footprint = Array.from({ length: 40 }, (_, k) => square(k * 7, 10, 6)).find(
      (ring) => facadeStyle({ height: 15, base: 0, footprint: ring }).shops,
    )!;
    const x = footprint[0]![0];
    const steep: CitySurface = { ...flat, surfaceHeight: (px) => (px - x) * 0.3 };
    const city: CityFixture = {
      ...emptyCity,
      buildings: [{ height: 15, base: 0, footprint }],
      roads: [
        {
          kind: "minor",
          width: 8,
          bridge: false,
          points: [
            [x - 30, 5],
            [x + 50, 5],
          ],
        },
      ],
    };
    const chunk = buildCityGeometry(city, steep, bare).buildingChunks[0]!;
    const facade = chunk.getAttribute("facade");
    const normal = chunk.getAttribute("normal");
    const shopfront = (nx: number, nz: number) =>
      vertices(chunk).filter(
        (_, i) =>
          Math.floor(facade.getY(i)) === ATLAS_ROWS.shopfront &&
          normal.getX(i) > nx - 0.1 &&
          normal.getZ(i) > nz - 0.1,
      );

    it("drops the shopfront over it", () => {
      expect(shopfront(0, 1)).toHaveLength(0);
    });

    it("shows windows in the ground band", () => {
      const band = vertices(chunk).filter(
        (_, i) => normal.getZ(i) > 0.9 && facade.getX(i) >= 0 && facade.getY(i) === facade.getX(i),
      );
      expect(band.length).toBeGreaterThan(0);
    });

    it("keeps it where the plinth is low", () => {
      expect(shopfront(1, 0).length).toBeGreaterThan(0);
    });
  });

  describe("with ground above the roof", () => {
    it("lifts the roof clear of it", () => {
      const steep: CitySurface = { ...flat, surfaceHeight: (x) => x * 0.5 };
      const city = {
        ...emptyCity,
        buildings: [{ height: 3, base: 0, footprint: square(0, 0, 10) }],
      };
      const chunk = buildCityGeometry(city, steep, bare).buildingChunks[0]!;
      const body = Math.max(...heightsWhere(chunk, (facade) => facade >= 0)) - 5 - PLINTH_MIN;
      expect(body).toBeGreaterThanOrEqual(MIN_BUILDING_HEIGHT);
      expect(wholeStoreys(city.buildings[0]!, body, 0)).toBe(true);
    });
  });

  describe("with shop awnings on a slope", () => {
    const footprint = Array.from({ length: 40 }, (_, k) => square(k * 7, 10, 20)).find(
      (ring) => facadeStyle({ height: 15, base: 0, footprint: ring }).shops,
    )!;
    const city: CityFixture = {
      ...emptyCity,
      buildings: [{ height: 15, base: 0, footprint }],
      roads: [
        {
          kind: "major",
          width: 8,
          bridge: false,
          points: [
            [footprint[0]![0] - 30, 5],
            [footprint[0]![0] + 50, 5],
          ],
        },
      ],
    };
    const detail = {
      cornices: false,
      awnings: true,
      roofShapes: false,
      roofDetail: false,
      roadSpan: ROAD_SPAN,
    };
    const chunk = buildCityGeometry(city, slope, { detail }).buildingChunks[0]!;

    it("hangs them from the facade floor", () => {
      const awnings = heightsWhere(chunk, (facade) => facade === ATLAS_ROWS.awning);
      const floor = (footprint[0]![0] + 20) * 0.1 + PLINTH_MIN;
      expect(awnings.length).toBeGreaterThan(0);
      expect(Math.max(...awnings)).toBeCloseTo(floor + AWNING_TOP);
    });
  });

  describe("with a shopfront near the kerb", () => {
    const footprint = Array.from({ length: 40 }, (_, k) => square(k * 7, 10, 20)).find(
      (ring) => facadeStyle({ height: 15, base: 0, footprint: ring }).shops,
    )!;
    const detail = {
      cornices: false,
      awnings: true,
      roofShapes: false,
      roofDetail: false,
      roadSpan: ROAD_SPAN,
    };
    const awningNorths = (kerb: number) => {
      const x = footprint[0]![0];
      const city: CityFixture = {
        ...emptyCity,
        buildings: [{ height: 15, base: 0, footprint }],
        roads: [
          {
            kind: "minor",
            width: 8,
            bridge: false,
            points: [
              [x - 30, kerb - 4],
              [x + 50, kerb - 4],
            ],
          },
        ],
      };
      const chunk = buildCityGeometry(city, flat, { detail }).buildingChunks[0]!;
      const facade = chunk.getAttribute("facade");
      return vertices(chunk)
        .filter((_, i) => facade.getX(i) === ATLAS_ROWS.awning)
        .map(([, , z]) => -z);
    };

    it("keeps awnings off the road", () => {
      const norths = awningNorths(9);
      expect(norths.length).toBeGreaterThan(0);
      expect(Math.min(...norths)).toBeGreaterThanOrEqual(9);
    });

    it("drops awnings with no pavement", () => {
      expect(awningNorths(9.6)).toHaveLength(0);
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
      const chunk = buildCityGeometry(city, flat, bare).buildingChunks[0]!;
      const body = Math.max(...heightsWhere(chunk, (facade) => facade >= 0)) - PLINTH_MIN;
      expect(body).toBeGreaterThanOrEqual(MIN_BUILDING_HEIGHT);
      expect(wholeStoreys(city.buildings[0]!, body, 0)).toBe(true);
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
      const kerbs = kerbRows * 6 * 2;
      expect(triangles(geometry.roads!)).toBe(asphalt + kerbs);
    });

    it("drapes every vertex on the ground", () => {
      const lifts = [
        ROAD_LIFT.major,
        ROAD_LIFT.major + KERB_RISE - KERB_BEVEL,
        ROAD_LIFT.major + KERB_RISE,
        KERB_FOOT,
      ];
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

    describe("with kerb profiles", () => {
      const profiles = kerbProfiles(10, 1);
      const plus = profiles[0]!;
      const minus = profiles[1]!;

      it("gives each side four points", () => {
        expect(plus).toHaveLength(4);
        expect(minus).toHaveLength(4);
      });

      it("tops each side at the raised kerb", () => {
        expect(Math.max(...plus.map(([, h]) => h))).toBeCloseTo(1 + KERB_RISE, 4);
        expect(Math.max(...minus.map(([, h]) => h))).toBeCloseTo(1 + KERB_RISE, 4);
      });

      it("bevels the kerb top away from the road", () => {
        expect(plus[1]).toEqual([5 + KERB_BEVEL, 1 + KERB_RISE]);
        expect(minus[2]).toEqual([-5 - KERB_BEVEL, 1 + KERB_RISE]);
      });

      it("drops the road edge below the bevel", () => {
        expect(plus[2]![1]).toBeCloseTo(1 + KERB_RISE - KERB_BEVEL, 4);
        expect(minus[1]![1]).toBeCloseTo(1 + KERB_RISE - KERB_BEVEL, 4);
      });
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
        heights.filter(
          (h) => h > DECK + ROAD_LIFT.major && h < DECK + ROAD_LIFT.major + MARKING_LIFT,
        ).length,
      ).toBeGreaterThan(4);
    });

    it("extends abutments past both ends", () => {
      const zs = vertices(geometry.bridges!).map(([, , z]) => z);
      expect(Math.max(...zs)).toBeCloseTo(-200 + 16);
      expect(Math.min(...zs)).toBeCloseTo(-300 - 16);
    });
  });

  describe("with a bridge over a river", () => {
    const bank = (x: number) => (x < 20 || x > 180 ? 10 : x > 40 && x < 70 ? 9 : 0);
    const cols = 101;
    const heights = Array.from({ length: cols * cols }, (_, i) => bank(-200 + (i % cols) * 4));
    const city: CityFixture = {
      ...emptyCity,
      roads: [
        {
          kind: "major",
          width: 10,
          bridge: true,
          points: [
            [10, 0],
            [190, 0],
          ],
        },
        {
          kind: "major",
          width: 10,
          bridge: false,
          points: [
            [118, -100],
            [118, 100],
          ],
        },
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
    const points = vertices(buildCityGeometry(city, surface).bridges!);

    it("lines both sides with parapets", () => {
      const tops = points.filter(([x, y, z]) => y > surface.deckHeight(x, -z) + 1);
      for (const side of [1, -1]) {
        const xs = tops.filter(([, , z]) => Math.sign(-z) === side).map(([x]) => x);
        expect(Math.min(...xs)).toBeLessThan(25);
        expect(Math.max(...xs)).toBeGreaterThan(175);
      }
    });

    const piers = points.filter(([x, y, z]) => y < surface.deckHeight(x, -z) - 3).map(([x]) => x);

    it("stands piers under the span", () => {
      expect(piers.length).toBeGreaterThan(0);
      for (const x of piers) expect(x > 20 && x < 180).toBe(true);
    });

    it("skips piers over high ground", () => {
      for (const x of piers) expect(x > 40 && x < 70).toBe(false);
    });

    it("keeps piers off the street below", () => {
      for (const x of piers) expect(Math.abs(x - 118)).toBeGreaterThan(5);
    });
  });

  describe("with long river spans", () => {
    const bank = (x: number) => (x < 20 || x > 180 ? 10 : 0);
    const cols = 101;
    const heights = Array.from({ length: cols * cols }, (_, i) => bank(-200 + (i % cols) * 4));
    const span = (y: number) => ({
      kind: "major" as const,
      width: 10,
      bridge: true,
      points: [
        [10, y],
        [190, y],
      ] as Vec2[],
    });
    const roads = [span(0), span(-61)];
    const world = new CollisionWorld({
      ...emptyCity,
      roads,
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
    const above = vertices(buildCityGeometry({ ...emptyCity, roads }, surface).bridges!).map(
      ([x, y, z]): [number, number, number] => [x, -z, y - surface.deckHeight(x, -z)],
    );
    const nearest = (y: number) => roads.find((road) => Math.abs(road.points[0]![1] - y) < 20)!;

    it("raises a frame over each span", () => {
      for (const road of roads) {
        const tops = above.filter(([, y, h]) => nearest(y) === road && h > 5.5);
        expect(tops.length).toBeGreaterThan(0);
      }
    });

    it("clears the road under the frame", () => {
      for (let i = 0; i < above.length; i += 3) {
        const corners = above.slice(i, i + 3);
        corners.forEach((a, k) => {
          const b = corners[(k + 1) % 3]!;
          for (let t = 0; t <= 1; t += 0.05) {
            const y = a[1] + (b[1] - a[1]) * t;
            const h = a[2] + (b[2] - a[2]) * t;
            const offset = Math.abs(y - nearest(y).points[0]![1]);
            if (offset < 5 && h > 1.5) expect(h).toBeGreaterThanOrEqual(5.5);
          }
        });
      }
    });
  });

  describe("with a steep abutment", () => {
    const bank = (x: number) => Math.min(10, Math.max(0, Math.abs(x) - 30));
    const cols = 61;
    const heights = Array.from({ length: cols * cols }, (_, i) => bank(-120 + (i % cols) * 4));
    const road = {
      kind: "major" as const,
      width: 10,
      bridge: true,
      points: [
        [-60, 0],
        [60, 0],
      ] as Vec2[],
    };
    const world = new CollisionWorld({
      ...emptyCity,
      roads: [road],
      bounds: { minX: -120, minY: -120, maxX: 120, maxY: 120 },
      terrain: {
        cellSize: 4,
        cols,
        rows: cols,
        minX: -120,
        minY: -120,
        waterLevel: 0,
        heights: encodeHeights(heights),
      },
    });
    const surface: CitySurface = {
      surfaceHeight: (x, y) => world.terrainHeight(x + 4 * Math.sign(x), y),
      terrainHeight: (x, y) => world.terrainHeight(x, y),
      deckHeight: (x, y) => world.groundHeight(x, y),
      waterLevel: () => 0,
    };
    const tops = vertices(buildCityGeometry({ ...emptyCity, roads: [road] }, surface).bridges!)
      .filter(([x, y, z]) => y > surface.deckHeight(x, -z) + 1)
      .map(([x, , z]): Vec2 => [x, -z]);
    const rails = bridgeSpans([road], surface.terrainHeight).flatMap((span) => span.rails);
    const toRails = (p: Vec2) =>
      Math.min(
        ...rails.flatMap((rail) =>
          rail.points.slice(1).map((b, k) => distanceToSegment(p[0], p[1], rail.points[k]!, b)),
        ),
      );

    it("draws parapets only on physics rails", () => {
      expect(tops.length).toBeGreaterThan(0);
      for (const p of tops) expect(toRails(p)).toBeLessThan(0.5);
    });

    it("keeps a short span plain", () => {
      const geometry = buildCityGeometry({ ...emptyCity, roads: [road] }, surface).bridges!;
      const top = Math.max(...vertices(geometry).map(([, y]) => y));
      const deck = Math.max(
        ...Array.from({ length: 121 }, (_, i) => surface.deckHeight(i - 60, 0)),
      );
      expect(top - deck).toBeLessThan(1.5);
    });

    it("draws every physics rail", () => {
      for (const p of rails.flatMap((rail) => rail.points)) {
        expect(Math.min(...tops.map((t) => Math.hypot(t[0] - p[0], t[1] - p[1])))).toBeLessThan(1);
      }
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
      expect(painted.getHexString()).toBe("525358");
    });

    it("draws kerbs before any asphalt", () => {
      const color = roads!.getAttribute("color");
      const first = roads!.index!.getX(0);
      const painted = new Color(color.getX(first), color.getY(first), color.getZ(first));
      expect(painted.getHexString()).toBe("c0b9ad");
    });
  });

  describe("with parks and plazas", () => {
    const city: CityFixture = {
      ...emptyCity,
      areas: [
        { kind: "plaza", polygon: square(0, 0, 20) },
        { kind: "park", polygon: square(40, 0, 20) },
        { kind: "water", polygon: square(45, 5, 10) },
      ],
    };
    const { areas } = buildCityGeometry(city, slope);

    it("emits conformal textured geometry for parks and plazas", () => {
      expect(areas).toBeDefined();
      expect(areas!.getAttribute("surface")).toBeDefined();
      expect(areas!.index!.count).toBeGreaterThan(0);
    });

    it("keeps park triangles out of overlapping water polygons", () => {
      const pos = areas!.getAttribute("position");
      const idx = areas!.index!;
      let insideWater = 0;
      for (let t = 0; t < idx.count; t += 3) {
        const cx =
          (pos.getX(idx.getX(t)) + pos.getX(idx.getX(t + 1)) + pos.getX(idx.getX(t + 2))) / 3;
        const cy =
          -(pos.getZ(idx.getX(t)) + pos.getZ(idx.getX(t + 1)) + pos.getZ(idx.getX(t + 2))) / 3;
        if (cx > 45.5 && cx < 54.5 && cy > 5.5 && cy < 14.5) insideWater++;
      }
      expect(insideWater).toBe(0);
    });
  });

  describe("with bridge surface textures and street-clear piers", () => {
    const city: CityFixture = {
      ...emptyCity,
      roads: [
        {
          kind: "major",
          width: 12,
          bridge: true,
          points: [
            [0, 0],
            [100, 0],
          ],
        },
        {
          kind: "minor",
          width: 8,
          bridge: false,
          points: [
            [50, -50],
            [50, 50],
          ],
        },
      ],
    };
    const flatHigh: CitySurface = {
      surfaceHeight: () => 0,
      terrainHeight: () => 0,
      deckHeight: (x, y) => (Math.abs(y) < 10 && x >= -16 && x <= 116 ? 12 : 0),
      waterLevel: () => 0,
    };
    const { bridges, markings } = buildCityGeometry(city, flatHigh);

    it("tags bridge vertices with surface attributes for ground detail", () => {
      expect(bridges!.getAttribute("surface")).toBeDefined();
    });

    it("places bridge markings strictly above the deck surface", () => {
      const ys = vertices(markings!)
        .filter(([, y, z]) => y > 1 && Math.abs(z) < 10)
        .map(([, y]) => y);
      expect(ys.length).toBeGreaterThan(0);
      for (const y of ys) expect(y).toBeGreaterThan(12 + ROAD_LIFT.major + 0.01);
    });
  });

  describe("with two roads meeting at a corner", () => {
    const arm = (points: Vec2[]) => ({ kind: "minor" as const, width: 8, bridge: false, points });
    const { roads } = buildCityGeometry(
      {
        ...emptyCity,
        roads: [
          arm([
            [-20, 0],
            [0, 0],
          ]),
          arm([
            [0, 0],
            [0, 20],
          ]),
        ],
      },
      slope,
    );

    it("paves the outer corner", () => {
      const points = vertices(roads!);
      const index = roads!.index!;
      const covered = Array.from({ length: index.count / 3 }, (_, t) =>
        [0, 1, 2].map((k) => points[index.getX(t * 3 + k)]!).map(([x, , z]): Vec2 => [x, -z]),
      ).some((triangle) => pointInPolygon(1.5, -1.5, triangle));
      expect(covered).toBe(true);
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
        detail: {
          cornices: true,
          awnings: false,
          roofShapes: false,
          roofDetail: false,
          roadSpan: ROAD_SPAN,
        },
      });
      const top = Math.max(...vertices(geometry.buildingChunks[0]!).map(([, y]) => y));
      expect(wholeStoreys(city.buildings[0]!, top - PARAPET_RISE - 1 - PLINTH_MIN)).toBe(true);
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
      it("still trims the roof edge", () => {
        const detail = {
          cornices: true,
          awnings: true,
          roofShapes: false,
          roofDetail: false,
          roadSpan: ROAD_SPAN,
        };
        expect(top({ ...glassy, detail })).toBeGreaterThan(50);
        expect(top({ ...glassy, detail })).toBeLessThan(51);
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
          detail: {
            cornices: true,
            awnings: true,
            roofShapes: false,
            roofDetail: false,
            roadSpan: ROAD_SPAN,
          },
        });
        const top = Math.max(...vertices(geometry.buildingChunks[0]!).map(([, y]) => y));
        const start = (pitched[0]![0] + 8) * 0.1 + PLINTH_MIN;
        expect(wholeStoreys(city.buildings[0]!, top - PARAPET_RISE - start)).toBe(true);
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
      const top = Math.max(...heightsWhere(buildingChunks[0]!, (facade) => facade >= 0));
      expect(top).toBeCloseTo(30);
    });

    it("keeps a landmark's roof height", () => {
      const restyled = new Map([[0, { facade: "gothic" as const, height: 32, pinnacles: false }]]);
      const { buildingChunks } = buildCityGeometry(city, slope, { ...bare, restyled });
      const chunk = buildingChunks[0]!;
      const walls = heightsWhere(chunk, (facade) => facade === ATLAS_ROWS.gothic);
      const [start, top] = [Math.min(...walls), Math.max(...walls)];
      expect(top).toBeCloseTo(32);
      expect((top - start) / GOTHIC_STOREY_METRES).toBeCloseTo(5);
    });
  });

  describe("with wall surfaces", () => {
    const surfacesWhere = (
      geometry: BufferGeometry,
      keep: (normalY: number, facade: number, height: number) => boolean,
    ): number[] => {
      const normal = geometry.getAttribute("normal");
      const facade = geometry.getAttribute("facade");
      const position = geometry.getAttribute("position");
      const surface = geometry.getAttribute("wallSurface");
      const found = new Set<number>();
      for (let i = 0; i < position.count; i++) {
        if (keep(normal.getY(i), facade.getX(i), position.getY(i))) found.add(surface.getX(i));
      }
      return [...found];
    };
    const building = (facade: FacadeKind, height = 12) =>
      buildCityGeometry(
        cityOf({
          height,
          base: 0,
          footprint: styledFootprint(facade, height, (i) => square(i * 41, 0, 20)),
        }),
        flat,
        bare,
      ).buildingChunks[0]!;
    const sideWalls = (normalY: number, facade: number) => Math.abs(normalY) < 0.5 && facade >= 0;

    describe.each([
      ["brick", WALL_SURFACE.brick],
      ["stucco", WALL_SURFACE.stucco],
      ["townhouse", WALL_SURFACE.stucco],
      ["civic", WALL_SURFACE.stone],
    ] as const)("with a %s facade", (kind, surface) => {
      it("textures its side walls", () => {
        expect(surfacesWhere(building(kind), sideWalls)).toEqual([surface]);
      });
    });

    describe("with a glass tower", () => {
      it("leaves its walls plain", () => {
        expect(surfacesWhere(building("glass", 50), sideWalls)).toEqual([WALL_SURFACE.plain]);
      });
    });

    it("lays stone on the plinth", () => {
      const plinth = (normalY: number, facade: number, height: number) =>
        Math.abs(normalY) < 0.5 && facade < 0 && height < PLINTH_MIN;
      expect(surfacesWhere(building("brick"), plinth)).toEqual([WALL_SURFACE.stone]);
    });

    describe("with a flat roof", () => {
      it("greys a green roof's felt deck", () => {
        const footprint = styledFootprint(
          "civic",
          12,
          (i) => square(i * 50, 0, 32),
          (style) => style.roof === "#6E9A4E",
        );
        const saturation = (color: Color) => color.getHSL({ h: 0, s: 0, l: 0 }).s;
        const deck = faces(
          buildCityGeometry(cityOf({ height: 12, base: 0, footprint }), flat, bare)
            .buildingChunks[0]!,
        ).filter(({ normal }) => normal.y > 0.99);
        for (const { color } of deck) {
          expect(saturation(color)).toBeLessThan(saturation(new Color("#6E9A4E")) / 2);
        }
      });

      it("decks it in felt with plan uv", () => {
        const deck = faces(building("brick")).filter(({ normal }) => normal.y > 0.99);
        expect(deck.length).toBeGreaterThan(0);
        for (const { surface, points, uvs } of deck) {
          expect(surface).toBe(WALL_SURFACE.felt);
          points.forEach((p, k) => {
            expect(uvs[k]![0]).toBeCloseTo(p.x);
            expect(uvs[k]![1]).toBeCloseTo(p.z);
          });
        }
      });
    });

    describe("with a roofed terrace house", () => {
      const roofed = (shape: "pitched" | "mansard", surface: number) =>
        styledFootprint(
          "brick",
          7,
          (i) => square(i * 23, 7, 8),
          (style) => style.roofShape === shape && roofSurface(style.roof) === surface,
        );
      const house = (footprint: Vec2[], party: number[] = []) =>
        buildCityGeometry(cityOf({ height: 7, base: 0, footprint, party }), flat)
          .buildingChunks[0]!;
      const slopes = (geometry: BufferGeometry) =>
        faces(geometry).filter(
          ({ normal, surface }) =>
            normal.y > 0.2 && normal.y < 0.95 && surface !== WALL_SURFACE.stone,
        );
      const eavesOf = (geometry: BufferGeometry) =>
        Math.min(...slopes(geometry).flatMap(({ points }) => points.map((p) => p.y)));
      const ridgeOf = (geometry: BufferGeometry) =>
        Math.max(...slopes(geometry).flatMap(({ points }) => points.map((p) => p.y)));

      describe("with a pitched grey roof", () => {
        const chunk = house(roofed("pitched", WALL_SURFACE.slate));
        const slope = slopes(chunk);
        const eaves = eavesOf(chunk);
        const ridge = ridgeOf(chunk);
        const corners = slope.flatMap(({ points, uvs }) =>
          points.map((p, k): [number, number, number] => [p.y, ...uvs[k]!]),
        );

        it("slates its slopes", () => {
          expect(new Set(slope.map((face) => face.surface))).toEqual(new Set([WALL_SURFACE.slate]));
        });

        it("runs u along the eave", () => {
          const eaveU = corners.filter(([y]) => y === eaves).map(([, u]) => u);
          expect(Math.min(...eaveU)).toBeCloseTo(0);
          expect(Math.max(...eaveU)).toBeCloseTo(8);
        });

        it("runs v up the slope in metres", () => {
          const inset = (ridge - eaves) / PITCH_SLOPE;
          const length = Math.hypot(inset, ridge - eaves);
          for (const [y, , v] of corners) expect(v).toBeCloseTo(y === eaves ? 0 : length);
        });

        it("caps the ridge in slate", () => {
          const caps = faces(chunk).filter(
            ({ normal, points }) => normal.y > 0.99 && points.every((p) => p.y === ridge),
          );
          expect(caps.length).toBeGreaterThan(0);
          expect(new Set(caps.map((face) => face.surface))).toEqual(new Set([WALL_SURFACE.slate]));
        });
      });

      describe("with roof shapes only", () => {
        const chunk = buildCityGeometry(
          cityOf({ height: 7, base: 0, footprint: roofed("pitched", WALL_SURFACE.slate) }),
          flat,
          {
            detail: {
              cornices: true,
              awnings: false,
              roofShapes: true,
              roofDetail: false,
              roadSpan: ROAD_SPAN,
            },
          },
        ).buildingChunks[0]!;

        it("draws the slopes", () => {
          expect(slopes(chunk).length).toBeGreaterThan(0);
        });

        it("leaves out the chimneys", () => {
          const top = Math.max(...vertices(chunk).map(([, y]) => y));
          expect(top).toBeCloseTo(ridgeOf(chunk));
        });
      });

      describe("with a pitched red roof", () => {
        it("tiles its slopes in clay", () => {
          const slope = slopes(house(roofed("pitched", WALL_SURFACE.clay)));
          expect(new Set(slope.map((face) => face.surface))).toEqual(new Set([WALL_SURFACE.clay]));
        });
      });

      describe("with a mansard", () => {
        it("decks it in zinc with plan uv", () => {
          const chunk = house(roofed("mansard", WALL_SURFACE.slate));
          const ridge = ridgeOf(chunk);
          const deck = faces(chunk).filter(
            ({ normal, points }) => normal.y > 0.99 && points.every((p) => p.y === ridge),
          );
          expect(deck.length).toBeGreaterThan(0);
          for (const { surface, color, points, uvs } of deck) {
            expect(surface).toBe(WALL_SURFACE.zinc);
            expect(color.getHexString()).toBe("8e949a");
            points.forEach((p, k) => expect(uvs[k]).toEqual([p.x, p.z]));
          }
        });

        it("textures the band under it", () => {
          const chunk = house(roofed("mansard", WALL_SURFACE.slate));
          const eaves = eavesOf(chunk);
          const band = faces(chunk).filter(
            ({ normal, points }) =>
              Math.abs(normal.y) < 0.1 && points.every((p) => p.y > eaves - 1.1 && p.y <= eaves),
          );
          expect(band.length).toBeGreaterThan(0);
          for (const { surface, uvs } of band) {
            expect(surface).toBe(WALL_SURFACE.brick);
            expect(uvs.some(([u, v]) => u > 0 && v > 0)).toBe(true);
          }
        });
      });

      describe("with an exposed party gable", () => {
        const footprint = roofed("pitched", WALL_SURFACE.slate);
        const chunk = house(footprint, [0]);
        const eaves = eavesOf(chunk);
        const party = -footprint[0]![1];
        const near = (face: Face, reach: number) =>
          face.points.every((p) => Math.abs(p.z - party) <= reach + 1e-6);

        it("bricks the gable with metre uv", () => {
          const gable = faces(chunk).filter(
            (face) =>
              Math.abs(face.normal.y) < 0.1 &&
              near(face, 0) &&
              face.points.some((p) => p.y > eaves + 0.1),
          );
          expect(gable.length).toBeGreaterThan(0);
          for (const { surface, uvs } of gable) {
            expect(surface).toBe(WALL_SURFACE.brick);
            expect(uvs.some(([u, v]) => u > 0 && v > 0)).toBe(true);
          }
        });

        it("closes the wall up to the gable", () => {
          const wall = faces(chunk).filter(
            (face) => Math.abs(face.normal.y) < 0.1 && near(face, 0),
          );
          const spans = wall.map(({ points }) => points.map((p) => p.y));
          for (let y = 0.5; y < eaves; y += 0.05) {
            expect(spans.some((ys) => Math.min(...ys) <= y && Math.max(...ys) >= y)).toBe(true);
          }
        });

        it("copes the gable top in stone", () => {
          const ridge = ridgeOf(chunk);
          const coping = faces(chunk).filter(
            (face) => face.surface === WALL_SURFACE.stone && near(face, 0.05),
          );
          const points = coping.flatMap((face) => face.points);
          expect(Math.max(...points.map((p) => p.y))).toBeCloseTo(ridge + 0.08);
          expect(Math.max(...points.map((p) => Math.abs(p.z - party)))).toBeCloseTo(0.05);
        });
      });

      describe("with a taller neighbour", () => {
        it("leaves the gable uncoped", () => {
          const footprint = roofed("pitched", WALL_SURFACE.slate);
          const [x, y] = footprint[0]!;
          const chunk = buildCityGeometry(
            cityOf(
              { height: 7, base: 0, footprint, party: [0] },
              { height: 20, base: 0, footprint: square(x, y - 8, 8) },
            ),
            flat,
          ).buildingChunks[0]!;
          const party = -y;
          const coping = faces(chunk).filter(
            ({ surface, points }) =>
              surface === WALL_SURFACE.stone &&
              points.every((p) => Math.abs(p.z - party) <= 0.05 + 1e-6 && p.y > 8),
          );
          expect(coping).toEqual([]);
        });
      });
    });
  });

  describe("with a lower party neighbour", () => {
    const pair = ([footprint, height]: [Vec2[], number], low = 7): CityFixture =>
      cityOf(
        { height, base: 0, footprint, party: [1] },
        { height: low, base: 0, footprint: square(10.2, footprint[0]![1], 10), party: [3] },
      );
    const brick: [Vec2[], number] = [
      styledFootprint(
        "brick",
        20,
        (i) => square(0, i * 1e-3, 10),
        (style) => style.roofShape === "flat",
      ),
      20,
    ];
    const glass: [Vec2[], number] = [
      styledFootprint("glass", 45, (i) => square(0, i * 1e-3, 10)),
      45,
    ];
    const lowDetail: BuildingDecor = { detail: { ...bare.detail!, roadSpan: 5 } };
    const phone: BuildingDecor = { detail: { ...FULL_DETAIL, roofDetail: false } };

    for (const [name, footprint] of [
      ["corniced", brick],
      ["uncorniced", glass],
    ] as const) {
      describe(`with ${name} walls`, () => {
        for (const [profile, decor] of [
          ["desktop", {}],
          ["phone", phone],
          ["low", lowDetail],
        ] as const) {
          it(`crowns every wall on ${profile}`, () => {
            const defects = cityDefects(pair(footprint), flat, decor);
            expect(defects["crown.missing"]).toBeUndefined();
          });

          it(`cuts no window row on ${profile}`, () => {
            const defects = cityDefects(pair(footprint), flat, decor);
            expect(defects["facade.cutTop"]).toBeUndefined();
            expect(defects["facade.cutByNeighbour"]).toBeUndefined();
          });
        }
      });
    }

    describe("with a neighbour touching a corner", () => {
      it("keeps windows down the wall", () => {
        const [footprint, height] = brick;
        const corner = cityOf(
          { height, base: 0, footprint },
          { height: 12, base: 0, footprint: square(10.2, footprint[0]![1] - 9.6, 10) },
        );
        const walls: BufferGeometry[] = [];
        buildCityGeometry(corner, flat, {
          record: (building, piece) => {
            if (building === 0 && piece.kind === "walls") walls.push(piece.geometry);
          },
        });
        const blanked = walls.flatMap((geometry) => {
          const position = geometry.getAttribute("position");
          const facade = geometry.getAttribute("facade");
          return Array.from({ length: position.count }, (_, i) => i).filter(
            (i) => position.getX(i) > 9.9 && readGroundBand(facade.getY(i)).kind === "blank",
          );
        });
        expect(blanked).toEqual([]);
      });
    });

    describe("with a neighbour covering 70 % of the wall", () => {
      const long = (y: number): Vec2[] => [
        [0, y],
        [10, y],
        [10, y + 20],
        [0, y + 20],
      ];
      const footprint = styledFootprint(
        "brick",
        20,
        (i) => long(i * 1e-3),
        (style) => style.roofShape === "flat",
      );
      const y0 = footprint[0]![1];
      const city = cityOf(
        { height: 20, base: 0, footprint, party: [1] },
        {
          height: 12,
          base: 0,
          footprint: [
            [10.2, y0],
            [20, y0],
            [20, y0 + 14],
            [10.2, y0 + 14],
          ],
        },
      );
      const east = () => {
        const walls: BufferGeometry[] = [];
        buildCityGeometry(city, flat, {
          record: (building, piece) => {
            if (building === 0 && piece.kind === "walls") walls.push(piece.geometry);
          },
        });
        return walls.flatMap((geometry) => {
          const position = geometry.getAttribute("position");
          const facade = geometry.getAttribute("facade");
          return Array.from({ length: position.count / 3 }, (_, k) => k * 3)
            .filter((i) => [0, 1, 2].every((v) => position.getX(i + v) > 9.9))
            .map((i) => ({
              y: [0, 1, 2].reduce((sum, v) => sum - position.getZ(i + v) / 3, 0) - y0,
              band: readGroundBand(facade.getY(i)).kind,
              row: facade.getX(i),
            }));
        });
      };

      it("keeps window rows from the ground on the open stretch", () => {
        const open = east().filter(({ y }) => y > 16.5);
        expect(open.length).toBeGreaterThan(0);
        expect(open.every(({ band, row }) => band !== "blank" && row >= 0)).toBe(true);
      });

      it("blanks the covered stretch below the neighbour", () => {
        const covered = east().filter(({ y }) => y < 13.5);
        expect(covered.length).toBeGreaterThan(0);
        expect(covered.every(({ band }) => band === "blank")).toBe(true);
      });

      it("cuts no window row and crowns the top", () => {
        expect(cityDefects(city, flat, {})).toEqual({});
      });
    });

    describe("with shops beside a lower neighbour", () => {
      it("keeps the street shopfront", () => {
        const footprint = styledFootprint(
          "brick",
          20,
          (i) => square(0, i * 1e-3, 10),
          (style) => style.shops && style.roofShape === "flat",
        );
        const walls: BufferGeometry[] = [];
        buildCityGeometry(
          cityOf(
            { height: 20, base: 0, footprint, party: [1] },
            { height: 7, base: 0, footprint: square(10.2, footprint[0]![1], 10), party: [3] },
          ),
          flat,
          {
            record: (building, piece) => {
              if (building === 0 && piece.kind === "walls") walls.push(piece.geometry);
            },
          },
        );
        const bands = walls.flatMap((geometry) => {
          const position = geometry.getAttribute("position");
          const facade = geometry.getAttribute("facade");
          return Array.from({ length: position.count }, (_, i) => i)
            .filter((i) => position.getX(i) < 0.1 && facade.getX(i) >= 0)
            .map((i) => readGroundBand(facade.getY(i)).kind);
        });
        expect(new Set(bands)).toEqual(new Set(["ground"]));
      });
    });

    describe("with a taller neighbour", () => {
      it("adds no crown on the hidden wall", () => {
        const party: number[] = [];
        buildCityGeometry(pair(brick, 30), flat, {
          record: (building, piece) => {
            if (building !== 0 || piece.kind !== "crown") return;
            const xs = vertices(piece.geometry).map(([x]) => x);
            if (Math.min(...xs) > 9.9) party.push(Math.min(...xs));
          },
        });
        expect(party).toEqual([]);
      });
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

describe("terraceSlices", () => {
  const along = new Set([0]);
  const street = (ring: readonly Vec2[]) => ring.map((_, i) => along.has(i));
  const area = (ring: readonly Vec2[]) =>
    ring.reduce((sum, [x, y], i) => {
      const [nx, ny] = ring[(i + 1) % ring.length]!;
      return sum + (x * ny - nx * y) / 2;
    }, 0);

  it("keeps a gentle frontage whole", () => {
    const ring = square(0, 0, 20);
    expect(terraceSlices(ring, street(ring), () => 0)).toHaveLength(1);
  });

  it("splits a steep frontage into steps", () => {
    const ring = square(0, 0, 40);
    const slices = terraceSlices(ring, street(ring), (x) => x * 0.1);
    expect(slices).toHaveLength(4);
    expect(slices.reduce((sum, slice) => sum + area(slice.ring), 0)).toBeCloseTo(1600);
  });

  describe("with a concave footprint", () => {
    it("cuts each wing into its own piece", () => {
      const ring: Vec2[] = [
        [0, 0],
        [40, 0],
        [40, 30],
        [30, 30],
        [30, 10],
        [10, 10],
        [10, 30],
        [0, 30],
      ];
      const slices = terraceSlices(ring, street(ring), (x) => x * 0.1);
      expect(slices.every((slice) => area(slice.ring) > 0)).toBe(true);
      expect(slices.reduce((sum, slice) => sum + area(slice.ring), 0)).toBeCloseTo(800);
      expect(slices.every((slice) => slice.edges.filter((edge) => edge < 0).length <= 2)).toBe(
        true,
      );
    });
  });
});

describe("parapetRing", () => {
  const ring = square(0, 0, 10);

  describe("with an acute corner", () => {
    it("bevels the corner", () => {
      const wedge: Vec2[] = [
        [0, 0],
        [20, 0],
        [20, 3],
      ];
      parapetRing(wedge, new Set()).forEach(([x, y], i) => {
        const [rx, ry] = wedge[i]!;
        expect(Math.hypot(x - rx, y - ry)).toBeLessThanOrEqual(
          PARAPET_OVERHANG * Math.SQRT2 + 1e-9,
        );
      });
    });
  });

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

  it("renders plant and lifts in stucco", () => {
    const boxes = roofFurniture(block, ROOF);
    const tall = boxes.filter((box) => box.size[1] > 1);
    expect(tall.length).toBeGreaterThan(0);
    expect(new Set(tall.map((box) => box.surface))).toEqual(new Set([WALL_SURFACE.stucco]));
    expect(
      boxes.filter((box) => box.size[1] < 1).every((box) => box.surface === WALL_SURFACE.plain),
    ).toBe(true);
  });

  describe("with a slit in the roof", () => {
    it("keeps every box clear of it", () => {
      const slit: Vec2[] = [
        [0, 0],
        [40, 0],
        [40, 40],
        [12.2, 40],
        [12.2, 20],
        [11.8, 20],
        [11.8, 40],
        [0, 40],
      ];
      for (const { at, angle, size } of roofFurniture(slit, ROOF)) {
        const [ux, uy] = [Math.cos(angle), Math.sin(angle)];
        const covered = slit.filter(([x, y]) => {
          const [dx, dy] = [x - at[0], y - at[1]];
          return (
            Math.abs(dx * ux + dy * uy) < size[0] / 2 && Math.abs(-dx * uy + dy * ux) < size[2] / 2
          );
        });
        expect(covered).toEqual([]);
      }
    });
  });

  describe("with a banded roof", () => {
    it("adds a ridge between bands", () => {
      const ridges = roofFurniture(square(0, 0, 60), ROOF).filter((box) => box.size[0] < 1);
      expect(ridges.length).toBe(roofPatches(square(0, 0, 60), ROOF).length - 1);
    });
  });
});

describe("buildCityGeometry chimneys", () => {
  const chunk = buildCityGeometry(
    cityOf({
      height: 12,
      base: 0,
      footprint: styledFootprint("brick", 12, (i) => square(i * 37, 0, 12)),
    }),
    flat,
  ).buildingChunks[0]!;
  const all = faces(chunk);
  const crest = Math.max(...all.flatMap(({ points }) => points.map((p) => p.y)));
  const stack = all.filter(({ points }) => points.some((p) => p.y === crest));
  const sides = stack.filter(({ normal }) => Math.abs(normal.y) < 0.1);

  it("bricks its sides", () => {
    expect(sides.length).toBeGreaterThan(0);
    expect(new Set(sides.map((face) => face.surface))).toEqual(new Set([WALL_SURFACE.brick]));
  });

  it("measures side v from the building base", () => {
    const offsets = (list: Face[]) =>
      list.flatMap(({ points, uvs }) => points.map((p, k) => p.y - uvs[k]![1]));
    const walls = all.filter(
      (face) =>
        Math.abs(face.normal.y) < 0.1 &&
        face.surface === WALL_SURFACE.brick &&
        !stack.includes(face),
    );
    const base = offsets(walls)[0]!;
    expect(walls.length).toBeGreaterThan(0);
    for (const offset of [...offsets(walls), ...offsets(sides)]) expect(offset).toBeCloseTo(base);
  });

  it("tops it in stone", () => {
    const top = stack.filter(({ normal }) => normal.y > 0.99);
    expect(top.length).toBeGreaterThan(0);
    expect(new Set(top.map((face) => face.surface))).toEqual(new Set([WALL_SURFACE.stone]));
  });
});

describe("roof furniture footing", () => {
  const footing = (footprint: Vec2[]) => {
    const all = faces(
      buildCityGeometry(cityOf({ height: 12, base: 0, footprint }), flat).buildingChunks[0]!,
    );
    const crest = Math.max(...all.flatMap(({ points }) => points.map((p) => p.y)));
    const stacks = all.filter(
      ({ surface, points }) =>
        surface === WALL_SURFACE.brick && points.some((p) => p.y > crest - 1e-3),
    );
    const roofs = all.filter((face) => face.surface !== WALL_SURFACE.stone && face.normal.y > 0.2);
    const roofAt = (x: number, z: number) =>
      Math.max(
        -Infinity,
        ...roofs.flatMap(({ points: [a, b, c] }) => {
          const area = (b!.x - a!.x) * (c!.z - a!.z) - (b!.z - a!.z) * (c!.x - a!.x);
          const u = ((c!.x - b!.x) * (z - b!.z) - (c!.z - b!.z) * (x - b!.x)) / area;
          const v = ((a!.x - c!.x) * (z - c!.z) - (a!.z - c!.z) * (x - c!.x)) / area;
          const w = 1 - u - v;
          return Math.min(u, v, w) < -1e-6 ? [] : [u * a!.y + v * b!.y + w * c!.y];
        }),
      );
    const feet = stacks.flatMap(({ points }) => points.filter((p) => p.y < crest - 1e-3));
    return { stacks, feet, roofAt };
  };
  const brick = (keep: (style: FacadeStyle) => boolean) =>
    styledFootprint("brick", 12, (i) => square(i * 37, 0, 12), keep);

  describe("with a flat roof behind a parapet", () => {
    const { feet, roofAt } = footing(brick((style) => style.roofShape === "flat"));

    it("stands chimneys on the deck", () => {
      expect(feet.length).toBeGreaterThan(0);
      for (const p of feet) expect(p.y).toBeCloseTo(roofAt(p.x, p.z), 3);
    });
  });

  describe("with a pitched roof", () => {
    const { feet, roofAt } = footing(brick((style) => style.roofShape === "pitched"));

    it("follows the slope at every corner", () => {
      expect(feet.length).toBeGreaterThan(0);
      for (const p of feet) expect(p.y).toBeCloseTo(roofAt(p.x, p.z), 3);
    });
  });

  describe("with a roof narrower than a stack", () => {
    const sliver = styledFootprint(
      "brick",
      12,
      (i): Vec2[] => [
        [i * 37, 0],
        [i * 37 + 24, 0],
        [i * 37 + 24, 0.5],
        [i * 37, 0.5],
      ],
      (style) => style.roofShape === "flat",
    );
    const { stacks } = footing(sliver);

    it("keeps chimneys inside the footprint", () => {
      for (const p of stacks.flatMap(({ points }) => points))
        expect(pointInPolygon(p.x, -p.z, sliver)).toBe(true);
    });
  });
});

describe("cornice beside an unmarked neighbour", () => {
  const tall = styledFootprint(
    "brick",
    20,
    (i) => square(i * 37, 0, 10),
    (s) => s.cornice,
  );
  const [x0, y0] = tall[0]!;
  const low = square(x0 + 10, y0, 10);
  const chunk = buildCityGeometry(
    cityOf({ height: 20, base: 0, footprint: tall }, { height: 6, base: 0, footprint: low }),
    flat,
  ).buildingChunks[0]!;

  it("keeps the parapet off its roof", () => {
    const over = vertices(chunk).filter(([x, y]) => y > 10 && x > x0 + 10.01);
    expect(over).toEqual([]);
  });

  describe("with a neighbour along part of the wall", () => {
    const shed: Vec2[] = [
      [x0 + 10, y0],
      [x0 + 14, y0],
      [x0 + 14, y0 + 4],
      [x0 + 10, y0 + 4],
    ];
    const partly = faces(
      buildCityGeometry(
        cityOf({ height: 20, base: 0, footprint: tall }, { height: 6, base: 0, footprint: shed }),
        flat,
      ).buildingChunks[0]!,
    ).filter(({ points }) => points.every((p) => p.y > 10 && p.x > x0 + 10.01));
    const overShed = ({ points }: Face) =>
      pointInPolygon(
        points.reduce((sum, p) => sum + p.x, 0) / 3,
        points.reduce((sum, p) => sum - p.z, 0) / 3,
        shed,
      );

    it("drops the parapet over its roof", () => {
      expect(partly.filter(overShed)).toEqual([]);
    });

    it("keeps it along the open stretch", () => {
      expect(partly.length).toBeGreaterThan(0);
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

describe("Pass 2 road, plaza, and bridge fixes", () => {
  it("caps low undercroft buildings below bridge soffits and omits tall encroaching buildings", () => {
    const bridgeRoad = {
      kind: "major" as const,
      width: 10,
      bridge: true,
      points: [
        [-40, 220],
        [40, 220],
      ] as Vec2[],
    };
    const lowWorld = buildCityGeometry(
      {
        ...emptyCity,
        roads: [bridgeRoad],
        buildings: [{ base: 0, height: 15, footprint: square(-10, 210, 20) }],
      },
      slope,
    );
    expect(lowWorld.drawnTops.get(0)).toBeLessThanOrEqual(DECK - 1.8);

    const tallWorld = buildCityGeometry(
      {
        ...emptyCity,
        roads: [bridgeRoad],
        buildings: [{ base: 0, height: 35, footprint: square(-10, 210, 20) }],
      },
      slope,
    );
    expect(tallWorld.drawnTops.get(0)).toBeUndefined();
  });

  it("fills parallel-lane sliver gaps and suppresses colliding inner kerbs", () => {
    const parallel = buildCityGeometry(
      {
        ...emptyCity,
        roads: [
          {
            kind: "major",
            width: 10,
            bridge: false,
            points: [
              [0, 0],
              [60, 0],
            ],
          },
          {
            kind: "major",
            width: 10,
            bridge: false,
            points: [
              [0, 11.5],
              [60, 11.5],
            ],
          },
        ],
      },
      flat,
    );
    const pts = vertices(parallel.roads!);
    const inGap = pts.filter(([, , z]) => -z > 5.2 && -z < 6.3);
    expect(inGap.length).toBeGreaterThan(0);
    const kerbInGap = inGap.filter(([, y]) => y >= ROAD_LIFT.major + KERB_RISE - 0.01);
    expect(kerbInGap).toEqual([]);
  });

  it("omits pedestrian walks inside plazas", () => {
    const geom = buildCityGeometry(
      {
        ...emptyCity,
        areas: [{ kind: "plaza", polygon: square(0, 0, 40) }],
        roads: [
          {
            kind: "pedestrian",
            width: 6,
            bridge: false,
            points: [
              [5, 20],
              [35, 20],
            ],
          },
        ],
      },
      flat,
    );
    expect(geom.roads).toBeUndefined();
  });
});
