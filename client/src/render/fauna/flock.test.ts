import { describe, expect, it } from "vitest";
import {
  ALARM_RADIUS,
  FLIGHT_SECONDS,
  GROUNDED,
  LAND_SECONDS,
  TAKEOFF_SECONDS,
  birdPose,
  stepFlock,
  threatened,
  type FlockSpec,
} from "./flock.ts";

const flock: FlockSpec = {
  id: 1,
  home: [0, 0],
  spots: [
    [1, 0],
    [-1, 1],
    [0, -1.5],
  ],
  orbit: 8,
  height: 9,
};
const speeding = { x: 5, y: 0, vx: 12, vy: 0, heading: 0 };
const crawling = { x: 5, y: 0, vx: 1, vy: 0, heading: 0 };
const far = { x: 200, y: 0, vx: 12, vy: 0, heading: 0 };

describe("threatened", () => {
  it("panics at a fast cab nearby", () => {
    expect(threatened(flock.home, speeding)).toBe(true);
  });

  it("ignores a fast cab far away", () => {
    expect(threatened(flock.home, { ...far, x: ALARM_RADIUS + 1 })).toBe(false);
  });

  it("ignores a crawling cab at a distance", () => {
    expect(threatened(flock.home, crawling)).toBe(false);
  });

  it("panics at a cab right on top", () => {
    expect(threatened(flock.home, { ...crawling, x: 1 })).toBe(true);
  });

  it("stays calm without a cab", () => {
    expect(threatened(flock.home, undefined)).toBe(false);
  });
});

describe("stepFlock", () => {
  describe("when grounded", () => {
    it("takes off when a cab charges", () => {
      expect(stepFlock(GROUNDED, flock.home, speeding, 10)).toEqual({ airborne: true, since: 10 });
    });

    it("stays down when calm", () => {
      expect(stepFlock(GROUNDED, flock.home, far, 10)).toBe(GROUNDED);
    });

    it("finishes landing before taking off", () => {
      const landing = { airborne: false, since: 10 };
      expect(stepFlock(landing, flock.home, speeding, 10 + LAND_SECONDS / 2)).toBe(landing);
    });
  });

  describe("when airborne", () => {
    const flying = { airborne: true, since: 0 };

    it("keeps circling during the flight", () => {
      expect(stepFlock(flying, flock.home, far, FLIGHT_SECONDS - 1)).toBe(flying);
    });

    it("lands once the flight is over", () => {
      expect(stepFlock(flying, flock.home, far, FLIGHT_SECONDS)).toEqual({
        airborne: false,
        since: FLIGHT_SECONDS,
      });
    });

    it("keeps circling while the cab is near", () => {
      expect(stepFlock(flying, flock.home, speeding, FLIGHT_SECONDS + 5)).toBe(flying);
    });
  });
});

describe("birdPose", () => {
  describe("when grounded", () => {
    it("pecks near its spot", () => {
      const pose = birdPose(flock, 0, GROUNDED, 3);
      expect(pose.flying).toBe(false);
      expect(pose.lift).toBe(0);
      expect(Math.hypot(pose.x - 1, pose.y)).toBeLessThan(0.5);
    });
  });

  describe("when airborne", () => {
    const flying = { airborne: true, since: 0 };

    it("leaves the ground smoothly", () => {
      const start = birdPose(flock, 0, flying, 0);
      expect(start.lift).toBeCloseTo(0);
      expect(Math.hypot(start.x - 1, start.y)).toBeLessThan(0.5);
    });

    it("circles at height after take-off", () => {
      const pose = birdPose(flock, 1, flying, TAKEOFF_SECONDS + 2);
      expect(pose.flying).toBe(true);
      expect(pose.lift).toBeGreaterThan(flock.height - 2);
      const radius = Math.hypot(pose.x, pose.y);
      expect(radius).toBeGreaterThanOrEqual(flock.orbit);
      expect(radius).toBeLessThanOrEqual(flock.orbit + 3);
    });

    it("heads along its flight path", () => {
      const a = birdPose(flock, 2, flying, 5);
      const b = birdPose(flock, 2, flying, 5.1);
      const travel = Math.atan2(b.y - a.y, b.x - a.x);
      expect(Math.cos(travel - a.heading)).toBeGreaterThan(0.9);
    });
  });

  describe("when landing", () => {
    it("is back on its spot after landing", () => {
      const landing = { airborne: false, since: 20 };
      const pose = birdPose(flock, 2, landing, 20 + LAND_SECONDS);
      expect(pose.lift).toBe(0);
      expect(Math.hypot(pose.x, pose.y + 1.5)).toBeLessThan(0.5);
    });

    it("descends from the orbit", () => {
      const landing = { airborne: false, since: 20 };
      expect(birdPose(flock, 2, landing, 20.01).lift).toBeGreaterThan(flock.height - 2);
    });
  });
});
