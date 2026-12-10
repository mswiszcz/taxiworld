import { uvRect } from "./decalLayout.ts";
import { describe, expect, it } from "vitest";
import {
  Color,
  InstancedMesh,
  Matrix4,
  Mesh,
  Raycaster,
  Vector3,
  type BufferGeometry,
} from "three";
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
import { PITCH_SLOPE } from "./buildings/roofShape.ts";
import { BAY_METRES, MIN_BAY_METRES, WALL_END } from "./facadeAtlas.ts";
import { DORMER_RISE } from "./roofKit/dormers.ts";
import { checkPieces, type Invariant } from "./buildings/check.ts";
import { drawCity } from "./buildings/checkCity.ts";
import {
  CHUNK_SIZE,
  DRAPE_STEP,
  FULL_DETAIL,
  KERB_APRON,
  KERB_FOOT,
  KERB_STEP,
  KERB_WIDTH,
  MARKING_LIFT,
  BASEMENT_SILL,
  PLINTH_RISE,
  ROAD_LIFT,
  PARAPET_OVERHANG,
  ROAD_SPAN,
  WATER_LIFT,
  buildCityGeometry,
  bumpSignParts,
  drapeLine,
  kerbProfiles,
  parapetRing,
  type BuildingDecor,
  type CityDetail,
  type CitySurface,
} from "./cityGeometry.ts";
import { PARAPET_RISE, PLINTH_MIN, RoadIndex, buildEnvelope } from "./buildings/envelope.ts";
import { AdView } from "./adView.ts";
import { ROAD_SINK } from "./roadSink.ts";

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

function defectsOf(city: CityFixture, decor: BuildingDecor, ...only: Invariant[]) {
  return checkPieces(drawCity(city, flat, decor))
    .filter(({ invariant }) => only.includes(invariant))
    .map(({ invariant, building, detail }) => ({ invariant, building, detail }));
}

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

const emptyCity: CityFixture = { buildings: [], roads: [], areas: [] };

it("keeps all mural corners on a facade", () => {
  const adSlots: CityData["adSlots"] = [
    { id: 8, kind: "wall", position: [10, 0], heading: -Math.PI / 2 },
  ];
  const geometry = buildCityGeometry(
    { ...emptyCity, buildings: [{ footprint: square(0, 0, 20), height: 11, base: 0 }], adSlots },
    flat,
  );
  const ads = new AdView(adSlots, flat.surfaceHeight, { wallMounts: geometry.wallAdMounts });
  const mural = ads.group.getObjectByName("walls") as InstancedMesh;
  expect(mural.count).toBe(1);
  const matrix = new Matrix4();
  mural.getMatrixAt(0, matrix);
  const city = geometry.buildingChunks.map((chunk) => new Mesh(chunk));
  const corners = mural.geometry.getAttribute("position");
  for (let i = 0; i < corners.count; i++) {
    const corner = new Vector3().fromBufferAttribute(corners, i).applyMatrix4(matrix);
    const ray = new Raycaster(corner, new Vector3(0, 0, -1), 0, 0.15);
    expect(ray.intersectObjects(city).length).toBeGreaterThan(0);
  }
  ads.dispose();
});

it.each([
  { footprint: square(8, -5.2, 5) },
  {
    footprint: [
      [-12, -0.12],
      [33, -0.12],
      [33, -0.075],
      [-12, -0.075],
    ] as Vec2[],
  },
])("omits a mural behind a neighbour", ({ footprint }) => {
  const adSlots: CityData["adSlots"] = [
    { id: 8, kind: "wall", position: [10, 0], heading: -Math.PI / 2 },
  ];
  const buildings: Building[] = [
    { footprint: square(0, 0, 20), height: 11, base: 0 },
    { footprint, height: 7, base: 0 },
  ];
  const geometry = buildCityGeometry({ ...emptyCity, buildings, adSlots }, flat);
  const ads = new AdView(adSlots, flat.surfaceHeight, { wallMounts: geometry.wallAdMounts });
  expect(ads.group.getObjectByName("wall:")).toBeUndefined();
  ads.dispose();
});

it("levels the paving across the bank", () => {
  const surface: CitySurface = {
    ...flat,
    surfaceHeight: (_x, y) => Math.max(0, y - 37) * 0.75,
    waterLevel: () => 0,
  };
  const geometry = buildCityGeometry(
    {
      ...emptyCity,
      bounds: { minX: 0, maxX: 40, minY: -10, maxY: 60 },
      areas: [{ kind: "water", polygon: square(0, 0, 40) }],
    },
    surface,
  );
  expect(geometry.banks).toBeDefined();
  const pavement = new Mesh(geometry.bankPaving);
  const topAt = (y: number) =>
    new Raycaster(new Vector3(20, 50, -y), new Vector3(0, -1, 0)).intersectObject(pavement)[0]
      ?.point.y;
  expect(topAt(40.2)).toBeGreaterThan(surface.surfaceHeight(20, 40.2));
  expect(topAt(41)).toBeCloseTo(topAt(40.2)!, 4);
  expect(topAt(46)).toBeGreaterThanOrEqual(surface.surfaceHeight(20, 46));
  expect(topAt(53.8)).toBeCloseTo(surface.surfaceHeight(20, 53.8), 0);
});

it("builds a level stone curb above sloped uphill plaza ground around fountain basins", () => {
  const slopedPlazaSurface: CitySurface = {
    ...flat,
    surfaceHeight: (x, y) => Math.max(0, (x + y) * 0.08),
    waterLevel: () => 2.2,
  };
  const geometry = buildCityGeometry(
    {
      ...emptyCity,
      bounds: { minX: -30, maxX: 30, minY: -30, maxY: 30 },
      areas: [
        { kind: "plaza", polygon: square(-25, -25, 50) },
        { kind: "water", polygon: square(-8, -8, 16) },
      ],
    },
    slopedPlazaSurface,
  );
  const areaMesh = new Mesh(geometry.areas);
  const lo = new Raycaster(new Vector3(0, 20, 8.2), new Vector3(0, -1, 0)).intersectObject(
    areaMesh,
  )[0]?.point.y;
  const hi = new Raycaster(new Vector3(0, 20, -8.2), new Vector3(0, -1, 0)).intersectObject(
    areaMesh,
  )[0]?.point.y;
  expect(lo).toBeDefined();
  expect(hi).toBeDefined();
  expect(lo!).toBeCloseTo(hi!, 3);
  expect(hi!).toBeGreaterThan(slopedPlazaSurface.surfaceHeight(8, 8) + 0.25);
});

it("keeps smooth upward normals on needle plaza triangles across curved terrain", () => {
  const curved: CitySurface = {
    ...flat,
    surfaceHeight: (x, y) => 0.004 * x * x + 0.01 * y,
  };
  const geometry = buildCityGeometry(
    {
      ...emptyCity,
      bounds: { minX: -10, maxX: 40, minY: -10, maxY: 30 },
      areas: [
        {
          kind: "plaza",
          polygon: [
            [0, 0],
            [30, 0],
            [30, 0.002],
            [3, 18],
            [0, 20],
          ],
        },
      ],
    },
    curved,
  );
  const areas = geometry.areas!;
  const pos = areas.getAttribute("position");
  const norm = areas.getAttribute("normal");
  const idx = areas.getIndex()!;
  for (let i = 0; i < norm.count; i++) {
    expect(norm.getY(i)).toBeGreaterThan(0.95);
  }
  for (let i = 0; i < idx.count; i += 3) {
    const a = idx.getX(i);
    const b = idx.getX(i + 1);
    const c = idx.getX(i + 2);
    const mx = (pos.getX(a) + pos.getX(b) + pos.getX(c)) / 3;
    const my = -(pos.getZ(a) + pos.getZ(b) + pos.getZ(c)) / 3;
    const mh = (pos.getY(a) + pos.getY(b) + pos.getY(c)) / 3;
    expect(mh).toBeGreaterThan(curved.surfaceHeight(mx, my));
  }
});

it("gives interior paved water bodies a stone curb while park ponds use grass banks", () => {
  const slopedPaved: CitySurface = {
    ...flat,
    surfaceHeight: (x, y) => Math.max(0, (x + y) * 0.08),
    waterLevel: () => 2.2,
  };
  const urban = buildCityGeometry(
    {
      ...emptyCity,
      bounds: { minX: -30, maxX: 30, minY: -30, maxY: 30 },
      areas: [{ kind: "water", polygon: square(-6, -6, 12) }],
    },
    slopedPaved,
  );
  const urbanMesh = new Mesh(urban.areas);
  const curbHit = new Raycaster(new Vector3(0, 20, -6.25), new Vector3(0, -1, 0)).intersectObject(
    urbanMesh,
  )[0];
  expect(curbHit).toBeDefined();
  expect(curbHit!.point.y).toBeGreaterThan(slopedPaved.surfaceHeight(6, 6) + 0.25);
  expect(urban.areas!.getAttribute("color").getX(curbHit!.face!.a)).toBeGreaterThan(0.7);

  const flatWaterZero: CitySurface = { ...flat, waterLevel: () => 0 };
  const parked = buildCityGeometry(
    {
      ...emptyCity,
      bounds: { minX: -30, maxX: 30, minY: -30, maxY: 30 },
      areas: [
        { kind: "park", polygon: square(-25, -25, 50) },
        { kind: "water", polygon: square(-6, -6, 12) },
      ],
    },
    flatWaterZero,
  );
  const parkMesh = new Mesh(parked.areas);
  const bankHit = new Raycaster(new Vector3(0, 20, -6.25), new Vector3(0, -1, 0)).intersectObject(
    parkMesh,
  )[0];
  expect(bankHit).toBeDefined();
  expect(bankHit!.point.y).toBeLessThan(0.45);
  expect(parked.areas!.getAttribute("color").getX(bankHit!.face!.a)).toBeLessThan(0.3);
});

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
    ledges: "shelf" as const,
    roofDetail: false,
    chimneys: 0,
    dormers: false,
    projections: "none" as const,
    roadSpan: ROAD_SPAN,
    waterfront: "full",

    trims: false,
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
      expect(total).toBe(206);
    });

    it("maps north to negative z", () => {
      const walls = buildingChunks.flatMap((chunk) => {
        const facade = chunk.getAttribute("facade");
        return vertices(chunk).filter((_, i) => facade.getX(i) >= 0);
      });
      expect(Math.min(...walls.map(([, , z]) => z))).toBeCloseTo(-35);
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

    const uprights = (surface: (kind: number) => boolean) => {
      const normal = chunk.getAttribute("normal");
      const position = chunk.getAttribute("position");
      const kinds = chunk.getAttribute("wallSurface");
      return vertices(chunk).filter(
        (_, i) => Math.abs(normal.getY(i)) < 0.1 && position.getY(i) < 5 && surface(kinds.getX(i)),
      );
    };

    it("keeps the stone low over the ground", () => {
      const stone = uprights((kind) => kind === WALL_SURFACE.stone);
      expect(stone.length).toBeGreaterThan(0);
      for (const [x, y] of stone) expect(y - x * 0.1).toBeLessThanOrEqual(PLINTH_RISE + 1e-6);
    });

    it("fills the rest with wall downhill", () => {
      const wall = uprights((kind) => kind !== WALL_SURFACE.stone).filter(
        ([, y]) => y < 2.15 - 1e-3,
      );
      expect(Math.min(...wall.map(([x, y]) => y - x * 0.1))).toBeCloseTo(PLINTH_RISE);
    });

    it("keeps the facade start level", () => {
      const windows = heightsWhere(chunk, (facade) => facade >= 0);
      expect(Math.min(...windows)).toBeCloseTo(2 + PLINTH_MIN);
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

  describe("with a tall plinth", () => {
    const footprint = square(0, 10, 6);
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
        {
          kind: "minor",
          width: 8,
          bridge: false,
          points: [
            [x + 11, 6],
            [x + 11, 25],
          ],
        },
      ],
    };
    const chunk = buildCityGeometry(city, steep, bare).buildingChunks[0]!;
    const facade = chunk.getAttribute("facade");
    const normal = chunk.getAttribute("normal");
    const band = (axis: "x" | "z") =>
      vertices(chunk).filter(
        (_, i) =>
          (axis === "x" ? normal.getX(i) > 0.9 : normal.getZ(i) > 0.9) &&
          facade.getX(i) >= 0 &&
          facade.getY(i) === NO_ATLAS,
      );

    it("keeps windows from the ground over it", () => {
      expect(band("z").length).toBeGreaterThan(0);
    });

    it("keeps windows where the plinth is low", () => {
      expect(band("x").length).toBeGreaterThan(0);
    });
  });

  describe("with a stepped terrace on a skewed plot", () => {
    const hill: CitySurface = { ...slope, surfaceHeight: (x) => x * 0.06 };
    const footprint: Vec2[] = [
      [0, 10],
      [18.7, 10.1],
      [37.3, 10],
      [50, 23.4],
      [4.9, 23.4],
    ];
    const city: CityFixture = {
      ...emptyCity,
      buildings: [{ height: 15, base: 0, footprint }],
      roads: [
        {
          kind: "minor",
          width: 8,
          bridge: false,
          points: [
            [-60, 5],
            [200, 5],
          ],
        },
      ],
    };
    const input = drawCity(city, hill);
    const found = (invariant: Invariant) =>
      checkPieces(input).filter((defect) => defect.invariant === invariant);

    it("steps it", () => {
      expect(input.slices!.length).toBeGreaterThan(1);
    });

    it("closes every step top", () => {
      expect(found("I1")).toEqual([]);
    });

    it("crowns no step a sibling hides", () => {
      expect(found("I10")).toEqual([]);
    });
  });

  describe("with door porticos on a slope", () => {
    const city = (footprint: Vec2[]): CityFixture => ({
      ...emptyCity,
      buildings: [{ height: 15, base: 0, footprint }],
      roads: [
        {
          kind: "minor",
          width: 8,
          bridge: false,
          points: [
            [footprint[0]![0] - 30, 5],
            [footprint[0]![0] + 70, 5],
          ],
        },
      ],
    });
    const floorsOf = (footprint: Vec2[]) => {
      const fixture = city(footprint);
      const { slices } = buildEnvelope({
        buildings: fixture.buildings,
        roads: new RoadIndex(fixture.roads),
        heightAt: slope.surfaceHeight,
      });
      const porticos = buildCityGeometry(fixture, slope).trims.filter(
        ({ piece }) => piece === "trim_portico",
      );
      return porticos.map(({ x, h }) => {
        const section = slices.find(({ ring }) => {
          const xs = ring.map(([px]) => px);
          return x > Math.min(...xs) && x < Math.max(...xs);
        })!;
        return [h, section.grid.origin] as const;
      });
    };
    const footprint = Array.from({ length: 60 }, (_, k): Vec2[] => [
      [k * 7, 10],
      [k * 7 + 40, 10],
      [k * 7 + 40, 22],
      [k * 7, 22],
    ]).find((ring) => new Set(floorsOf(ring).map(([, floor]) => floor)).size > 1)!;

    it("stands each on its section floor", () => {
      for (const [h, floor] of floorsOf(footprint)) expect(h).toBeCloseTo(floor);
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
      const minRoadTriangles =
        (Math.ceil(100 / DRAPE_STEP) + Math.ceil(50 / DRAPE_STEP)) * Math.ceil(10 / ROAD_SPAN) * 2;
      expect(triangles(geometry.roads!)).toBeGreaterThanOrEqual(minRoadTriangles);
      expect(triangles(geometry.kerbs!)).toBeGreaterThan(Math.ceil(100 / KERB_STEP) * 4);
    });

    it("drapes every vertex on the ground", () => {
      for (const [x, y] of vertices(geometry.roads!)) {
        expect(Math.abs(y - x * 0.1 - ROAD_LIFT.major)).toBeLessThan(1e-4);
      }
      const kerbLifts = [ROAD_LIFT.major, KERB_FOOT];
      for (const [x, y] of vertices(geometry.kerbs!)) {
        expect(kerbLifts.some((h) => Math.abs(y - x * 0.1 - h) < 1e-4)).toBe(true);
      }
    });

    it("tops kerbs flush with the pavement", () => {
      const lifts = vertices(geometry.kerbs!).map(([x, y]) => y - x * 0.1);
      expect(Math.max(...lifts)).toBeCloseTo(KERB_FOOT, 4);
    });

    it("sinks the road below the pavement", () => {
      const lifts = vertices(geometry.roads!).map(([x, y]) => y - x * 0.1);
      expect(Math.min(...lifts)).toBeCloseTo(ROAD_LIFT.major, 4);
      expect(-ROAD_LIFT.minor).toBeCloseTo(ROAD_SINK, 6);
    });

    describe("with a major and a minor road", () => {
      const built = buildCityGeometry(
        {
          ...emptyCity,
          roads: [
            {
              kind: "major",
              width: 10,
              bridge: false,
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
                [0, 400],
                [100, 400],
              ],
            },
          ],
        },
        flat,
      );
      const mixed = built.roads!;
      const tierLifts = mixed.groups.map(({ start, count }) => {
        const lifts = new Set<number>();
        const index = mixed.index!;
        for (let i = start; i < start + count; i++) {
          lifts.add(Math.round(mixed.getAttribute("position").getY(index.getX(i)) * 1000));
        }
        return lifts;
      });

      it("tiers minor, major, and separate kerbs", () => {
        expect(mixed.groups.length).toBe(2);
        expect([...tierLifts[0]!]).toEqual([Math.round(ROAD_LIFT.minor * 1000)]);
        expect([...tierLifts[1]!]).toEqual([Math.round(ROAD_LIFT.major * 1000)]);
        expect(
          vertices(built.kerbs!).some(
            ([, y]) => Math.round(y * 1000) === Math.round(KERB_FOOT * 1000),
          ),
        ).toBe(true);
      });

      it("covers every triangle exactly once", () => {
        const spans = mixed.groups.map(({ start, count }) => [start, start + count]);
        expect(spans[0]![0]).toBe(0);
        expect(spans.slice(1).map(([from]) => from)).toEqual(
          spans.slice(0, -1).map(([, to]) => to),
        );
        expect(spans.at(-1)![1]).toBe(mixed.index!.count);
      });
    });

    describe("with kerb profiles", () => {
      const profiles = kerbProfiles(10, -1);
      const plus = profiles[0]!;
      const minus = profiles[1]!;

      it("gives each side three sharp kerb points", () => {
        expect(plus).toHaveLength(3);
        expect(minus).toHaveLength(3);
      });

      it("keeps the kerb top flat", () => {
        expect(plus[0]).toEqual([5 + KERB_WIDTH + KERB_APRON, KERB_FOOT]);
        expect(plus[1]).toEqual([5, KERB_FOOT]);
        expect(minus[1]).toEqual([-5, KERB_FOOT]);
        expect(minus[2]).toEqual([-5 - KERB_WIDTH - KERB_APRON, KERB_FOOT]);
      });

      it("steps straight down to the road", () => {
        expect(plus[1]).toEqual([5, KERB_FOOT]);
        expect(plus[2]).toEqual([5, -1]);
        expect(minus[0]).toEqual([-5, -1]);
        expect(minus[1]).toEqual([-5, KERB_FOOT]);
      });
    });

    it("paints markings above the road", () => {
      const lifts = vertices(geometry.markings!)
        .filter(([, , z]) => z > -100)
        .map(([x, y]) => y - x * 0.1);
      for (const lift of lifts) expect(lift).toBeCloseTo(ROAD_LIFT.major + MARKING_LIFT, 4);
    });

    describe("with the decal atlas uvs", () => {
      const markings = geometry.markings!;
      const uv = markings.getAttribute("uv");
      const solid = uvRect("solid");
      const inSolid = (i: number) =>
        uv.getX(i) >= solid.u0 &&
        uv.getX(i) <= solid.u1 &&
        uv.getY(i) >= solid.v0 &&
        uv.getY(i) <= solid.v1;
      const triangles = Array.from({ length: markings.index!.count / 3 }, (_, t) =>
        [0, 1, 2].map((k) => markings.index!.getX(t * 3 + k)),
      );

      it("gives every marking vertex a uv inside the atlas", () => {
        expect(uv.count).toBe(markings.getAttribute("position").count);
        for (let i = 0; i < uv.count; i++) {
          expect(uv.getX(i)).toBeGreaterThanOrEqual(0);
          expect(uv.getX(i)).toBeLessThanOrEqual(1);
          expect(uv.getY(i)).toBeGreaterThanOrEqual(0);
          expect(uv.getY(i)).toBeLessThanOrEqual(1);
        }
      });

      it("points plain strips at the solid cell", () => {
        const solidVertices = triangles.filter((corners) => corners.every(inSolid));
        expect(solidVertices.length).toBeGreaterThan(0);
        for (const corners of triangles) {
          expect(corners.every(inSolid) || corners.every((i) => !inSolid(i))).toBe(true);
        }
      });

      it("cuts art decals into pieces of at most 3 m", () => {
        const position = markings.getAttribute("position");
        const art = triangles.filter((corners) => !corners.some(inSolid));
        expect(art.length).toBeGreaterThan(0);
        for (const [a, b, c] of art) {
          for (const [p, q] of [
            [a, b],
            [b, c],
            [c, a],
          ] as const) {
            const length = Math.hypot(
              position.getX(p!) - position.getX(q!),
              position.getZ(p!) - position.getZ(q!),
            );
            expect(length).toBeLessThanOrEqual(3);
          }
        }
      });
    });

    it("faces decal quads up", () => {
      const normal = geometry.markings!.getAttribute("normal");
      for (let i = 0; i < normal.count; i++) expect(normal.getY(i)).toBeGreaterThan(0.9);
    });

    it("keeps bridges out of road ribbons", () => {
      const zs = vertices(geometry.roads!).map(([, , z]) => z);
      expect(Math.min(...zs)).toBeGreaterThan(-100);
    });

    it("lays bridge decks at deck height", () => {
      const heights = vertices(geometry.bridges!).map(([, y]) => y);
      expect(Math.max(...heights)).toBeCloseTo(DECK, 2);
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

    it("leaves Westminster open above deck", () => {
      const westminster = { ...roads[0]!, name: "Westminster Bridge" };
      const bridge = buildCityGeometry({ ...emptyCity, roads: [westminster] }, surface).bridges!;
      const points = vertices(bridge).filter(([x]) => x > 30 && x < 170);
      expect(points.length).toBeGreaterThan(0);
      expect(Math.max(...points.map(([x, y]) => y - surface.deckHeight(x, 0)))).toBeLessThan(2);
    });

    it("leaves an open span unframed", () => {
      const open = { ...roads[0]!, parapets: false as const };
      const bridge = buildCityGeometry({ ...emptyCity, roads: [open] }, surface).bridges!;
      const points = vertices(bridge).filter(([x]) => x > 30 && x < 170);
      expect(points.length).toBeGreaterThan(0);
      expect(Math.max(...points.map(([x, y]) => y - surface.deckHeight(x, 0)))).toBeLessThan(1);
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
    const { roads, kerbs } = buildCityGeometry(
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

    it("draws major asphalt before skirts", () => {
      const positions = roads!.getAttribute("position");
      const surfaces = roads!.getAttribute("surface");
      const lastGroup = roads!.groups.at(-1)!;
      const last = roads!.index!.getX(lastGroup.start + lastGroup.count - 1);
      const ground = slope.surfaceHeight(positions.getX(last), -positions.getZ(last));
      expect(surfaces.getX(last)).toBe(1);
      expect(positions.getY(last) - ground).toBeCloseTo(ROAD_LIFT.major, 4);
    });

    it("builds a separate kerb batch in kerb stone", () => {
      const color = kerbs!.getAttribute("color");
      const first = kerbs!.index!.getX(0);
      const painted = new Color(color.getX(first), color.getY(first), color.getZ(first));
      expect(painted.getHexString()).toBe("c2bbb1");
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
      const col = areas!.getAttribute("color");
      const idx = areas!.index!;
      const bankHex = new Color("#627D48").getHexString();
      let insideWater = 0;
      for (let t = 0; t < idx.count; t += 3) {
        const i0 = idx.getX(t);
        const cx = (pos.getX(i0) + pos.getX(idx.getX(t + 1)) + pos.getX(idx.getX(t + 2))) / 3;
        const cy = -(pos.getZ(i0) + pos.getZ(idx.getX(t + 1)) + pos.getZ(idx.getX(t + 2))) / 3;
        const hex = new Color(col.getX(i0), col.getY(i0), col.getZ(i0)).getHexString();
        if (hex !== bankHex && cx > 45.5 && cx < 54.5 && cy > 5.5 && cy < 14.5) insideWater++;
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
      ).some((triangle) => pointInPolygon(1, -1, triangle));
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

  describe("with park, plaza, and street speed bump ramps", () => {
    it("emits park and plaza groups with embedded retaining walls", () => {
      const parkRamp: RampProp = {
        kind: "ramp",
        style: "park",
        position: [0, 0],
        heading: 0,
        length: 10,
        width: 6,
        height: 2,
      };
      const plazaRamp: RampProp = {
        kind: "ramp",
        style: "plaza",
        position: [30, 0],
        heading: 0,
        length: 10,
        width: 6,
        height: 2,
      };
      const { ramps } = buildCityGeometry(
        { ...emptyCity, props: [parkRamp, plazaRamp] },
        { ...slope, surfaceHeight: () => 0, terrainHeight: () => 0 },
      );
      expect(ramps!.groups.map((g) => g.materialIndex)).toEqual([2, 3, 4, 5]);
      const ys = vertices(ramps!).map(([, y]) => y);
      expect(Math.min(...ys)).toBeCloseTo(-0.35);
      expect(Math.max(...ys)).toBeCloseTo(2.1);
    });

    it("emits speed bump stripes and rubber caps without warning signs", () => {
      const bump: RampProp = {
        kind: "ramp",
        style: "bump",
        position: [0, 0],
        heading: 0,
        length: 8,
        width: 7,
        height: 1.4,
      };
      const open = buildCityGeometry(
        { ...emptyCity, props: [bump] },
        { ...slope, surfaceHeight: () => 0, terrainHeight: () => 0 },
      );
      expect(open.ramps!.groups.map((g) => g.materialIndex)).toEqual([1, 6]);
    });
  });

  describe("with an uncorniced flat roof", () => {
    const glassy: BuildingDecor = {
      restyled: new Map([[0, { facade: "glass", height: 50, pinnacles: false, turrets: false }]]),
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
        const detail: CityDetail = {
          cornices: true,
          ledges: "shelf" as const,
          roofDetail: false,
          chimneys: 0,
          dormers: false,
          projections: "none" as const,
          roadSpan: ROAD_SPAN,
          waterfront: "full",

          trims: false,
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

    describe("with bare detail", () => {
      it("draws the same roof", () => {
        const city = { ...emptyCity, buildings: [{ height: 12, base: 0, footprint: pitched }] };
        const roofTop = (decor: BuildingDecor) => {
          let top = -Infinity;
          buildCityGeometry(city, slope, {
            ...decor,
            record: (_, piece) => {
              if (piece.kind === "roof")
                top = Math.max(top, ...vertices(piece.geometry).map(([, y]) => y));
            },
          });
          return top;
        };
        expect(roofTop(bare)).toBeGreaterThan(12 + PARAPET_RISE + 1);
        expect(roofTop(bare)).toBe(roofTop({}));
      });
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

    describe("with merged plinth runs", () => {
      const stoneTrisOf = (surface: CitySurface, footprint = square(0, 0, 60)) => {
        const city = cityOf({ height: 20, base: 0, footprint });
        const pieces = drawCity(city, surface, bare).pieces.filter(
          (piece) => piece.kind === "plinth",
        );
        let tris = 0;
        for (const { geometry } of pieces) {
          const kinds = geometry.getAttribute("wallSurface");
          const count = geometry.getAttribute("position").count;
          const at = (i: number) => (geometry.index ? geometry.index.getX(i) : i);
          for (let i = 0; i < count; i += 3) if (kinds.getX(at(i)) === WALL_SURFACE.stone) tris++;
        }
        return tris;
      };

      it("merges a flat multi-bay plinth into one quad per edge", () => {
        expect(stoneTrisOf(flat)).toBeGreaterThan(0);
        expect(stoneTrisOf(flat)).toBeLessThanOrEqual(8);
      });

      it("merges a constant-slope multi-bay plinth cleanly", () => {
        const gentle: CitySurface = { ...flat, surfaceHeight: (x) => x * 0.03 };
        expect(stoneTrisOf(gentle, square(0, 0, 60))).toBeGreaterThan(0);
        expect(stoneTrisOf(gentle, square(0, 0, 60))).toBeLessThanOrEqual(16);
      });

      it("keeps stone and basement windows on a steep slope", () => {
        const steep: CitySurface = { ...flat, surfaceHeight: (x) => x * 0.3 };
        const city = cityOf({ height: 20, base: 0, footprint: square(0, 0, 20) });
        const pieces = drawCity(city, steep, bare).pieces.filter(
          (piece) => piece.kind === "plinth",
        );
        const all = pieces.flatMap(({ geometry }) => vertices(geometry));
        const kinds = pieces.flatMap(({ geometry }) =>
          Array.from({ length: geometry.getAttribute("position").count }, (_, i) =>
            geometry.getAttribute("wallSurface").getX(i),
          ),
        );
        expect(kinds).toContain(WALL_SURFACE.stone);
        const windows = pieces.flatMap(({ geometry }) =>
          vertices(geometry).filter((_, i) => geometry.getAttribute("facade").getX(i) >= 0),
        );
        expect(windows.length).toBeGreaterThan(0);
        for (const [x, y] of windows)
          expect(y).toBeGreaterThanOrEqual(x * 0.3 + BASEMENT_SILL - 1e-3);
        expect(all.length).toBeGreaterThan(0);
      });
    });

    describe("with parapet detail modes", () => {
      const parapetStats = (parapet: "full" | "band" | "flat") => {
        const city = cityOf({ height: 15, base: 0, footprint: square(0, 0, 20) });
        const pieces = drawCity(city, flat, {
          detail: { ...FULL_DETAIL, parapet },
        }).pieces.filter((piece) => piece.kind === "parapet");
        const tris = pieces.reduce((sum, { geometry }) => sum + triangles(geometry), 0);
        const top = Math.max(
          ...pieces.flatMap(({ geometry }) => vertices(geometry).map(([, y]) => y)),
        );
        return { tris, top };
      };

      it("draws band and flat parapets with fewer triangles at the same top", () => {
        const full = parapetStats("full");
        const band = parapetStats("band");
        const flatParapet = parapetStats("flat");
        expect(full.tris).toBeGreaterThan(band.tris);
        expect(band.tris).toBeGreaterThan(flatParapet.tris);
        expect(band.top).toBeCloseTo(full.top, 9);
        expect(flatParapet.top).toBeCloseTo(full.top, 9);
      });
    });

    describe("with a flat roof", () => {
      const deckOf = (geometry: BufferGeometry) => {
        const up = faces(geometry).filter(({ normal }) => normal.y > 0.99);
        const level = Math.min(...up.map(({ points }) => points[0]!.y));
        return up.filter(({ points }) => points.every((p) => Math.abs(p.y - level) < 1e-3));
      };

      it("greys a green roof's felt deck", () => {
        const footprint = styledFootprint(
          "civic",
          12,
          (i) => square(i * 50, 0, 32),
          (style) => style.roof === "#6E9A4E",
        );
        const saturation = (color: Color) => color.getHSL({ h: 0, s: 0, l: 0 }).s;
        const deck = deckOf(
          buildCityGeometry(cityOf({ height: 12, base: 0, footprint }), flat, bare)
            .buildingChunks[0]!,
        );
        for (const { color } of deck) {
          expect(saturation(color)).toBeLessThan(saturation(new Color("#6E9A4E")) / 2);
        }
      });

      it("decks it in felt with plan uv", () => {
        const footprint = styledFootprint(
          "brick",
          12,
          (i) => square(i * 41, 0, 20),
          (style) => style.roofShape === "flat",
        );
        const deck = deckOf(
          buildCityGeometry(cityOf({ height: 12, base: 0, footprint }), flat, bare)
            .buildingChunks[0]!,
        );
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
              ledges: "shelf" as const,
              roofDetail: false,
              chimneys: 0,
              dormers: false,
              projections: "none" as const,
              roadSpan: ROAD_SPAN,
              waterfront: "full",

              trims: false,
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

      describe("with gable copings", () => {
        const footprint = roofed("pitched", WALL_SURFACE.slate);
        const [x, y] = footprint[0]!;
        const drawn = (city: CityFixture, surface = flat) => {
          const input = drawCity(city, surface);
          const { pieces } = input;
          const heights = (building: number, kind: string) =>
            pieces
              .filter((piece) => piece.building === building && piece.kind === kind)
              .flatMap(({ geometry }) => vertices(geometry).map(([, h]) => h));
          return { input, pieces, heights };
        };

        describe("without a neighbour", () => {
          it("copes the whole rake", () => {
            const { heights } = drawn(cityOf({ height: 7, base: 0, footprint, party: [0] }));
            const roof = heights(0, "roof");
            const coping = heights(0, "gableCoping");
            expect(Math.min(...coping)).toBeCloseTo(eavesOf(house(footprint, [0])));
            expect(Math.max(...coping)).toBeCloseTo(Math.max(...roof) + 0.08);
          });
        });

        describe("with a neighbour up to half the rake", () => {
          const low = styledFootprint(
            "brick",
            9,
            (i): Vec2[] => [
              [x - i * 0.01, y - 8],
              [x + 8, y - 8],
              [x + 8, y],
              [x - i * 0.01, y],
            ],
            (style) => style.roofShape === "flat",
          );
          const { heights } = drawn(
            cityOf(
              { height: 7, base: 0, footprint, party: [0] },
              { height: 9, base: 0, footprint: low },
            ),
          );
          const top = Math.max(...heights(1, "body"), ...heights(1, "parapet"));
          const coping = heights(0, "gableCoping");

          it("copes only the rake above it", () => {
            expect(top).toBeGreaterThan(eavesOf(house(footprint, [0])));
            expect(coping.length).toBeGreaterThan(0);
            expect(Math.min(...coping)).toBeGreaterThanOrEqual(top - 1e-4);
          });
        });

        describe("with terrace slices on a slope", () => {
          const hill: CitySurface = { ...flat, surfaceHeight: (px) => px * 0.25 };
          const long = styledFootprint(
            "brick",
            9,
            (i): Vec2[] => [
              [i * 40, 0],
              [i * 40 + 24, 0],
              [i * 40 + 24, 8],
              [i * 40, 8],
            ],
            (style) => style.roofShape === "pitched",
          );
          const city: CityFixture = {
            ...emptyCity,
            buildings: [{ height: 9, base: 0, footprint: long }],
            roads: [
              {
                kind: "major",
                width: 8,
                bridge: false,
                points: [
                  [long[0]![0] - 10, -5],
                  [long[0]![0] + 34, -5],
                ],
              },
            ],
          };
          const { input, pieces } = drawn(city, hill);

          it("copes every downhill gable", () => {
            const lines = (kind: string) =>
              new Set(
                pieces
                  .filter((piece) => piece.kind === kind)
                  .map(({ geometry }) => {
                    const xs = vertices(geometry).map(([px]) => px);
                    return Math.round(xs.reduce((sum, px) => sum + px, 0) / xs.length);
                  }),
              );
            expect(lines("roof").size).toBeGreaterThan(2);
            expect(lines("gableCoping").size).toBe(lines("roof").size - 1);
          });

          it("buries no coping in a sibling", () => {
            const defects = checkPieces(input).filter((defect) => defect.kind === "gableCoping");
            expect(defects).toEqual([]);
          });
        });

        describe("with a slanted corner at the rake end", () => {
          const corner: Vec2[] = [
            [0.04, 22.47],
            [7.18, 11.46],
            [7.93, 10.43],
            [11.13, 12.13],
            [19.43, 0.04],
            [24.06, 3.32],
            [15.56, 15.12],
            [16.36, 15.72],
            [8.07, 27.47],
          ];
          const notched = styledFootprint(
            "brick",
            7,
            (i) => corner.map(([px, py]): Vec2 => [px + i * 40, py]),
            (style) => style.roofShape === "mansard",
          );
          const { input, heights } = drawn(
            cityOf({ height: 7, base: 0, footprint: notched, party: [0] }),
          );

          it("trims the coping out of the roof", () => {
            expect(heights(0, "gableCoping").length).toBeGreaterThan(0);
            const defects = checkPieces(input).filter((defect) => defect.kind === "gableCoping");
            expect(defects).toEqual([]);
          });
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
    const phone: BuildingDecor = { detail: { ...FULL_DETAIL, roofDetail: false, chimneys: 0 } };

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
            expect(defectsOf(pair(footprint), decor, "I1")).toEqual([]);
          });

          it(`cuts no window row on ${profile}`, () => {
            expect(defectsOf(pair(footprint), decor, "I2")).toEqual([]);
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
            if (building === 0 && piece.kind === "body") walls.push(piece.geometry);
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

    describe("with a landmark model beside it", () => {
      it("starts the rows above the model", () => {
        const [footprint, height] = brick;
        const walls: BufferGeometry[] = [];
        buildCityGeometry(pair([footprint, height], 9), flat, {
          hidden: new Set([1]),
          record: (building, piece) => {
            if (building === 0 && piece.kind === "body") walls.push(piece.geometry);
          },
        });
        const bands = walls.flatMap((geometry) => {
          const position = geometry.getAttribute("position");
          const facade = geometry.getAttribute("facade");
          return Array.from({ length: position.count / 3 }, (_, k) => k * 3)
            .filter((i) => [0, 1, 2].every((v) => position.getX(i + v) > 9.9))
            .filter((i) => facade.getX(i) >= 0)
            .map((i) => readGroundBand(facade.getY(i)));
        });
        expect(bands.length).toBeGreaterThan(0);
        for (const band of bands) {
          expect(band.kind).toBe("blank");
          if (band.kind === "blank") expect(band.below).toBeGreaterThan(9);
        }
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
            if (building === 0 && piece.kind === "body") walls.push(piece.geometry);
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
        const open = east().filter(({ y }) => y > 16.5 && y < 20 - WALL_END);
        expect(open.length).toBeGreaterThan(0);
        expect(open.every(({ band, row }) => band !== "blank" && row >= 0)).toBe(true);
      });

      it("blanks the covered stretch below the neighbour", () => {
        const covered = east().filter(({ y }) => y > WALL_END && y < 13.5);
        expect(covered.length).toBeGreaterThan(0);
        expect(covered.every(({ band }) => band === "blank")).toBe(true);
      });

      it("cuts no window row and crowns the top", () => {
        expect(defectsOf(city, {}, "I1", "I2")).toEqual([]);
      });
    });

    describe("beside a lower neighbour", () => {
      it("keeps windows from the ground", () => {
        const footprint = styledFootprint(
          "brick",
          20,
          (i) => square(0, i * 1e-3, 10),
          (style) => style.roofShape === "flat",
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
              if (building === 0 && piece.kind === "body") walls.push(piece.geometry);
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
        expect(new Set(bands)).toEqual(new Set(["none"]));
      });
    });

    describe("with a taller neighbour", () => {
      it("adds no crown on the hidden wall", () => {
        const party: number[] = [];
        buildCityGeometry(pair(brick, 30), flat, {
          record: (building, piece) => {
            if (building !== 0 || !["crown", "parapet", "edge"].includes(piece.kind)) return;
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

describe("rims of neighbours at one height", () => {
  it("lifts one off the other's plane", () => {
    const city = cityOf(
      { height: 15, base: 0, footprint: square(0, 0, 10) },
      { height: 15, base: 0, footprint: square(10.2, -5, 9.8) },
    );
    expect(defectsOf(city, { detail: FULL_DETAIL }, "I15")).toEqual([]);
  });
});

describe("roof furniture by a chimney", () => {
  it("keeps boxes off the stack", () => {
    const footprint: Vec2[] = [
      [2880, 0],
      [2924, 0],
      [2924, 35.2],
      [2880, 35.2],
    ];
    const city = cityOf({ height: 15, base: 0, footprint });
    expect(defectsOf(city, { detail: FULL_DETAIL }, "I11")).toEqual([]);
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
  const own: [number, number, number][] = [];
  buildCityGeometry(
    cityOf({ height: 20, base: 0, footprint: tall }, { height: 6, base: 0, footprint: low }),
    flat,
    {
      record: (building, { geometry }) => void (building === 0 && own.push(...vertices(geometry))),
    },
  );

  it("keeps the parapet off its roof", () => {
    expect(own.filter(([x, y]) => y > 10 && x > x0 + 10.01)).toEqual([]);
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
    ).filter(({ points }) => points.every((p) => p.y > 12 && p.x > x0 + 10.01));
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

describe("Pass 2 road, plaza, and bridge fixes", () => {
  it("omits buildings overlapping a drivable bridge deck", () => {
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
        buildings: [
          { base: 0, height: 15, footprint: square(-10, 210, 20) },
          { base: 0, height: 15, footprint: square(-10, 260, 20) },
        ],
      },
      slope,
    );
    expect(lowWorld.drawnTops.get(0)).toBeUndefined();
    expect(lowWorld.drawnTops.get(1)).toBeDefined();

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

  it("cuts landmark cutout boxes out of overlapping procedural buildings", () => {
    const geom = buildCityGeometry(
      {
        ...emptyCity,
        buildings: [{ base: 0, height: 16, footprint: square(-20, -30, 60) }],
      },
      flat,
      {
        cutouts: [{ origin: [10, 0], fx: 1, fy: 0, min: [-8, -15], max: [4, 15] }],
      },
    );
    const pts = geom.buildingChunks.flatMap(vertices);
    expect(pts.length).toBeGreaterThan(0);
    const inside = pts.filter(([x, , z]) => x > 2.2 && x < 13.8 && -z > -14.8 && -z < 14.8);
    expect(inside).toEqual([]);
  });

  it("clips overlapping park grass out of landmark cutout boxes", () => {
    const geom = buildCityGeometry(
      {
        ...emptyCity,
        areas: [{ kind: "park", polygon: square(-20, -20, 40) }],
      },
      flat,
      {
        cutouts: [{ origin: [0, 0], fx: 1, fy: 0, min: [-6, -6], max: [6, 6] }],
      },
    );
    const pts = geom.areas ? vertices(geom.areas) : [];
    expect(pts.length).toBeGreaterThan(0);
    const inside = pts.filter(([x, , z]) => Math.abs(x) < 6 && Math.abs(-z) < 6);
    expect(inside).toEqual([]);
  });

  it("triangulates junction patches upward with zero downward-facing large triangles", () => {
    const geom = buildCityGeometry(
      {
        ...emptyCity,
        roads: [
          {
            kind: "major",
            width: 12,
            bridge: false,
            points: [
              [0, 40],
              [0, 0],
            ],
          },
          {
            kind: "major",
            width: 7,
            bridge: false,
            oneway: true,
            points: [
              [0, 0],
              [-10, -40],
            ],
          },
          {
            kind: "major",
            width: 7,
            bridge: false,
            oneway: true,
            points: [
              [10, -40],
              [0, 0],
            ],
          },
        ],
      },
      flat,
    );
    const roads = geom.roads!;
    const pos = roads.getAttribute("position");
    const idx = roads.getIndex()!;
    let downCount = 0;
    for (let f = 0; f < idx.count / 3; f++) {
      const a = idx.getX(f * 3);
      const b = idx.getX(f * 3 + 1);
      const c = idx.getX(f * 3 + 2);
      const ux = pos.getX(b) - pos.getX(a);
      const uy = pos.getY(b) - pos.getY(a);
      const uz = pos.getZ(b) - pos.getZ(a);
      const vx = pos.getX(c) - pos.getX(a);
      const vy = pos.getY(c) - pos.getY(a);
      const vz = pos.getZ(c) - pos.getZ(a);
      const nx = uy * vz - uz * vy;
      const ny = uz * vx - ux * vz;
      const nz = ux * vy - uy * vx;
      const len = Math.hypot(nx, ny, nz);
      if (len > 0.2 && ny / len < -0.5) downCount++;
    }
    expect(downCount).toBe(0);
  });

  it("adds rounded asphalt end-caps to dead-end streets", () => {
    const geom = buildCityGeometry(
      {
        ...emptyCity,
        roads: [
          {
            kind: "minor",
            width: 8,
            bridge: false,
            points: [
              [0, 0],
              [40, 0],
            ],
          },
        ],
      },
      flat,
    );
    const roadVerts = vertices(geom.roads!).filter(
      ([, y]) => Math.abs(y - ROAD_LIFT.minor) < 0.005,
    );
    expect(roadVerts.some(([x]) => x > 42)).toBe(true);
    expect(roadVerts.some(([x]) => x < -2)).toBe(true);
  });
});

describe("storey ledges", () => {
  const ledgeTris = (roadY: number) => {
    const road = {
      kind: "minor" as const,
      width: 8,
      bridge: false,
      points: [
        [-40, roadY],
        [50, roadY],
      ] as Vec2[],
    };
    let tris = 0;
    buildCityGeometry(
      {
        ...emptyCity,
        buildings: [{ height: 15, base: 0, footprint: square(0, 0, 10) }],
        roads: [road],
      },
      flat,
      {
        record: (_, piece) => {
          if (piece.kind === "ledge") tris += piece.geometry.getAttribute("position").count / 3;
        },
      },
    );
    return tris;
  };

  describe("with a wall behind a wide pavement", () => {
    it("still draws its ledges", () => {
      expect(ledgeTris(-13)).toBeGreaterThan(0);
    });
  });

  describe("without a street in reach", () => {
    it("draws none", () => {
      expect(ledgeTris(-40)).toBe(0);
    });
  });
});

describe("mansard dormers", () => {
  const footprint = styledFootprint(
    "brick",
    12,
    (i) => square(i * 37, 10, 12),
    (style) => style.roofShape === "mansard",
  );
  const x = footprint[0]![0];
  const streetCity = (height: number): CityFixture => ({
    ...emptyCity,
    buildings: [{ height, base: 0, footprint }],
    roads: [
      {
        kind: "minor",
        width: 8,
        bridge: false,
        points: [
          [x - 20, 4],
          [x + 32, 4],
        ],
      },
    ],
  });
  const dormerFaces = (height: number, decor?: BuildingDecor) => {
    const geometry = buildCityGeometry(streetCity(height), flat, decor).buildingChunks[0]!;
    const facade = geometry.getAttribute("facade");
    return faces(geometry).filter((_, f) => facade.getX(3 * f) === ATLAS_ROWS.dormer);
  };
  const dormers = dormerFaces(12);

  it("puts the dormer row on the street slopes", () => {
    expect(dormers.some(({ normal }) => normal.z > 0.3)).toBe(true);
  });

  it("keeps the back slope plain", () => {
    for (const { normal } of dormers) expect(normal.z).toBeGreaterThan(-0.3);
  });

  it("lays the dormers on the slope", () => {
    for (const { normal } of dormers) {
      expect(normal.y).toBeGreaterThan(0.2);
      expect(normal.y).toBeLessThan(0.95);
    }
  });

  it("aligns the dormer bays to the window bays", () => {
    for (const { uvs } of dormers)
      for (const [u] of uvs) expect(u / 4 - Math.round(u / 4)).toBeCloseTo(0, 0);
  });

  describe("with eaves above the dormer cut", () => {
    it("leaves the slopes plain", () => {
      expect(dormerFaces(DORMER_RISE + 1)).toEqual([]);
    });
  });

  describe("with a terrace stepping up a hill", () => {
    const ring = (i: number): Vec2[] => [
      [i * 997, 10],
      [i * 997 + 60, 10],
      [i * 997 + 60, 22],
      [i * 997, 22],
    ];
    const hill = styledFootprint("brick", 12, ring, (style) => style.roofShape === "mansard");
    const x0 = hill[0]![0];
    const slope: CitySurface = { ...flat, surfaceHeight: (px) => Math.max(0, px - x0) * 0.6 };
    const geometry = buildCityGeometry(
      {
        ...emptyCity,
        buildings: [{ height: 12, base: 0, footprint: hill }],
        roads: [
          {
            kind: "minor",
            width: 8,
            bridge: false,
            points: [
              [x0 - 20, 4],
              [x0 + 80, 4],
            ],
          },
        ],
      },
      slope,
    ).buildingChunks[0]!;
    const facade = geometry.getAttribute("facade");
    const eaves = faces(geometry)
      .filter((_, f) => facade.getX(3 * f) === ATLAS_ROWS.dormer)
      .map(({ points }) => Math.min(...points.map((p) => p.y)));

    it("dresses the low steps", () => {
      expect(eaves.length).toBeGreaterThan(0);
    });

    it("leaves steps above the cut plain", () => {
      for (const eave of eaves) expect(eave).toBeLessThanOrEqual(DORMER_RISE);
    });
  });

  describe("without dormers in the profile", () => {
    it("leaves the slopes plain", () => {
      expect(dormerFaces(12, { detail: { ...FULL_DETAIL, dormers: false } })).toEqual([]);
    });
  });
});

const terrace = (x: number, y: number, width: number, depth: number): Vec2[] => [
  [x, y],
  [x + width, y],
  [x + width, y + depth],
  [x, y + depth],
];

describe("pilasters on undercroft slices", () => {
  const bridge = {
    kind: "major" as const,
    width: 40,
    bridge: true,
    points: [
      [-80, 218],
      [80, 218],
    ] as Vec2[],
  };
  const street = {
    kind: "minor" as const,
    width: 6,
    bridge: false,
    points: [
      [-70, 204],
      [70, 204],
    ] as Vec2[],
  };
  const house = {
    base: 0,
    height: 15,
    footprint: styledFootprint("brick", 15, (i) => terrace(-60 + i * 0.01, 208, 120, 20)),
  };
  const pilasters = (roads: CityFixture["roads"]) => {
    let count = 0;
    buildCityGeometry({ ...cityOf(house), roads }, slope, {
      detail: FULL_DETAIL,
      record: (_, { kind }) => {
        if (kind === "pilaster") count++;
      },
    });
    return count;
  };

  it("stands them on the same house in the open", () => {
    expect(pilasters([street])).toBeGreaterThan(0);
  });

  it("stands none on the house under a bridge deck", () => {
    expect(pilasters([street, bridge])).toBe(0);
  });
});

describe("one look per terrace", () => {
  const street = {
    kind: "minor" as const,
    width: 6,
    bridge: false,
    points: [
      [-70, 204],
      [70, 204],
    ] as Vec2[],
  };
  const WALLED: ReadonlySet<string> = new Set(["body", "bayWindow"]);
  const draw = (footprint: Vec2[]) => {
    const seen = {
      walls: new Set<string>(),
      bays: new Set<string>(),
      surfaces: new Set<number>(),
      rows: new Set<number>(),
      roofs: new Set<string>(),
    };
    const counts = { pilasters: 0, bays: 0 };
    buildCityGeometry({ ...cityOf({ base: 0, height: 15, footprint }), roads: [street] }, flat, {
      detail: FULL_DETAIL,
      record: (_, { kind, geometry }) => {
        if (kind === "pilaster") counts.pilasters++;
        if (kind === "bayWindow") counts.bays++;
        if (!WALLED.has(kind) && kind !== "roof") return;
        const facade = geometry.getAttribute("facade");
        for (const [f, { normal, color, surface }] of faces(geometry).entries()) {
          if (WALLED.has(kind) && Math.abs(normal.y) < 0.1) {
            seen[kind === "body" ? "walls" : "bays"].add(color.getHexString());
            seen.surfaces.add(surface);
            if (facade.getX(3 * f) >= 0) seen.rows.add(facade.getX(3 * f));
          }
          if (kind === "roof" && normal.y > 0.2 && normal.y < 0.99)
            seen.roofs.add(color.getHexString());
        }
      },
    });
    return { seen, ...counts };
  };
  const { seen, pilasters, bays } = draw(
    styledFootprint(
      "brick",
      15,
      (i) => terrace(-30 + i * 0.01, 208, 60, 10),
      ({ roofShape }) => roofShape === "pitched",
    ),
  );

  it("splits the frontage into plots", () => {
    expect(pilasters).toBeGreaterThan(0);
    expect(bays).toBeGreaterThan(0);
  });

  it("builds bays from the wall's material", () => {
    expect([...seen.surfaces]).toHaveLength(1);
  });

  it("paints every wall in one colour", () => {
    expect([...seen.walls]).toHaveLength(1);
  });

  it("paints every bay in the wall's colour", () => {
    expect([...seen.bays]).toHaveLength(1);
    expect(seen.walls.has([...seen.bays][0]!)).toBe(true);
  });

  it("draws one window row on every wall", () => {
    expect([...seen.rows]).toHaveLength(1);
  });

  it("tiles every roof slope in one colour", () => {
    expect([...seen.roofs]).toHaveLength(1);
  });
});

describe("windows on a curved frontage", () => {
  const arc = Array.from({ length: 13 }, (_, k): Vec2 => {
    const turn = (k / 12) * (Math.PI / 2);
    return [300 + 20 * Math.cos(turn), 300 + 20 * Math.sin(turn)];
  });
  const house = { base: 0, height: 14, footprint: [[300, 300] as Vec2, ...arc] };
  const drawn: Face[] = [];
  buildCityGeometry(cityOf(house), flat, {
    record: (_, { kind, geometry }) => {
      if (kind !== "body") return;
      const facade = geometry.getAttribute("facade");
      faces(geometry).forEach((face, f) => {
        if (Math.abs(face.normal.y) < 0.1 && facade.getX(3 * f) >= 0) drawn.push(face);
      });
    },
  });
  const widths = drawn.flatMap(({ points, uvs }) =>
    [0, 1, 2].flatMap((k) => {
      const [p, q] = [points[k]!, points[(k + 1) % 3]!];
      const along = Math.hypot(q.x - p.x, q.z - p.z);
      const u = Math.abs(uvs[(k + 1) % 3]![0] - uvs[k]![0]);
      return along > 0.1 && u > 1e-6 ? [(along / u) * BAY_METRES] : [];
    }),
  );

  it("keeps windows on the long walls", () => {
    expect(widths.length).toBeGreaterThan(0);
  });

  it("never squeezes a window past 15 %", () => {
    expect(Math.min(...widths)).toBeGreaterThanOrEqual(MIN_BAY_METRES - 1e-6);
  });
});

describe("crossings inside plazas", () => {
  const road = (points: Vec2[]) => ({
    kind: "major" as const,
    width: 12,
    bridge: false,
    points,
  });
  const crossings = (at: number, plaza: boolean) =>
    buildCityGeometry(
      {
        ...emptyCity,
        areas: plaza ? [{ kind: "plaza", polygon: square(at - 70, -70, 140) }] : [],
        roads: [
          road([
            [at - 60, 0],
            [at, 0],
            [at + 60, 0],
          ]),
          road([
            [at, -60],
            [at, 0],
            [at, 60],
          ]),
        ],
      },
      flat,
    ).crossings;
  const at = Array.from({ length: 60 }, (_, k) => k * 10 + 300).find(
    (x) => crossings(x, false).length > 0,
  )!;

  it("keeps the painted zebras in the open", () => {
    expect(crossings(at, false).length).toBeGreaterThan(0);
  });

  it("drops the zebras the plaza covers", () => {
    expect(crossings(at, true)).toEqual([]);
  });
});

describe("chimney shares", () => {
  const row = Array.from({ length: 16 }, (_, k) => ({
    height: 12,
    base: 0,
    footprint: styledFootprint("brick", 12, (i) => square(k * 40 + i * 997, 0, 12)),
  }));
  const stacks = (chimneys: number) => {
    const centres: string[] = [];
    buildCityGeometry(cityOf(...row), flat, {
      detail: { ...FULL_DETAIL, chimneys },
      record: (_, { kind, geometry }) => {
        if (kind !== "chimney") return;
        geometry.computeBoundingBox();
        const centre = geometry.boundingBox!.getCenter(new Vector3());
        centres.push(
          centre
            .toArray()
            .map((c) => c.toFixed(3))
            .join(),
        );
      },
    });
    return centres;
  };
  const all = stacks(1);

  it("stands two stacks per house at full share", () => {
    expect(all).toHaveLength(32);
  });

  describe("with a lower share", () => {
    const some = stacks(0.2);

    it("drops stacks without moving the rest", () => {
      expect(some.length).toBeGreaterThan(0);
      expect(some.length).toBeLessThan(all.length);
      for (const centre of some) expect(all).toContain(centre);
    });
  });

  describe("with no share", () => {
    it("stands none", () => {
      expect(stacks(0)).toEqual([]);
    });
  });
});

describe("bumpSignParts", () => {
  const trianglesOf = (geometry: BufferGeometry) => {
    const pos = geometry.getAttribute("position");
    const tris: [number, number, number][][] = [];
    for (let i = 0; i < pos.count; i += 3) {
      tris.push([
        [pos.getX(i), pos.getY(i), pos.getZ(i)],
        [pos.getX(i + 1), pos.getY(i + 1), pos.getZ(i + 1)],
        [pos.getX(i + 2), pos.getY(i + 2), pos.getZ(i + 2)],
      ]);
    }
    return tris;
  };

  it("keeps the post strictly behind the sign faces so no planes z-fight", () => {
    const { body, faces } = bumpSignParts();
    const faceXs = trianglesOf(faces).flatMap((tri) => tri.map(([x]) => x));
    expect(faceXs.length).toBeGreaterThan(0);
    for (const x of faceXs) expect(x).toBeCloseTo(0.025, 5);

    const bodyTris = trianglesOf(body);
    const coplanarWithFaces = bodyTris.filter((tri) =>
      tri.every(([x]) => Math.abs(x - 0.025) < 0.01),
    );
    expect(coplanarWithFaces).toEqual([]);

    // Post front face sits strictly between sign back (-0.015) and front (+0.025) with >= 1 cm margin
    const postFaceXs = bodyTris
      .filter(
        (tri) => tri.some(([, y]) => y < 0) && tri.every(([x]) => Math.abs(x - tri[0]![0]) < 1e-4),
      )
      .map((tri) => tri[0]![0]);
    const maxPostX = Math.max(...postFaceXs);
    expect(maxPostX).toBeGreaterThan(-0.015 + 0.01);
    expect(maxPostX).toBeLessThan(0.025 - 0.01);
  });
});

describe("cantilevered bridges and deck-mounted ramps", () => {
  it("omits the far abutment and renders deck-mounted ramps at deckZ + DECK_LIFT", () => {
    const road = {
      kind: "pedestrian" as const,
      width: 5,
      bridge: true,
      parapets: false as const,
      cantilever: "end" as const,
      points: [
        [0, 0],
        [40, 0],
      ] as Vec2[],
    };
    const cols = 41;
    const heights = new Float32Array(cols * cols);
    for (let r = 0; r < cols; r++) {
      for (let c = 0; c < cols; c++) {
        const x = -40 + c * 4;
        heights[r * cols + c] = x <= 0 ? 10 : 2;
      }
    }
    const world = new CollisionWorld({
      bounds: { minX: -40, minY: -80, maxX: 120, maxY: 80 },
      buildings: [],
      areas: [],
      roads: [road],
      props: [
        {
          kind: "ramp",
          style: "plaza",
          position: [34, 0],
          heading: 0,
          length: 10,
          width: 6.8,
          height: 5,
        },
      ],
      terrain: {
        cellSize: 4,
        cols,
        rows: cols,
        minX: -40,
        minY: -80,
        waterLevel: 0,
        heights: encodeHeights(heights),
      },
    });
    const surface: CitySurface = {
      surfaceHeight: (x, y) => world.terrainHeight(x, y),
      terrainHeight: (x, y) => world.terrainHeight(x, y),
      deckHeight: (x, y) => world.deckHeight(x, y),
      waterLevel: () => 0,
    };
    const built = buildCityGeometry(
      {
        bounds: { minX: -40, minY: -80, maxX: 120, maxY: 80 },
        buildings: [],
        areas: [],
        roads: [road],
        props: [
          {
            kind: "ramp",
            style: "plaza",
            position: [34, 0],
            heading: 0,
            length: 10,
            width: 6.8,
            height: 5,
          },
        ],
      },
      surface,
    );
    const bridgeVerts = vertices(built.bridges!);
    expect(Math.max(...bridgeVerts.map(([x]) => x))).toBeLessThan(41);
    const rampVerts = vertices(built.ramps!);
    const maxRampY = Math.max(...rampVerts.map(([, y]) => y));
    const expectedLipY = world.deckHeight(39, 0) - 0.03 + 5;
    expect(maxRampY).toBeGreaterThan(expectedLipY);
    expect(maxRampY).toBeLessThan(expectedLipY + 0.2);

    const surfaceAttr = built.bridges!.getAttribute("surface");
    let hasAsphalt = false;
    let hasPlaza = false;
    for (let i = 0; i < surfaceAttr.count; i++) {
      if (surfaceAttr.getX(i) > 0) hasAsphalt = true;
      if (surfaceAttr.getZ(i) > 0) hasPlaza = true;
    }
    expect(hasAsphalt).toBe(false);
    expect(hasPlaza).toBe(true);

    const tipVerts = bridgeVerts.filter(([x, , z]) => x <= -4.9 && Math.abs(z) <= 2.6);
    expect(tipVerts.length).toBeGreaterThan(0);
    for (const [x, y, z] of tipVerts) {
      expect(y).toBeGreaterThanOrEqual(surface.surfaceHeight(x, -z) + 0.04 - 1e-4);
    }
  });
});
