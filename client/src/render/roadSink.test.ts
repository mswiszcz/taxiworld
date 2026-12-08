import { describe, expect, it } from "vitest";
import type { BufferGeometry } from "three";
import {
  CARS,
  CollisionWorld,
  createCarState,
  stepCar,
  type CityData,
  type Ground,
  type Road,
} from "@taxiworld/shared";
import {
  KERB_APRON,
  KERB_FOOT,
  KERB_WIDTH,
  MARKING_LIFT,
  ROAD_LIFT,
  buildCityGeometry,
  type CitySurface,
} from "./cityGeometry.ts";
import { findJunctions, hasZebra } from "./streetMarkings.ts";
import { routeRibbonGeometry } from "./routeRibbon.ts";
import { DECK_SINK, DrawnGround, ROAD_SINK, RoadSink, rasteriseRoadMask } from "./roadSink.ts";

const HALF = 4;
const LENGTH = 2200;
const street = (length: number): Road => ({
  kind: "minor",
  width: HALF * 2,
  bridge: false,
  points: [
    [0, 0],
    [length, 0],
  ],
});
const STREET = street(LENGTH);
const FOOTPATH: Road = { ...STREET, kind: "pedestrian", width: 3 };
const flat: CitySurface = {
  surfaceHeight: () => 0,
  terrainHeight: () => 0,
  deckHeight: () => 0,
  waterLevel: () => 0,
};
const CITY: CityData = {
  id: "sink",
  name: "Sink",
  attribution: "",
  origin: { lat: 0, lon: 0 },
  bounds: { minX: -50, minY: -50, maxX: LENGTH + 50, maxY: 50 },
  roads: [STREET],
  buildings: [],
  areas: [],
  landmarks: [],
  spawnPoints: [],
  terrain: { cellSize: 1, cols: 1, rows: 1, minX: 0, minY: 0, waterLevel: -1, heights: "AAA=" },
  props: [],
  perimeter: [],
  adSlots: [],
};

function sinkFor(roads: Road[], bounds?: CityData["bounds"]): RoadSink {
  return new RoadSink(
    buildCityGeometry({ buildings: [], areas: [], roads, bounds }, flat).roadMask,
  );
}

function topAt(geometry: BufferGeometry, x: number, y: number): number {
  const position = geometry.getAttribute("position");
  const index = geometry.getIndex()!;
  let top = -Infinity;
  for (let k = 0; k < index.count; k += 3) {
    const [a, b, c] = [0, 1, 2].map((o) => {
      const v = index.getX(k + o);
      return [position.getX(v), -position.getZ(v), position.getY(v)] as const;
    }) as unknown as [readonly number[], readonly number[], readonly number[]];
    const area = (b[0]! - a[0]!) * (c[1]! - a[1]!) - (b[1]! - a[1]!) * (c[0]! - a[0]!);
    if (Math.abs(area) < 1e-9) continue;
    const u = ((b[0]! - x) * (c[1]! - y) - (b[1]! - y) * (c[0]! - x)) / area;
    const v = ((c[0]! - x) * (a[1]! - y) - (c[1]! - y) * (a[0]! - x)) / area;
    if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
    top = Math.max(top, u * a[2]! + v * b[2]! + (1 - u - v) * c[2]!);
  }
  return top;
}

describe("RoadSink", () => {
  describe.each([120, LENGTH])("with a %i m street", (length) => {
    const MID = length / 2;
    const sink = sinkFor([street(length)]);
    const cut = sink.texture()!.threshold;

    it("sinks the carriageway fully", () => {
      for (const y of [-2, 0, 2]) expect(sink.depth(MID, y)).toBeCloseTo(ROAD_SINK, 6);
    });

    it("keeps the pavement at ground", () => {
      const pavement = HALF + KERB_WIDTH + KERB_APRON;
      expect(sink.depth(MID, pavement)).toBe(0);
      expect(sink.depth(MID, -pavement)).toBe(0);
    });

    it("climbs the kerb within a metre", () => {
      const steps = Array.from({ length: 41 }, (_, k) => HALF - 1 + k * 0.05);
      const depths = steps.map((y) => sink.depth(MID, y));
      depths.slice(1).forEach((depth, k) => expect(depth).toBeLessThanOrEqual(depths[k]! + 1e-9));
      const full = steps.filter((_, k) => depths[k]! > ROAD_SINK * 0.99).at(-1)!;
      const clear = steps.find((_, k) => depths[k]! < ROAD_SINK * 0.01)!;
      expect(clear - full).toBeGreaterThan(0.2);
      expect(clear - full).toBeLessThan(1);
    });

    it("cuts terrain just past the asphalt", () => {
      expect(sink.coverage(MID, HALF - 0.05)).toBeGreaterThan(cut);
      expect(sink.coverage(MID, HALF + 0.1)).toBeGreaterThan(cut);
    });

    it("keeps terrain under the kerb apron", () => {
      const covered = HALF + KERB_WIDTH + KERB_APRON - 0.1;
      expect(sink.coverage(MID, covered)).toBeLessThan(cut);
      expect(sink.coverage(MID, -covered)).toBeLessThan(cut);
    });

    it("leaves the street ends alone", () => {
      expect(sink.depth(-20, 0)).toBe(0);
      expect(sink.depth(length + 20, 0)).toBe(0);
    });
  });

  describe("without asphalt", () => {
    it("has no mask for a footpath", () => {
      const { roads } = buildCityGeometry({ buildings: [], areas: [], roads: [FOOTPATH] }, flat);
      expect(rasteriseRoadMask(roads)).toBeUndefined();
    });

    it("sinks nothing", () => {
      const sink = new RoadSink(rasteriseRoadMask(undefined));
      expect(sink.depth(0, 0)).toBe(0);
      expect(sink.texture()).toBeUndefined();
    });
  });
});

describe("with a kerbless street end", () => {
  const bounds = { minX: -1, minY: -50, maxX: 200, maxY: 50 };
  const roads = [street(120)];
  const { roads: drawn } = buildCityGeometry({ buildings: [], areas: [], roads, bounds }, flat);
  const sink = sinkFor(roads, bounds);
  const reaches = Array.from({ length: 12 }, (_, k) => 1 - k * 0.25);

  it("ramps the road up to the ground", () => {
    const heights = reaches.map((x) => topAt(drawn!, x, 0));
    expect(heights[0]).toBeCloseTo(ROAD_LIFT.minor, 2);
    expect(heights.at(-1)).toBeCloseTo(0, 2);
    heights.slice(1).forEach((h, k) => expect(h).toBeGreaterThanOrEqual(heights[k]! - 0.011));
  });

  it("leaves no step steeper than the ramp", () => {
    const heights = reaches.map((x) => topAt(drawn!, x, 0));
    heights.slice(1).forEach((h, k) => expect(h - heights[k]!).toBeLessThan(0.08));
  });

  it("lifts cars with the ramp", () => {
    for (const x of reaches) {
      expect(-sink.depth(x, 0)).toBeCloseTo(Math.min(0, topAt(drawn!, x, 0)), 1);
    }
  });
});

describe("with a zebra crossing", () => {
  const cross = (x: number): Road[] => [
    {
      kind: "major",
      width: 12,
      bridge: false,
      points: [
        [x - 100, 0],
        [x, 0],
        [x + 100, 0],
      ],
    },
    {
      kind: "minor",
      width: 8,
      bridge: false,
      points: [
        [x, -100],
        [x, 0],
        [x, 100],
      ],
    },
  ];
  const at = Array.from({ length: 60 }, (_, k) => k * 10).find((x) =>
    hasZebra(findJunctions(cross(x)).get(`${x},0`)!),
  )!;
  const { roads, crossings } = buildCityGeometry(
    { buildings: [], areas: [], roads: cross(at) },
    flat,
  );
  const ends = crossings.flatMap(({ centre, tangent, kerbs }) =>
    kerbs.map((kerb) => {
      const out = Math.sign(kerb);
      const away = Math.sign((centre[0] - at) * tangent[0] + centre[1] * tangent[1]);
      return {
        x: (reach: number, along = 0) =>
          centre[0] - tangent[1] * (kerb + out * reach) + tangent[0] * along * away,
        y: (reach: number, along = 0) =>
          centre[1] + tangent[0] * (kerb + out * reach) + tangent[1] * along * away,
      };
    }),
  );

  it("drops the kerb at each end", () => {
    expect(ends.length).toBeGreaterThan(0);
    for (const end of ends) expect(topAt(roads!, end.x(0.2), end.y(0.2))).toBeLessThan(0);
  });

  it("keeps the kerb beside the crossing", () => {
    for (const end of ends) {
      expect(topAt(roads!, end.x(0.2, 3), end.y(0.2, 3))).toBeCloseTo(KERB_FOOT, 3);
    }
  });
});

describe("DrawnGround", () => {
  const world = new CollisionWorld(CITY);
  const drawn = new DrawnGround(world, sinkFor([STREET]));

  it("lowers the carriageway by the sink", () => {
    expect(drawn.height(60, 1)).toBeCloseTo(world.groundHeight(60, 1) - ROAD_SINK, 6);
    expect(drawn.drop(60, 1)).toBeCloseTo(ROAD_SINK, 6);
  });

  it("keeps the pavement at physics height", () => {
    expect(drawn.height(60, 6)).toBe(world.groundHeight(60, 6));
  });

  it("keeps a car's wheels on the drawn road", () => {
    expect(drawn.height(60, 0) - world.groundHeight(60, 0)).toBeCloseTo(ROAD_LIFT.minor, 6);
  });

  it("sinks bridge decks by the deck sink", () => {
    const deck = (_x: number, _y: number, _z = 0, out?: Ground): Ground =>
      Object.assign(out ?? { height: 0, gx: 0, gy: 0, onDeck: false }, {
        height: 12,
        gx: 0.1,
        gy: 0,
        onDeck: true,
      });
    const onDeck = new DrawnGround({ groundAt: deck }, new RoadSink());
    const out = onDeck.at(0, 0, Infinity, { height: 0, gx: 0, gy: 0, onDeck: false });
    expect(out).toEqual({ height: 12 - DECK_SINK, gx: 0.1, gy: 0, onDeck: true });
  });

  it("draws the route ribbon above the road", () => {
    const line: [number, number][] = [
      [10, 0],
      [110, 0],
    ];
    const ribbon = routeRibbonGeometry(line, (x, y, z) => drawn.height(x, y, z), -ROAD_SINK, 2)!;
    const position = ribbon.getAttribute("position");
    for (let i = 0; i < position.count; i++) {
      expect(position.getY(i)).toBeGreaterThan(ROAD_LIFT.minor + MARKING_LIFT);
    }
  });

  it("leaves the car physics untouched", () => {
    const drive = { throttle: 1, steer: 0.4, handbrake: false, nitro: false };
    const run = (probe: boolean) => {
      const car = createCarState([60, 0], Math.PI / 2, world);
      for (let tick = 0; tick < 90; tick++) {
        if (probe) drawn.height(car.x, car.y, car.z);
        stepCar(car, drive, CARS.cabbie, world, 1 / 30);
      }
      return car;
    };
    expect(run(true)).toEqual(run(false));
  });
});
