import { describe, expect, it } from "vitest";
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
  KERB_WIDTH,
  MARKING_LIFT,
  ROAD_LIFT,
  buildCityGeometry,
  type CitySurface,
} from "./cityGeometry.ts";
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

function sinkFor(roads: Road[]): RoadSink {
  const { roads: drawn } = buildCityGeometry({ buildings: [], areas: [], roads }, flat);
  return new RoadSink(rasteriseRoadMask(drawn));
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
