import { describe, expect, it } from "vitest";
import { PerspectiveCamera } from "three";
import { OcclusionCuller } from "./occlusionCull.ts";
import type { Wall } from "./cameraObstacles.ts";

// Wall coords (ax, ay) map to three.js (ax, height, -ay), so a wall at
// ay = 20 sits 20m in front of a camera at the origin looking down -Z.
function makeCamera(): PerspectiveCamera {
  const camera = new PerspectiveCamera(65, 16 / 9, 1, 800);
  camera.position.set(0, 5, 0);
  camera.lookAt(0, 5, -10);
  camera.updateMatrixWorld(true);
  return camera;
}

function wall(ax: number, bx: number, ay: number, top: number, bottom = 0): Wall {
  return { ax, ay, bx, by: ay, bottom, top };
}

function builtCuller(walls: readonly Wall[]): {
  culler: OcclusionCuller;
  camera: PerspectiveCamera;
} {
  const camera = makeCamera();
  const culler = new OcclusionCuller(walls);
  expect(culler.update(camera, true)).toBe(true);
  return { culler, camera };
}

describe("OcclusionCuller", () => {
  describe("when a box is unobstructed", () => {
    it("is visible in front of the camera", () => {
      const { culler } = builtCuller([]);
      expect(culler.isBoxVisible(-2, 0, -42, 2, 10, -38)).toBe(true);
    });
  });

  describe("when a box is behind a wide tall wall", () => {
    it("is occluded", () => {
      const { culler } = builtCuller([wall(-30, 30, 20, 25)]);
      expect(culler.isBoxVisible(-2, 0, -42, 2, 10, -38)).toBe(false);
    });
  });

  describe("when a box peeks above the wall roof", () => {
    it("is visible", () => {
      const { culler } = builtCuller([wall(-30, 30, 20, 15)]);
      expect(culler.isBoxVisible(-2, 24, -42, 2, 30, -38)).toBe(true);
    });
  });

  describe("when a box peeks past the side edge of the wall", () => {
    it("is visible", () => {
      const { culler } = builtCuller([wall(-5, 5, 20, 25)]);
      expect(culler.isBoxVisible(18, 0, -42, 26, 10, -38)).toBe(true);
    });
  });

  describe("when a box is within 8m of the camera", () => {
    it("is always visible, even overlapping a wall", () => {
      const { culler } = builtCuller([wall(-30, 30, 5, 25)]);
      expect(culler.isBoxVisible(-2, 0, -7, 2, 10, -3)).toBe(true);
    });
  });

  describe("when a wall is shorter than 4m", () => {
    it("does not occlude a box behind it", () => {
      const { culler } = builtCuller([wall(-30, 30, 20, 3)]);
      expect(culler.isBoxVisible(-2, 0, -42, 2, 10, -38)).toBe(true);
    });
  });

  describe("hysteresis", () => {
    it("skips tiny moves and turns, rebuilds on larger ones or force", () => {
      const camera = makeCamera();
      const culler = new OcclusionCuller([]);
      expect(culler.update(camera)).toBe(true);

      camera.position.x += 0.5;
      expect(culler.update(camera)).toBe(false);

      camera.position.x += 1.5;
      expect(culler.update(camera)).toBe(true);

      camera.position.x += 0.2;
      camera.rotation.y += (1 * Math.PI) / 180;
      expect(culler.update(camera)).toBe(false);

      camera.rotation.y += (4 * Math.PI) / 180;
      expect(culler.update(camera)).toBe(true);

      camera.position.x += 0.2;
      expect(culler.update(camera)).toBe(false);
      expect(culler.update(camera, true)).toBe(true);
    });
  });
});
