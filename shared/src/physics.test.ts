import { describe, expect, it } from "vitest";
import { AD_FRAMES } from "./ads.ts";
import type { CityData, Prop, Terrain } from "./city.ts";
import {
  CollisionWorld,
  IDLE_INPUT,
  NITRO,
  createCarState,
  resolveCarPair,
  speedOf,
  stepCar,
  type DriveInput,
} from "./physics.ts";
import { CARS } from "./roster.ts";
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

  it("hops and lands back on the ground", () => {
    const { car, results } = drive(emptyCity(), { hop: true }, DT);
    expect(car.z).toBeGreaterThan(0);
    const after = drive(emptyCity(), {}, 1.5, car);
    expect(car.z).toBe(0);
    expect(after.results.some((r) => r.landed)).toBe(true);
    expect(results[0]?.landed).toBe(false);
  });

  it("ignores hops during the hop cooldown", () => {
    const { car } = drive(emptyCity(), { hop: true }, 0.8);
    expect(car.z).toBe(0);
    drive(emptyCity(), { hop: true }, 0.15, car);
    expect(car.z).toBe(0);
    drive(emptyCity(), { hop: true }, 0.1, car);
    expect(car.z).toBeGreaterThan(0);
  });

  it("applies dash once per cooldown", () => {
    const world = emptyCity();
    const car = createCarState([0, 0]);
    stepCar(car, { ...IDLE_INPUT, dash: true }, spec, world, DT);
    const afterFirst = speedOf(car);
    stepCar(car, { ...IDLE_INPUT, dash: true }, spec, world, DT);
    expect(afterFirst).toBeGreaterThan(spec.dashImpulse * 0.9);
    expect(speedOf(car)).toBeLessThanOrEqual(afterFirst);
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
    const world = emptyCity({
      adSlots: [{ id: 1, kind: "billboard", position: [30, 0], heading: 0 }],
    });

    it("blocks at each leg", () => {
      expect(world.isBlocked(29.6, 4.5, 0.5)).toBe(true);
      expect(world.isBlocked(29.6, -4.5, 0.5)).toBe(true);
    });

    it("blocks within the leg's thickness", () => {
      expect(world.isBlocked(29.6 + 0.6, 4.5, 0.5)).toBe(true);
    });

    it("leaves the face centre open", () => {
      expect(world.isBlocked(30, 0, 0.5)).toBe(false);
    });

    it("stops a car driven into the left leg", () => {
      const start = createCarState([0, 4.5]);
      const { car, results } = drive(world, { throttle: 1 }, 4, start);
      expect(car.x).toBeCloseTo(29.6 - AD_FRAMES.billboard.legRadius - spec.radius, 1);
      expect(results.some((r) => r.hitWall)).toBe(true);
    });
  });

  describe("with a post ad slot", () => {
    const world = emptyCity({
      adSlots: [{ id: 2, kind: "post", position: [30, 0], heading: 0 }],
    });

    it("blocks at the post", () => {
      expect(world.isBlocked(30, 0, 0.5)).toBe(true);
    });
  });

  describe("with a wall ad slot alone", () => {
    const world = emptyCity({
      adSlots: [{ id: 3, kind: "wall", position: [30, 0], heading: 0 }],
    });

    it("does not block at its position", () => {
      expect(world.isBlocked(30, 0, 0.5)).toBe(false);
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

describe("nitro", () => {
  const stepDash = (car: ReturnType<typeof createCarState>, world: CollisionWorld) =>
    stepCar(car, { ...IDLE_INPUT, dash: true }, spec, world, DT);

  it("starts a new car with full nitro", () => {
    expect(createCarState([0, 0]).nitro).toBe(1);
  });

  it("pays for three dashes and refuses a fourth", () => {
    const world = emptyCity();
    const car = createCarState([0, 0]);
    for (let dash = 0; dash < 3; dash++) {
      const before = speedOf(car);
      stepDash(car, world);
      expect(speedOf(car)).toBeGreaterThan(before);
      drive(world, {}, 0.6, car);
    }
    expect(car.nitro).toBeLessThan(NITRO.dashCost);

    const before = speedOf(car);
    stepDash(car, world);
    expect(speedOf(car)).toBeLessThan(before);
    expect(car.nitro).toBeLessThan(NITRO.dashCost);
  });

  it("regenerates while driving and caps at full", () => {
    const world = emptyCity();
    const car = createCarState([0, 0]);
    car.nitro = 0;
    drive(world, {}, 10, car);
    expect(car.nitro).toBeCloseTo(0.5, 2);

    car.nitro = 0.99;
    drive(world, {}, 5, car);
    expect(car.nitro).toBe(1);
  });

  it("does not dash or spend nitro below the dash cost", () => {
    const world = emptyCity();
    const car = createCarState([0, 0]);
    car.nitro = 0.2;
    drive(world, { throttle: 1 }, 1, car);
    const nitroBefore = car.nitro;
    const speedBefore = speedOf(car);
    stepDash(car, world);
    expect(speedOf(car)).toBeLessThan(speedBefore);
    expect(car.nitro).toBeCloseTo(nitroBefore + NITRO.regenPerSecond * DT, 6);
  });
});

describe("resolveCarPair", () => {
  it("separates overlapping cars", () => {
    const a = createCarState([0, 0]);
    const b = createCarState([1, 0]);
    expect(resolveCarPair(a, spec, b, spec)).toBe(true);
    expect(b.x - a.x).toBeCloseTo(spec.radius * 2);
  });

  it("ignores a car hopping over another", () => {
    const a = createCarState([0, 0]);
    const b = { ...createCarState([1, 0]), z: 3 };
    expect(resolveCarPair(a, spec, b, spec)).toBe(false);
  });

  it("bounces a moving car off a stopped one", () => {
    const a = { ...createCarState([0, 0]), vx: 20 };
    const b = createCarState([3, 0]);
    resolveCarPair(a, spec, b, spec);
    expect(b.vx).toBeGreaterThan(0);
    expect(a.vx).toBeLessThan(20);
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
  });

  it("does not report a hop as a launch", () => {
    const { results } = drive(flat, { hop: true }, 0.5);
    expect(results[0]?.launched).toBe(false);
    expect(results.some((r) => r.launched)).toBe(false);
  });

  describe("with a bridge over a river", () => {
    const bank = (x: number) => (x < 10 || x > 60 ? 10 : 0);
    const world = emptyCity({
      terrain: terrainOf(bank),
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
            [40, 0],
          ],
        },
        {
          kind: "major",
          width: 10,
          bridge: true,
          points: [
            [80, 0],
            [40, 0],
          ],
        },
      ],
    });

    it("keeps the deck level and dry", () => {
      const car = createCarState([0, 0], 0, world);
      for (let t = 0; t < 6 && car.x < 80; t += DT) {
        const result = stepCar(car, { ...IDLE_INPUT, throttle: 1 }, spec, world, DT);
        expect(result.splashed).toBe(false);
        expect(car.z).toBeCloseTo(10, 1);
      }
      expect(car.x).toBeGreaterThan(70);
    });

    it("splashes beside the bridge", () => {
      const start = createCarState([0, 40], 0, world);
      const { results } = drive(world, { throttle: 1 }, 3, start);
      expect(results.some((r) => r.splashed)).toBe(true);
    });

    describe("when the deck ends at the waterline", () => {
      const short = emptyCity({
        terrain: terrainOf(bank),
        roads: [
          {
            kind: "major",
            width: 10,
            bridge: true,
            points: [
              [10, 0],
              [60, 0],
            ],
          },
        ],
      });

      it("carries the deck to bank height", () => {
        const car = createCarState([-20, 0], 0, short);
        for (let t = 0; t < 6 && car.x < 90; t += DT) {
          stepCar(car, { ...IDLE_INPUT, throttle: 1 }, spec, short, DT);
          expect(car.z).toBeGreaterThan(9.9);
        }
        expect(car.x).toBeGreaterThan(80);
      });
    });

    it("keeps the river level under the deck", () => {
      expect(world.groundHeight(35, 0, 0)).toBeCloseTo(0);
      expect(world.groundHeight(35, 0)).toBeCloseTo(10);
      expect(world.isSubmerged(35, 0, 0)).toBe(true);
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
});
