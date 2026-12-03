import { Box3, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { FOG_NEAR } from "../sky.ts";
import { fogClearBox } from "./occlusionPass.ts";

describe("fogClearBox", () => {
  const eye = new Vector3(120, 40, -300);
  const box = fogClearBox(eye, new Box3());
  const ahead = (distance: number) => eye.clone().add(new Vector3(distance, 0, 0));

  describe("when a point is short of the fog", () => {
    it("keeps occlusion there", () => {
      expect(box.containsPoint(ahead(FOG_NEAR - 1))).toBe(true);
    });
  });

  describe("when a point is past the fog start", () => {
    it("drops occlusion there", () => {
      expect(box.containsPoint(ahead(FOG_NEAR + 1))).toBe(false);
    });
  });
});
