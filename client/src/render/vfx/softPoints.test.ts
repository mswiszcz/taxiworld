import { Texture } from "three";
import { describe, expect, it } from "vitest";
import { SoftPoints } from "./softPoints.ts";

const at = { x: 10, y: 2, z: -5 };

function puffAlphaAfterStep(eye?: { x: number; y: number; z: number }): number {
  const puffs = new SoftPoints({ map: new Texture(), capacity: 4 });
  puffs.emit({ ...at, vx: 0, vy: 0, vz: 0, color: "#ffffff", life: 1, size: 1, grow: 0 });
  puffs.update(0.1, eye);
  return puffs.points.geometry.getAttribute("alpha").getX(0);
}

describe("SoftPoints near the camera", () => {
  describe("when the camera sits in a puff", () => {
    it("hides it", () => {
      expect(puffAlphaAfterStep({ ...at, y: at.y + 0.3 })).toBe(0);
    });
  });

  describe("when the camera is a few metres away", () => {
    it("keeps the puff", () => {
      expect(puffAlphaAfterStep({ ...at, z: at.z - 4 })).toBeCloseTo(puffAlphaAfterStep());
    });
  });
});
