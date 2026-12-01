import { Texture, type BufferAttribute } from "three";
import { describe, expect, it, vi } from "vitest";
import { Particles } from "./particles.ts";

vi.mock("./textures.ts", () => ({ radialTexture: () => new Texture() }));

const STEP = 1 / 60;
const at = { x: 10, y: 2, z: -5 };

function glowAfterStep(eye?: { x: number; y: number; z: number }): number {
  const particles = new Particles(4);
  particles.emit(at.x, at.y, at.z, 0, 0, 0, "#ffffff", 1);
  particles.update(STEP, eye);
  return particles.points.geometry.getAttribute("color").getX(0);
}

describe("Particles near the camera", () => {
  describe("when the camera sits on a spark", () => {
    it("draws it dark", () => {
      expect(glowAfterStep({ ...at, x: at.x + 0.5 })).toBe(0);
    });
  });

  describe("when the camera is a few metres away", () => {
    it("keeps the full glow", () => {
      expect(glowAfterStep({ ...at, x: at.x + 4 })).toBeCloseTo(glowAfterStep());
    });
  });

  describe("when the camera is at the fade edge", () => {
    it("dims the glow part way", () => {
      const glow = glowAfterStep({ ...at, x: at.x + 2 });
      expect(glow).toBeGreaterThan(0);
      expect(glow).toBeLessThan(glowAfterStep());
    });
  });
});

describe("Particles uploads", () => {
  const versions = (particles: Particles): number[] =>
    ["position", "color"].map(
      (name) => (particles.points.geometry.getAttribute(name) as BufferAttribute).version,
    );

  describe("when nothing is alive", () => {
    it("uploads nothing", () => {
      const particles = new Particles(4);
      particles.update(STEP);
      expect(versions(particles)).toEqual([0, 0]);
    });
  });

  describe("when a spark is emitted", () => {
    it("uploads on the next update", () => {
      const particles = new Particles(4);
      particles.emit(at.x, at.y, at.z, 0, 0, 0, "#ffffff", 1);
      particles.update(STEP);
      expect(versions(particles)).toEqual([1, 1]);
    });
  });

  describe("when the last spark dies", () => {
    it("clears it once, then idles", () => {
      const particles = new Particles(4);
      particles.emit(at.x, at.y, at.z, 0, 0, 0, "#ffffff", STEP / 2);
      particles.update(STEP);
      particles.update(STEP);
      expect(particles.points.geometry.getAttribute("color").getX(0)).toBe(0);
      expect(versions(particles)).toEqual([1, 1]);
    });
  });
});
