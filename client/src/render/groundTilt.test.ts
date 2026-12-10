import { Matrix4, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_AXLES,
  TiltFollower,
  applyTilt,
  axlesFrom,
  groundPlane,
  wheelGround,
  type HeightAt,
  type Tilt,
} from "./groundTilt.ts";

const CAB = { front: 1.4, rear: -1.38, halfTrack: 0.83 };
const GRADE = 0.15;
const FRAME = 1 / 60;

const flat: HeightAt = () => 2;
const eastUp: HeightAt = (x) => x * GRADE;
const northUp: HeightAt = (_x, y) => y * GRADE;
const CAMBER = 0.02;
const camber: HeightAt = (_x, y) => y * CAMBER;

function placed(heightAt: HeightAt, x: number, y: number, heading: number, tilt: Tilt): number[] {
  const matrix = new Matrix4()
    .makeTranslation(x, heightAt(x, y), -y)
    .multiply(new Matrix4().makeRotationY(heading));
  applyTilt(matrix, tilt, new Matrix4());
  return [
    [CAB.front, -CAB.halfTrack],
    [CAB.front, CAB.halfTrack],
    [CAB.rear, -CAB.halfTrack],
    [CAB.rear, CAB.halfTrack],
  ].map(([along, across]) => {
    const point = new Vector3(along, 0, across).applyMatrix4(matrix);
    return point.y - heightAt(point.x, -point.z);
  });
}

function settled(heightAt: HeightAt, heading: number): Tilt {
  const ground = wheelGround(heightAt, 0, 0, heightAt(0, 0), heading, CAB);
  return { ...new TiltFollower().step(ground, false, FRAME) };
}

describe("axlesFrom", () => {
  it("reads axles from wheel points", () => {
    const wheels = [
      { x: 1.45, z: -0.81 },
      { x: 1.45, z: 0.81 },
      { x: -1.38, z: -0.81 },
      { x: -1.38, z: 0.81 },
    ];
    expect(axlesFrom(wheels)).toEqual({ front: 1.45, rear: -1.38, halfTrack: 0.81 });
  });

  describe("with a single front wheel", () => {
    const wheels = [
      { x: 1, z: 0 },
      { x: -0.85, z: -0.56 },
      { x: -0.85, z: 0.56 },
    ];

    it("puts the front axle at that wheel", () => {
      expect(axlesFrom(wheels).front).toBe(1);
    });

    it("takes the track from the rear pair", () => {
      expect(axlesFrom(wheels)).toEqual({ front: 1, rear: -0.85, halfTrack: 0.56 });
    });
  });

  describe("with fewer than three wheels", () => {
    it("falls back to default axles", () => {
      expect(axlesFrom([{ x: 2, z: 1 }])).toBe(DEFAULT_AXLES);
      expect(axlesFrom([])).toBe(DEFAULT_AXLES);
    });
  });
});

describe("groundPlane", () => {
  it("is level on flat ground", () => {
    const plane = groundPlane(wheelGround(flat, 5, 5, 2, 0.7, CAB));
    expect(plane.pitch).toBeCloseTo(0);
    expect(plane.roll).toBeCloseTo(0);
  });

  it("noses up driving uphill", () => {
    expect(settled(eastUp, 0).pitch).toBeCloseTo(Math.atan(GRADE));
  });

  it("noses down driving downhill", () => {
    expect(settled(eastUp, Math.PI).pitch).toBeCloseTo(-Math.atan(GRADE));
  });

  it("rolls toward the low side", () => {
    expect(settled(camber, 0).roll).toBeCloseTo(Math.atan(CAMBER));
    expect(settled(camber, Math.PI).roll).toBeCloseTo(-Math.atan(CAMBER));
  });

  it("rolls fully on a steep cross slope", () => {
    expect(settled(northUp, 0).roll).toBeCloseTo(Math.atan(GRADE));
    expect(settled(northUp, Math.PI).roll).toBeCloseTo(-Math.atan(GRADE));
  });

  it.each([
    ["one wheel", (x: number, y: number) => (x > 0.5 && y > 0.5 ? 0.15 : 0)],
    ["two wheels", (_x: number, y: number) => (y > 0.5 ? 0.25 : 0)],
    ["a ledge", (x: number, y: number) => (x > 1 && y > 0.5 ? 2 : 0)],
  ] as const)("ignores a step under %s", (_name, step) => {
    const plane = settled(step, 0);
    expect(plane.pitch).toBeCloseTo(0);
    expect(plane.roll).toBeCloseTo(0);
    expect(plane.lift).toBeCloseTo(0);
  });

  describe("when wedged on steep ground", () => {
    it("bounds roll to the steepest ramp", () => {
      const cliff: HeightAt = (_x, y) => y * 0.9;
      expect(settled(cliff, 0).roll).toBeLessThanOrEqual(Math.atan(0.3) + 1e-9);
    });

    it("bounds pitch to the steepest ramp", () => {
      const cliff: HeightAt = (x) => x * 0.9;
      expect(settled(cliff, 0).pitch).toBeLessThanOrEqual(Math.atan(0.3) + 1e-9);
    });

    it("bounds lift against a wall", () => {
      const wall: HeightAt = (_x, y) => (y > 0.3 ? 3 : 0);
      const tilt = settled(wall, 0);
      expect(tilt.roll).toBeCloseTo(0);
      expect(tilt.lift).toBeCloseTo(0);
    });
  });
});

describe("settled lift", () => {
  it.each([
    ["uphill", eastUp, 0],
    ["downhill", eastUp, Math.PI],
    ["on a camber", camber, 0.4],
    ["on a steep cross slope", northUp, 0],
    ["flat", flat, 1],
  ] as const)("seats all wheels %s", (_name, heightAt, heading) => {
    for (const gap of placed(heightAt, 0, 0, heading, settled(heightAt, heading))) {
      expect(gap).toBeCloseTo(0, 2);
    }
  });

  it("keeps wheels above a small bump", () => {
    const bump: HeightAt = (x, y) => (x > 0.5 && y > 0.5 ? 0.05 : 0);
    const tilt = settled(bump, Math.PI / 2);
    for (const gap of placed(bump, 0, 0, Math.PI / 2, tilt)) {
      expect(gap).toBeGreaterThanOrEqual(-1e-6);
    }
  });

  it("sinks a wheel when the cab sits flat", () => {
    const gaps = placed(eastUp, 0, 0, Math.PI, { pitch: 0, roll: 0, lift: 0 });
    expect(Math.min(...gaps)).toBeLessThan(-0.15);
  });
});

describe("settled lift on a camber", () => {
  const stepped =
    (rise: number): HeightAt =>
    (x, y) =>
      camber(x, y) + (x > 0.5 && y < -0.5 ? rise : 0);

  it("ignores a wheel just over a step", () => {
    expect(settled(stepped(0.09), 0).lift).toBeCloseTo(0, 3);
  });

  it("lifts for a wheel within the step", () => {
    expect(settled(stepped(0.06), 0).lift).toBeCloseTo(0.06, 3);
  });
});

describe("TiltFollower", () => {
  const ramp = (heading: number) => wheelGround(eastUp, 0, 0, 0, heading, CAB);

  it("starts on the ground plane", () => {
    const tilt = new TiltFollower().step(ramp(0), false, FRAME);
    expect(tilt.pitch).toBeCloseTo(Math.atan(GRADE));
  });

  it("eases toward a new slope", () => {
    const follower = new TiltFollower();
    follower.step(wheelGround(flat, 0, 0, 2, 0, CAB), false, FRAME);
    const first = follower.step(ramp(0), false, FRAME);
    expect(first.pitch).toBeGreaterThan(0);
    expect(first.pitch).toBeLessThan(Math.atan(GRADE) * 0.25);
    let tilt = first;
    for (let i = 0; i < 60; i++) tilt = follower.step(ramp(0), false, FRAME);
    expect(tilt.pitch).toBeCloseTo(Math.atan(GRADE), 3);
  });

  it("never lets a wheel sink while easing", () => {
    const follower = new TiltFollower();
    follower.step(wheelGround(flat, 0, 0, 2, Math.PI, CAB), false, FRAME);
    for (let i = 0; i < 30; i++) {
      const tilt = follower.step(ramp(Math.PI), false, FRAME);
      for (const gap of placed(eastUp, 0, 0, Math.PI, tilt)) {
        expect(gap).toBeGreaterThan(-0.035);
      }
    }
  });

  describe("when airborne", () => {
    it("ignores the ground below", () => {
      const follower = new TiltFollower();
      follower.step(ramp(0), false, FRAME);
      const below = wheelGround(eastUp, 0, 0, 3, Math.PI / 2, CAB);
      const tilt = follower.step(below, true, FRAME);
      expect(tilt.pitch).toBeLessThan(Math.atan(GRADE));
      expect(tilt.pitch).toBeGreaterThan(Math.atan(GRADE) * 0.9);
      expect(tilt.roll).toBeCloseTo(0);
      expect(tilt.lift).toBeLessThan(0.05);
    });

    it("levels out over time", () => {
      const follower = new TiltFollower();
      follower.step(ramp(0), false, FRAME);
      const below = wheelGround(flat, 0, 0, 5, 0, CAB);
      let tilt = follower.step(below, true, FRAME);
      for (let i = 0; i < 180; i++) tilt = follower.step(below, true, FRAME);
      expect(Math.abs(tilt.pitch)).toBeLessThan(0.01);
    });

    it("levels roll in air instead of following the ground below", () => {
      const follower = new TiltFollower();
      const onSlope = wheelGround(northUp, 0, 0, 0, 0, CAB);
      expect(follower.step(onSlope, false, FRAME).roll).toBeCloseTo(Math.atan(GRADE));
      const below = wheelGround(northUp, 0, 0, 3, Math.PI, CAB);
      let tilt = follower.step(below, true, FRAME);
      expect(tilt.roll).toBeGreaterThan(0);
      expect(tilt.roll).toBeLessThan(Math.atan(GRADE));
      for (let i = 0; i < 180; i++) tilt = follower.step(below, true, FRAME);
      expect(Math.abs(tilt.roll)).toBeLessThan(0.01);
    });
  });
});
