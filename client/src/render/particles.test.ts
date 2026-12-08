import { mulberry32 } from "@taxiworld/shared";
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

describe("Particles drawing", () => {
  describe("without sparks", () => {
    it("is not drawn", () => {
      const particles = new Particles(4);
      particles.update(STEP);
      expect(particles.points.visible).toBe(false);
    });
  });

  describe("when emitted before the frame's update", () => {
    it("is already drawn", () => {
      const particles = new Particles(4);
      particles.emit(at.x, at.y, at.z, 0, 0, 0, "#ffffff", 1);
      expect(particles.points.visible).toBe(true);
    });
  });

  describe("when sparks live", () => {
    it("is drawn until the last one dies", () => {
      const particles = new Particles(4);
      particles.emit(at.x, at.y, at.z, 0, 0, 0, "#ffffff", STEP * 1.5);
      particles.update(STEP);
      expect(particles.points.visible).toBe(true);
      particles.update(STEP);
      expect(particles.points.visible).toBe(false);
    });
  });
});

describe("Particles bursts", () => {
  function burstPositions(seed: number): number[] {
    const particles = new Particles(16, mulberry32(seed));
    particles.burst(0, 0, 0, 8, ["#ffffff"], 6, 1);
    particles.update(STEP);
    return [...(particles.points.geometry.getAttribute("position").array as Float32Array)];
  }

  describe("with the same seed", () => {
    it("repeats exactly", () => {
      expect(burstPositions(7)).toEqual(burstPositions(7));
    });
  });

  describe("with another seed", () => {
    it("scatters differently", () => {
      expect(burstPositions(7)).not.toEqual(burstPositions(8));
    });
  });
});

describe("Particles.expire", () => {
  it("darkens every spark next update", () => {
    const particles = new Particles(4);
    particles.emit(at.x, at.y, at.z, 0, 0, 0, "#ffffff", 5);
    particles.update(STEP);
    particles.expire();
    particles.update(STEP);
    expect(particles.count).toBe(0);
    expect(particles.points.geometry.getAttribute("color").getX(0)).toBe(0);
  });
});

describe("Particles draw range", () => {
  const spark = (particles: Particles, life: number): void =>
    particles.emit(0, 0, 0, 0, 0, 0, "#ffffff", life);

  describe("when few particles live in a big pool", () => {
    it("draws only up to the last live one", () => {
      const particles = new Particles(1000);
      spark(particles, 1);
      spark(particles, 1);
      particles.update(STEP);
      expect(particles.points.geometry.drawRange.count).toBe(2);
    });
  });

  describe("when the last particle dies", () => {
    it("shrinks the range to what is left", () => {
      const particles = new Particles(1000);
      spark(particles, 1);
      spark(particles, 0.05);
      particles.update(STEP);
      particles.update(0.1);
      expect(particles.points.geometry.drawRange.count).toBe(1);
    });
  });

  describe("when emitted before the update", () => {
    it("is already inside the range", () => {
      const particles = new Particles(1000);
      spark(particles, 1);
      expect(particles.points.geometry.drawRange.count).toBeGreaterThanOrEqual(1);
    });
  });

  describe("upload ranges", () => {
    it("bounds position and color uploads to active slots rather than full capacity", () => {
      const particles = new Particles(1000);
      spark(particles, 1);
      spark(particles, 1);
      particles.update(STEP);
      const pos = particles.points.geometry.getAttribute("position") as BufferAttribute;
      const col = particles.points.geometry.getAttribute("color") as BufferAttribute;
      expect(pos.updateRanges).toEqual([{ start: 0, count: 6 }]);
      expect(col.updateRanges).toEqual([{ start: 0, count: 6 }]);
    });
  });
});
