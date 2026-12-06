import { describe, expect, it } from "vitest";
import { TrafficBrakes } from "./trafficBrake.ts";

const DT = 1 / 60;

function run(brakes: TrafficBrakes, id: number, speeds: number[]): boolean[] {
  return speeds.map((speed) => brakes.update(id, speed, 0, DT));
}

function ramp(from: number, to: number, seconds: number): number[] {
  const steps = Math.round(seconds / DT);
  return Array.from({ length: steps }, (_, i) => from + ((to - from) * (i + 1)) / steps);
}

describe("TrafficBrakes", () => {
  describe("with a car at steady speed", () => {
    it("keeps the lights off", () => {
      const brakes = new TrafficBrakes();
      expect(run(brakes, 1, Array(120).fill(10)).some(Boolean)).toBe(false);
    });
  });

  describe("when a car brakes hard", () => {
    it("lights up once it is clearly slowing", () => {
      const brakes = new TrafficBrakes();
      run(brakes, 1, Array(30).fill(12));
      const lit = run(brakes, 1, ramp(12, 0, 1.7));
      expect(lit.at(-1)).toBe(true);
      expect(lit.indexOf(true)).toBeLessThan(30);
    });

    it("holds while the car stands still", () => {
      const brakes = new TrafficBrakes();
      run(brakes, 1, [...Array(30).fill(12), ...ramp(12, 0, 1.7)]);
      expect(run(brakes, 1, Array(300).fill(0)).every(Boolean)).toBe(true);
    });

    it("releases when the car pulls away", () => {
      const brakes = new TrafficBrakes();
      run(brakes, 1, [...Array(30).fill(12), ...ramp(12, 0, 1.7), ...Array(60).fill(0)]);
      expect(run(brakes, 1, ramp(0, 10, 4)).at(-1)).toBe(false);
    });
  });

  describe("with a gentle slow-down", () => {
    it("stays dark below the braking threshold", () => {
      const brakes = new TrafficBrakes();
      run(brakes, 1, Array(30).fill(12));
      expect(run(brakes, 1, ramp(12, 11, 4)).some(Boolean)).toBe(false);
    });
  });

  describe("with a car that never moved", () => {
    it("does not light a parked car", () => {
      const brakes = new TrafficBrakes();
      expect(run(brakes, 1, Array(120).fill(0)).some(Boolean)).toBe(false);
    });
  });

  describe("with a zero time step", () => {
    it("keeps the previous state", () => {
      const brakes = new TrafficBrakes();
      run(brakes, 1, [...Array(30).fill(12), ...ramp(12, 0, 1.7)]);
      expect(brakes.update(1, 50, 0, 0)).toBe(true);
    });
  });

  describe("when cars leave the snapshot", () => {
    it("forgets them so a reused id starts dark", () => {
      const brakes = new TrafficBrakes();
      run(brakes, 1, [...Array(30).fill(12), ...ramp(12, 0, 1.7)]);
      brakes.keep(new Map());
      expect(brakes.update(1, 0, 0, DT)).toBe(false);
    });
  });

  describe("with two cars", () => {
    it("tracks each independently", () => {
      const brakes = new TrafficBrakes();
      run(brakes, 1, Array(30).fill(12));
      run(brakes, 2, Array(30).fill(12));
      const first = run(brakes, 1, ramp(12, 0, 1.7)).at(-1);
      const second = run(brakes, 2, Array(100).fill(12)).at(-1);
      expect([first, second]).toEqual([true, false]);
    });
  });
});
