import { describe, expect, it } from "vitest";
import {
  TerrainSampler,
  buildSmartClosures,
  innerRect,
  pointInPolygon,
  type CityData,
  type LatLon,
  type Road,
  type Vec2,
} from "@taxiworld/shared";
import {
  areaKind,
  buildingHeight,
  carveRoads,
  classifyRoad,
  convertCity,
  finishDeadEnds,
  landmarkRank,
  selectLandmarks,
  slugify,
  snapToRoad,
  toRoads,
} from "./convert.ts";
import { signedArea } from "./geometry.ts";
import { simplifyRoadNetwork } from "./roadSimplify.ts";
import { MAX_SLOPE } from "./terrain.ts";
import {
  METRES_PER_DEGREE,
  buildConfig,
  buildNode,
  buildRelation,
  buildWay,
  square,
} from "./testing/factories.ts";

const always = (): boolean => true;

function road(points: Vec2[], overrides: Partial<Road> = {}): Road {
  return { kind: "minor", width: 8, bridge: false, points, ...overrides };
}

describe("classifyRoad", () => {
  it.each([
    ["primary", "major", 12],
    ["tertiary_link", "major", 12],
    ["residential", "minor", 8],
    ["living_street", "minor", 8],
    ["service", "service", 5],
    ["pedestrian", "pedestrian", 6],
  ])("maps %s to %s", (highway, kind, width) => {
    expect(classifyRoad({ highway })).toMatchObject({ kind, width, bridge: false });
  });

  it.each(["footway", "path", "steps", "cycleway", "construction"])("skips %s", (highway) => {
    expect(classifyRoad({ highway })).toBeNull();
  });

  describe("with a width tag", () => {
    it("uses metres from the tag", () => {
      expect(classifyRoad({ highway: "primary", width: "15.5 m" })?.width).toBe(15.5);
    });

    it("falls back when unparseable", () => {
      expect(classifyRoad({ highway: "service", width: "narrow" })?.width).toBe(5);
    });
  });

  describe("with a oneway tag", () => {
    it.each(["yes", "1", "true", "-1"])("marks oneway=%s one-way", (oneway) => {
      expect(classifyRoad({ highway: "primary", oneway })?.oneway).toBe(true);
    });

    it("narrows the default width", () => {
      expect(classifyRoad({ highway: "primary", oneway: "yes" })?.width).toBe(7);
      expect(classifyRoad({ highway: "residential", oneway: "yes" })?.width).toBe(5);
    });

    it("keeps a tagged width", () => {
      expect(classifyRoad({ highway: "primary", oneway: "yes", width: "11" })?.width).toBe(11);
    });
  });

  describe("without a oneway tag", () => {
    it("leaves the road two-way", () => {
      expect(classifyRoad({ highway: "primary" })).not.toHaveProperty("oneway");
    });

    it.each([
      [{ junction: "roundabout" }],
      [{ junction: "circular" }],
      [{ highway: "motorway" }],
      [{ highway: "motorway_link" }],
    ])("implies one-way from %o", (tags) => {
      expect(classifyRoad({ highway: "primary", ...tags })?.oneway).toBe(true);
    });
  });

  describe("with oneway=no on a motorway", () => {
    it("keeps it two-way", () => {
      expect(classifyRoad({ highway: "motorway", oneway: "no" })).toMatchObject({ width: 12 });
      expect(classifyRoad({ highway: "motorway", oneway: "no" })).not.toHaveProperty("oneway");
    });
  });

  describe("with bridge and name tags", () => {
    it("marks the bridge and keeps the name", () => {
      expect(
        classifyRoad({ highway: "primary", bridge: "yes", name: "Westminster Bridge" }),
      ).toMatchObject({ bridge: true, name: "Westminster Bridge" });
    });
  });

  describe("when the way is a tunnel", () => {
    it("skips it", () => {
      expect(classifyRoad({ highway: "primary", tunnel: "yes" })).toBeNull();
    });
  });

  describe("when a street runs through a building passage", () => {
    it.each(["tertiary", "residential"])("keeps the %s as a road", (highway) => {
      expect(classifyRoad({ highway, tunnel: "building_passage" })).toMatchObject({
        bridge: false,
      });
    });
  });

  describe("when a yard runs through a building passage", () => {
    it.each(["service", "pedestrian"])("keeps the %s archway", (highway) => {
      expect(classifyRoad({ highway, tunnel: "building_passage" })).toMatchObject({
        bridge: false,
      });
    });
  });

  describe("when a pedestrian way is an area", () => {
    it("leaves it to the plaza areas", () => {
      expect(classifyRoad({ highway: "pedestrian", area: "yes" })).toBeNull();
      expect(areaKind({ highway: "pedestrian", area: "yes" }, false)).toBe("plaza");
    });
  });
});

describe("toRoads", () => {
  it("clips and simplifies the polyline", () => {
    const roads = toRoads(
      { kind: "major", width: 12, bridge: false },
      [
        [-50, 50],
        [20, 50.1],
        [150, 50],
      ],
      { minX: 0, minY: 0, maxX: 100, maxY: 100 },
    );
    expect(roads).toEqual([
      {
        kind: "major",
        width: 12,
        bridge: false,
        points: [
          [0, 50.1],
          [100, 50],
        ],
      },
    ]);
  });

  it("drops zero-length segments after rounding", () => {
    const roads = toRoads(
      { kind: "minor", width: 8, bridge: false },
      [
        [10.01, 20.02],
        [10.04, 20.03],
      ],
      { minX: 0, minY: 0, maxX: 100, maxY: 100 },
    );
    expect(roads).toEqual([]);
  });
});

describe("carveRoads", () => {
  const bounds = { minX: -200, minY: -200, maxX: 200, maxY: 200 };
  const block = (cx: number, cy: number, half: number) => ({
    osmId: 1,
    height: 20,
    footprint: square(cx, cy, half).slice(0, 4),
  });
  const street = road([
    [-100, 0],
    [100, 0],
  ]);
  const carve = (item: ReturnType<typeof block>, over: Road = street) =>
    carveRoads([item], [over], bounds).map((piece) => piece.footprint);

  it("splits a building off the carriageway", () => {
    const pieces = carve(block(0, 0, 10));
    expect(pieces).toHaveLength(2);
    for (const footprint of pieces) {
      expect(Math.min(...footprint.map(([, y]) => Math.abs(y)))).toBe(5.4);
    }
  });

  describe("when a piece is too small", () => {
    it("drops it", () => {
      expect(carve(block(0, 0, 5))).toHaveLength(0);
    });
  });

  describe("when the wall stands at the kerb", () => {
    it("keeps the building whole", () => {
      const kerbside = block(0, 15.45, 10);
      expect(carve(kerbside)).toEqual([kerbside.footprint]);
    });
  });

  describe("when the wall pokes into the road", () => {
    it("cuts it back to the kerb", () => {
      const [footprint, ...rest] = carve(block(0, 13.7, 10));
      expect(rest).toHaveLength(0);
      expect(Math.min(...footprint!.map(([, y]) => y))).toBeCloseTo(5.4);
    });
  });

  describe("with a service road", () => {
    it("keeps a straddling archway building whole", () => {
      const yard = block(0, 0, 10);
      expect(carve(yard, { ...street, kind: "service" })).toEqual([yard.footprint]);
    });

    it("cuts an encroaching building edge back to the kerb", () => {
      const edge = block(0, 13.7, 10);
      const [footprint, ...rest] = carve(edge, { ...street, kind: "service" });
      expect(rest).toHaveLength(0);
      expect(Math.min(...footprint!.map(([, y]) => y))).toBeCloseTo(5.4);
    });
  });

  describe("when only a sharp corner clips the carriageway", () => {
    it("still cuts the building back to the kerb", () => {
      const corner: ReturnType<typeof block> = {
        osmId: 2,
        height: 20,
        footprint: [
          [0, 3.7],
          [-2, 16],
          [2, 16],
        ],
      };
      const pieces = carve(corner);
      expect(pieces).toHaveLength(1);
      expect(Math.min(...pieces[0]!.map(([, y]) => y))).toBeCloseTo(5.4);
    });
  });

  describe("with a bridge", () => {
    it("keeps the building whole", () => {
      const below = block(0, 0, 10);
      expect(carve(below, { ...street, bridge: true })).toEqual([below.footprint]);
    });
  });
});

describe("buildingHeight", () => {
  it("prefers the height tag", () => {
    expect(buildingHeight(1, { height: "30", "building:levels": "2" })).toBe(30);
  });

  it("derives height from levels", () => {
    expect(buildingHeight(1, { "building:levels": "5" })).toBe(16);
  });

  describe("without height or levels", () => {
    it("is deterministic per OSM id", () => {
      expect(buildingHeight(42, {})).toBe(buildingHeight(42, {}));
    });

    it("stays within 12–24 m", () => {
      const heights = Array.from({ length: 500 }, (_, id) => buildingHeight(id, {}));
      expect(Math.min(...heights)).toBeGreaterThanOrEqual(12);
      expect(Math.max(...heights)).toBeLessThanOrEqual(24);
      expect(new Set(heights).size).toBeGreaterThan(50);
    });
  });
});

describe("areaKind", () => {
  it.each([
    [{ natural: "water" }, "water"],
    [{ waterway: "riverbank" }, "water"],
    [{ leisure: "park" }, "park"],
    [{ leisure: "garden" }, "park"],
    [{ landuse: "grass" }, "park"],
    [{ place: "square" }, "plaza"],
  ])("maps %o to %s", (tags, kind) => {
    expect(areaKind(tags, false)).toBe(kind);
  });

  describe("when a pedestrian way is linear", () => {
    it("is not an area", () => {
      expect(areaKind({ highway: "pedestrian" }, false)).toBeNull();
    });
  });
});

describe("landmarkRank", () => {
  it("ranks attractions above stations above historic", () => {
    const attraction = landmarkRank({ name: "A", tourism: "attraction" })!;
    const station = landmarkRank({ name: "S", railway: "station" })!;
    const memorial = landmarkRank({ name: "M", historic: "memorial" })!;
    expect(attraction).toBeLessThan(station);
    expect(station).toBeLessThan(memorial);
  });

  describe("without a name", () => {
    it("is not a landmark", () => {
      expect(landmarkRank({ tourism: "museum" })).toBeNull();
    });
  });
});

describe("slugify", () => {
  it("makes ascii kebab-case ids", () => {
    expect(slugify("Noël Coward's Theatre")).toBe("noel-coward-s-theatre");
  });
});

describe("snapToRoad", () => {
  const street = road([
    [0, 0],
    [100, 0],
  ]);

  it("returns the nearest point on a road", () => {
    expect(snapToRoad([40, 12], [street], always)).toEqual([40, 0]);
  });

  describe("with a closer pedestrian street", () => {
    it("snaps to the drivable road", () => {
      const plaza = road(
        [
          [0, 10],
          [100, 10],
        ],
        { kind: "pedestrian" },
      );
      expect(snapToRoad([40, 12], [plaza, street], always)).toEqual([40, 0]);
    });
  });

  describe("with a closer bridge", () => {
    it("prefers the non-bridge road", () => {
      const bridge = road(
        [
          [0, 10],
          [100, 10],
        ],
        { bridge: true },
      );
      expect(snapToRoad([40, 12], [bridge, street], always)).toEqual([40, 0]);
    });
  });

  describe("when the nearest point is blocked", () => {
    it("uses the next free road", () => {
      const other = road([
        [0, 30],
        [100, 30],
      ]);
      const isFree = (p: Vec2): boolean => p[1] !== 0;
      expect(snapToRoad([40, 12], [street, other], isFree)).toEqual([40, 30]);
    });
  });

  describe("without drivable roads", () => {
    it("returns null", () => {
      expect(snapToRoad([0, 0], [], always)).toBeNull();
    });
  });
});

describe("selectLandmarks", () => {
  const roads = [
    road(
      [
        [0, 0],
        [1000, 0],
      ],
      { name: "Long Street" },
    ),
  ];

  it("deduplicates by name keeping the best rank", () => {
    const warnings: string[] = [];
    const landmarks = selectLandmarks(
      [
        { name: "Gallery", rank: 5, point: [100, 10] },
        { name: "gallery", rank: 1, point: [500, 10] },
      ],
      [],
      roads,
      always,
      (w) => warnings.push(w),
    );
    expect(landmarks).toEqual([{ id: "gallery", name: "gallery", position: [500, 0] }]);
  });

  it("skips candidates crowding a chosen one", () => {
    const landmarks = selectLandmarks(
      [
        { name: "Big Museum", rank: 0, point: [100, 10] },
        { name: "Tiny Plaque", rank: 6, point: [120, 10] },
        { name: "Far Theatre", rank: 4, point: [600, 10] },
      ],
      [],
      roads,
      always,
      () => {},
    );
    expect(landmarks.map((l) => l.name)).toEqual(["Big Museum", "Far Theatre"]);
  });

  describe("with featured names", () => {
    it("puts them first and falls back to roads", () => {
      const warnings: string[] = [];
      const landmarks = selectLandmarks(
        [
          { name: "Museum", rank: 0, point: [100, 10] },
          { name: "Station", rank: 2, point: [800, 10] },
        ],
        ["Station", "Long Street", "Atlantis"],
        roads,
        always,
        (w) => warnings.push(w),
      );
      expect(landmarks.map((l) => l.name)).toEqual(["Station", "Long Street", "Museum"]);
      expect(landmarks[1]!.position).toEqual([500, 0]);
      expect(warnings).toEqual(['Featured landmark "Atlantis" not found in OSM data']);
    });
  });

  describe("when no free road point exists", () => {
    it("drops the landmark with a warning", () => {
      const warnings: string[] = [];
      const landmarks = selectLandmarks(
        [{ name: "Island", rank: 0, point: [100, 10] }],
        [],
        roads,
        () => false,
        (w) => warnings.push(w),
      );
      expect(landmarks).toEqual([]);
      expect(warnings).toHaveLength(1);
    });
  });
});

describe("convertCity", () => {
  it("keeps buildings out of water", () => {
    const { city } = convertCity(
      [
        buildWay(1, { natural: "water" }, square(0, 0, 25)),
        buildWay(2, { building: "yes" }, square(0, 0, 8)),
        buildWay(3, { building: "yes" }, square(25, 0, 8)),
      ],
      buildConfig(100),
      () => 0,
    );
    expect(city.buildings).toHaveLength(1);
    expect(city.buildings[0]!.footprint.every(([x]) => x >= 25)).toBe(true);
  });

  it("demotes a bridge over flat ground", () => {
    const { city } = convertCity(
      [
        buildWay(1, { highway: "primary" }, [
          [-90, 0],
          [-20, 0],
        ]),
        buildWay(2, { highway: "primary", bridge: "yes" }, [
          [-20, 0],
          [20, 0],
        ]),
        buildWay(3, { highway: "primary" }, [
          [20, 0],
          [90, 0],
        ]),
      ],
      buildConfig(100),
      () => 0,
    );
    expect(city.roads.length).toBeGreaterThan(0);
    expect(city.roads.some((road) => road.bridge)).toBe(false);
  });

  const river = buildRelation(1, { natural: "water", water: "river" }, [
    {
      role: "outer",
      points: [
        [-300, -100],
        [300, -100],
      ],
    },
    {
      role: "outer",
      points: [
        [-300, -60],
        [300, -60],
      ],
    },
    {
      role: "outer",
      points: [
        [300, -60],
        [300, -100],
      ],
    },
    {
      role: "outer",
      points: [
        [-300, -100],
        [-300, -60],
      ],
    },
    { role: "inner", points: square(0, -80, 5) },
  ]);
  const elements = [
    river,
    buildWay(10, { highway: "primary", name: "High Street" }, [
      [-300, 0],
      [300, 0],
    ]),
    buildWay(11, { highway: "footway" }, [
      [0, -50],
      [0, 50],
    ]),
    buildWay(20, { building: "yes", height: "40" }, square(50, 30, 15)),
    buildWay(21, { building: "yes" }, square(-50, 30, 1)),
    buildWay(22, { building: "yes" }, square(-120, 12, 10).reverse()),
    buildNode(30, { name: "Old Museum", tourism: "museum" }, [60, 60]),
    buildNode(31, { name: "Far Away", tourism: "museum" }, [900, 900]),
  ];
  const eastward = ({ lon }: LatLon) => 10 + (lon * METRES_PER_DEGREE) / 20;
  const { city, elevation } = convertCity(elements, buildConfig(200), eastward);

  describe("with a road that is partly tunnelled", () => {
    const tunnelled = convertCity(
      [
        river,
        buildWay(40, { highway: "primary", name: "Low Underpass", tunnel: "yes" }, [
          [-150, 150],
          [-100, 150],
        ]),
        buildWay(41, { highway: "primary", name: "Low Underpass", bridge: "yes" }, [
          [-100, 150],
          [-60, 150],
        ]),
        buildWay(42, { highway: "primary", name: "Tall Bridge", bridge: "yes" }, [
          [100, 150],
          [150, 150],
        ]),
      ],
      buildConfig(200),
      eastward,
    ).city;

    it("drops its orphaned bridge pieces", () => {
      const names = tunnelled.roads.map((road) => road.name);
      expect(names).not.toContain("Low Underpass");
      expect(tunnelled.roads.find((road) => road.name === "Tall Bridge")?.bridge).toBe(true);
    });
  });

  describe("with a side street off a straight road", () => {
    const joined = convertCity(
      [
        river,
        buildWay(60, { highway: "primary", name: "Main" }, [
          [-100, 100],
          [0, 100],
          [100, 100],
        ]),
        buildWay(61, { highway: "residential", name: "Side" }, [
          [0, 100],
          [0, 150],
        ]),
        buildWay(62, { highway: "residential", name: "Long" }, [
          [-100, 170],
          [0, 170],
        ]),
        buildWay(63, { highway: "residential", name: "Long" }, [
          [0, 170],
          [100, 175],
        ]),
      ],
      buildConfig(200),
      eastward,
    ).city;
    const named = (name: string) => joined.roads.filter((road) => road.name === name);

    it("keeps the junction node", () => {
      expect(named("Main")[0]!.points).toContainEqual(named("Side")[0]!.points[0]);
    });

    it("joins a way split in two", () => {
      expect(named("Long")).toHaveLength(1);
    });
  });

  describe("with a street under a building", () => {
    const covered = convertCity(
      [
        river,
        buildWay(80, { highway: "residential", name: "Under" }, [
          [-150, 100],
          [150, 100],
        ]),
        buildWay(81, { building: "yes", height: "20" }, square(0, 100, 15)),
      ],
      buildConfig(200),
      eastward,
    ).city;

    it("clears the carriageway", () => {
      expect(covered.buildings).toHaveLength(2);
      for (let x = -15; x <= 15; x++) {
        expect(covered.buildings.some((b) => pointInPolygon(x, 100, b.footprint))).toBe(false);
      }
    });
  });

  describe("with a service lane through an archway", () => {
    const arched = convertCity(
      [
        river,
        buildWay(70, { highway: "primary", name: "Main" }, [
          [-150, 100],
          [0, 100],
          [150, 100],
        ]),
        buildWay(71, { highway: "service", name: "Lane" }, [
          [0, 100],
          [0, 170],
        ]),
        buildWay(72, { building: "yes" }, square(0, 130, 10)),
      ],
      buildConfig(200),
      eastward,
    ).city;
    const lane = arched.roads.filter((road) => road.name === "Lane");

    it("ends the lane at the wall", () => {
      expect(lane).toHaveLength(1);
      expect(lane[0]!.points.at(-1)).toEqual([0, 120.5]);
    });
  });

  describe("with a oneway=-1 road", () => {
    const reversed = convertCity(
      [
        river,
        buildWay(50, { highway: "primary", oneway: "-1" }, [
          [-100, 100],
          [100, 100],
        ]),
      ],
      buildConfig(200),
      eastward,
    ).city;

    it("reverses it to the driving direction", () => {
      expect(reversed.roads[0]).toMatchObject({
        oneway: true,
        points: [
          [100, 100],
          [-100, 100],
        ],
      });
    });
  });

  it("sets bounds and attribution", () => {
    expect(city.bounds).toEqual({ minX: -200, minY: -200, maxX: 200, maxY: 200 });
    expect(city.attribution).toMatch(/^© OpenStreetMap contributors, ODbL; Terrain: /);
    expect(city.attribution).toContain("© Environment Agency");
  });

  it("builds exaggerated terrain rising east", () => {
    const sampler = TerrainSampler.fromCity(city.terrain);
    expect(elevation.rawMax - elevation.rawMin).toBeGreaterThan(15);
    expect(sampler.heightAt(100, 100) - sampler.heightAt(-100, 100)).toBeCloseTo(
      200 * MAX_SLOPE,
      0,
    );
  });

  it("flattens the river to the water level", () => {
    const sampler = TerrainSampler.fromCity(city.terrain);
    expect(sampler.heightAt(150, -80)).toBeCloseTo(city.terrain.waterLevel, 1);
  });

  it("sits buildings on their lowest ground", () => {
    const sampler = TerrainSampler.fromCity(city.terrain);
    const tower = city.buildings.find((b) => b.height === 40)!;
    expect(tower.base).toBeCloseTo(sampler.heightAt(35, 30), 0);
  });

  it("assembles and clips the river as water", () => {
    const water = city.areas.filter((a) => a.kind === "water");
    expect(water).toHaveLength(1);
    expect(signedArea(water[0]!.polygon)).toBe(400 * 40);
  });

  it("clips roads and skips footways", () => {
    expect(city.roads).toEqual([
      {
        kind: "major",
        width: 12,
        bridge: false,
        lanesForward: 2,
        lanesBackward: 2,
        name: "High Street",
        points: [
          [-200, 0],
          [-189, 0],
          [189, 0],
          [200, 0],
        ],
      },
    ]);
  });

  it("blockades the road at the perimeter", () => {
    expect(city.props.filter((prop) => prop.kind === "blockade")).toEqual([
      { kind: "blockade", position: [195, 0], heading: 3.142, width: 15 },
      { kind: "blockade", position: [-195, 0], heading: 0, width: 15 },
    ]);
  });

  it("keeps counter-clockwise footprints ≥ 12 m²", () => {
    expect(city.buildings.map((b) => b.height)).toEqual([40, expect.any(Number)]);
    for (const building of city.buildings) {
      expect(signedArea(building.footprint)).toBeGreaterThanOrEqual(12);
      expect(building.footprint).toHaveLength(4);
    }
  });

  it("snaps in-bounds landmarks to the road", () => {
    expect(city.landmarks).toEqual([{ id: "old-museum", name: "Old Museum", position: [60, 0] }]);
  });

  it("samples spawn points outside buildings", () => {
    expect(city.spawnPoints.length).toBeGreaterThanOrEqual(8);
    for (const [x, y] of city.spawnPoints) {
      expect(y).toBe(0);
      expect(city.buildings.some((b) => pointInPolygon(x, y, b.footprint))).toBe(false);
    }
  });
});

describe("convertCity with a landmark solid", () => {
  const near = { south: 51.5083, west: -0.1276, north: 51.5093, east: -0.1262 };
  const level = () => 10;
  const heightsOf = (featuredLandmarks: string[]) =>
    convertCity([], { ...buildConfig(0), bbox: near, featuredLandmarks }, level).city.buildings.map(
      (building) => building.height,
    );

  describe("when the landmark is featured", () => {
    it("adds its solids as buildings", () => {
      expect(heightsOf(["St Martin-in-the-Fields"]).sort()).toEqual([58]);
    });
  });

  describe("without the landmark featured", () => {
    it("adds nothing", () => {
      expect(heightsOf([])).toEqual([]);
    });
  });
});

describe("convertCity with a street under a building", () => {
  const streetUnder = (tunnel: string) =>
    convertCity(
      [
        buildWay(10, { highway: "primary", name: "Arch Road" }, [
          [-150, 0],
          [-20, 0],
        ]),
        buildWay(11, { highway: "primary", name: "Arch Road", tunnel }, [
          [-20, 0],
          [20, 0],
        ]),
        buildWay(12, { highway: "primary", name: "Arch Road" }, [
          [20, 0],
          [150, 0],
        ]),
        buildWay(20, { building: "yes", height: "20" }, square(0, 0, 20)),
      ],
      buildConfig(200),
      () => 10,
    ).city;
  const built = (city: CityData, x: number, y: number): boolean =>
    city.buildings.some((building) => pointInPolygon(x, y, building.footprint));

  describe("when the way is a building passage", () => {
    const open = streetUnder("building_passage");

    it("joins the street into one road", () => {
      expect(open.roads).toHaveLength(1);
      expect(open.roads[0]!.points.map((point) => point[0])).toEqual(
        expect.arrayContaining([-150, 150]),
      );
    });

    it("clears the carriageway and keeps the piers", () => {
      expect(built(open, 0, 0)).toBe(false);
      expect(built(open, 0, 15)).toBe(true);
      expect(built(open, 0, -15)).toBe(true);
    });
  });

  describe("when the way is an underpass", () => {
    const closed = streetUnder("yes");

    it("leaves the gap and the building", () => {
      expect(closed.roads).toHaveLength(2);
      expect(built(closed, 0, 0)).toBe(true);
    });
  });

  describe("when a covered major road continues past a short stub", () => {
    it("prunes the dangling stub at the covered portal", () => {
      const result = convertCity(
        [
          buildWay(10, { highway: "primary", name: "Main Road" }, [
            [-180, 0],
            [-60, 0],
          ]),
          buildWay(11, { highway: "primary", name: "Cross Road" }, [
            [-60, -150],
            [-60, 150],
          ]),
          buildWay(12, { highway: "primary", name: "Main Road" }, [
            [-60, 0],
            [-20, 0],
          ]),
          buildWay(13, { highway: "primary", name: "Main Road", covered: "yes" }, [
            [-20, 0],
            [60, 0],
          ]),
          buildWay(20, { building: "yes", height: "20" }, square(10, 0, 15)),
        ],
        buildConfig(200),
        () => 10,
      ).city;
      expect(
        result.roads.some((r) => r.name === "Main Road" && r.points.some(([x]) => x > -55)),
      ).toBe(false);
    });
  });
});

describe("finishDeadEnds", () => {
  const bounds = { minX: -500, minY: -500, maxX: 500, maxY: 500 };

  it("pulls back interior dead-end tips from facing walls and marks minor dead ends", () => {
    const avenue: Road = {
      kind: "major",
      width: 12,
      bridge: false,
      points: [
        [-200, -100],
        [-200, 100],
      ],
    };
    const culdesac: Road = {
      kind: "minor",
      width: 8,
      bridge: false,
      points: [
        [-200, 0],
        [-105, 0],
      ],
    };
    const facingWall = square(-92, 0, 8).slice(0, 4);
    const [outAvenue, outCuldesac] = finishDeadEnds([avenue, culdesac], [facingWall], bounds);
    expect(outAvenue!.deadEnd).toBeUndefined();
    expect(outCuldesac!.deadEnd).toBe(true);
    expect(outCuldesac!.points.at(-1)![0]).toBeLessThanOrEqual(-108);
  });

  it("does not mark boundary-terminated roads as deadEnd", () => {
    const trunk: Road = {
      kind: "major",
      width: 12,
      bridge: false,
      points: [
        [-495, 0],
        [0, 0],
      ],
    };
    const edgeRoad: Road = {
      kind: "minor",
      width: 8,
      bridge: false,
      points: [
        [0, 0],
        [495, 0],
      ],
    };
    const [, outEdge] = finishDeadEnds([trunk, edgeRoad], [], bounds);
    expect(outEdge!.deadEnd).toBeUndefined();
  });

  it("does not mark roads connecting into a bollard-guarded pedestrian cut as deadEnd", () => {
    const avenue: Road = {
      kind: "major",
      width: 12,
      bridge: false,
      points: [
        [-200, -100],
        [-200, 100],
      ],
    };
    const street: Road = {
      kind: "minor",
      width: 8,
      bridge: false,
      points: [
        [-200, 0],
        [-100, 0],
      ],
    };
    const cut: Road = {
      kind: "pedestrian",
      width: 5.5,
      bridge: false,
      points: [
        [-100, 0],
        [-50, 0],
      ],
    };
    const [, outStreet] = finishDeadEnds([avenue, street, cut], [], bounds);
    expect(outStreet!.deadEnd).toBeUndefined();
  });
});

describe("arcade dead-end reconnection", () => {
  const bounds = { minX: -300, minY: -300, maxX: 300, maxY: 300 };

  it("bridges a dead-end through multi-hop connective ways as a pedestrian cut and ignores parallel sidewalks", () => {
    const sourced = (item: Road, osmId: number) => ({ item, osmId });
    const roads = [
      sourced(
        {
          kind: "major",
          width: 12,
          bridge: false,
          points: [
            [-200, -150],
            [-200, 0],
            [-200, 150],
          ],
        },
        1,
      ),
      sourced(
        {
          kind: "major",
          width: 12,
          bridge: false,
          points: [
            [50, -150],
            [50, 0],
            [50, 150],
          ],
        },
        2,
      ),
      sourced(
        {
          kind: "minor",
          width: 8,
          bridge: false,
          name: "King Charles Street",
          points: [
            [-200, 0],
            [-10, 0],
          ],
        },
        3,
      ),
      // Dead-end blocked by building ahead, with a parallel OSM sidewalk alongside it (should NOT loop back!)
      sourced(
        {
          kind: "minor",
          width: 8,
          bridge: false,
          name: "Blocked Alley",
          points: [
            [-200, 80],
            [-110, 80],
          ],
        },
        4,
      ),
    ];
    const connectiveLines: Vec2[][] = [
      // Two-hop steps + footway linking King Charles Street tip (-10, 0) to major road at (50, 0)
      [
        [-10, 0],
        [20, 0],
      ],
      [
        [20, 0],
        [50, 0],
      ],
      // Parallel sidewalk running right beside Blocked Alley (must be ignored)
      [
        [-110, 84],
        [-200, 84],
      ],
    ];
    const blocker: Vec2[] = [
      [-102, 60],
      [-70, 60],
      [-70, 100],
      [-102, 100],
    ];
    const out = simplifyRoadNetwork({
      roads,
      tunnelLines: [],
      pedestrianLines: [],
      connectiveLines,
      buildings: [blocker],
      parks: [],
      plazas: [],
      water: [],
      bounds,
    });
    const cuts = out.filter((r) => r.item.kind === "pedestrian");
    expect(cuts).toHaveLength(1);
    expect(cuts[0]!.item.name).toBe("King Charles Street");
    expect(cuts[0]!.item.points[0]).toEqual([-10, 0]);
    expect(cuts[0]!.item.points.at(-1)).toEqual([50, 0]);
  });

  it("stitches converging boundary-clipped dead-end street pairs inside the perimeter so neither needs a blockade", () => {
    const bounds = { minX: -200, minY: -200, maxX: 200, maxY: 200 };
    const sourced = (r: Road, osmId: number) => ({ item: r, osmId });
    const roads = [
      // Main loop along x=-100..100, y=-122..122 with junctions at (-100, -122) and (-100, 122)
      sourced(
        road(
          [
            [-100, -122],
            [-100, 122],
          ],
          { kind: "major", width: 12, name: "Regent Street" },
        ),
        1,
      ),
      sourced(
        road(
          [
            [-100, 122],
            [100, 122],
            [100, -122],
            [-100, -122],
          ],
          { kind: "major", width: 12, name: "Ring Road" },
        ),
        2,
      ),
      // Two boundary-clipped streets 44 m apart along the West edge, converging outside x=-200 at (-222, 0).
      sourced(
        road(
          [
            [-100, -122],
            [-200, -22],
          ],
          { kind: "minor", width: 5, name: "Dover Street" },
        ),
        3,
      ),
      sourced(
        road(
          [
            [-100, 122],
            [-200, 22],
          ],
          { kind: "minor", width: 5, name: "Stafford Street" },
        ),
        4,
      ),
    ];

    const out = simplifyRoadNetwork({
      roads,
      tunnelLines: [],
      pedestrianLines: [],
      connectiveLines: [],
      buildings: [],
      parks: [],
      plazas: [],
      water: [],
      bounds,
    });

    const rect = innerRect(bounds);
    for (const r of out) {
      for (const [x, y] of r.item.points) {
        expect(x).toBeGreaterThan(rect.minX);
        expect(x).toBeLessThan(rect.maxX);
        expect(y).toBeGreaterThan(rect.minY);
        expect(y).toBeLessThan(rect.maxY);
      }
    }

    const closures = buildSmartClosures({
      bounds,
      roads: out.map((r) => r.item),
      water: [],
    });
    expect(closures.blockades).toEqual([]);
  });

  it("nudges continuous curved streets grazing the 5 m perimeter strip cleanly inside innerRect", () => {
    const bounds = { minX: -200, minY: -200, maxX: 200, maxY: 200 };
    const rect = innerRect(bounds);
    const sourced = (r: Road, osmId: number) => ({ item: r, osmId });
    const roads = [
      sourced(
        road(
          [
            [-100, -160],
            [0, -199], // grazes 1 m inside South bounds (-200), outside innerRect (-195)
            [100, -160],
          ],
          { kind: "minor", width: 6, name: "Palace Street" },
        ),
        1,
      ),
      sourced(
        road(
          [
            [100, -160],
            [100, 100],
            [-100, 100],
            [-100, -160],
          ],
          { kind: "minor", width: 6, name: "Loop Street" },
        ),
        2,
      ),
    ];

    const out = simplifyRoadNetwork({
      roads,
      tunnelLines: [],
      pedestrianLines: [],
      connectiveLines: [],
      buildings: [],
      parks: [],
      plazas: [],
      water: [],
      bounds,
    });

    const palace = out.find((r) => r.item.name === "Palace Street")!;
    expect(palace).toBeDefined();
    for (const [, y] of palace.item.points) {
      expect(y).toBeGreaterThanOrEqual(rect.minY + palace.item.width / 2 + 1.5);
    }

    const closures = buildSmartClosures({
      bounds,
      roads: out.map((r) => r.item),
      water: [],
    });
    expect(closures.blockades).toEqual([]);
    const minSouthPerimY = Math.min(
      ...closures.perimeter.flatMap((line) => line.map(([, y]) => y)),
    );
    expect(minSouthPerimY).toBe(rect.minY);
  });
});
