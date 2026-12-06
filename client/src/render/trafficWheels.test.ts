import { describe, expect, it } from "vitest";
import {
  NearestCars,
  STEER_LIMIT,
  STEER_SECONDS,
  TrafficWheels,
  type WheelTurn,
} from "./trafficWheels.ts";

const DT = 1 / 60;
const RADIUS = 0.35;
const WHEELBASE = 2.8;

interface Drive {
  speed: number;
  turnRadius?: number;
  seconds: number;
}

function driver(wheels = new TrafficWheels(), id = 1) {
  const car = { x: 0, y: 0, heading: 0 };
  const turn = (dt = DT): WheelTurn =>
    wheels.turn(id, car.x, car.y, car.heading, RADIUS, WHEELBASE, dt);
  turn();
  return {
    car,
    turn,
    drive({ speed, turnRadius, seconds }: Drive): WheelTurn {
      let last = turn();
      for (let t = 0; t < seconds - DT / 2; t += DT) {
        if (turnRadius !== undefined) car.heading += (speed / turnRadius) * DT;
        car.x += Math.cos(car.heading) * speed * DT;
        car.y += Math.sin(car.heading) * speed * DT;
        last = turn();
      }
      return last;
    },
  };
}

describe("TrafficWheels spin", () => {
  it("rolls distance over radius", () => {
    const { car, turn } = driver();
    car.x = 0.7;
    expect(turn().spin).toBeCloseTo(0.7 / RADIUS);
  });

  it("rolls backwards in reverse", () => {
    const { car, turn } = driver();
    car.x = -0.7;
    expect(turn().spin).toBeCloseTo(2 * Math.PI - 0.7 / RADIUS);
  });

  it("counts travel along the heading", () => {
    const { car, turn } = driver();
    car.heading = Math.PI / 2;
    car.y = 0.7;
    expect(turn().spin).toBeCloseTo(0.7 / RADIUS);
  });

  it("holds still when the car stops", () => {
    const { turn } = driver();
    for (let i = 0; i < 30; i++) turn();
    expect(turn().spin).toBe(0);
  });

  it("stays within one turn", () => {
    const { spin } = driver().drive({ speed: 30, seconds: 5 });
    expect(spin).toBeGreaterThanOrEqual(0);
    expect(spin).toBeLessThan(2 * Math.PI);
  });
});

describe("TrafficWheels steer", () => {
  const settled = 10 * STEER_SECONDS;

  describe("when turning left", () => {
    it("steers to the bicycle angle", () => {
      const { steer } = driver().drive({ speed: 8, turnRadius: 12, seconds: settled });
      expect(steer).toBeCloseTo(Math.atan(WHEELBASE / 12), 2);
    });
  });

  describe("when turning right", () => {
    it("steers the other way", () => {
      const { steer } = driver().drive({ speed: 8, turnRadius: -12, seconds: settled });
      expect(steer).toBeCloseTo(-Math.atan(WHEELBASE / 12), 2);
    });
  });

  describe("when reversing as the nose swings left", () => {
    it("steers right", () => {
      const { steer } = driver().drive({ speed: -4, turnRadius: -12, seconds: settled });
      expect(steer).toBeCloseTo(-Math.atan(WHEELBASE / 12), 2);
    });
  });

  it("clamps a tight turn", () => {
    const { steer } = driver().drive({ speed: 6, turnRadius: 2, seconds: settled });
    expect(steer).toBeCloseTo(STEER_LIMIT, 3);
  });

  describe("when slower than 1 m/s", () => {
    it("keeps the wheels straight", () => {
      const { steer } = driver().drive({ speed: 0.8, turnRadius: 3, seconds: settled });
      expect(steer).toBe(0);
    });
  });

  describe("with one noisy heading sample", () => {
    it("moves the wheels by under 0.05 rad", () => {
      const { car, turn, drive } = driver();
      drive({ speed: 10, seconds: 1 });
      car.heading += 0.3;
      car.x += 10 * DT;
      expect(Math.abs(turn().steer)).toBeLessThan(0.05);
    });
  });

  describe("without elapsed time", () => {
    it("keeps the angle", () => {
      const { car, turn, drive } = driver();
      const before = drive({ speed: 8, turnRadius: 12, seconds: 1 }).steer;
      car.heading += 0.5;
      expect(turn(0).steer).toBe(before);
    });
  });
});

describe("TrafficWheels memory", () => {
  it("starts a new car straight and still", () => {
    const turn = new TrafficWheels().turn(3, 50, 20, 1, RADIUS, WHEELBASE, DT);
    expect(turn).toMatchObject({ spin: 0, steer: 0 });
  });

  it("keeps the cars it is told to keep", () => {
    const wheels = new TrafficWheels();
    const { car, turn } = driver(wheels);
    car.x = 0.7;
    turn();
    wheels.keep(new Set([1]));
    expect(turn().spin).toBeCloseTo(0.7 / RADIUS);
  });

  describe("when a car departs and returns", () => {
    it("starts it fresh", () => {
      const wheels = new TrafficWheels();
      const { drive, turn } = driver(wheels);
      drive({ speed: 8, turnRadius: 12, seconds: 1 });
      wheels.keep(new Set());
      expect(turn()).toMatchObject({ spin: 0, steer: 0 });
    });
  });
});

describe("NearestCars", () => {
  const RANGE = 40;

  function choose(cap: number, distances: number[]): number[] {
    const near = new NearestCars(cap);
    near.begin();
    distances.forEach((distance, id) => near.offer(id, distance, RANGE));
    return [...near.end()].sort((a, b) => a - b);
  }

  it("takes a car just inside the range", () => {
    expect(choose(4, [RANGE - 1])).toEqual([0]);
  });

  it("skips a car just past the range", () => {
    expect(choose(4, [RANGE + 1])).toEqual([]);
  });

  describe("with more near cars than the cap", () => {
    it("keeps the nearest", () => {
      expect(choose(3, [30, 5, 39, 12, 20, 2, 35])).toEqual([1, 3, 5]);
    });
  });

  describe("when a new frame begins", () => {
    it("forgets the last choice", () => {
      const near = new NearestCars(2);
      near.begin();
      near.offer(7, 1, RANGE);
      near.end();
      near.begin();
      near.offer(8, 1, RANGE);
      expect([...near.end()]).toEqual([8]);
    });
  });
});
