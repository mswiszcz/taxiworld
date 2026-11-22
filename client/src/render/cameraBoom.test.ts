import { describe, expect, it } from "vitest";
import { CameraBoom } from "./cameraBoom.ts";
import { CameraObstacles, type Point3 } from "./cameraObstacles.ts";

const flat = () => 0;
const pivot: Point3 = { x: 0, y: 0, z: 1.5 };
const desired: Point3 = { x: -9, y: 0, z: 3.2 };
const wallBehind = new CameraObstacles([{ ax: -4, ay: -10, bx: -4, by: 10, bottom: 0, top: 15 }]);
const ahead: Point3 = { x: 9, y: 0, z: 3.2 };
const place = (boom: CameraBoom, target = desired) =>
  boom.place(pivot, target, 1 / 60, { x: 0, y: 0, z: 0 });

describe("CameraBoom", () => {
  describe("without obstacles", () => {
    it("sits at the desired spot", () => {
      expect(place(new CameraBoom(undefined, flat))).toEqual(desired);
    });
  });

  describe("with a wall behind the cab", () => {
    it("pulls in on the first frame", () => {
      const camera = place(new CameraBoom(wallBehind, flat));
      expect(camera.x).toBeGreaterThan(-4);
    });

    it("rises while pulled in", () => {
      const camera = place(new CameraBoom(wallBehind, flat));
      expect(camera.z).toBeGreaterThan(desired.z);
    });
  });

  describe("when the wall clears", () => {
    it("eases back out over time", () => {
      const boom = new CameraBoom(wallBehind, flat);
      place(boom);
      expect(place(boom, ahead).x).toBeLessThan(ahead.x);
      for (let i = 0; i < 240; i++) place(boom, ahead);
      expect(place(boom, ahead).x).toBeCloseTo(ahead.x, 1);
    });
  });

  describe("with a hill behind the cab", () => {
    it("stays above the slope", () => {
      const hill = (x: number) => (x < -3 ? 6 : 0);
      const camera = place(new CameraBoom(undefined, hill));
      expect(camera.z).toBeGreaterThanOrEqual(6 + 1.8);
    });
  });
});
