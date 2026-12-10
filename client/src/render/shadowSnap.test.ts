import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { SUN_DIRECTION, snapToShadowTexels } from "./shadowSnap.ts";

const SPAN = 180;
const MAP = 2048;
const TEXEL = SPAN / MAP;

describe("SUN_DIRECTION", () => {
  it("sits at golden-hour elevation", () => {
    const elevation = Math.asin(SUN_DIRECTION.y);
    expect(elevation).toBeGreaterThan(0.35);
    expect(elevation).toBeLessThan(0.52);
  });
});

describe("snapToShadowTexels", () => {
  describe("when the cab creeps within a texel", () => {
    it("keeps the shadow frame still", () => {
      const anchor = snapToShadowTexels(new Vector3(10.3, 2, -40.7), SPAN, MAP);
      const nudged = anchor.clone().add(new Vector3(TEXEL * 0.2, 0, -TEXEL * 0.2));
      const shift = snapToShadowTexels(nudged, SPAN, MAP).sub(anchor);
      const across = shift.addScaledVector(SUN_DIRECTION, -shift.dot(SUN_DIRECTION));
      expect(across.length()).toBeLessThan(1e-6);
    });
  });

  describe("with any focus point", () => {
    it("moves it by less than a texel", () => {
      const point = new Vector3(123.45, 7.8, -98.76);
      const snapped = snapToShadowTexels(point.clone(), SPAN, MAP);
      expect(snapped.distanceTo(point)).toBeLessThanOrEqual(TEXEL);
    });

    it("keeps the depth along the sun ray", () => {
      const point = new Vector3(-55, 12, 31);
      const snapped = snapToShadowTexels(point.clone(), SPAN, MAP);
      expect(snapped.dot(SUN_DIRECTION)).toBeCloseTo(point.dot(SUN_DIRECTION), 9);
    });
  });

  describe("without a shadow map", () => {
    it("leaves the point alone", () => {
      const point = new Vector3(1.234, 0, 5.678);
      expect(snapToShadowTexels(point.clone(), SPAN, 0)).toEqual(point);
    });
  });
});
