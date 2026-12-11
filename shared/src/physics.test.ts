import { describe, expect, it } from "vitest";
import { adSlotProp } from "./ads.ts";
import type { AdSlot, CityData, Prop, Road, Terrain, Vec2 } from "./city.ts";
import {
  AIR_NITRO,
  AIR_STUNT,
  AIR_STUNT_KINDS,
  BRIDGE,
  CollisionWorld,
  DRIFT_BOOST,
  IDLE_INPUT,
  bridgeSpans,
  carContact,
  driftBoostTier,
  flungVelocity,
  lateralSpeedOf,
  stuntRotation,
  type BridgeSpan,
  type BridgeStation,
  NITRO,
  applyVaultImpulse,
  createCarState,
  forwardSpeedOf,
  resolveCarPair,
  resolveSweptCarPair,
  speedOf,
  stepCar,
  sweptCarContact,
  type CarState,
  type DriveInput,
  type HeightAt,
  type SweptCarPose,
} from "./physics.ts";
import { CAR_WIDTH_SHARE, ITEMS, PINBALL_EFFECT, STOP_ZONE, TRAFFIC_FLING } from "./constants.ts";
import { CARS } from "./roster.ts";
import { distanceToSegment } from "./perimeter.ts";
import { encodeHeights } from "./terrain.ts";

const DT = 1 / 30;
const spec = CARS.cabbie;

function emptyCity(overrides: Partial<CityData> = {}): CollisionWorld {
  return new CollisionWorld({
    bounds: { minX: -500, minY: -500, maxX: 500, maxY: 500 },
    buildings: [],
    areas: [],
    roads: [],
    ...overrides,
  });
}

function terrainOf(height: (x: number, y: number) => number, cellSize = 4, extent = 500): Terrain {
  const cols = Math.floor((2 * extent) / cellSize) + 1;
  const heights = Array.from({ length: cols * cols }, (_, i) =>
    height(-extent + (i % cols) * cellSize, -extent + Math.floor(i / cols) * cellSize),
  );
  return {
    cellSize,
    cols,
    rows: cols,
    minX: -extent,
    minY: -extent,
    waterLevel: 0,
    heights: encodeHeights(heights),
  };
}

function drive(
  world: CollisionWorld,
  input: Partial<DriveInput>,
  seconds: number,
  start = createCarState([0, 0]),
) {
  const results = [];
  for (let t = 0; t < seconds; t += DT)
    results.push(stepCar(start, { ...IDLE_INPUT, ...input }, spec, world, DT));
  return { car: start, results };
}

describe("stepCar", () => {
  it("accelerates forward along heading", () => {
    const { car } = drive(emptyCity(), { throttle: 1 }, 1);
    expect(car.x).toBeGreaterThan(5);
    expect(Math.abs(car.y)).toBeLessThan(0.01);
  });

  it("never exceeds max speed under throttle", () => {
    const { car } = drive(emptyCity(), { throttle: 1 }, 10);
    expect(speedOf(car)).toBeLessThanOrEqual(spec.maxSpeed + 1e-6);
  });

  it("coasts to a near stop without input", () => {
    const { car } = drive(emptyCity(), { throttle: 1 }, 2);
    drive(emptyCity(), { throttle: -1 }, 3, car);
    expect(speedOf(car)).toBeLessThan(spec.reverseSpeed + 0.01);
  });

  describe("when braking to a stop", () => {
    const KM50 = 50 / 3.6;
    const KM75 = 75 / 3.6;

    function dropInOneTick(speed: number, throttle: number) {
      const car = createCarState([0, 0]);
      car.vx = speed;
      stepCar(car, { ...IDLE_INPUT, throttle }, spec, emptyCity(), DT);
      return Math.abs(speed - forwardSpeedOf(car));
    }

    function distanceTo(speed: number, target: number) {
      const car = createCarState([0, 0]);
      car.vx = speed;
      const world = emptyCity();
      for (let tick = 0; tick < 300 && forwardSpeedOf(car) > target; tick++)
        stepCar(car, { ...IDLE_INPUT, throttle: -1 }, spec, world, DT);
      return car.x;
    }

    it("brakes 1.5x as hard at 75 km/h as at a standstill", () => {
      expect(dropInOneTick(KM75, -1) / dropInOneTick(1, -1)).toBeCloseTo(
        1.5 / (1 + 1 / (150 / 3.6)),
        2,
      );
    });

    it("caps brake scaling at 1.6x above 90 km/h", () => {
      const expected = 1.6 * spec.braking * DT;
      expect(dropInOneTick(100 / 3.6, -1)).toBeCloseTo(expected, 6);
      expect(dropInOneTick(120 / 3.6, -1)).toBeCloseTo(expected, 6);
    });

    it("brakes a backward roll the same way", () => {
      expect(dropInOneTick(-8, 1)).toBeCloseTo(dropInOneTick(8, -1), 6);
    });

    it("reaches a stop from 50 km/h in less road than 100 to 50", () => {
      expect(distanceTo(KM50, 0)).toBeLessThan(distanceTo(2 * KM50, KM50));
    });

    it("still comes to rest instead of crawling", () => {
      const car = createCarState([0, 0]);
      car.vx = KM50;
      const world = emptyCity();
      for (let tick = 0; tick < 60 && forwardSpeedOf(car) > 0; tick++)
        stepCar(car, { ...IDLE_INPUT, throttle: -1 }, spec, world, DT);
      expect(forwardSpeedOf(car)).toBeLessThanOrEqual(0);
    });

    it("brakes harder and holds zero against reverse inside a stop zone", () => {
      const world = emptyCity();
      const outside = { ...createCarState([0, 0]), vx: 30 };
      const inside = { ...createCarState([0, 0]), vx: 30 };
      stepCar(outside, { ...IDLE_INPUT, throttle: -1 }, spec, world, DT);
      stepCar(inside, { ...IDLE_INPUT, throttle: -1, inStopZone: true }, spec, world, DT);
      expect(30 - forwardSpeedOf(inside)).toBeCloseTo(
        STOP_ZONE.brakeMultiplier * (30 - forwardSpeedOf(outside)),
        5,
      );

      // Braking through zero in a stop zone holds at 0 during the anti-reverse window
      const stopping = { ...createCarState([0, 0]), vx: 1 };
      stepCar(stopping, { ...IDLE_INPUT, throttle: -1, inStopZone: true }, spec, world, DT);
      expect(forwardSpeedOf(stopping)).toBe(0);
      for (let i = 0; i < 6; i++) {
        stepCar(stopping, { ...IDLE_INPUT, throttle: -1, inStopZone: true }, spec, world, DT);
      }
      expect(forwardSpeedOf(stopping)).toBe(0);

      // Once the anti-reverse hold expires, holding brake reverses normally
      for (let i = 0; i < 12; i++) {
        stepCar(stopping, { ...IDLE_INPUT, throttle: -1, inStopZone: true }, spec, world, DT);
      }
      expect(forwardSpeedOf(stopping)).toBeLessThan(0);
    });

    it("scrubs speed faster with handbrake in a stop zone without slowing full throttle", () => {
      const world = emptyCity();
      const handbrakeOut = { ...createCarState([0, 0]), vx: 24 };
      const handbrakeIn = { ...createCarState([0, 0]), vx: 24 };
      stepCar(handbrakeOut, { ...IDLE_INPUT, handbrake: true }, spec, world, DT);
      stepCar(handbrakeIn, { ...IDLE_INPUT, handbrake: true, inStopZone: true }, spec, world, DT);
      expect(forwardSpeedOf(handbrakeOut) - forwardSpeedOf(handbrakeIn)).toBeCloseTo(
        24 * Math.exp(-0.5 * DT) * (Math.exp(-0.9 * DT) - Math.exp(-STOP_ZONE.handbrakeDrag * DT)),
        5,
      );
      expect(forwardSpeedOf(handbrakeIn)).toBeLessThan(forwardSpeedOf(handbrakeOut) - 0.3);

      const gasOut = { ...createCarState([0, 0]), vx: 20 };
      const gasIn = { ...createCarState([0, 0]), vx: 20 };
      stepCar(gasOut, { ...IDLE_INPUT, throttle: 1 }, spec, world, DT);
      stepCar(gasIn, { ...IDLE_INPUT, throttle: 1, inStopZone: true }, spec, world, DT);
      expect(forwardSpeedOf(gasIn)).toBeCloseTo(forwardSpeedOf(gasOut), 6);
    });
  });

  it("does not turn while stationary", () => {
    const { car } = drive(emptyCity(), { steer: 1 }, 1);
    expect(car.heading).toBe(0);
  });

  it("enters a drift with handbrake turn at speed", () => {
    const { car } = drive(emptyCity(), { throttle: 1 }, 3);
    const { results } = drive(emptyCity(), { throttle: 1, steer: 1, handbrake: true }, 0.5, car);
    expect(results.length).toBeGreaterThan(0);
    expect(car.drifting).toBe(true);
  });

  describe("with a building ahead", () => {
    const world = emptyCity({
      buildings: [
        {
          height: 20,
          base: 0,
          footprint: [
            [20, -20],
            [40, -20],
            [40, 20],
            [20, 20],
          ],
        },
      ],
    });

    it("stops the car at the wall", () => {
      const { car, results } = drive(world, { throttle: 1 }, 4);
      expect(car.x).toBeLessThan(20);
      expect(results.some((r) => r.hitWall)).toBe(true);
    });
  });

  describe("with a stepped shopfront beside the lane", () => {
    const fronts: [number, number, number][] = [
      [-3, 1.73, 1.6],
      [3.2, 1.59, 1.44],
      [9, 1.42, 1.27],
      [15.4, 1.28, 1.1],
      [21.6, 1.09, 1.02],
      [27.4, 1.02, 1.02],
      [33.9, 2.09, 2.09],
    ];
    const world = emptyCity({
      buildings: fronts.map(([x, a, b]) => ({
        height: 12,
        base: 0,
        footprint: [
          [x, a],
          [x + 6, b],
          [x + 6, 14],
          [x, 14],
        ],
      })),
    });
    const cruise = () => ({ ...createCarState([0, 0]), vx: 20 });

    it("keeps the car's speed", () => {
      const open = drive(emptyCity(), { throttle: 1 }, 1.5, cruise()).car;
      const { car, results } = drive(world, { throttle: 1 }, 1.5, cruise());
      expect(results.some((r) => r.hitWall)).toBe(true);
      expect(speedOf(car)).toBeGreaterThan(speedOf(open) * 0.9);
    });
  });

  describe("with a blockade across the road", () => {
    const world = emptyCity({
      props: [{ kind: "blockade", position: [25, 0], heading: Math.PI, width: 15 }],
    });

    it("bounces the car off it", () => {
      const { car, results } = drive(world, { throttle: 1 }, 4);
      expect(car.x).toBeLessThan(25);
      expect(results.some((r) => r.hitWall)).toBe(true);
    });

    it("lets the car drive around it", () => {
      const start = createCarState([0, 20]);
      const { car } = drive(world, { throttle: 1 }, 3, start);
      expect(car.x).toBeGreaterThan(30);
    });
  });

  describe("with a perimeter hoarding", () => {
    const world = emptyCity({
      perimeter: [
        [
          [25, -50],
          [25, 50],
        ],
      ],
    });

    it("stops the car at the line", () => {
      const { car, results } = drive(world, { throttle: 1 }, 4);
      expect(car.x).toBeLessThan(25);
      expect(results.some((r) => r.hitWall)).toBe(true);
    });
  });

  describe("with a billboard ad slot", () => {
    const slots: AdSlot[] = [{ id: 1, kind: "billboard", position: [30, 0], heading: 0 }];

    it("breaks when a car hits a leg", () => {
      const world = emptyCity({ adSlots: slots });
      const { car, results } = drive(world, { throttle: 1 }, 4, createCarState([0, 4.5]));
      expect(results.filter((r) => r.smashed.length > 0).map((r) => r.smashed)).toEqual([
        [adSlotProp(1)],
      ]);
      expect(world.brokenProps.has(adSlotProp(1))).toBe(true);
      expect(car.x).toBeGreaterThan(30);
      expect(results.some((r) => r.hitWall)).toBe(false);
    });

    it("lets a car through the gap", () => {
      const world = emptyCity({ adSlots: slots });
      const { results } = drive(world, { throttle: 1 }, 4);
      expect(results.every((r) => r.smashed.length === 0)).toBe(true);
    });

    it("breaks again once restored", () => {
      const world = emptyCity({ adSlots: slots });
      world.breakProp(adSlotProp(1));
      world.restoreProp(adSlotProp(1));
      const { results } = drive(world, { throttle: 1 }, 4, createCarState([0, -4.5]));
      expect(results.some((r) => r.smashed.includes(adSlotProp(1)))).toBe(true);
    });

    describe("when the cab is between the legs", () => {
      const smashedAt = (lift: number) =>
        emptyCity({ adSlots: slots }).smashAt(30, 0, lift, spec.radius, []);

      it("breaks the panel at panel height", () => {
        expect(smashedAt(6)).toEqual([adSlotProp(1)]);
      });

      it("passes under the panel on the ground", () => {
        expect(smashedAt(0)).toEqual([]);
      });

      it("clears the panel from above", () => {
        expect(smashedAt(8.5)).toEqual([]);
      });
    });

    it("does not collide with a prop index", () => {
      const world = emptyCity({
        adSlots: slots,
        props: [{ kind: "bin", position: [500, 0], heading: 0 }],
      });
      drive(world, { throttle: 1 }, 4, createCarState([0, 4.5]));
      expect([...world.brokenProps]).toEqual([adSlotProp(1)]);
    });
  });

  describe("with a post ad slot", () => {
    const world = emptyCity({
      adSlots: [{ id: 2, kind: "post", position: [30, 0], heading: 0 }],
    });

    it("breaks when a car hits the post", () => {
      const { results } = drive(world, { throttle: 1 }, 4);
      expect(results.some((r) => r.smashed.includes(adSlotProp(2)))).toBe(true);
    });

    it("breaks at the panel edge", () => {
      const post = emptyCity({ adSlots: [{ id: 2, kind: "post", position: [30, 0], heading: 0 }] });
      expect(post.smashAt(30, spec.radius + 0.4, 1, spec.radius, [])).toEqual([adSlotProp(2)]);
    });
  });

  describe("with someone on foot near a prop", () => {
    const world = emptyCity({
      props: [{ kind: "bin", position: [10, 0], heading: 0 }],
      adSlots: [
        { id: 1, kind: "billboard", position: [30, 0], heading: 0 },
        { id: 2, kind: "post", position: [60, 0], heading: 0 },
        { id: 3, kind: "wall", position: [90, 0], heading: 0 },
      ],
    });

    it("stops them at the prop's edge", () => {
      expect(world.hitsProp(10.85, 0, 0.4)).toBe(true);
      expect(world.hitsProp(10.95, 0, 0.4)).toBe(false);
    });

    it("stops them at a billboard leg", () => {
      expect(world.hitsProp(29.6, 4.5, 0.4)).toBe(true);
    });

    it("lets them under the billboard panel", () => {
      expect(world.hitsProp(29.8, 0, 0.4)).toBe(false);
    });

    it("stops them across a post panel", () => {
      expect(world.hitsProp(59.8, 0.5, 0.4)).toBe(true);
      expect(world.hitsProp(59.8, 1.3, 0.4)).toBe(false);
    });

    it("lets them past a wall ad", () => {
      expect(world.hitsProp(90, 0, 0.4)).toBe(false);
    });

    it("still stops them at a broken prop", () => {
      const broken = emptyCity({ props: [{ kind: "bin", position: [10, 0], heading: 0 }] });
      broken.breakProp(0);
      expect(broken.hitsProp(10, 0, 0.4)).toBe(true);
    });
  });

  describe("with a wall ad slot alone", () => {
    const world = emptyCity({
      adSlots: [{ id: 3, kind: "wall", position: [30, 0], heading: 0 }],
    });

    it("does not block at its position", () => {
      expect(world.isBlocked(30, 0, 0.5)).toBe(false);
    });

    it("never breaks", () => {
      const { results } = drive(world, { throttle: 1 }, 4);
      expect(results.every((r) => r.smashed.length === 0)).toBe(true);
    });
  });

  describe("with a fountain on the way", () => {
    const fountain: Vec2[] = [
      [30, -10],
      [50, -10],
      [50, 10],
      [30, 10],
    ];
    const world = emptyCity({ areas: [{ kind: "water", polygon: fountain }] });

    it("drives through without a splash", () => {
      const { car, results } = drive(world, { throttle: 1 }, 4);
      expect(results.some((r) => r.splashed)).toBe(false);
      expect(car.x).toBeGreaterThan(60);
    });

    it("slows the car in the water", () => {
      const wet = { ...createCarState([40, 0]), vx: 20 };
      const dry = { ...createCarState([0, 0]), vx: 20 };
      stepCar(wet, { ...IDLE_INPUT, throttle: 1 }, spec, world, DT);
      stepCar(dry, { ...IDLE_INPUT, throttle: 1 }, spec, world, DT);
      expect(speedOf(wet)).toBeLessThan(speedOf(dry));
    });

    describe("when it lies inside the river", () => {
      const river: Vec2[] = [
        [0, -100],
        [100, -100],
        [100, 100],
        [0, 100],
      ];
      const inside = emptyCity({
        areas: [
          { kind: "water", polygon: fountain },
          { kind: "water", polygon: river },
        ],
      });

      it("still splashes", () => {
        const car = createCarState([40, 0]);
        expect(stepCar(car, IDLE_INPUT, spec, inside, DT).splashed).toBe(true);
      });
    });
  });

  describe("with a plaza fountain basin on the way", () => {
    const basin: Vec2[] = [
      [30, -10],
      [50, -10],
      [50, 10],
      [30, 10],
    ];
    const plaza: Vec2[] = [
      [-20, -40],
      [80, -40],
      [80, 40],
      [-20, 40],
    ];
    const fountainWorld = emptyCity({
      areas: [
        { kind: "plaza", polygon: plaza },
        { kind: "water", polygon: basin },
      ],
    });

    it("blocks the car at the fountain curb rim", () => {
      expect(fountainWorld.insideBuilding(40, 0)).toBe(true);
      const { car, results } = drive(fountainWorld, { throttle: 1 }, 4);
      expect(results.some((r) => r.hitWall)).toBe(true);
      expect(car.x).toBeLessThan(30);
    });
  });

  describe("with a river through the map", () => {
    const bounds = { minX: -60, minY: -60, maxX: 60, maxY: 60 };
    const river: CityData["areas"] = [
      {
        kind: "water",
        polygon: [
          [0, -60],
          [40, -60],
          [40, 60],
          [0, 60],
        ],
      },
    ];
    const terrain = terrainOf((x) => (x < 0 || x > 40 ? 12 : 0), 4, 60);

    it.each([false, true])("blocks a fast shoreline crossing (airborne: %s)", (airborne) => {
      const world = emptyCity({ bounds, areas: river, terrain });
      const car = createCarState([-2, 0]);
      car.vx = 48;
      car.z = world.groundHeight(car.x, car.y) + (airborne ? 5 : 0);
      car.airborne = airborne;
      const result = stepCar(car, IDLE_INPUT, spec, world, 0.1);
      expect(result.hitWall).toBe(true);
      expect(car.x).toBeLessThanOrEqual(-spec.radius);
      expect(result.splashed).toBe(false);
    });

    it("stops the cab short of the parapet", () => {
      const world = emptyCity({ bounds, areas: river, terrain });
      const car = createCarState([-20, 0], 0, world);
      let hit = false;
      for (let t = 0; t < 4; t += DT) {
        hit = stepCar(car, { ...IDLE_INPUT, throttle: 1 }, spec, world, DT).hitWall || hit;
        expect(-car.x).toBeGreaterThanOrEqual(spec.radius);
      }
      expect(hit).toBe(true);
    });

    it("allows driving across the deck", () => {
      const world = emptyCity({
        bounds,
        areas: river,
        terrain,
        roads: [
          {
            kind: "major",
            bridge: true,
            width: 8,
            points: [
              [-8, 0],
              [48, 0],
            ],
          },
        ],
      });
      const car = createCarState([-20, 0]);
      car.z = world.groundHeight(car.x, car.y);
      const { results } = drive(world, { throttle: 1 }, 5, car);
      expect(car.x).toBeGreaterThan(40);
      expect(results.some((step) => step.splashed || step.hitWall)).toBe(false);
    });
  });

  describe("with water and a bridge", () => {
    const world = emptyCity({
      areas: [
        {
          kind: "water",
          polygon: [
            [10, -100],
            [60, -100],
            [60, 100],
            [10, 100],
          ],
        },
      ],
      roads: [
        {
          kind: "major",
          width: 10,
          bridge: true,
          points: [
            [0, 0],
            [80, 0],
          ],
        },
      ],
    });

    it("splashes off the bridge", () => {
      const start = createCarState([0, 40]);
      const { results } = drive(world, { throttle: 1 }, 2, start);
      expect(results.some((r) => r.splashed)).toBe(true);
    });

    it("crosses on the bridge dry", () => {
      const { car, results } = drive(world, { throttle: 1 }, 3);
      expect(car.x).toBeGreaterThan(60);
      expect(results.some((r) => r.splashed)).toBe(false);
    });
  });

  it("keeps the car inside city bounds", () => {
    const world = new CollisionWorld({
      bounds: { minX: -10, minY: -10, maxX: 10, maxY: 10 },
      buildings: [],
      areas: [],
      roads: [],
    });
    const { car } = drive(world, { throttle: 1 }, 3);
    expect(car.x).toBeLessThanOrEqual(10);
  });
});

describe("forwardSpeedOf", () => {
  it("reads negative when the cab moves backwards", () => {
    const car = { ...createCarState([0, 0], 0), vx: -4, vy: 0 };
    expect(forwardSpeedOf(car)).toBeCloseTo(-4);
  });

  it("ignores sideways slide", () => {
    const car = { ...createCarState([0, 0], Math.PI / 2), vx: 3, vy: 0 };
    expect(forwardSpeedOf(car)).toBeCloseTo(0);
  });

  it("matches speed when driving straight ahead", () => {
    const car = { ...createCarState([0, 0], 0.6), vx: 5 * Math.cos(0.6), vy: 5 * Math.sin(0.6) };
    expect(forwardSpeedOf(car)).toBeCloseTo(speedOf(car));
  });
});

describe("nitro", () => {
  const CEILING = spec.maxSpeed * 1.25;
  const BURN: Partial<DriveInput> = { throttle: 1, nitro: true };
  const cruising = (overrides: Partial<CarState> = {}): CarState => ({
    ...createCarState([0, 0]),
    vx: spec.maxSpeed,
    ...overrides,
  });
  const step = (car: CarState, input: Partial<DriveInput>, world = emptyCity()) =>
    stepCar(car, { ...IDLE_INPUT, ...input }, spec, world, DT);

  it("starts a new car with full nitro", () => {
    expect(createCarState([0, 0]).nitro).toBe(1);
  });

  it("holds the ceiling at top speed", () => {
    const { car } = drive(emptyCity(), BURN, 3, cruising());
    expect(car.boosting).toBe(true);
    expect(speedOf(car)).toBeGreaterThan(spec.maxSpeed);
    expect(speedOf(car)).toBeCloseTo(CEILING, 6);
  });

  it("keeps every car under its ceiling", () => {
    const world = emptyCity();
    for (const car of Object.values(CARS)) {
      const state = createCarState([0, 0]);
      let fastest = 0;
      for (let tick = 0; tick < 10 / DT; tick++) {
        state.nitro = 1;
        stepCar(state, { ...IDLE_INPUT, ...BURN }, car, world, DT);
        fastest = Math.max(fastest, speedOf(state));
      }
      expect(fastest, car.name).toBeLessThanOrEqual(car.maxSpeed * 1.25 + 1e-6);
    }
  });

  it("empties a full meter in burnSeconds", () => {
    const world = emptyCity();
    const car = cruising();
    let ticks = 0;
    while (car.nitro > 0 && ticks < 1000) {
      step(car, BURN, world);
      ticks++;
    }
    expect(Math.abs(ticks - NITRO.burnSeconds / DT)).toBeLessThanOrEqual(1);
    expect(car.boosting).toBe(false);
  });

  describe("when the meter runs out while held", () => {
    it("restarts only at igniteMin", () => {
      const world = emptyCity();
      const car = cruising({ nitro: 0.01, boosting: true });
      const levels: number[] = [];
      for (let tick = 0; tick < 1000 && !(levels.length > 1 && car.boosting); tick++) {
        levels.push(car.nitro);
        step(car, BURN, world);
      }
      const restart = levels.length - 1;
      expect(car.boosting).toBe(true);
      expect(levels[restart]).toBeGreaterThanOrEqual(NITRO.igniteMin);
      expect(levels[restart - 1]).toBeLessThan(NITRO.igniteMin);
    });
  });

  it("keeps a burn going below igniteMin", () => {
    const car = cruising({ nitro: NITRO.igniteMin / 2, boosting: true });
    step(car, BURN);
    expect(car.boosting).toBe(true);
    expect(car.nitro).toBeCloseTo(NITRO.igniteMin / 2 - DT / NITRO.burnSeconds, 9);
  });

  it("starts while rolling backward", () => {
    const car = cruising({ vx: -3 });
    step(car, { nitro: true });
    expect(car.boosting).toBe(true);
  });

  it("keeps a lit burn through a backward bounce", () => {
    const car = cruising({ vx: -3, boosting: true, nitro: 0.5 });
    const before = forwardSpeedOf(car);
    step(car, { nitro: true });
    expect(car.boosting).toBe(true);
    expect(forwardSpeedOf(car)).toBeGreaterThan(before);
  });

  it("does not start while braking", () => {
    const car = cruising({ nitro: 0.5 });
    step(car, { throttle: -1, nitro: true });
    expect(car.boosting).toBe(false);
  });

  it("ends a burn on the brake", () => {
    const car = cruising({ boosting: true });
    step(car, { throttle: -1, nitro: true });
    expect(car.boosting).toBe(false);
  });

  describe("when airborne", () => {
    const flying = () => cruising({ boosting: true, nitro: 0.5, airborne: true, z: 20 });

    it("thrusts horizontally, drains nitro, and glides with reduced gravity", () => {
      const boosted = flying();
      const unboosted = cruising({ boosting: false, nitro: 0.5, airborne: true, z: 20 });
      for (let tick = 0; tick < 10; tick++) {
        step(boosted, BURN);
        step(unboosted, { throttle: 1 });
      }
      expect(boosted.airborne).toBe(true);
      expect(boosted.boosting).toBe(true);
      expect(boosted.nitro).toBeCloseTo(
        0.5 - (10 * DT * AIR_NITRO.burnFactor) / NITRO.burnSeconds,
        6,
      );
      expect(forwardSpeedOf(boosted)).toBeGreaterThan(forwardSpeedOf(unboosted));
      expect(forwardSpeedOf(boosted)).toBeLessThanOrEqual(CEILING + 1e-6);
      expect(boosted.z).toBeGreaterThan(unboosted.z);
    });

    it("ends the burn on release", () => {
      const car = flying();
      step(car, { throttle: 1 });
      expect(car.airborne).toBe(true);
      expect(car.boosting).toBe(false);
    });

    it("starts a mid-air burn when nitro meets igniteMin", () => {
      const car = cruising({ airborne: true, z: 20, nitro: 1 });
      step(car, BURN);
      expect(car.boosting).toBe(true);
      expect(car.nitro).toBeLessThan(1);
    });
  });

  describe("with passive regen", () => {
    it("pauses it while boosting", () => {
      const car = cruising({ nitro: 0.5 });
      step(car, BURN);
      expect(car.nitro).toBeCloseTo(0.5 - DT / NITRO.burnSeconds, 9);
    });

    it("refills 1/60 per second otherwise", () => {
      const car = cruising({ nitro: 0 });
      drive(emptyCity(), { throttle: 1 }, 6, car);
      expect(car.nitro).toBeCloseTo(0.1, 2);
    });

    it("caps at full", () => {
      const car = cruising({ nitro: 0.99 });
      drive(emptyCity(), {}, 5, car);
      expect(car.nitro).toBe(1);
    });
  });

  it("decays back to top speed on release", () => {
    const world = emptyCity();
    const { car } = drive(world, BURN, 2, cruising());
    drive(world, { throttle: 1 }, 4, car);
    expect(car.boosting).toBe(false);
    expect(speedOf(car)).toBeLessThan(spec.maxSpeed + 0.1);
    expect(speedOf(car)).toBeGreaterThanOrEqual(spec.maxSpeed - 1e-6);
  });

  describe("with a burn on sloped ground", () => {
    const BURN_SECONDS = 10;
    const PLAIN_SECONDS = 30;
    const EXTENT = 2000;
    const sloped = (slope: number) =>
      emptyCity({
        bounds: { minX: -EXTENT, minY: -EXTENT, maxX: EXTENT, maxY: EXTENT },
        terrain: terrainOf((x) => 50 + slope * x, 16, EXTENT),
      });
    const capFor = (slope: number) =>
      spec.maxSpeed * Math.min(Math.max(1 - slope * 1.5, 0.5), 1.25);
    const run = (slope: number, burning: boolean) => {
      const world = sloped(slope);
      const car = createCarState([-1000, 0], 0, world);
      car.vx = spec.maxSpeed;
      let top = 0;
      let lastSecondPeak = 0;
      const steps = Math.round((burning ? BURN_SECONDS : PLAIN_SECONDS) / DT);
      for (let tick = 0; tick < steps; tick++) {
        if (burning) car.nitro = 1;
        stepCar(car, { ...IDLE_INPUT, throttle: 1, nitro: burning }, spec, world, DT);
        const speed = speedOf(car);
        top = Math.max(top, speed);
        if (tick >= steps - Math.round(1 / DT)) lastSecondPeak = Math.max(lastSecondPeak, speed);
      }
      return { top, lastSecondPeak };
    };

    it("holds the ceiling on flat ground", () => {
      expect(run(0, true).top).toBeLessThanOrEqual(CEILING + 1e-6);
    });

    it.each([-0.05, -0.1, -1 / 6, -0.3])("caps the burn on slope %s", (slope) => {
      const plain = run(slope, false).lastSecondPeak;
      const burn = run(slope, true).top;
      expect(burn).toBeLessThanOrEqual(CEILING + (plain - capFor(slope)) + 0.1);
    });

    it("keeps the burn under 1.4 × maxSpeed on the steepest downhill", () => {
      expect(run(-1 / 6, true).top).toBeLessThan(spec.maxSpeed * 1.4);
    });

    it("burns above the cap uphill within the ceiling", () => {
      const burn = run(0.1, true).top;
      expect(burn).toBeGreaterThan(capFor(0.1));
      expect(burn).toBeLessThanOrEqual(CEILING + 1e-6);
    });
  });
});

describe("resolveCarPair", () => {
  it("separates overlapping cars", () => {
    const a = createCarState([0, 0]);
    const b = createCarState([1, 0]);
    expect(resolveCarPair(a, spec, b, spec)).toBe(true);
    expect(b.x - a.x).toBeCloseTo(spec.radius * 2);
  });

  it("bounces a moving car off a stopped one", () => {
    const a = { ...createCarState([0, 0]), vx: 20 };
    const b = createCarState([3, 0]);
    resolveCarPair(a, spec, b, spec);
    expect(b.vx).toBeGreaterThan(0);
    expect(a.vx).toBeLessThan(20);
  });

  describe("when passing 3 m to the side", () => {
    it("leaves both cars alone", () => {
      const a = { ...createCarState([0, 0]), vx: 20 };
      const b = createCarState([0, 3]);
      const before = [{ ...a }, { ...b }];
      expect(resolveCarPair(a, spec, b, spec)).toBe(false);
      expect([a, b]).toEqual(before);
    });
  });

  describe("when overlapping side by side", () => {
    it("pushes apart sideways only", () => {
      const a = createCarState([0, 0]);
      const b = createCarState([1, 1.5]);
      expect(resolveCarPair(a, spec, b, spec)).toBe(true);
      expect(a.x).toBeCloseTo(0, 9);
      expect(b.x).toBeCloseTo(1, 9);
      expect(b.y - a.y).toBeCloseTo(2 * spec.radius * CAR_WIDTH_SHARE);
    });
  });

  describe("when a fast head-on is first seen side by side", () => {
    const pair = () => {
      const a = { ...createCarState([0, 0]), vx: 12 };
      const b = { ...createCarState([2.1, 1.5], Math.PI), vx: -40 };
      return { a, b };
    };

    it("pushes along the first touch", () => {
      const { a, b } = pair();
      expect(resolveCarPair(a, spec, b, spec)).toBe(true);
      expect(a.vx).toBeLessThan(0);
      expect(b.vx).toBeGreaterThan(-30);
    });

    it("keeps the cars apart along the road", () => {
      const { a, b } = pair();
      resolveCarPair(a, spec, b, spec);
      expect(b.x - a.x).toBeGreaterThan(spec.radius);
    });
  });

  describe("when squeezing slowly side by side", () => {
    it("resolves as without the sweep", () => {
      const squeeze = () => ({
        a: createCarState([0, 0]),
        b: { ...createCarState([0.3, 2]), vy: -1 },
      });
      const swept = squeeze();
      const plain = squeeze();
      resolveCarPair(swept.a, spec, swept.b, spec);
      resolveCarPair(plain.a, spec, plain.b, spec, 0);
      expect([swept.a.vy, swept.b.vy]).toEqual([plain.a.vy, plain.b.vy]);
      expect(swept.b.y - swept.a.y).toBeCloseTo(plain.b.y - plain.a.y, 1);
      expect([swept.a.x, swept.b.x]).toEqual([plain.a.x, plain.b.x]);
    });
  });

  it("keeps both headings", () => {
    const a = { ...createCarState([0, 0], 0.3), vx: 20 };
    const b = createCarState([3, 1], -1.2);
    expect(resolveCarPair(a, spec, b, spec)).toBe(true);
    expect([a.heading, b.heading]).toEqual([0.3, -1.2]);
  });
});

describe("sweptCarContact", () => {
  const pose = (
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    heading = 0,
    z0 = 0,
    z1 = z0,
  ): SweptCarPose => ({ x0, y0, z0, heading0: heading, x1, y1, z1, heading1: heading });
  const R = { radius: spec.radius };

  describe("when a fast striker crosses completely past a target", () => {
    it("catches a T-bone pass-through with separated endpoints", () => {
      const a = pose(-10, 0, 10, 0, 0);
      const b = pose(0, 0, 0, 0, Math.PI / 2);
      const hit = sweptCarContact(a, R, b, R);
      expect(hit).not.toBeNull();
      expect(hit!.u).toBeGreaterThan(0.2);
      expect(hit!.u).toBeLessThan(0.5);
      expect(hit!.nx).toBeCloseTo(1, 1);
    });

    it("catches a head-on pass-through", () => {
      const a = pose(-10, 0, 10, 0, 0);
      const b = pose(10, 0, -10, 0, Math.PI);
      const hit = sweptCarContact(a, R, b, R);
      expect(hit).not.toBeNull();
      expect(hit!.u).toBeLessThan(0.5);
    });
  });

  describe("when passing cleanly to the side", () => {
    it("returns null", () => {
      const a = pose(-10, 0, 10, 0, 0);
      const b = pose(0, 3, 0, 3, 0);
      expect(sweptCarContact(a, R, b, R)).toBeNull();
    });
  });

  describe("when cars differ in height", () => {
    it("hits within vertical clearance and clears above it", () => {
      const a = pose(-6, 0, 6, 0, 0, 0, 0);
      expect(sweptCarContact(a, R, pose(0, 0, 0, 0, 0, 1.9, 1.9), R)).not.toBeNull();
      expect(sweptCarContact(a, R, pose(0, 0, 0, 0, 0, 2.2, 2.2), R)).toBeNull();
    });

    it("catches a landing intersection mid-tick", () => {
      const a = pose(-6, 0, 6, 0, 0, 3, 0);
      const b = pose(0, 0, 0, 0, 0, 0, 0);
      const hit = sweptCarContact(a, R, b, R);
      expect(hit).not.toBeNull();
      expect(hit!.u).toBeGreaterThanOrEqual(1 / 3 - 1e-6);
    });
  });
});

describe("resolveSweptCarPair", () => {
  it("bounces and separates cars that tunneled past each other", () => {
    const a = { ...createCarState([10, 0]), vx: 300 };
    const b = createCarState([0, 0], Math.PI / 2);
    const hit = resolveSweptCarPair(
      a,
      { x0: -10, y0: 0, z0: 0, heading0: 0, x1: 10, y1: 0, z1: 0, heading1: 0 },
      spec,
      b,
      { x0: 0, y0: 0, z0: 0, heading0: Math.PI / 2, x1: 0, y1: 0, z1: 0, heading1: Math.PI / 2 },
      spec,
    );
    expect(hit).not.toBeNull();
    expect(b.vx).toBeGreaterThan(0);
    expect(a.vx).toBeLessThan(300);
    expect(carContact(a, spec, b, spec)).toBeNull();
  });
});

describe("carContact", () => {
  const car = (x: number, y: number, heading = 0) => ({ x, y, heading });
  const r = spec.radius;
  const R = { radius: r };

  it("touches nose to tail at both radii", () => {
    expect(carContact(car(0, 0), R, car(2 * r - 0.01, 0), R)).not.toBeNull();
    expect(carContact(car(0, 0), R, car(2 * r + 0.01, 0), R)).toBeNull();
  });

  it("touches side by side under both widths", () => {
    expect(carContact(car(0, 0), R, car(0.5, 2), R)?.ny).toBeCloseTo(1);
    expect(carContact(car(0, 0), R, car(0, 2.5), R)).toBeNull();
  });

  it("pushes a T-bone along the striker", () => {
    const heading = Math.PI / 3;
    const contact = carContact(
      car(0, 0, heading),
      R,
      car(3 * Math.cos(heading), 3 * Math.sin(heading), heading + Math.PI / 2),
      R,
    );
    expect(contact?.nx).toBeCloseTo(Math.cos(heading));
    expect(contact?.ny).toBeCloseTo(Math.sin(heading));
  });

  it("reports slack as negative overlap", () => {
    const contact = carContact(car(0, 0), R, car(0, 2.2), R, 0.5);
    expect(contact?.overlap).toBeCloseTo(2 * r * CAR_WIDTH_SHARE - 2.2);
    expect(contact?.y).toBeCloseTo(1.1);
  });

  describe("when the axes cross", () => {
    it("falls back to the centres", () => {
      const contact = carContact(car(0, 0), R, car(0.5, 0, Math.PI / 2), R);
      expect(contact).toEqual({ nx: 1, ny: 0, overlap: 2 * r - 0.5, x: 0.25, y: 0 });
    });
  });

  describe("with a smaller car", () => {
    it("shrinks length and width", () => {
      const small = CARS.tuktuk.radius;
      expect(carContact(car(0, 0), R, car(r + small - 0.01, 0), { radius: small })).not.toBeNull();
      expect(carContact(car(0, 0), R, car(r + small + 0.01, 0), { radius: small })).toBeNull();
      const side = (r + small) * CAR_WIDTH_SHARE;
      expect(carContact(car(0, 0), R, car(0, side - 0.01), { radius: small })).not.toBeNull();
      expect(carContact(car(0, 0), R, car(0, side + 0.01), { radius: small })).toBeNull();
    });
  });

  describe("with parallel cars side by side", () => {
    it("touches in the middle of the overlap", () => {
      expect(carContact(car(0, 0), R, car(0, 1.8), R)).toMatchObject({ x: 0, y: 0.9 });
      const shifted = carContact(car(0, 0), R, car(1, 1.8), R);
      expect(shifted?.x).toBeCloseTo(0.5);
      expect(shifted?.y).toBeCloseTo(0.9);
    });
  });

  describe("with an explicit half width", () => {
    it("keeps the width and the length", () => {
      const bus = { radius: 4.2, halfWidth: 1.3 };
      const side = 1.3 + r * CAR_WIDTH_SHARE;
      expect(carContact(car(0, 0), bus, car(3, side - 0.01), R)).not.toBeNull();
      expect(carContact(car(0, 0), bus, car(3, side + 0.01), R)).toBeNull();
      expect(carContact(car(0, 0), bus, car(4.2 + r - 0.01, 0), R)).not.toBeNull();
      expect(carContact(car(0, 0), bus, car(4.2 + r + 0.01, 0), R)).toBeNull();
    });
  });

  describe("with a zero radius", () => {
    it("still finds a normal", () => {
      expect(carContact(car(0, 0), { radius: 0 }, car(0, 0), { radius: 0 }, 1)).toEqual({
        nx: 1,
        ny: 0,
        overlap: 0,
        x: 0,
        y: 0,
      });
    });
  });
});

describe("flungVelocity", () => {
  const scaleOf = (kick: number) => flungVelocity({ vx: 0, vy: 0 }, { vx: 0, vy: kick }).vy / kick;

  it("scales a bigger kick up more", () => {
    expect(scaleOf(10)).toBeGreaterThan(scaleOf(4));
    expect(scaleOf(4)).toBeGreaterThan(1);
  });

  it("never exceeds the top speed", () => {
    const flung = flungVelocity({ vx: 20, vy: 0 }, { vx: 60, vy: 70 });
    expect(Math.hypot(flung.vx, flung.vy)).toBeLessThanOrEqual(TRAFFIC_FLING.maxSpeed + 1e-9);
  });
});

describe("stepCar on terrain", () => {
  const flat = emptyCity();
  const downhill = emptyCity({ terrain: terrainOf((x) => 50 - 0.1 * x) });
  const uphill = emptyCity({ terrain: terrainOf((x) => 50 + 0.1 * x) });
  const speedAfter = (world: CollisionWorld, seconds: number) =>
    speedOf(drive(world, { throttle: 1 }, seconds, createCarState([0, 0], 0, world)).car);

  it("places a new car on the ground", () => {
    expect(createCarState([0, 0], 0, uphill).z).toBeCloseTo(50);
  });

  it("accelerates faster downhill", () => {
    expect(speedAfter(downhill, 1.5)).toBeGreaterThan(speedAfter(flat, 1.5) + 1);
  });

  it("tops out higher downhill", () => {
    expect(speedAfter(downhill, 8)).toBeGreaterThan(spec.maxSpeed);
  });

  it("accelerates slower uphill", () => {
    expect(speedAfter(uphill, 1.5)).toBeLessThan(speedAfter(flat, 1.5) - 1);
  });

  it("tops out lower uphill", () => {
    expect(speedAfter(uphill, 8)).toBeLessThan(spec.maxSpeed * 0.9);
  });

  it("pulls away uphill after rolling back", () => {
    const start = { ...createCarState([0, 0], 0, uphill), vx: -2 };
    const { car } = drive(uphill, { throttle: 1 }, 1.5, start);
    expect(car.vx).toBeGreaterThan(3);
  });

  describe("with auto-hold", () => {
    it("when stationary uphill, holds without rolling back", () => {
      const { car } = drive(uphill, {}, 2, createCarState([0, 0], 0, uphill));
      expect(car.x).toBeCloseTo(0, 3);
      expect(speedOf(car)).toBe(0);
    });

    it("when stationary downhill, holds without rolling forward", () => {
      const { car } = drive(downhill, {}, 2, createCarState([0, 0], 0, downhill));
      expect(car.x).toBeCloseTo(0, 3);
      expect(speedOf(car)).toBe(0);
    });

    it("when creeping back slowly, holds instead of rolling away", () => {
      const start = { ...createCarState([0, 0], 0, uphill), vx: -0.4 };
      const { car } = drive(uphill, {}, 1, start);
      expect(Math.abs(car.x)).toBeLessThan(0.1);
      expect(speedOf(car)).toBe(0);
    });

    it("when rolling back on uphill with no input, decelerates to a full stop", () => {
      const start = { ...createCarState([0, 0], 0, uphill), vx: -3 };
      const { car } = drive(uphill, {}, 3, start);
      expect(speedOf(car)).toBe(0);
    });

    it("when rolling downhill at speed with no input, decelerates to a full stop", () => {
      const start = { ...createCarState([0, 0], 0, downhill), vx: 10 };
      const { car } = drive(downhill, {}, 5, start);
      expect(speedOf(car)).toBe(0);
    });

    it("when throttle is pressed, releases and pulls away uphill", () => {
      const car = createCarState([0, 0], 0, uphill);
      drive(uphill, {}, 1, car);
      drive(uphill, { throttle: 1 }, 1, car);
      expect(car.x).toBeGreaterThan(0.5);
      expect(car.vx).toBeGreaterThan(1);
    });

    it("when reversing, releases and rolls back by choice", () => {
      const car = createCarState([0, 0], 0, uphill);
      drive(uphill, {}, 1, car);
      drive(uphill, { throttle: -1 }, 1, car);
      expect(car.x).toBeLessThan(-0.5);
    });

    it("on a gentle grade with no input, slows and holds at a full stop", () => {
      const gentle = emptyCity({ terrain: terrainOf((x) => 50 + 0.01 * x) });
      const creeping = { ...createCarState([0, 0], 0, gentle), vx: -0.4 };
      drive(gentle, {}, 1, creeping);
      expect(speedOf(creeping)).toBe(0);

      const coasting = { ...createCarState([0, 0], 0, gentle), vx: 5 };
      drive(gentle, {}, 3, coasting);
      expect(speedOf(coasting)).toBe(0);
    });

    it("on flat ground with no input, coasts to a full stop", () => {
      const start = { ...createCarState([0, 0], 0, flat), vx: 10 };
      const { car } = drive(flat, {}, 5, start);
      expect(speedOf(car)).toBe(0);
    });
  });

  it("follows the slope while grounded", () => {
    const { car, results } = drive(uphill, { throttle: 1 }, 2, createCarState([0, 0], 0, uphill));
    expect(car.airborne).toBe(false);
    expect(car.z).toBeCloseTo(50 + 0.1 * car.x, 0);
    expect(results.some((r) => r.launched)).toBe(false);
  });

  describe("with a sharp crest", () => {
    const ridge = (x: number) => (x < 0 ? 0 : x < 40 ? 0.2 * x : Math.max(0, 8 - 0.2 * (x - 40)));
    const world = emptyCity({ terrain: terrainOf(ridge) });

    it("launches at speed and lands", () => {
      const { car, results } = drive(world, { throttle: 1 }, 8, createCarState([-80, 0], 0, world));
      const launch = results.findIndex((r) => r.launched);
      const landing = results.find((r) => r.landed);
      expect(launch).toBeGreaterThan(-1);
      expect(landing?.airTime).toBeGreaterThan(0.5);
      expect(car.airborne).toBe(false);
      expect(car.airTime).toBe(0);
    });

    it("stays grounded when crawling", () => {
      const car = createCarState([20, 0], 0, world);
      for (let t = 0; t < 20 && car.x < 60; t += DT) {
        const throttle = speedOf(car) < 5 ? 1 : 0;
        const result = stepCar(car, { ...IDLE_INPUT, throttle }, spec, world, DT);
        expect(result.launched).toBe(false);
        expect(car.airborne).toBe(false);
      }
      expect(car.x).toBeGreaterThan(60);
    });
  });

  describe("with a ramp", () => {
    const ramp: Prop = {
      kind: "ramp",
      position: [50, 0],
      heading: 0,
      length: 10,
      width: 6,
      height: 2.5,
    };
    const world = emptyCity({ props: [ramp] });

    it("raises the ground along its length", () => {
      expect(world.groundHeight(45.1, 0)).toBeCloseTo(0, 1);
      expect(world.groundHeight(50, 0)).toBeCloseTo(1.25);
      expect(world.groundHeight(50, 4)).toBe(0);
    });

    it("launches off the top edge", () => {
      const { results } = drive(world, { throttle: 1 }, 5);
      const launch = results.find((r) => r.launched);
      expect(launch).toBeDefined();
      expect(results.find((r) => r.landed)?.airTime).toBeGreaterThan(0.5);
    });

    it("blocks hitting the back wall like a building", () => {
      const start = createCarState([65, 0], Math.PI, world);
      const { car, results } = drive(world, { throttle: 1 }, 3, start);
      expect(results.some((r) => r.hitWall)).toBe(true);
      expect(car.x).toBeGreaterThanOrEqual(55 + spec.radius - 0.1);
    });

    it("blocks hitting the left and right side walls like a building", () => {
      for (const [yStart, heading, sign] of [
        [15, -Math.PI / 2, 1],
        [-15, Math.PI / 2, -1],
      ] as const) {
        const start = createCarState([52, yStart], heading, world);
        const { car, results } = drive(world, { throttle: 1 }, 3, start);
        expect(results.some((r) => r.hitWall)).toBe(true);
        expect(car.y * sign).toBeGreaterThanOrEqual(3 + spec.radius - 0.1);
      }
    });

    it("prevents high-speed tunneling through the back wall", () => {
      const start = { ...createCarState([59, 0], Math.PI, world), vx: -35 };
      const { car, results } = drive(world, { throttle: 1 }, 0.3, start);
      expect(results.some((r) => r.hitWall)).toBe(true);
      expect(car.x).toBeGreaterThanOrEqual(55 + spec.radius - 0.1);
    });

    it("clears the ramp walls while airborne above the top", () => {
      const high = { ...createCarState([56, 0], Math.PI, world), z: 4, vx: -15, airborne: true };
      const result = stepCar(high, IDLE_INPUT, spec, world, DT);
      expect(result.hitWall).toBe(false);
    });
  });

  describe("with a street speed bump", () => {
    const bump: Prop = {
      kind: "ramp",
      style: "bump",
      position: [50, 0],
      heading: 0,
      length: 8,
      width: 8,
      height: 1.4,
    };
    const world = emptyCity({ props: [bump] });

    it("has a symmetric profile peaking at its centre", () => {
      expect(world.groundHeight(50, 0)).toBeCloseTo(1.4);
      expect(world.groundHeight(48, 0)).toBeCloseTo(world.groundHeight(52, 0));
      expect(world.groundHeight(47, 0)).toBeCloseTo(world.groundHeight(53, 0));
      expect(world.groundHeight(50, 5)).toBe(0);
    });

    it("launches reliably in both directions without hitting a wall", () => {
      for (const [startX, heading] of [
        [-20, 0],
        [120, Math.PI],
      ] as const) {
        const { results } = drive(
          world,
          { throttle: 1 },
          6,
          createCarState([startX, 0], heading, world),
        );
        expect(results.some((r) => r.hitWall)).toBe(false);
        expect(results.some((r) => r.launched)).toBe(true);
        expect(results.find((r) => r.landed)?.airTime).toBeGreaterThan(0.5);
      }
    });

    it("stays grounded when crawling slowly", () => {
      const car = createCarState([40, 0], 0, world);
      for (let t = 0; t < 6 && car.x < 60; t += DT) {
        const throttle = speedOf(car) < 4 ? 1 : 0;
        const result = stepCar(car, { ...IDLE_INPUT, throttle }, spec, world, DT);
        expect(result.launched).toBe(false);
        expect(result.hitWall).toBe(false);
      }
      expect(car.x).toBeGreaterThan(60);
    });
  });

  describe("with a bridge over a river", () => {
    const bank = (x: number) => (x < 10 || x > 190 ? 10 : 0);
    const river = {
      kind: "water" as const,
      polygon: [
        [10, -100],
        [190, -100],
        [190, 100],
        [10, 100],
      ] as Vec2[],
    };
    const deck = (points: Vec2[], width = 10) => ({
      kind: "major" as const,
      width,
      bridge: true,
      points,
    });
    const world = emptyCity({
      terrain: terrainOf(bank),
      areas: [river],
      roads: [
        deck([
          [0, 0],
          [100, 0],
        ]),
        deck([
          [200, 0],
          [100, 0],
        ]),
      ],
    });
    const profile = (target: CollisionWorld, y = 0) =>
      Array.from({ length: 101 }, (_, i) => target.groundHeight(i * 2, y));

    it("rises gently and evenly", () => {
      const heights = profile(world);
      const crest = heights.indexOf(Math.max(...heights));
      for (let i = 1; i < heights.length - 1; i++) {
        expect(Math.abs(heights[i + 1]! - 2 * heights[i]! + heights[i - 1]!)).toBeLessThan(0.01);
      }
      for (let i = 1; i <= crest; i++) expect(heights[i]).toBeGreaterThanOrEqual(heights[i - 1]!);
      for (let i = crest + 1; i < heights.length; i++) {
        expect(heights[i]).toBeLessThanOrEqual(heights[i - 1]!);
      }
    });

    it("stays above the banks over water", () => {
      for (const height of profile(world).slice(6, 95)) expect(height).toBeGreaterThan(10);
    });

    it("crosses without dipping or a splash", () => {
      const car = createCarState([-10, 0], 0, world);
      for (let t = 0; t < 8 && car.x < 210; t += DT) {
        const result = stepCar(car, { ...IDLE_INPUT, throttle: 1 }, spec, world, DT);
        expect(result.splashed).toBe(false);
        expect(car.z).toBeGreaterThanOrEqual(world.groundHeight(car.x, car.y) - 1e-6);
        expect(car.z).toBeGreaterThan(9.9);
      }
      expect(car.x).toBeGreaterThan(200);
    });

    it("splashes beside the bridge", () => {
      const start = createCarState([0, 40], 0, world);
      const { results } = drive(world, { throttle: 1 }, 3, start);
      expect(results.some((r) => r.splashed)).toBe(true);
    });

    it("keeps the river level under the deck", () => {
      expect(world.groundHeight(100, 0, 0)).toBeCloseTo(0);
      expect(world.groundHeight(100, 0)).toBeGreaterThan(10);
      expect(world.isSubmerged(100, 0, 0)).toBe(true);
    });

    describe("when the cab steers at the parapet", () => {
      it("stays on the deck", () => {
        const car = createCarState([100, 0], Math.PI / 2, world);
        const { results } = drive(world, { throttle: 1 }, 3, car);
        expect(results.some((r) => r.hitWall)).toBe(true);
        expect(Math.abs(car.y)).toBeLessThan(7);
        expect(world.groundAt(car.x, car.y, car.z).onDeck).toBe(true);
      });
    });

    describe("with an open footbridge", () => {
      const footbridge = (parapets?: false) =>
        emptyCity({
          terrain: terrainOf(bank),
          areas: [river],
          roads: [
            {
              kind: "pedestrian",
              width: 2.5,
              bridge: true,
              ...(parapets === false ? { parapets } : {}),
              points: [
                [0, 0],
                [200, 0],
              ],
            },
          ],
        });
      const steerOff = (target: CollisionWorld) => {
        const car = createCarState([100, 0], Math.PI / 2, target);
        return drive(target, { throttle: 1 }, 4, car).results;
      };

      it("splashes when steered off", () => {
        expect(steerOff(footbridge(false)).some((r) => r.splashed)).toBe(true);
      });

      it("blocks the cab with rails", () => {
        const results = steerOff(footbridge());
        expect(results.some((r) => r.hitWall)).toBe(true);
        expect(results.some((r) => r.splashed)).toBe(false);
      });

      it("drives end to end", () => {
        const open = footbridge(false);
        const car = createCarState([-10, 0], 0, open);
        for (let t = 0; t < 10 && car.x < 210; t += DT) {
          const result = stepCar(car, { ...IDLE_INPUT, throttle: 1 }, spec, open, DT);
          expect(result.splashed).toBe(false);
        }
        expect(car.x).toBeGreaterThan(210);
      });
    });

    describe("when the cab sails under the bridge", () => {
      it("passes the parapet line", () => {
        const car = createCarState([100, -40], Math.PI / 2, world);
        const { results } = drive(world, { throttle: 1 }, 3, car);
        expect(results.some((r) => r.hitWall)).toBe(false);
        expect(car.y).toBeGreaterThan(10);
      });
    });

    describe("with a dual carriageway", () => {
      const dual = emptyCity({
        terrain: terrainOf(bank),
        areas: [river],
        roads: [
          deck(
            [
              [0, -5],
              [200, -5],
            ],
            7,
          ),
          deck(
            [
              [200, 6],
              [0, 6],
            ],
            7,
          ),
        ],
      });

      it("shares one deck height", () => {
        const left = profile(dual, -5);
        profile(dual, 6).forEach((height, i) => expect(height).toBeCloseTo(left[i]!, 5));
      });

      it("covers the gap between them", () => {
        expect(dual.groundAt(100, 0.5).onDeck).toBe(true);
      });
    });

    describe("with staggered carriageways", () => {
      const steep = (x: number) => (x < 2 || x > 198 ? 10 : 0);
      const roads = [
        deck(
          [
            [0, -5],
            [200, -5],
          ],
          7,
        ),
        deck(
          [
            [199, 6],
            [1, 6],
          ],
          7,
        ),
      ];
      const [span] = bridgeSpans(roads, steep);
      const crosses = (a: Vec2, b: Vec2, c: Vec2, d: Vec2) => {
        const side = (p: Vec2, q: Vec2, r: Vec2) =>
          Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
        return side(a, b, c) !== side(a, b, d) && side(c, d, a) !== side(c, d, b);
      };

      it("builds one span for both", () => {
        expect(bridgeSpans(roads, steep)).toHaveLength(1);
      });

      it("keeps rails off both carriageways", () => {
        for (const rail of span!.rails) {
          rail.points.slice(1).forEach((b, k) => {
            for (const road of roads) {
              expect(crosses(rail.points[k]!, b, road.points[0]!, road.points[1]!)).toBe(false);
            }
          });
        }
      });

      it("rails only the outer edges", () => {
        const half = 3.5 + BRIDGE.footway;
        for (const [, y] of span!.rails.flatMap((rail) => rail.points)) {
          expect(y < -5 - half + 1e-6 || y > 6 + half - 1e-6).toBe(true);
        }
      });

      it("ends in one abutment per bank", () => {
        expect(span!.abutments).toHaveLength(2);
        for (const line of span!.abutments) {
          const [bank] = line;
          const ys = [bank!.left[1], bank!.right[1]].sort((a, b) => a - b);
          expect(ys[0]).toBeLessThan(-5 - 3.5);
          expect(ys[1]).toBeGreaterThan(6 + 3.5);
        }
      });
    });

    describe("when the street climbs away", () => {
      const hill = (x: number) => (x < 10 ? 10 - x * 0.08 : x > 190 ? 10 : 0);
      const [span] = bridgeSpans(
        [
          deck([
            [0, 0],
            [200, 0],
          ]),
        ],
        hill,
      );
      const line = span!.abutments.find((l) => l[0]!.left[0] < 100)!;

      it("meets the street at its tip", () => {
        const tip = line.at(-1)!;
        expect(tip.height).toBeCloseTo(hill((tip.left[0] + tip.right[0]) / 2), 5);
      });
    });

    describe("when the deck ends at the waterline", () => {
      const short = emptyCity({
        terrain: terrainOf(bank),
        roads: [
          deck([
            [10, 0],
            [190, 0],
          ]),
        ],
      });

      it("carries the deck to bank height", () => {
        const car = createCarState([-20, 0], 0, short);
        for (let t = 0; t < 8 && car.x < 220; t += DT) {
          stepCar(car, { ...IDLE_INPUT, throttle: 1 }, spec, short, DT);
          expect(car.z).toBeGreaterThan(9.9);
        }
        expect(car.x).toBeGreaterThan(210);
      });
    });
  });

  describe("with a bent bridge", () => {
    const bank = (x: number, y: number) => (x < 10 ? 10 : y > 90 ? 20 : 0);
    const road = {
      kind: "major" as const,
      width: 8,
      bridge: true,
      points: [
        [0, 0],
        [100, 0],
        [100, 100],
      ] as Vec2[],
    };
    const spans = bridgeSpans([road], bank);
    const world = emptyCity({ terrain: terrainOf(bank), roads: [road] });
    const half = road.width / 2 + BRIDGE.footway;
    const width = (station: BridgeStation) =>
      Math.hypot(station.left[0] - station.right[0], station.left[1] - station.right[1]);

    it("splits it into two spans", () => {
      expect(spans).toHaveLength(2);
    });

    it("keeps each deck square to its arm", () => {
      const arms: [Vec2, Vec2][] = [
        [
          [0, 0],
          [100, 0],
        ],
        [
          [100, 0],
          [100, 100],
        ],
      ];
      spans.forEach((span, i) => {
        const [from, to] = arms[i]!;
        const across = from[1] === to[1] ? 0 : 1;
        for (const station of span.stations) {
          const [x, y] = [0, 1].map((k) => (station.left[k]! + station.right[k]!) / 2);
          expect(width(station)).toBeCloseTo(2 * half);
          expect(station.left[across]).toBeCloseTo(station.right[across]!);
          expect(distanceToSegment(x!, y!, from, to)).toBeLessThanOrEqual(half + 1e-6);
        }
      });
    });

    it("meets between the banks at the bend", () => {
      const [a, b] = spans;
      const height = a!.stations.at(-1)!.height;
      expect(b!.stations[0]!.height).toBeCloseTo(height);
      expect(height).toBeGreaterThan(10);
      expect(height).toBeLessThan(20);
    });

    it("covers the outside of the bend", () => {
      expect(world.groundHeight(100 + half - 0.5, -half + 0.5)).toBeGreaterThan(9);
    });

    it("leaves the inside of the bend open", () => {
      expect(world.groundHeight(100 - half - 5, half + 5)).toBe(0);
    });

    it("keeps rails off the other deck", () => {
      const inside = ([x, y]: Vec2, [a, b]: [Vec2, Vec2]) =>
        x > Math.min(a[0], b[0]) + 0.01 &&
        x < Math.max(a[0], b[0]) - 0.01 &&
        y > Math.min(a[1], b[1]) + 0.01 &&
        y < Math.max(a[1], b[1]) - 0.01;
      const box = (span: BridgeSpan): [Vec2, Vec2] => [
        span.stations[0]!.left,
        span.stations.at(-1)!.right,
      ];
      const [a, b] = spans;
      for (const point of a!.rails.flatMap((rail) => rail.points)) {
        expect(inside(point, box(b!))).toBe(false);
      }
      for (const point of b!.rails.flatMap((rail) => rail.points)) {
        expect(inside(point, box(a!))).toBe(false);
      }
    });

    it("rails the inner corner", () => {
      const corner: Vec2 = [100 - half, half];
      const points = spans.flatMap((span) => span.rails.flatMap((rail) => rail.points));
      expect(
        Math.min(...points.map((p) => Math.hypot(p[0] - corner[0], p[1] - corner[1]))),
      ).toBeLessThan(0.01);
    });
  });

  describe("with a bin ahead", () => {
    const props: Prop[] = [{ kind: "bin", position: [20, 0], heading: 0 }];

    it("smashes it once and slows down", () => {
      const world = emptyCity({ props });
      const { car, results } = drive(world, { throttle: 1 }, 2);
      const smashes = results.filter((r) => r.smashed.length > 0);
      expect(smashes.map((r) => r.smashed)).toEqual([[0]]);
      expect(world.brokenProps.has(0)).toBe(true);
      expect(speedOf(car)).toBeLessThan(speedOf(drive(flat, { throttle: 1 }, 2).car));
    });

    it("can be smashed again once restored", () => {
      const world = emptyCity({ props });
      drive(world, { throttle: 1 }, 2);
      world.restoreProp(0);
      expect(world.brokenProps.has(0)).toBe(false);
      const { results } = drive(world, { throttle: 1 }, 2);
      expect(results.some((r) => r.smashed.includes(0))).toBe(true);
    });

    it("ignores a prop broken elsewhere", () => {
      const world = emptyCity({ props });
      world.breakProp(0);
      const { results } = drive(world, { throttle: 1 }, 2);
      expect(results.every((r) => r.smashed.length === 0)).toBe(true);
    });
  });

  describe("with a cone and a bump sign ahead", () => {
    it("smashes both like other street props", () => {
      const world = emptyCity({
        props: [
          { kind: "cone", position: [20, 0], heading: 0 },
          { kind: "bump_sign", position: [40, 0], heading: 0 },
        ],
      });
      const { results } = drive(world, { throttle: 1 }, 4);
      expect(results.some((r) => r.smashed.includes(0))).toBe(true);
      expect(results.some((r) => r.smashed.includes(1))).toBe(true);
      expect(world.brokenProps.has(0)).toBe(true);
      expect(world.brokenProps.has(1)).toBe(true);
    });
  });

  describe("with a bin inside a drivable road junction", () => {
    it("excludes junction smashables while keeping roadside smashables", () => {
      const world = emptyCity({
        roads: [
          {
            kind: "major",
            width: 10,
            bridge: false,
            points: [
              [-50, 0],
              [30, 0],
              [80, 0],
            ],
          },
          {
            kind: "minor",
            width: 8,
            bridge: false,
            points: [
              [30, -40],
              [30, 0],
              [30, 40],
            ],
          },
        ],
        props: [
          { kind: "bin", position: [30, 1], heading: 0 },
          { kind: "bin", position: [65, 6], heading: 0 },
        ],
      });
      expect(world.hasSmashable(0)).toBe(false);
      expect(world.hasSmashable(1)).toBe(true);
    });

    it("keeps a cone inside the junction, where closures put them", () => {
      const world = emptyCity({
        roads: [
          {
            kind: "major",
            width: 10,
            bridge: false,
            points: [
              [-50, 0],
              [30, 0],
              [80, 0],
            ],
          },
          {
            kind: "minor",
            width: 8,
            bridge: false,
            points: [
              [30, -40],
              [30, 0],
              [30, 40],
            ],
          },
        ],
        props: [{ kind: "cone", position: [30, 1], heading: 0 }],
      });
      expect(world.hasSmashable(0)).toBe(true);
    });
  });
});

describe("keepOutside", () => {
  const RADIUS = 0.35;
  const block: Vec2[] = [
    [20, -20],
    [40, -20],
    [40, 20],
    [20, 20],
  ];
  const L_SHAPE: Vec2[] = [
    [0, 0],
    [10, 0],
    [10, 4],
    [4, 4],
    [4, 10],
    [0, 10],
  ];

  describe("when a point lies deep inside a footprint", () => {
    const world = emptyCity({ buildings: [{ height: 20, base: 0, footprint: block }] });

    it("moves it past the nearest edge", () => {
      const out = { x: 0, y: 0 };
      expect(world.keepOutside(25, 0, RADIUS, out)).toBe(true);
      expect(out.x).toBeCloseTo(20 - RADIUS, 6);
      expect(out.y).toBeCloseTo(0, 6);
      expect(world.insideBuilding(out.x, out.y)).toBe(false);
    });
  });

  describe("when a point stands just outside a wall", () => {
    const world = emptyCity({ buildings: [{ height: 20, base: 0, footprint: block }] });

    it("moves it to exactly the radius off the edge", () => {
      const out = { x: 0, y: 0 };
      expect(world.keepOutside(19.9, 0, RADIUS, out)).toBe(true);
      expect(out.x).toBeCloseTo(20 - RADIUS, 6);
      expect(out.y).toBeCloseTo(0, 6);
    });
  });

  describe("when a point is in the open", () => {
    const world = emptyCity({ buildings: [{ height: 20, base: 0, footprint: block }] });

    it("leaves it where it is", () => {
      const out = { x: 0, y: 0 };
      expect(world.keepOutside(-5, 3, RADIUS, out)).toBe(false);
      expect([out.x, out.y]).toEqual([-5, 3]);
    });
  });

  describe("when a point sits in the notch of an L-shaped footprint", () => {
    const world = emptyCity({ buildings: [{ height: 20, base: 0, footprint: L_SHAPE }] });

    it("moves it out of the notch", () => {
      const out = { x: 0, y: 0 };
      expect(world.keepOutside(3, 3, RADIUS, out)).toBe(true);
      expect(world.insideBuilding(out.x, out.y)).toBe(false);
      expect(out.x).toBeGreaterThan(4);
      expect(out.y).toBeGreaterThan(4);
    });
  });
});

describe("keepOutside between neighbouring buildings", () => {
  const RADIUS = 0.35;
  const terrace = (x0: number, x1: number): Vec2[] => [
    [x0, -10],
    [x1, -10],
    [x1, 10],
    [x0, 10],
  ];

  describe("when a point sits by a shared party wall", () => {
    const world = emptyCity({
      buildings: [
        { height: 20, base: 0, footprint: terrace(0, 20) },
        { height: 20, base: 0, footprint: terrace(20, 40) },
      ],
    });

    it("leaves through the free side of the block", () => {
      const out = { x: 0, y: 0 };
      expect(world.keepOutside(19.9, 0, RADIUS, out)).toBe(true);
      expect(world.insideBuilding(out.x, out.y)).toBe(false);
    });
  });

  describe("when a point stands in a gap too narrow to clear", () => {
    const world = emptyCity({
      buildings: [
        { height: 20, base: 0, footprint: terrace(0, 10) },
        { height: 20, base: 0, footprint: terrace(10.2, 20) },
      ],
    });

    it("leaves it where it is", () => {
      const out = { x: 0, y: 0 };
      expect(world.keepOutside(10.1, 0, RADIUS, out)).toBe(false);
      expect([out.x, out.y]).toEqual([10.1, 0]);
    });
  });
});

describe("sightBlocked", () => {
  const square = (cx: number, cy: number, half: number): Vec2[] => [
    [cx - half, cy - half],
    [cx + half, cy - half],
    [cx + half, cy + half],
    [cx - half, cy + half],
  ];
  const world = emptyCity({
    buildings: [{ height: 20, base: 0, footprint: square(0, 0, 5) }],
  });

  describe("when a building stands on the segment", () => {
    it("is blocked across its facade", () => {
      expect(world.sightBlocked(-20, 0, 20, 0)).toBe(true);
    });

    it("is not blocked when the segment passes beside it", () => {
      expect(world.sightBlocked(-20, 7, 20, 7)).toBe(false);
    });

    it("is not blocked when the segment ends on the facade", () => {
      expect(world.sightBlocked(-20, 0, -5, 0)).toBe(false);
    });

    it("is not blocked when the segment runs along an edge", () => {
      expect(world.sightBlocked(-20, 5, 20, 5)).toBe(false);
    });
  });

  describe("when the segment is long and the building lies in a far cell", () => {
    const far = emptyCity({
      buildings: [{ height: 20, base: 0, footprint: square(100, 0, 5) }],
    });

    it("is blocked by the building", () => {
      expect(far.sightBlocked(-10, 0, 120, 0)).toBe(true);
    });
  });

  describe("when a billboard leg lies between the points", () => {
    const withBillboard = emptyCity({
      adSlots: [{ id: 1, kind: "billboard", position: [30, 0], heading: 0 }],
    });

    it("is not blocked by the leg", () => {
      expect(withBillboard.sightBlocked(20, 4.5, 40, 4.5)).toBe(false);
    });
  });
});

describe("bridge building clearance", () => {
  const terrain = terrainOf((x) => (x < 10 || x > 190 ? 10 : 0), 10);
  const bridge = {
    kind: "major" as const,
    width: 10,
    bridge: true,
    points: [
      [0, 0],
      [200, 0],
    ] as Vec2[],
  };
  const undercroft: Vec2[] = [
    [90, -10],
    [110, -10],
    [110, 10],
    [90, 10],
  ];

  it("skips under-deck buildings overlapping a drivable bridge deck", () => {
    const world = emptyCity({
      terrain,
      roads: [bridge],
      buildings: [
        { base: 0, height: 4, footprint: undercroft },
        {
          base: 0,
          height: 4,
          footprint: [
            [94, 24],
            [106, 24],
            [106, 36],
            [94, 36],
          ],
        },
      ],
    });
    expect(world.isBlocked(100, 0, 1.5)).toBe(false);

    const onBridge = createCarState([50, 0], 0, world);
    onBridge.z = world.groundHeight(50, 0);
    const { car: crossed, results: bridgeResults } = drive(world, { throttle: 1 }, 4, onBridge);
    expect(crossed.x).toBeGreaterThan(120);
    expect(bridgeResults.some((r) => r.hitWall)).toBe(false);

    const onGround = createCarState([50, 0], 0, world);
    onGround.z = 0;
    const { car: groundCar, results: groundResults } = drive(world, { throttle: 1 }, 3, onGround);
    expect(groundCar.x).toBeGreaterThan(110);
    expect(groundResults.some((r) => r.hitWall)).toBe(false);
    expect(world.insideBuilding(100, 30)).toBe(true);
    expect(world.isBlocked(94, 30, 1.5)).toBe(true);
  });

  it("ignores tall encroaching buildings overlapping a drivable bridge deck", () => {
    const world = emptyCity({
      terrain,
      roads: [bridge],
      buildings: [{ base: 0, height: 25, footprint: undercroft }],
    });
    expect(world.isBlocked(100, 0, 1.5)).toBe(false);
    const onBridge = createCarState([50, 0], 0, world);
    onBridge.z = world.groundHeight(50, 0);
    const { car } = drive(world, { throttle: 1 }, 4, onBridge);
    expect(car.x).toBeGreaterThan(120);
  });
});

describe("drift mini-turbo", () => {
  const world = emptyCity();
  const buildDrift = (seconds: number, start = createCarState([0, 0])) => {
    drive(world, { throttle: 1 }, 2.5, start);
    const kick = Math.min(0.35, seconds);
    drive(world, { throttle: 1, steer: 1, handbrake: true }, kick, start);
    if (seconds > kick) {
      drive(world, { throttle: 1, steer: 0.6, handbrake: false }, seconds - kick, start);
    }
    return start;
  };
  const releaseDrift = (car: CarState, overrides: Partial<DriveInput> = {}) => {
    const input = { ...IDLE_INPUT, throttle: 1, steer: 0, handbrake: false, ...overrides };
    const results = [];
    for (let i = 0; i < 60; i++) {
      results.push(stepCar(car, input, spec, world, DT));
      if (car.driftCharge === 0 && !car.drifting) break;
    }
    return results;
  };

  it("maps drift charge duration to tiers 0, 1, and 2", () => {
    expect(driftBoostTier(0)).toBe(0);
    expect(driftBoostTier(DRIFT_BOOST.tier1Seconds - 0.01)).toBe(0);
    expect(driftBoostTier(DRIFT_BOOST.tier1Seconds)).toBe(1);
    expect(driftBoostTier(DRIFT_BOOST.tier2Seconds - 0.01)).toBe(1);
    expect(driftBoostTier(DRIFT_BOOST.tier2Seconds)).toBe(2);
  });

  it("grants no boost and resets charge on a short drift", () => {
    const car = buildDrift(0.5);
    expect(car.driftCharge).toBeGreaterThan(0);
    expect(car.driftCharge).toBeLessThan(DRIFT_BOOST.tier1Seconds);
    const results = releaseDrift(car);
    expect(results.every((r) => r.driftBoost === 0)).toBe(true);
    expect(car.driftCharge).toBe(0);

    // A second short drift starts from zero rather than accumulating.
    drive(world, { throttle: 1, steer: 1, handbrake: true }, 0.5, car);
    expect(car.driftCharge).toBeLessThan(DRIFT_BOOST.tier1Seconds);
  });

  it("grants a tier 1 speed surge and nitro on clean release after 0.8s", () => {
    const car = createCarState([0, 0]);
    drive(world, { throttle: 1 }, 2.0, car);
    drive(world, { throttle: 1, steer: 0.45, handbrake: true }, 1.0, car);
    car.nitro = 0.2;
    expect(driftBoostTier(car.driftCharge)).toBe(1);
    let boostedForwardBefore = 0;
    let boostedForwardAfter = 0;
    let boostTier = 0;
    const input: DriveInput = { ...IDLE_INPUT, throttle: 1 };
    for (let i = 0; i < 60; i++) {
      const prevForward = forwardSpeedOf(car);
      const r = stepCar(car, input, spec, world, DT);
      if (r.driftBoost > 0) {
        boostTier = r.driftBoost;
        boostedForwardBefore = prevForward;
        boostedForwardAfter = forwardSpeedOf(car);
        break;
      }
    }
    expect(boostTier).toBe(1);
    expect(car.driftCharge).toBe(0);
    expect(boostedForwardAfter).toBeGreaterThan(boostedForwardBefore + 2);
    expect(boostedForwardAfter).toBeLessThanOrEqual(spec.maxSpeed * DRIFT_BOOST.tier1Cap + 1e-6);
    expect(car.nitro).toBeGreaterThanOrEqual(0.2 + DRIFT_BOOST.tier1Nitro - 1e-6);
  });

  it("grants a tier 2 mini-turbo and +0.20 nitro after 1.6s", () => {
    const car = buildDrift(1.9);
    car.nitro = 0.1;
    expect(driftBoostTier(car.driftCharge)).toBe(2);
    let boostTier = 0;
    let boostedForwardAfter = 0;
    const input: DriveInput = { ...IDLE_INPUT, throttle: 1 };
    for (let i = 0; i < 60; i++) {
      const r = stepCar(car, input, spec, world, DT);
      if (r.driftBoost > 0) {
        boostTier = r.driftBoost;
        boostedForwardAfter = forwardSpeedOf(car);
        break;
      }
    }
    expect(boostTier).toBe(2);
    expect(car.driftCharge).toBe(0);
    expect(boostedForwardAfter).toBeGreaterThan(spec.maxSpeed);
    expect(boostedForwardAfter).toBeLessThanOrEqual(spec.maxSpeed * DRIFT_BOOST.tier2Cap + 1e-6);
    expect(car.nitro).toBeGreaterThanOrEqual(0.1 + DRIFT_BOOST.tier2Nitro - 1e-6);
  });

  it("caps nitro at 1 and never slows a car already faster than the tier cap", () => {
    const car = createCarState([0, 0]);
    car.drifting = false;
    car.driftCharge = DRIFT_BOOST.tier1Seconds;
    car.vx = spec.maxSpeed * 1.22;
    car.nitro = 0.98;
    const r = stepCar(car, { ...IDLE_INPUT, throttle: 1 }, spec, world, DT);
    expect(r.driftBoost).toBe(1);
    expect(forwardSpeedOf(car)).toBeGreaterThan(spec.maxSpeed * DRIFT_BOOST.tier1Cap);
    expect(car.nitro).toBe(1);
  });

  it("cancels drift charge on wall collision", () => {
    const walled = emptyCity({
      buildings: [
        {
          height: 20,
          base: 0,
          footprint: [
            [38, -100],
            [58, -100],
            [58, 100],
            [38, 100],
          ],
        },
      ],
    });
    const car = createCarState([0, 0]);
    drive(walled, { throttle: 1 }, 2.0, car);
    const { results } = drive(walled, { throttle: 1, steer: 0.4, handbrake: true }, 1.0, car);
    expect(results.some((r) => r.hitWall)).toBe(true);
    expect(results.every((r) => r.driftBoost === 0)).toBe(true);
    expect(car.driftCharge).toBe(0);
  });

  it("cancels drift charge when spinning out, braking, or holding handbrake", () => {
    const spinCar = buildDrift(1.2);
    const spinStep = stepCar(
      spinCar,
      { ...IDLE_INPUT, throttle: 1, spinning: true },
      spec,
      world,
      DT,
    );
    expect(spinStep.driftBoost).toBe(0);
    expect(spinCar.driftCharge).toBe(0);

    const brakeCar = buildDrift(1.2);
    const brakeResults = releaseDrift(brakeCar, { throttle: -1 });
    expect(brakeResults.every((r) => r.driftBoost === 0)).toBe(true);
    expect(brakeCar.driftCharge).toBe(0);

    const heldCar = buildDrift(1.2);
    const heldResults = drive(world, { throttle: 0, handbrake: true }, 3, heldCar).results;
    expect(heldResults.every((r) => r.driftBoost === 0)).toBe(true);
    expect(heldCar.driftCharge).toBe(0);
  });
});

describe("NFS drift mode", () => {
  const world = emptyCity();

  function kickDrift(dir: -1 | 1 = 1): CarState {
    const car = createCarState([0, 0]);
    drive(world, { throttle: 1 }, 2.5, car);
    drive(world, { throttle: 1, steer: dir, handbrake: true }, 0.1, car);
    return car;
  }

  it("enters drift mode on a quick handbrake tap and keeps drifting on gas", () => {
    const car = kickDrift(1);
    expect(car.driftDir).toBe(1);
    expect(car.drifting).toBe(true);

    // Release handbrake and hold gentle steering — drift continues without spinning out.
    drive(world, { throttle: 1, steer: 0.4, handbrake: false }, 1.2, car);
    expect(car.driftDir).toBe(1);
    expect(car.drifting).toBe(true);
    expect(car.driftCharge).toBeGreaterThan(DRIFT_BOOST.tier1Seconds);
  });

  it("lets counter-steering widen the arc while brief taps stay in drift", () => {
    const inward = kickDrift(1);
    drive(world, { throttle: 1, steer: 1, handbrake: false }, 0.6, inward);

    const counter = kickDrift(1);
    drive(world, { throttle: 1, steer: -0.6, handbrake: false }, 0.2, counter);
    expect(counter.driftDir).toBe(1);
    expect(counter.drifting).toBe(true);
    drive(world, { throttle: 1, steer: 0.3, handbrake: false }, 0.4, counter);
    expect(counter.driftDir).toBe(1);
    expect(counter.heading).toBeLessThan(inward.heading);
  });

  it("exits cleanly on sustained counter-steer and fires drift mini-turbo", () => {
    const car = kickDrift(1);
    drive(world, { throttle: 1, steer: 0.8, handbrake: false }, 1.0, car);
    expect(car.driftCharge).toBeGreaterThanOrEqual(DRIFT_BOOST.tier1Seconds);

    const results = drive(world, { throttle: 1, steer: -1, handbrake: false }, 0.6, car).results;
    expect(car.driftDir).toBe(0);
    expect(results.some((r) => r.driftBoost >= 1)).toBe(true);
  });

  it("exits cleanly on sustained neutral steer and fires drift mini-turbo", () => {
    const car = kickDrift(1);
    drive(world, { throttle: 1, steer: 0.8, handbrake: false }, 1.0, car);

    const results = drive(world, { throttle: 1, steer: 0, handbrake: false }, 0.9, car).results;
    expect(car.driftDir).toBe(0);
    expect(results.some((r) => r.driftBoost >= 1)).toBe(true);
  });

  it("snaps out on fresh nitro ignition mid-drift and triggers mini-turbo", () => {
    const car = kickDrift(1);
    drive(world, { throttle: 1, steer: 0.8, handbrake: false }, 1.0, car);
    car.nitro = 0.6;

    const r = stepCar(
      car,
      { ...IDLE_INPUT, throttle: 1, steer: 0.5, nitro: true },
      spec,
      world,
      DT,
    );
    expect(car.driftDir).toBe(0);
    expect(car.drifting).toBe(false);
    expect(car.boosting).toBe(true);
    expect(r.driftBoost).toBeGreaterThanOrEqual(1);
  });

  it("charges drift mini-turbo slower when counter-steering than when carving into the turn", () => {
    const carving = kickDrift(1);
    drive(world, { throttle: 1, steer: 0.8, handbrake: false }, 0.25, carving);

    const widening = kickDrift(1);
    drive(world, { throttle: 1, steer: -0.6, handbrake: false }, 0.25, widening);

    expect(widening.driftCharge).toBeLessThan(carving.driftCharge);
  });

  it("transitions smoothly to the opposite drift direction with handbrake + opposite steer", () => {
    const car = kickDrift(1);
    expect(car.driftDir).toBe(1);

    drive(world, { throttle: 1, steer: -1, handbrake: true }, 0.1, car);
    expect(car.driftDir).toBe(-1);
    expect(car.drifting).toBe(true);
  });

  it("does not enter NFS drift mode inside a stop zone", () => {
    const car = createCarState([0, 0]);
    drive(world, { throttle: 1 }, 2.5, car);
    stepCar(
      car,
      { ...IDLE_INPUT, throttle: 1, steer: 1, handbrake: true, inStopZone: true },
      spec,
      world,
      DT,
    );
    expect(car.driftDir).toBe(0);
  });
});

describe("wave 1 superpowers", () => {
  it("applyVaultImpulse launches airborne with capped forward boost", () => {
    const car = createCarState([0, 0]);
    car.vx = spec.maxSpeed;
    applyVaultImpulse(car, spec);
    expect(car.airborne).toBe(true);
    expect(car.vz).toBeGreaterThanOrEqual(ITEMS.vault.vz);
    expect(forwardSpeedOf(car)).toBeGreaterThan(spec.maxSpeed);
    expect(forwardSpeedOf(car)).toBeLessThanOrEqual(
      spec.maxSpeed * ITEMS.vault.maxLaunchSpeedFactor + 1e-6,
    );
  });

  it("gives bigger air under lowGrav and boosts nitro regen under hyper", () => {
    const flat = emptyCity();
    const normal = createCarState([0, 0]);
    normal.z = 12;
    normal.vz = 6;
    normal.airborne = true;
    const lowGrav = createCarState([0, 0]);
    lowGrav.z = 12;
    lowGrav.vz = 6;
    lowGrav.airborne = true;
    for (let i = 0; i < 15; i++) {
      stepCar(normal, { ...IDLE_INPUT }, spec, flat, DT);
      stepCar(lowGrav, { ...IDLE_INPUT, gravityFactor: 0.42 }, spec, flat, DT);
    }
    expect(lowGrav.z).toBeGreaterThan(normal.z);
    expect(lowGrav.vz).toBeGreaterThan(normal.vz);

    const baseRegen = createCarState([0, 0]);
    baseRegen.nitro = 0.2;
    const hyperRegen = createCarState([0, 0]);
    hyperRegen.nitro = 0.2;
    stepCar(baseRegen, { ...IDLE_INPUT, throttle: 1 }, spec, flat, DT);
    stepCar(hyperRegen, { ...IDLE_INPUT, throttle: 1, nitroRegenFactor: 3 }, spec, flat, DT);
    expect(hyperRegen.nitro).toBeGreaterThan(baseRegen.nitro);
  });

  it("bounces off walls with minBounceSpeed, heading alignment, and nitro refill under pinball", () => {
    const walled = emptyCity({
      buildings: [
        {
          height: 20,
          base: 0,
          footprint: [
            [12, -20],
            [32, -20],
            [32, 20],
            [12, 20],
          ],
        },
      ],
    });
    const car = createCarState([8, 0]);
    car.vx = 10;
    car.nitro = 0.2;
    let bounced = false;
    for (let i = 0; i < 30; i++) {
      const r = stepCar(car, { ...IDLE_INPUT, throttle: 1, pinball: true }, spec, walled, DT);
      if (r.hitWall) {
        bounced = true;
        break;
      }
    }
    expect(bounced).toBe(true);
    expect(car.vx).toBeLessThan(0);
    expect(speedOf(car)).toBeGreaterThanOrEqual(PINBALL_EFFECT.minBounceSpeed - 1e-6);
    expect(speedOf(car)).toBeLessThanOrEqual(
      spec.maxSpeed * PINBALL_EFFECT.maxBounceSpeedFactor + 1e-6,
    );
    expect(car.heading).toBeCloseTo(Math.atan2(car.vy, car.vx), 6);
    expect(car.nitro).toBeGreaterThan(0.2);
  });
});

describe("cantilevered bridges and deck-mounted ramps", () => {
  const bank: HeightAt = (x) => (x < 0 ? 10 : 0);
  const halfBridge: Road = {
    kind: "pedestrian",
    width: 5,
    bridge: true,
    parapets: false,
    cantilever: "end",
    points: [
      [0, 0],
      [60, 0],
    ],
  };

  it("anchors only the non-cantilever bank and rises cleanly above water", () => {
    const [span] = bridgeSpans([halfBridge], bank);
    expect(span).toBeDefined();
    expect(span!.cantilever).toBe(1);
    expect(span!.abutments).toHaveLength(1);
    expect(span!.stations[0]!.height).toBeCloseTo(10, 5);
    expect(span!.stations.at(-1)!.height).toBeGreaterThan(10);
  });

  it("places a deck-mounted ramp on top of deckHeight without submerging and launches off the lip", () => {
    const landingBank: HeightAt = (x) => (x < 0 || x >= 95 ? 10 : 0);
    const lake: Vec2[] = [
      [0, -200],
      [95, -200],
      [95, 200],
      [0, 200],
    ];
    const world = emptyCity({
      terrain: terrainOf(landingBank, 10),
      areas: [{ kind: "water", polygon: lake }],
      roads: [halfBridge],
      props: [
        {
          kind: "ramp",
          style: "plaza",
          position: [54, 0],
          heading: 0,
          length: 10,
          width: 6.8,
          height: 5,
        },
      ],
    });

    const deckZ = world.deckHeight(54, 0);
    const ground = world.groundAt(54, 0);
    expect(deckZ).toBeGreaterThan(10);
    expect(ground.onDeck).toBe(true);
    expect(ground.height).toBeCloseTo(deckZ + 2.5, 4);
    expect(world.isSubmerged(54, 0, ground.height)).toBe(false);

    const car = createCarState([-10, 0], 0, world);
    car.vx = 40;
    let launched = false;
    let splashed = false;
    for (let i = 0; i < 150; i++) {
      const res = stepCar(car, { ...IDLE_INPUT, throttle: 1 }, spec, world, DT);
      if (res.launched) launched = true;
      if (res.splashed) splashed = true;
    }
    expect(launched).toBe(true);
    expect(splashed).toBe(false);
    expect(car.x).toBeGreaterThan(95);
  });

  it("lets two opposing cantilevered half-bridges with matching cantileverHeight be jumped both ways at 108 mph", () => {
    const banks: HeightAt = (x) => (Math.abs(x) >= 130 ? 22 : 16.7);
    const river: Vec2[] = [
      [-130, -150],
      [130, -150],
      [130, 150],
      [-130, 150],
    ];
    const world = emptyCity({
      terrain: terrainOf(banks, 10),
      areas: [{ kind: "water", polygon: river }],
      roads: [
        {
          kind: "pedestrian",
          width: 5,
          bridge: true,
          parapets: false,
          cantilever: "end",
          cantileverHeight: 24,
          points: [
            [-135, 0],
            [-20, 0],
          ],
        },
        {
          kind: "pedestrian",
          width: 5,
          bridge: true,
          parapets: false,
          cantilever: "end",
          cantileverHeight: 24,
          points: [
            [135, 0],
            [20, 0],
          ],
        },
      ],
      props: [
        {
          kind: "ramp",
          style: "plaza",
          position: [-25.5, 0],
          heading: 0,
          length: 10,
          width: 6.8,
          height: 5,
        },
        {
          kind: "ramp",
          style: "plaza",
          position: [25.5, 0],
          heading: Math.PI,
          length: 10,
          width: 6.8,
          height: 5,
        },
      ],
    });

    const mphToMps = 1 / 2.236936;
    const runCrossing = (dir: 1 | -1, mph: number) => {
      const car = createCarState([-125 * dir, 0], dir === 1 ? 0 : Math.PI, world);
      const vCap = mph * mphToMps;
      car.vx = dir * vCap;
      const capped = { ...CARS.roadster, maxSpeed: vCap };
      let splashed = false;
      let hitWall = false;
      for (let i = 0; i < 300; i++) {
        const res = stepCar(car, { ...IDLE_INPUT, throttle: 1 }, capped, world, DT);
        if (res.hitWall) hitWall = true;
        if (res.splashed) {
          splashed = true;
          break;
        }
        if (dir * car.x > 125) break;
      }
      return { splashed, hitWall, endX: car.x };
    };

    const east108 = runCrossing(1, 108);
    expect(east108.splashed).toBe(false);
    expect(east108.hitWall).toBe(false);
    expect(east108.endX).toBeGreaterThan(125);

    const west108 = runCrossing(-1, 108);
    expect(west108.splashed).toBe(false);
    expect(west108.hitWall).toBe(false);
    expect(west108.endX).toBeLessThan(-125);

    expect(runCrossing(1, 72).splashed).toBe(true);
    expect(runCrossing(-1, 72).splashed).toBe(true);
  });

  it("caps cantilevered pedestrian abutments at 5 m, removes flare, and stops clear of crossing streets", () => {
    const bridge: Road = {
      kind: "pedestrian",
      width: 5,
      bridge: true,
      parapets: false,
      cantilever: "end",
      points: [
        [0, 0],
        [40, 0],
      ],
    };
    const crossStreet: Road = {
      kind: "major",
      width: 10,
      bridge: false,
      points: [
        [-11, -40],
        [-11, 40],
      ],
    };
    const spans = bridgeSpans([bridge], () => 10, [crossStreet]);
    expect(spans).toHaveLength(1);
    const [bank, tip] = spans[0]!.abutments[0]!;
    const bankX = (bank.left[0] + bank.right[0]) / 2;
    const tipX = (tip.left[0] + tip.right[0]) / 2;
    expect(bankX - tipX).toBeLessThanOrEqual(5.01);
    const bankWidth = Math.hypot(bank.right[0] - bank.left[0], bank.right[1] - bank.left[1]);
    const tipWidth = Math.hypot(tip.right[0] - tip.left[0], tip.right[1] - tip.left[1]);
    expect(tipWidth).toBeCloseTo(bankWidth, 5);

    const tightStreet: Road = {
      kind: "major",
      width: 10,
      bridge: false,
      points: [
        [-8, -40],
        [-8, 40],
      ],
    };
    const tightSpans = bridgeSpans([bridge], () => 10, [tightStreet]);
    const tightTipX =
      (tightSpans[0]!.abutments[0]![1].left[0] + tightSpans[0]!.abutments[0]![1].right[0]) / 2;
    expect(tightTipX).toBeGreaterThan(-3);
  });
});

describe("mid-air stunts", () => {
  const world = emptyCity();
  const airborneCar = (overrides: Partial<CarState> = {}): CarState => ({
    ...createCarState([0, 0]),
    vx: 24,
    z: 6,
    vz: 6,
    airborne: true,
    airTime: DT,
    nitro: 0.4,
    ...overrides,
  });
  const step = (car: CarState, input: Partial<DriveInput>, w = world) =>
    stepCar(car, { ...IDLE_INPUT, ...input }, spec, w, DT);

  it.each([
    { label: "left steer -> rollLeft", input: { steer: 1 }, expected: "rollLeft" },
    { label: "right steer -> rollRight", input: { steer: -1 }, expected: "rollRight" },
    { label: "brake -> backflip", input: { throttle: -1 }, expected: "backflip" },
    { label: "neutral -> spin360", input: { throttle: 1 }, expected: "spin360" },
  ] as const)("selects trick on fresh airborne handbrake tap ($label)", ({ input, expected }) => {
    const car = airborneCar();
    const res = step(car, { ...input, handbrake: true });
    expect(res.stuntStarted).toBe(expected);
    expect(car.stunt).toBe(expected);
    if (expected === "rollLeft") expect(lateralSpeedOf(car)).toBeGreaterThan(2);
    if (expected === "rollRight") expect(lateralSpeedOf(car)).toBeLessThan(-2);
    if (expected === "spin360" || expected === "backflip") {
      expect(forwardSpeedOf(car)).toBeGreaterThan(24 + AIR_STUNT.forwardImpulse * 0.8);
    }
    expect(car.vz).toBeGreaterThan(6);
  });

  it("ignores held handbrake from ground launch and low-clearance curb hops", () => {
    const held = airborneCar({ prevHandbrake: true });
    expect(step(held, { handbrake: true }).stuntStarted).toBeNull();
    expect(held.stunt).toBeUndefined();

    const curbHop = airborneCar({ z: 0.2, vz: 0.5 });
    expect(step(curbHop, { handbrake: true }).stuntStarted).toBeNull();
  });

  it("awards a Wave-Dash landing boost and nitro refill after a clean flip", () => {
    const car = airborneCar({ z: 8, vz: 4, nitro: 0.3 });
    const start = step(car, { handbrake: true, steer: 1 });
    expect(start.stuntStarted).toBe("rollLeft");
    let landedResult = start;
    for (let tick = 0; tick < 120 && !landedResult.landed; tick++) {
      landedResult = step(car, { throttle: 1 });
    }
    expect(landedResult.landed).toBe(true);
    expect(landedResult.stuntLanding).toBe(1);
    expect(landedResult.stuntsLanded).toBe(1);
    expect(landedResult.stuntSloppy).toBe(false);
    expect(forwardSpeedOf(car)).toBeGreaterThan(24 + AIR_STUNT.landingSpeedTier1 * 0.8);
    expect(car.nitro).toBeGreaterThanOrEqual(0.3 + AIR_STUNT.landingNitroTier1 - 1e-4);
  });

  it("chains double stunts without infinite vertical pop and awards tier-2 Wave-Dash", () => {
    const car = airborneCar({ z: 22, vz: 10, nitro: 0.2 });
    step(car, { handbrake: true, throttle: 1 });
    for (let tick = 0; tick < 20 && car.stunt; tick++) step(car, { throttle: 1 });
    expect(car.stuntCount).toBe(1);
    const vzBeforeSecond = car.vz;
    const second = step(car, { handbrake: true, steer: -1 });
    expect(second.stuntStarted).toBe("rollRight");
    expect(car.vz).toBeLessThan(vzBeforeSecond);
    let landedResult = second;
    for (let tick = 0; tick < 200 && !landedResult.landed; tick++) {
      landedResult = step(car, { throttle: 1 });
    }
    expect(landedResult.landed).toBe(true);
    expect(landedResult.stuntLanding).toBe(2);
    expect(landedResult.stuntsLanded).toBe(2);
    expect(car.nitro).toBeGreaterThanOrEqual(0.2 + AIR_STUNT.landingNitroTier2 - 1e-4);
  });

  it("scrubs speed without crashing on a greedy sloppy touchdown", () => {
    const car = airborneCar({ z: 0.7, vz: -12, vx: 30, nitro: 0.3 });
    const start = step(car, { handbrake: true });
    let result = start;
    for (let tick = 0; tick < 10 && !result.landed; tick++) {
      result = step(car, { throttle: 1 });
    }
    expect(result.landed).toBe(true);
    expect(result.stuntSloppy).toBe(true);
    expect(result.stuntLanding).toBe(0);
    expect(result.stuntsLanded).toBe(0);
    expect(speedOf(car)).toBeLessThan(30);
    expect(car.stunt).toBeUndefined();
  });

  it("produces zero angles at stunt boundaries and full rotation mid-flip", () => {
    for (const kind of AIR_STUNT_KINDS) {
      expect(stuntRotation(kind, 0)).toEqual({ roll: 0, pitch: 0, yaw: 0 });
      expect(stuntRotation(kind, 1)).toEqual({ roll: 0, pitch: 0, yaw: 0 });
      const mid = stuntRotation(kind, 0.5);
      expect(Math.abs(mid.roll) + Math.abs(mid.pitch) + Math.abs(mid.yaw)).toBeCloseTo(Math.PI, 4);
    }
  });
});
