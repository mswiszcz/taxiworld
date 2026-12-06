import { mulberry32 } from "@taxiworld/shared";
import { PerspectiveCamera } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Particles } from "../particles.ts";
import { selectQuality } from "../quality.ts";
import { CabEffects } from "./cabEffects.ts";
import type { CabFx } from "./cabFx.ts";

const STEP = 1 / 60;

const drifting: CabFx = {
  smokeRate: 34,
  skidding: true,
  dashed: false,
  landedAfter: 0,
  boost: false,
  streaks: 0,
  speedLines: 0,
};

const landing: CabFx = { ...drifting, smokeRate: 0, skidding: false, landedAfter: 1 };

const pose = { x: 0, y: 0, z: 0, heading: 0 };

function smokeAfter(reducedMotion: boolean, fx: CabFx, seconds: number): number {
  const camera = new PerspectiveCamera();
  camera.position.set(0, 20, 20);
  const effects = new CabEffects(
    selectQuality({ coarsePointer: false, memoryGb: 16, cores: 8 }),
    new Particles(undefined, mulberry32(1)),
    mulberry32(1),
    reducedMotion,
  );
  for (let t = 0; t < seconds; t += STEP) effects.update(pose, fx, STEP, camera, 900);
  return effects.count;
}

describe("CabEffects smoke", () => {
  beforeEach(() => {
    const context = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
    vi.stubGlobal("document", {
      createElement: () => ({ getContext: () => context }),
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  describe("when drifting", () => {
    it("trails clumps behind the cab", () => {
      expect(smokeAfter(false, drifting, 0.5)).toBeGreaterThan(0);
    });
  });

  describe("with reduced motion", () => {
    it("makes fewer tyre clumps", () => {
      const calm = smokeAfter(true, drifting, 0.5);
      expect(calm).toBeGreaterThan(0);
      expect(calm).toBeLessThan(smokeAfter(false, drifting, 0.5));
    });

    it("makes a smaller landing ring", () => {
      const calm = smokeAfter(true, landing, STEP);
      expect(calm).toBeGreaterThan(0);
      expect(calm).toBeLessThan(smokeAfter(false, landing, STEP));
    });
  });
});
