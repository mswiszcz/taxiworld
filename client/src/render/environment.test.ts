import { Color } from "three";
import { describe, expect, it } from "vitest";
import { outdoorSky, skyColorAt } from "./environment.ts";

const palette = outdoorSky();
const at = (up: number) => skyColorAt(up, palette, new Color());
const distance = (a: Color, b: Color) => Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b);

describe("skyColorAt", () => {
  it("is the horizon colour level with the eye", () => {
    expect(distance(at(0), palette.horizon)).toBeCloseTo(0);
  });

  it("is the top colour straight up", () => {
    expect(distance(at(1), palette.top)).toBeCloseTo(0);
  });

  it("deepens towards the zenith", () => {
    expect(at(0.6).b - at(0.6).r).toBeGreaterThan(at(0.1).b - at(0.1).r);
  });

  it("is the ground colour straight down", () => {
    expect(distance(at(-1), palette.ground)).toBeCloseTo(0);
  });

  describe("when just below the horizon", () => {
    it("blends horizon into ground", () => {
      const blend = at(-0.05);
      expect(distance(blend, palette.horizon)).toBeGreaterThan(0.01);
      expect(distance(blend, palette.ground)).toBeGreaterThan(0.01);
    });
  });
});
