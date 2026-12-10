import { describe, expect, it } from "vitest";
import {
  CARS,
  CollisionWorld,
  TICK_DT,
  createCarState,
  forwardSpeedOf,
  speedOf,
  stepCar,
  wrapAngle,
} from "@taxiworld/shared";
import { driftSteerSign, driftStopInput, driftStopped } from "./shiftEnd.ts";

describe("driftSteerSign", () => {
  it("keeps the player's turn", () => {
    expect(driftSteerSign(-0.8)).toBe(-1);
    expect(driftSteerSign(0.8)).toBe(1);
  });

  describe("with no turn held", () => {
    it("drifts left", () => {
      expect(driftSteerSign(0)).toBe(1);
      expect(driftSteerSign(-0.05)).toBe(1);
    });
  });
});

describe("driftStopped", () => {
  it("is stopped at creep speed", () => {
    expect(driftStopped({ vx: 0.3, vy: 0 })).toBe(true);
    expect(driftStopped({ vx: 0, vy: 0 })).toBe(true);
  });

  describe("with speed on", () => {
    it("is not stopped", () => {
      expect(driftStopped({ vx: 5, vy: 0 })).toBe(false);
    });
  });
});

describe("driftStopInput", () => {
  it("brakes a forward-moving car with the handbrake on", () => {
    const input = driftStopInput({ vx: 20, vy: 0, heading: 0 }, 1);
    expect(input).toEqual({ throttle: -1, steer: 0.85, handbrake: true, nitro: false });
  });

  it("brakes a reversing car without pushing it forward", () => {
    expect(driftStopInput({ vx: -6, vy: 0, heading: 0 }, -1).throttle).toBe(1);
  });

  describe("at a standstill", () => {
    it("holds the car with no throttle either way", () => {
      const input = driftStopInput({ vx: 0.2, vy: 0, heading: 0 }, 1);
      expect(input.throttle).toBe(0);
      expect(input.handbrake).toBe(true);
    });
  });

  it("steers against the heading, not the velocity", () => {
    const heading = Math.PI / 2;
    const input = driftStopInput({ vx: 14, vy: 3, heading }, -1);
    expect(input.steer).toBe(-0.85);
    expect(input.throttle).toBe(-1);
  });

  describe("with reduced motion", () => {
    it("brakes straight with no drift steer", () => {
      const input = driftStopInput({ vx: 20, vy: 0, heading: 0 }, 1, true);
      expect(input.steer).toBe(0);
      expect(input.throttle).toBe(-1);
    });
  });
});

describe("drift to a stop in the shared physics", () => {
  const world = new CollisionWorld({
    bounds: { minX: -500, minY: -500, maxX: 500, maxY: 500 },
    buildings: [],
    areas: [],
    roads: [],
  });

  function runDrift(speed: number, seconds: number) {
    const car = createCarState([0, 0], 0);
    car.vx = speed;
    const startHeading = car.heading;
    let stoppedAt: number | undefined;
    let minForward = Infinity;
    const steps = Math.ceil(seconds / TICK_DT);
    for (let i = 0; i < steps; i++) {
      stepCar(car, driftStopInput(car, 1), CARS.cabbie, world, TICK_DT);
      minForward = Math.min(minForward, forwardSpeedOf(car));
      if (stoppedAt === undefined && driftStopped(car)) stoppedAt = (i + 1) * TICK_DT;
    }
    return { car, stoppedAt, yaw: Math.abs(wrapAngle(car.heading - startHeading)), minForward };
  }

  it("stops a fast car inside the shot window, turned across its path", () => {
    const { stoppedAt, yaw } = runDrift(25, 3.5);
    expect(stoppedAt).toBeLessThan(3.5);
    expect(yaw).toBeGreaterThan(0.5);
  });

  it("never rolls backwards once stopped", () => {
    const { car, minForward } = runDrift(10, 4);
    expect(driftStopped(car)).toBe(true);
    expect(minForward).toBeGreaterThan(-0.5);
    expect(speedOf(car)).toBeLessThanOrEqual(0.6);
  });

  it("leaves a parked car parked", () => {
    const { car, yaw } = runDrift(0, 1);
    expect(speedOf(car)).toBe(0);
    expect(yaw).toBe(0);
  });
});
