import { Matrix4, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import type { Pose } from "../net/interpolation.ts";
import type { Axles } from "./groundTilt.ts";
import { TrafficPoses, type SurfaceAt } from "./trafficPoses.ts";

const AXLES: Axles = { front: 1.5, rear: -1.5, halfTrack: 0.8 };
const GRADE = 0.15;
const CAMBER = 0.02;
const FRAME = 1 / 60;

const flat: SurfaceAt = () => 3;

function at(x: number, y: number, heading: number, lift = 0): Pose {
  return { x, y, z: lift, heading };
}

function roll(matrix: Matrix4): number {
  const left = new Vector3(0, 0, -AXLES.halfTrack).applyMatrix4(matrix).y;
  const right = new Vector3(0, 0, AXLES.halfTrack).applyMatrix4(matrix).y;
  return left - right;
}
const eastUp: SurfaceAt = (x) => x * GRADE;
const camber: SurfaceAt = (_x, y) => y * CAMBER;

function settle(surface: SurfaceAt, heading: number, frames = 60): Matrix4 {
  const poses = new TrafficPoses(surface);
  const matrix = new Matrix4();
  for (let i = 0; i < frames; i++) poses.place(1, at(10, 20, heading), AXLES, FRAME, matrix);
  return matrix;
}

function height(matrix: Matrix4, along: number, across = 0): number {
  return new Vector3(along, 0, across).applyMatrix4(matrix).y;
}

function wheelGaps(surface: SurfaceAt, matrix: Matrix4): number[] {
  return [
    [AXLES.front, -AXLES.halfTrack],
    [AXLES.front, AXLES.halfTrack],
    [AXLES.rear, -AXLES.halfTrack],
    [AXLES.rear, AXLES.halfTrack],
  ].map(([along, across]) => {
    const wheel = new Vector3(along, 0, across).applyMatrix4(matrix);
    return wheel.y - surface(wheel.x, -wheel.z, Infinity);
  });
}

describe("TrafficPoses", () => {
  it("stays level on flat ground", () => {
    const matrix = settle(flat, 0.4);
    expect(height(matrix, AXLES.front)).toBeCloseTo(3, 3);
    expect(height(matrix, AXLES.rear)).toBeCloseTo(3, 3);
  });

  it("noses up driving uphill", () => {
    const matrix = settle(eastUp, 0);
    const rise = height(matrix, AXLES.front) - height(matrix, AXLES.rear);
    expect(rise).toBeCloseTo((AXLES.front - AXLES.rear) * Math.sin(Math.atan(GRADE)), 2);
  });

  it("noses down driving downhill", () => {
    const matrix = settle(eastUp, Math.PI);
    expect(height(matrix, AXLES.front)).toBeLessThan(height(matrix, AXLES.rear));
  });

  it("rolls toward the low side", () => {
    const matrix = settle(camber, 0);
    const left = height(matrix, 0, -AXLES.halfTrack);
    const right = height(matrix, 0, AXLES.halfTrack);
    expect(left - right).toBeCloseTo(2 * AXLES.halfTrack * CAMBER, 3);
  });

  it("keeps wheels on a slope", () => {
    for (const gap of wheelGaps(eastUp, settle(eastUp, 0)))
      expect(Math.abs(gap)).toBeLessThan(0.05);
  });

  describe("when the slope starts suddenly", () => {
    it("eases into the pitch", () => {
      const matrix = new Matrix4();
      const moving = new TrafficPoses((x, y, fromZ) => (x > 9 ? eastUp(x, y, fromZ) : 0));
      moving.place(1, at(0, 20, 0), AXLES, FRAME, matrix);
      moving.place(1, at(10, 20, 0), AXLES, FRAME, matrix);
      const pitched = height(matrix, AXLES.front) - height(matrix, AXLES.rear);
      const full = (AXLES.front - AXLES.rear) * Math.sin(Math.atan(GRADE));
      expect(pitched).toBeGreaterThan(0);
      expect(pitched).toBeLessThan(full * 0.5);
    });
  });

  describe("with a deck above the ground", () => {
    const deck: SurfaceAt = (_x, _y, fromZ) => (fromZ >= 9 ? 10 : 0);

    it("stays on the deck", () => {
      const poses = new TrafficPoses(deck);
      const matrix = new Matrix4();
      for (let i = 0; i < 60; i++) {
        poses.place(1, { ...at(10, 20, 0), deck: true }, AXLES, FRAME, matrix);
      }
      expect(height(matrix, 0)).toBeCloseTo(10, 3);
    });
  });

  describe("when a car leaves the frame", () => {
    it("starts it afresh", () => {
      const poses = new TrafficPoses(eastUp);
      const matrix = new Matrix4();
      poses.place(1, at(10, 20, 0), AXLES, FRAME, matrix);
      poses.keep(new Map());
      poses.place(1, at(10, 20, Math.PI), AXLES, FRAME, matrix);
      expect(height(matrix, AXLES.front)).toBeLessThan(height(matrix, AXLES.rear));
    });
  });

  describe("when a knocked car hops", () => {
    it("lifts the body off the ground", () => {
      const poses = new TrafficPoses(flat);
      const matrix = new Matrix4();
      const z = poses.place(1, at(10, 20, 0, 0.8), AXLES, FRAME, matrix);
      expect(z).toBe(3);
      expect(height(matrix, 0)).toBeCloseTo(3.8, 3);
    });

    it("wobbles after landing", () => {
      const poses = new TrafficPoses(flat);
      const matrix = new Matrix4();
      for (let i = 0; i < 30; i++) poses.place(1, at(10, 20, 0), AXLES, FRAME, matrix);
      expect(roll(matrix)).toBeCloseTo(0, 4);
      poses.place(1, at(10, 20, 0, 0.5), AXLES, FRAME, matrix);
      const rolls: number[] = [];
      for (let i = 0; i < 12; i++) {
        poses.place(1, at(10, 20, 0), AXLES, FRAME, matrix);
        rolls.push(Math.abs(roll(matrix)));
      }
      expect(Math.max(...rolls)).toBeGreaterThan(0.05);
      for (let i = 0; i < 120; i++) poses.place(1, at(10, 20, 0), AXLES, FRAME, matrix);
      expect(roll(matrix)).toBeCloseTo(0, 3);
    });
  });

  describe("with a bridge over the road", () => {
    const DECK = 6;
    const bridge: SurfaceAt = (_x, _y, fromZ) => (DECK <= fromZ + 1 ? DECK : 0);
    const drawnZ = (deck: boolean) =>
      new TrafficPoses(bridge).place(1, { ...at(0, 0, 0), deck }, AXLES, FRAME, new Matrix4());

    it("draws a new car under a bridge on the ground", () => {
      expect(drawnZ(false)).toBe(0);
    });

    it("draws a new car on its deck", () => {
      expect(drawnZ(true)).toBe(DECK);
    });
  });
});
