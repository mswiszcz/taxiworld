import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  CAR_WIDTH_SHARE,
  CARS,
  CollisionWorld,
  carContact,
  createCarState,
  stepCar,
  resolveCarPair,
  speedOf,
  TRAFFIC_CONTACT_BODY,
  RoadNetwork,
  SHUT_MAX_LENGTH,
  TRAFFIC_BODY,
  TRAFFIC_MAX_CARS,
  TRAFFIC_METRES_PER_CAR,
  TRAFFIC_SPACING,
  Traffic,
  carsOn,
  insideStretch,
  isBlockade,
  isShutEvent,
  polylineLength,
  trafficBodies,
  trafficCount,
  trafficCuts,
  type Building,
  type CityData,
  type CarState,
  type Kinematic,
  type Road,
  type TrafficCar,
  type Vec2,
} from "@taxiworld/shared";
import { CarPredictor } from "../../../client/src/net/prediction.ts";
import { stretchEvent } from "../test/fixtures.ts";

const SIDE = 250;
const RATIO_SEEDS = [1, 2, 3, 4];
const RATIO_BAND = [2.5, 3.5] as const;
const DT = 1 / 30;

type HeightAt = (x: number, y: number) => number;

function road(points: Vec2[], oneway = false): Road {
  return { kind: "major", width: 8, bridge: false, points, ...(oneway ? { oneway: true } : {}) };
}

function loop(oneway: boolean, side = SIDE): Road[] {
  const corners: Vec2[] = [
    [0, 0],
    [side, 0],
    [side, side],
    [0, side],
  ];
  return corners.map((corner, i) => road([corner, corners[(i + 1) % 4]!], oneway));
}

function denseLoop(): Road[] {
  const bottom = Array.from({ length: SIDE + 1 }, (_, x): Vec2 => [x, 0]);
  return [road(bottom), ...loop(false).slice(1)];
}

function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
    return state / 2_147_483_648;
  };
}

function ground(heightAt: HeightAt) {
  return { groundHeight: heightAt, terrainHeight: heightAt, resolveWalls: () => false };
}

function traffic(roads: Road[], cars: number, heightAt: HeightAt = () => 0, seed = 3): Traffic {
  return new Traffic(new RoadNetwork(roads), cars, seeded(seed), ground(heightAt));
}

function park(car: TrafficCar, lane: number, along: number, cruise: number): void {
  const next = { lane: (lane + 1) % 4, forward: true };
  Object.assign(car, { lane, forward: true, along, cruise, speed: cruise, waited: 0, next });
}

function run(target: Traffic, seconds: number): void {
  for (let i = 0; i < seconds / DT; i++) target.step(DT);
}

describe("trafficCount", () => {
  it("rounds the target up to whole cars", () => {
    expect(trafficCount(10, 100)).toBe(10);
    expect(trafficCount(10.2, 100)).toBe(11);
  });

  it("caps at the maximum", () => {
    expect(trafficCount(500, 100)).toBe(100);
  });
});

describe("Traffic density", () => {
  it("doubles the cars when the lanes double", () => {
    const small = traffic(loop(true), 1000).cars.length;
    const large = traffic(loop(true, SIDE * 2), 1000).cars.length;
    expect(large).toBeGreaterThanOrEqual(small * 2 - 1);
    expect(large).toBeLessThanOrEqual(small * 2);
  });

  it("stops at the cap in a city with more lanes than it allows", () => {
    expect(traffic(loop(true, SIDE * 4), 10).cars).toHaveLength(10);
  });

  it("spawns in London what its lane length asks for", () => {
    const london = JSON.parse(
      readFileSync(new URL("../../../shared/data/london.json", import.meta.url), "utf8"),
    ) as CityData;
    const network = new RoadNetwork(london.roads, london.props.filter(isBlockade));
    const target = network.lanes
      .map((lane, index) => ({ lane, index }))
      .filter(
        ({ index }) =>
          network.exitsFrom(index, "end").length + network.exitsFrom(index, "start").length > 0,
      )
      .reduce((sum, { lane }) => sum + carsOn(polylineLength(lane.points), lane.kind), 0);
    const cars = new Traffic(
      network,
      TRAFFIC_MAX_CARS,
      seeded(3),
      ground(() => 0),
    ).cars.length;
    expect(cars).toBe(trafficCount(target, TRAFFIC_MAX_CARS));
    expect(cars).toBeLessThan(TRAFFIC_MAX_CARS);
  });
});

function minor(points: Vec2[]): Road {
  return { ...road(points), kind: "minor" };
}

function mainStreetWithSideStreets(): Road[] {
  const junctions = [300, 700, 1100, 1500, 1900, 2300];
  const main = road([[0, 0], ...junctions.map((x): Vec2 => [x, 0]), [2600, 0]]);
  const sides = junctions.flatMap((x) => [
    minor([
      [x, 0],
      [x, 500],
    ]),
    minor([
      [x, 0],
      [x, -500],
    ]),
  ]);
  return [main, ...sides];
}

describe("Traffic density by road class", () => {
  const roads = mainStreetWithSideStreets();
  const network = new RoadNetwork(roads);
  const lengthOf = (kind: string) =>
    network.lanes
      .filter((lane) => lane.kind === kind)
      .reduce((sum, lane) => sum + polylineLength(lane.points), 0);

  it("spawns the sum of each class's target", () => {
    const expected = Math.ceil(
      carsOn(lengthOf("major"), "major") + carsOn(lengthOf("minor"), "minor"),
    );
    expect(
      new Traffic(
        network,
        1000,
        seeded(5),
        ground(() => 0),
      ).cars,
    ).toHaveLength(expected);
  });

  it("keeps about three times the cars per metre on major roads after five minutes", () => {
    const seen = { major: 0, minor: 0 };
    for (const seed of RATIO_SEEDS) {
      const target = new Traffic(
        network,
        1000,
        seeded(seed),
        ground(() => 0),
      );
      for (let tick = 0; tick < 300 / DT; tick++) {
        target.step(DT);
        if (tick % 300 !== 0) continue;
        for (const car of target.cars) seen[network.lanes[car.lane]!.kind] += 1;
      }
    }
    const ratio = seen.major / lengthOf("major") / (seen.minor / lengthOf("minor"));
    expect(ratio).toBeGreaterThan(RATIO_BAND[0]);
    expect(ratio).toBeLessThan(RATIO_BAND[1]);
  });
});

describe("Traffic in the Driving School city", () => {
  it("has no cars", () => {
    const school = JSON.parse(
      readFileSync(new URL("../../../shared/data/school.json", import.meta.url), "utf8"),
    ) as CityData;
    expect(traffic(school.roads, TRAFFIC_MAX_CARS).cars).toEqual([]);
  });
});

describe("Traffic", () => {
  it("spawns one car per stretch of lane", () => {
    expect(traffic(loop(true), 100).cars).toHaveLength(
      Math.ceil((SIDE * 4) / TRAFFIC_METRES_PER_CAR.major),
    );
  });

  it("spawns cars apart from each other", () => {
    const { cars } = traffic(loop(false), 6);
    for (const a of cars) {
      for (const b of cars) {
        if (a === b) continue;
        const distance = Math.hypot(a.state.x - b.state.x, a.state.y - b.state.y);
        expect(distance).toBeGreaterThanOrEqual(TRAFFIC_SPACING.spawn);
      }
    }
  });

  describe("with one-way roads", () => {
    const roads = [
      ...loop(true),
      road(
        [
          [SIDE, SIDE],
          [SIDE + 200, SIDE],
        ],
        true,
      ),
    ];

    it("respawns out of sight of cabs", () => {
      const cab = { x: SIDE, y: SIDE, vx: 0, vy: 0 };
      const city = traffic(roads, 10, () => 0, 7);
      const landings: number[] = [];
      for (let i = 0; i < 3600; i++) {
        const before = city.cars.map((car) => ({ x: car.state.x, y: car.state.y }));
        city.step(DT, [cab]);
        city.cars.forEach((car, index) => {
          const jump = Math.hypot(car.state.x - before[index]!.x, car.state.y - before[index]!.y);
          if (jump > 20) landings.push(Math.hypot(car.state.x - cab.x, car.state.y - cab.y));
        });
      }
      expect(landings.length).toBeGreaterThan(0);
      for (const distance of landings) {
        expect(distance).toBeGreaterThanOrEqual(TRAFFIC_SPACING.outOfSight);
      }
    });

    it("never drives a one-way lane backwards", () => {
      for (const seed of [1, 2, 3, 4, 5]) {
        const city = traffic(roads, 10, () => 0, seed);
        for (let i = 0; i < 1800; i++) {
          city.step(DT);
          for (const car of city.cars) expect(car.forward).toBe(true);
        }
      }
    });

    it("moves along the point order", () => {
      const city = traffic(loop(true), 1);
      const car = city.cars[0]!;
      park(car, 0, 20, 10);
      run(city, 1);
      expect(car.state.x).toBeGreaterThan(20);
      expect(car.state.y).toBeCloseTo(2, 0);
    });
  });

  describe("when a slow car is ahead", () => {
    it("keeps a gap behind it", () => {
      const city = traffic(loop(true), 2);
      const [leader, follower] = city.cars as [TrafficCar, TrafficCar];
      park(leader, 0, 60, 3);
      park(follower, 0, 30, 14);
      for (let i = 0; i < 300; i++) {
        city.step(DT);
        expect(leader.along - follower.along).toBeGreaterThanOrEqual(TRAFFIC_SPACING.stop - 0.5);
      }
    });
  });

  describe("with a bus in a stopped queue", () => {
    const queues = [
      [4, 0, 1],
      [0, 4, 1],
      [0, 1, 4],
      [4, 13, 1],
    ];

    it.each(queues)("stops ids %i, %i, %i apart", (...ids) => {
      const city = traffic(loop(true), 3);
      const cars = city.cars as [TrafficCar, TrafficCar, TrafficCar];
      cars.forEach((car, i) => (car.id = ids[i]!));
      park(cars[0], 0, 120, 0);
      park(cars[1], 0, 80, 12);
      park(cars[2], 0, 40, 12);
      run(city, 10);
      for (const [leader, follower] of [cars.slice(0, 2), cars.slice(1)] as const) {
        const lead = trafficBodies(leader!.id).heavy;
        const follow = trafficBodies(follower!.id).heavy;
        expect(carContact(follower!.state, follow, leader!.state, lead)).toBeNull();
        const bumper = leader!.along - follower!.along - lead.radius - follow.radius;
        expect(bumper).toBeCloseTo(TRAFFIC_SPACING.stop - 2 * TRAFFIC_BODY.radius, 0);
      }
    });
  });

  describe("when climbing a hill", () => {
    function speedAfter(heightAt: HeightAt): number {
      const city = traffic(loop(true), 1, heightAt);
      const car = city.cars[0]!;
      park(car, 0, 10, 12);
      run(city, 3);
      return car.speed;
    }

    it("drives slower than on the flat", () => {
      const flat = speedAfter(() => 0);
      expect(speedAfter((x) => x * 0.15)).toBeLessThan(flat * 0.85);
    });

    it("keeps speed downhill", () => {
      expect(speedAfter((x) => -x * 0.15)).toBeCloseTo(
        speedAfter(() => 0),
        5,
      );
    });
  });

  describe("when a sharp turn is ahead", () => {
    it("slows before the corner", () => {
      const city = traffic(loop(true), 1);
      const car = city.cars[0]!;
      park(car, 0, SIDE - 40, 12);
      let slowest = car.speed;
      for (let i = 0; i < 90 && car.lane === 0; i++) {
        city.step(DT);
        slowest = Math.min(slowest, car.speed);
      }
      expect(slowest).toBeLessThan(12 * 0.75);
    });
  });

  describe("when a cab hits a car", () => {
    const CAB = { radius: 2.2, mass: 1.1 };
    const LANE_Y = 2;

    function struck(buildings: Building[] = []): {
      city: Traffic;
      car: TrafficCar;
      world: CollisionWorld;
    } {
      const world = new CollisionWorld({
        bounds: { minX: -50, minY: -50, maxX: SIDE + 50, maxY: SIDE + 50 },
        buildings,
        areas: [],
        roads: loop(true),
      });
      const city = new Traffic(new RoadNetwork(loop(true)), 1, seeded(3), world);
      const car = city.cars[0]!;
      park(car, 0, 100, 0);
      city.step(DT);
      return { city, car, world };
    }

    function cab(x: number, y: number, vx: number, vy: number): CarState {
      return { ...createCarState([x, y], vx || vy ? Math.atan2(vy, vx) : 0), vx, vy };
    }

    function hitAt(speed: number): { city: Traffic; car: TrafficCar } {
      const { city, car } = struck();
      city.hit(car, cab(96, LANE_Y, speed, 0), CAB);
      return { city, car };
    }

    function displacementAfterOneSecond(speed: number): number {
      const { city, car } = hitAt(speed);
      run(city, 1);
      return Math.hypot(car.state.x - 100, car.state.y - LANE_Y);
    }

    function peakLift(speed: number): number {
      const { city } = hitAt(speed);
      let peak = 0;
      for (let i = 0; i < 2 / DT; i++) {
        city.step(DT);
        peak = Math.max(peak, city.snapshot()[0]!.lift);
      }
      return peak;
    }

    function spinFrom(angle: number, reach: number): number {
      const { city, car } = struck();
      const from = cab(
        100 - Math.cos(angle) * reach,
        LANE_Y - Math.sin(angle) * reach,
        Math.cos(angle) * 15,
        Math.sin(angle) * 15,
      );
      expect(city.hit(car, from, CAB)).toBe(true);
      expect(car.knock).not.toBeNull();
      return car.knock!.spin;
    }

    it("knocks it away along the hit", () => {
      const { city, car } = struck();
      expect(city.hit(car, cab(96, LANE_Y, 15, 0), CAB)).toBe(true);
      run(city, 0.5);
      expect(car.state.x).toBeGreaterThan(104);
      expect(Math.abs(car.state.y - LANE_Y)).toBeLessThan(0.5);
    });

    it("hops off the ground", () => {
      const { city, car } = struck();
      city.hit(car, cab(96, LANE_Y, 15, 0), CAB);
      city.step(DT);
      expect(city.snapshot()[0]!.lift).toBeGreaterThan(0);
    });

    it("reports it knocked", () => {
      const { city, car } = struck();
      expect(city.snapshot()[0]!.knocked).toBe(false);
      city.hit(car, cab(96, LANE_Y, 15, 0), CAB);
      expect(city.snapshot()[0]!.knocked).toBe(true);
    });

    describe("when it flies overhead", () => {
      it("lets a cab drive under it", () => {
        const { city, car } = hitAt(20);
        for (let i = 0; i < 60 && car.knock!.lift <= TRAFFIC_CONTACT_BODY.airborne; i++) {
          city.step(DT);
        }
        const under = cab(car.state.x, car.state.y, 15, 0);
        expect(city.hit(car, under, CAB)).toBe(false);
      });
    });

    it("travels farther on a harder hit", () => {
      expect(displacementAfterOneSecond(20)).toBeGreaterThan(displacementAfterOneSecond(8));
    });

    it("flings harder hits disproportionately", () => {
      expect(displacementAfterOneSecond(20)).toBeGreaterThan(4.3 * displacementAfterOneSecond(8));
    });

    it("lifts higher on a harder hit", () => {
      expect(peakLift(20)).toBeGreaterThan(peakLift(8));
    });

    it("lifts a 20 m/s hit above 1.5 m", () => {
      expect(peakLift(20)).toBeGreaterThan(1.5);
    });

    it("does not spin on a centred hit", () => {
      expect(Math.abs(spinFrom(0, 4.2))).toBeLessThan(1e-9);
      expect(Math.abs(spinFrom(Math.PI / 2, 3))).toBeLessThan(1e-9);
    });

    it("spins more the more off-centre", () => {
      const slight = Math.abs(spinFrom(0.2, 4.2));
      const corner = Math.abs(spinFrom(Math.PI / 4, 3.6));
      expect(slight).toBeGreaterThan(0.1);
      expect(corner).toBeGreaterThan(slight);
    });

    it("recovers to its lane within 6 s", () => {
      const { city, car } = struck();
      city.hit(car, cab(97, LANE_Y - 2, 12, 10), CAB);
      expect(car.knock).not.toBeNull();
      run(city, 6);
      expect(car.knock).toBeNull();
      expect(car.state.y).toBeCloseTo(LANE_Y, 0);
      expect(Math.abs(car.state.heading)).toBeLessThan(0.3);
    });

    it("drives on after recovering", () => {
      const { city, car } = struck();
      car.cruise = 10;
      city.hit(car, cab(96, LANE_Y, 15, 0), CAB);
      run(city, 4);
      const along = car.along;
      run(city, 1);
      expect(car.along).toBeGreaterThan(along + 3);
    });

    it("is stopped by walls", () => {
      const wall: Building = {
        height: 10,
        base: 0,
        footprint: [
          [60, 6],
          [140, 6],
          [140, 30],
          [60, 30],
        ],
      };
      const { city, car } = struck([wall]);
      city.hit(car, cab(100, LANE_Y - 3, 0, 25), CAB);
      expect(car.knock).not.toBeNull();
      for (let i = 0; i < 30; i++) {
        city.step(DT);
        expect(car.state.y).toBeLessThanOrEqual(6 - TRAFFIC_BODY.radius + 0.05);
      }
    });

    it("is stopped by a thin wall at top speed", () => {
      const wall: Building = {
        height: 10,
        base: 0,
        footprint: [
          [60, 6],
          [140, 6],
          [140, 7],
          [60, 7],
        ],
      };
      const { city, car } = struck([wall]);
      city.hit(car, cab(100, LANE_Y - 3, 0, 60), CAB);
      expect(car.knock).not.toBeNull();
      for (let i = 0; i < 30; i++) {
        city.step(DT);
        expect(car.state.y).toBeLessThanOrEqual(6 - TRAFFIC_BODY.radius + 0.05);
      }
    });

    it("costs a glancing cab less speed", () => {
      const { city, car } = struck();
      const today = cab(96.3, LANE_Y - 1.7, 20, 6);
      const glancing = { ...today };
      resolveCarPair(today, CAB, { ...car.state }, TRAFFIC_BODY);
      city.hit(car, glancing, CAB);
      expect(car.knock).not.toBeNull();
      expect(speedOf(glancing)).toBeGreaterThan(speedOf(today) + 1);
    });

    it("still stops a head-on cab hard", () => {
      const { city, car } = struck();
      const headOn = cab(96, LANE_Y, 25, 0);
      city.hit(car, headOn, CAB);
      expect(speedOf(headOn)).toBeLessThan(12.5);
    });

    it("misses a pass 3 m to the side", () => {
      const { city, car } = struck();
      expect(city.hit(car, cab(100, LANE_Y - 3, 15, 0), CAB)).toBe(false);
      expect(car.knock).toBeNull();
    });

    it("hits a pass 1.5 m to the side", () => {
      const { city, car } = struck();
      expect(city.hit(car, cab(100, LANE_Y - 1.5, 15, 0), CAB)).toBe(true);
    });

    describe("when a fast head-on is off-centre", () => {
      const cases = [0, 0.5, 1, 1.5, 1.8].flatMap((offset) =>
        [20, 40, 62].flatMap((closing) => [0, 1, 2, 3].map((phase) => [offset, closing, phase])),
      );

      it.each(cases)("knocks it at %s m, %s m/s, phase %s", (offset, closing, phase) => {
        const { city, car } = struck();
        park(car, 0, 100, 12);
        city.step(DT);
        const travel = closing * DT;
        const start = car.state.x + 6 + travel * (1 + phase / 4);
        const from = { ...cab(start, LANE_Y + offset, 12 - closing, 0) };
        let hit = false;
        for (let i = 0; i < 10 && !hit; i++) {
          from.x += from.vx * DT;
          city.step(DT);
          hit = city.hit(car, from, CAB);
        }
        expect(car.knock).not.toBeNull();
        expect(from.x).toBeGreaterThan(car.state.x);
      });
    });

    it("moves the cab like the predictor", () => {
      const { city, car, world } = struck();
      park(car, 0, 60, 10);
      run(city, 2);
      const spec = CARS.cabbie;
      const start = { x: car.state.x + 4.15, y: LANE_Y + 2.6, heading: -2.4 };
      const speed = 16;
      const server = {
        ...createCarState([start.x, start.y], start.heading, world),
        vx: Math.cos(start.heading) * speed,
        vy: Math.sin(start.heading) * speed,
      };
      const predictor = new CarPredictor(spec, world, server);
      predictor.setTraffic([
        { ...car.state, id: car.id, turn: 0, slowing: 0, lift: 0, knocked: false },
      ]);
      const input = { throttle: 0, steer: 0, handbrake: false, nitro: false };
      predictor.applyInput(1, input);
      stepCar(server, input, spec, world, DT);
      city.step(DT);
      expect(city.hit(car, server, spec)).toBe(true);
      expect(predictor.contacts).toHaveLength(1);
      for (const key of ["x", "y", "vx", "vy"] as const) {
        expect(predictor.state[key]).toBeCloseTo(server[key], 2);
      }
    });

    describe("with a bus", () => {
      const BUS = 4;
      const sides = { rear: [-1, 0], front: [1, 0], side: [0, -1] } as const;
      const cases = (["rear", "front", "side"] as const).flatMap((side) =>
        [1, 20, 45, 90].map((speed) => [side, speed] as const),
      );

      function bus(): { city: Traffic; car: TrafficCar } {
        const { city, car } = struck();
        car.id = BUS;
        return { city, car };
      }

      it.each(cases)("stops a cab at its %s at %s m/s", (side, speed) => {
        const { city, car } = bus();
        const [dx, dy] = sides[side];
        const body = trafficBodies(BUS).heavy;
        const reach = (dx ? body.radius : body.halfWidth!) + CAB.radius;
        const start = reach + 0.05 + speed * DT * 0.6;
        const from = cab(
          car.state.x + dx * start,
          car.state.y + dy * start,
          -dx * speed,
          -dy * speed,
        );
        let hit = false;
        for (let i = 0; i < 10 && !hit; i++) {
          from.x += from.vx * DT;
          from.y += from.vy * DT;
          hit = city.hit(car, from, CAB);
        }
        expect(hit).toBe(true);
        expect((from.x - car.state.x) * dx + (from.y - car.state.y) * dy).toBeGreaterThan(0);
        const overlap = carContact(from, CAB, car.state, body)?.overlap ?? 0;
        expect(overlap).toBeLessThan(0.05);
      });

      it("misses a cab passing with air beside", () => {
        const { city, car } = bus();
        const lane =
          LANE_Y - trafficBodies(BUS).heavy.halfWidth! - CAB.radius * CAR_WIDTH_SHARE - 0.3;
        const from = cab(85, lane, 20, 0);
        for (let i = 0; i < 45; i++) {
          from.x += from.vx * DT;
          expect(city.hit(car, from, CAB)).toBe(false);
        }
      });

      it("is hit where a car is missed", () => {
        const at = () => cab(105.2, LANE_Y, -5, 0);
        const { city, car } = struck();
        expect(city.hit(car, at(), CAB)).toBe(false);
        car.id = BUS;
        expect(city.hit(car, at(), CAB)).toBe(true);
      });

      it("stops a knocked car at its rear", () => {
        const { city, car } = struck();
        const [other] = new Traffic(
          new RoadNetwork(loop(true)),
          1,
          seeded(3),
          ground(() => 0),
        ).cars as [TrafficCar];
        city.cars.push({ ...other, id: BUS, state: { ...other.state } });
        const bus = city.cars[1]!;
        park(bus, 0, 112, 0);
        city.step(DT);
        city.hit(car, cab(96, LANE_Y, 30, 0), CAB);
        const busBody = trafficBodies(BUS).knocked;
        const carBody = trafficBodies(car.id).knocked;
        for (let i = 0; i < 30; i++) {
          city.step(DT);
          const overlap = carContact(car.state, carBody, bus.state, busBody)?.overlap ?? 0;
          expect(overlap).toBeLessThan(0.5);
        }
      });

      it("moves the cab like the predictor", () => {
        const { city, car, world } = struck();
        car.id = BUS;
        park(car, 0, 60, 10);
        run(city, 2);
        const spec = CARS.cabbie;
        const start = { x: car.state.x + 6.1, y: LANE_Y + 0.8, heading: Math.PI };
        const speed = 16;
        const server = {
          ...createCarState([start.x, start.y], start.heading, world),
          vx: Math.cos(start.heading) * speed,
          vy: Math.sin(start.heading) * speed,
        };
        const predictor = new CarPredictor(spec, world, server);
        predictor.setTraffic([
          { ...car.state, id: car.id, turn: 0, slowing: 0, lift: 0, knocked: false },
        ]);
        const input = { throttle: 0, steer: 0, handbrake: false, nitro: false };
        predictor.applyInput(1, input);
        stepCar(server, input, spec, world, DT);
        city.step(DT);
        expect(city.hit(car, server, spec)).toBe(true);
        expect(predictor.contacts).toHaveLength(1);
        for (const key of ["x", "y", "vx", "vy"] as const) {
          expect(predictor.state[key]).toBeCloseTo(server[key], 2);
        }
      });
    });

    it("ignores a gentle touch", () => {
      const { city, car } = struck();
      city.hit(car, cab(96, LANE_Y, 0.5, 0), CAB);
      expect(car.knock).toBeNull();
    });

    it("lets a recovering car rejoin its lane under a gentle touch", () => {
      const { city, car } = struck();
      city.hit(car, cab(97, LANE_Y - 2, 12, 10), CAB);
      expect(car.knock).not.toBeNull();
      for (let i = 0; i < 6 / DT; i++) {
        city.hit(car, cab(car.state.x - 4.2, car.state.y, 0.5, 0), CAB);
        city.step(DT);
      }
      expect(car.knock).toBeNull();
    });

    it("knocks the car it slides into", () => {
      const { city, car } = struck();
      const [other] = new Traffic(
        new RoadNetwork(loop(true)),
        1,
        seeded(3),
        ground(() => 0),
      ).cars as [TrafficCar];
      expect(other).toBeDefined();
      city.cars.push({ ...other, id: 1 });
      const next = city.cars[1]!;
      park(next, 0, 108, 0);
      city.step(DT);
      city.hit(car, cab(96, LANE_Y, 20, 0), CAB);
      run(city, 0.5);
      expect(next.knock).not.toBeNull();
    });
  });

  describe("when a cab is behind or beside a lane end", () => {
    const straight = [
      road(
        [
          [0, 0],
          [200, 0],
        ],
        true,
      ),
      road(
        [
          [200, 0],
          [400, 0],
        ],
        true,
      ),
    ];

    function onFirstLane(city: Traffic): TrafficCar {
      const car = city.cars[0]!;
      Object.assign(car, {
        lane: 0,
        forward: true,
        along: 150,
        cruise: 12,
        speed: 12,
        waited: 0,
        next: { lane: 1, forward: true },
      });
      return car;
    }

    function slowestNearEnd(city: Traffic, car: TrafficCar, cab: (car: TrafficCar) => Kinematic) {
      let slowest = Infinity;
      for (let i = 0; i < 5 / DT; i++) {
        city.step(DT, [cab(car)]);
        if (car.along > 180) slowest = Math.min(slowest, car.speed);
      }
      return slowest;
    }

    it("ignores a cab following behind", () => {
      const city = traffic(straight, 1);
      const car = onFirstLane(city);
      const slowest = slowestNearEnd(city, car, (lead) => ({
        x: lead.state.x - 25,
        y: lead.state.y,
        vx: 12,
        vy: 0,
      }));
      expect(slowest).toBeCloseTo(12, 0);
    });

    it("ignores a cab beside the lane end", () => {
      const city = traffic(straight, 1);
      const car = onFirstLane(city);
      const slowest = slowestNearEnd(city, car, () => ({ x: 200, y: 1, vx: 0, vy: 0 }));
      expect(slowest).toBeCloseTo(12, 0);
    });
  });

  describe("when a cab is ahead in its lane", () => {
    const CAB_AT = (x: number, y: number) => ({ x, y, vx: 0, vy: 0 });

    function follower(
      parked: { x: number; y: number; vx: number; vy: number },
      id = 0,
    ): TrafficCar {
      const city = traffic(loop(true), 1);
      const car = city.cars[0]!;
      car.id = id;
      park(car, 0, 60, 12);
      for (let i = 0; i < 10 / DT; i++) city.step(DT, [parked]);
      return car;
    }

    it("stops behind a parked cab in its lane", () => {
      const car = follower(CAB_AT(100, 2));
      expect(car.state.x).toBeLessThan(100 - TRAFFIC_SPACING.stop + 0.5);
      expect(car.speed).toBeLessThan(0.1);
    });

    it("stops a bus as far behind as a car", () => {
      const car = follower(CAB_AT(100, 2));
      const bus = follower(CAB_AT(100, 2), 4);
      const busGap = 100 - bus.state.x - trafficBodies(bus.id).heavy.radius;
      expect(busGap).toBeCloseTo(100 - car.state.x - TRAFFIC_BODY.radius, 0);
    });

    it("does not brake for a cab in the next lane", () => {
      const car = follower(CAB_AT(100, 8));
      expect(car.speed).toBeCloseTo(12, 0);
    });

    it("closes to a slower cab at its speed", () => {
      const city = traffic(loop(true), 1);
      const car = city.cars[0]!;
      park(car, 0, 60, 12);
      let cabX = 100;
      for (let i = 0; i < 20 / DT; i++) {
        cabX += 5 * DT;
        city.step(DT, [{ x: cabX, y: 2, vx: 5, vy: 0 }]);
      }
      expect(car.speed).toBeCloseTo(5, 0);
      expect(cabX - car.state.x).toBeLessThan(TRAFFIC_SPACING.stop + 2);
    });
  });
});

describe("Traffic snapshot", () => {
  it("flags cars on a bridge lane", () => {
    const bridged = traffic(
      loop(true).map((lane) => ({ ...lane, bridge: true })),
      1,
    );
    expect(bridged.snapshot()[0]!.deck).toBe(true);
  });

  it("leaves street cars unflagged", () => {
    expect(traffic(loop(true), 1).snapshot()[0]!.deck).toBe(false);
  });
});

describe("Traffic at junctions", () => {
  function lanesTaken(roads: Road[], from: number, seconds: number, seed = 7): number[] {
    const city = traffic(roads, 200, () => 0, seed);
    const taken: number[] = [];
    for (let i = 0; i < seconds / DT; i++) {
      const before = city.cars.map((car) => [car.lane, car.forward] as const);
      city.step(DT);
      city.cars.forEach((car, index) => {
        const [lane, forward] = before[index]!;
        if (lane === from && forward && car.lane !== from) taken.push(car.lane);
      });
    }
    return taken;
  }

  describe("when turning a corner", () => {
    it("swings round instead of snapping", () => {
      const city = traffic(loop(true), 1);
      const car = city.cars[0]!;
      park(car, 0, SIDE - 40, 12);
      city.step(DT);
      let sharpest = 0;
      for (let i = 0; i < 300; i++) {
        const heading = car.state.heading;
        city.step(DT);
        const turn = Math.abs(
          Math.atan2(Math.sin(car.state.heading - heading), Math.cos(car.state.heading - heading)),
        );
        sharpest = Math.max(sharpest, turn);
      }
      expect(car.lane).toBe(1);
      expect(sharpest).toBeLessThan(0.15);
    });
  });

  describe("at a crossroads", () => {
    it("mostly goes straight on", () => {
      const arms: Vec2[] = [
        [-80, 0],
        [80, 0],
        [0, 80],
        [0, -80],
      ];
      const network = new RoadNetwork(
        arms.map((end, i) => road(i === 0 ? [end, [0, 0]] : [[0, 0], end])),
      );
      const taken = Array.from({ length: 200 }, (_, seed) =>
        new Traffic(
          network,
          20,
          seeded(seed + 1),
          ground(() => 0),
        ).cars
          .filter((car) => car.lane === 0 && car.forward)
          .map((car) => car.next!.lane),
      ).flat();
      const straight = taken.filter((lane) => lane === 1).length;
      expect(straight).toBeGreaterThan((taken.length - straight) * 1.2);
    });
  });

  describe("with a roundabout", () => {
    it("leaves instead of circling", () => {
      const roads = [
        road([
          [-300, 0],
          [0, 0],
        ]),
        road([
          [0, 0],
          [15, 15],
          [30, 0],
        ]),
        road([
          [30, 0],
          [15, -15],
          [0, 0],
        ]),
        road([
          [30, 0],
          [330, 0],
        ]),
      ];
      const city = traffic(roads, 200, () => 0, 11);
      const ring = city.cars.map(() => new Set<number>());
      let laps = 0;
      for (let i = 0; i < 120 / DT; i++) {
        const before = city.cars.map((car) => car.lane);
        city.step(DT);
        city.cars.forEach((car, index) => {
          if (car.lane === before[index]) return;
          const seen = ring[index]!;
          if (car.lane === 0 || car.lane === 3) seen.clear();
          else if (seen.has(car.lane)) laps++;
          else seen.add(car.lane);
        });
      }
      expect(laps).toBe(0);
    });
  });

  describe("with a dead-end stub", () => {
    it("drives past it", () => {
      const roads = [
        road([
          [-300, 0],
          [0, 0],
        ]),
        road([
          [0, 0],
          [300, 0],
        ]),
        road([
          [0, 0],
          [0, 10],
        ]),
        road([
          [300, 0],
          [300, 300],
          [-300, 300],
          [-300, 0],
        ]),
      ];
      expect(lanesTaken(roads, 0, 120)).not.toContain(2);
    });
  });
});

describe("with an event stretch", () => {
  const SECONDS = 60;
  describe.each(["protest", "roadworks"] as const)("when it is %s", (kind) => {
    const event = stretchEvent(kind, [100.5, 0], [100.5 + SHUT_MAX_LENGTH, 0], 8);
    const blockades = [...(isShutEvent(event) ? event.ends : []), ...trafficCuts([event])];
    const network = new RoadNetwork(denseLoop(), blockades, [event]);

    it("has no lane inside it", () => {
      const points = network.lanes.flatMap((lane) => lane.points);
      expect(points.filter((point) => insideStretch(point, event))).toEqual([]);
    });

    it("keeps the rest of the road", () => {
      const along = network.lanes.flatMap((lane) => lane.points).filter(([, y]) => y === 0);
      expect(along.some(([x]) => x < 100)).toBe(true);
      expect(along.some(([x]) => x > 100.5 + SHUT_MAX_LENGTH)).toBe(true);
    });

    it(`never drives in it over ${SECONDS} s`, () => {
      const city = new Traffic(
        network,
        40,
        seeded(5),
        ground(() => 0),
      );
      let inside = 0;
      for (let i = 0; i < SECONDS / DT; i++) {
        city.step(DT);
        for (const car of city.cars) {
          if (insideStretch([car.state.x, car.state.y], event)) inside++;
        }
      }
      expect(inside).toBe(0);
    });
  });
});

describe("Traffic.setDensityScale", () => {
  it("scales traffic up within maxExtra and restores cleanly back to base", () => {
    const network = new RoadNetwork(denseLoop());
    const traffic = new Traffic(
      network,
      6,
      seeded(5),
      ground(() => 0),
    );
    const base = traffic.cars.length;
    expect(base).toBeGreaterThan(0);

    traffic.setDensityScale(2, 4);
    expect(traffic.cars.length).toBe(Math.min(base + 4, base * 2));

    traffic.setDensityScale(1);
    expect(traffic.cars.length).toBe(base);
  });

  it("spawns extra cars near focus points and keeps them moving", () => {
    const network = new RoadNetwork(denseLoop());
    const traffic = new Traffic(
      network,
      6,
      seeded(9),
      ground(() => 0),
    );
    const base = traffic.cars.length;
    traffic.setDensityScale(2, 4, [{ x: 0, y: 0 }]);
    expect(traffic.cars.length).toBe(Math.min(base + 4, base * 2));
    for (const car of traffic.cars.slice(base)) {
      expect(car.speed).toBeGreaterThan(0);
    }
    traffic.setDensityScale(1);
    expect(traffic.cars.length).toBe(base);
  });
});
