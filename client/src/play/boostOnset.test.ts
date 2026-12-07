import { mulberry32 } from "@taxiworld/shared";
import { PerspectiveCamera } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Sound } from "../audio/sound.ts";
import type { Pose } from "../net/interpolation.ts";
import { Particles } from "../render/particles.ts";
import { SpeedFeel } from "../render/post/speedBlur.ts";
import { selectQuality } from "../render/quality.ts";
import { CabEffects } from "../render/vfx/cabEffects.ts";
import type { CabFxInput } from "../render/vfx/cabFx.ts";
import { speedLineLevel } from "../ui/boostTint.ts";
import { CabFeel } from "./cabFeel.ts";
import type { LevelScene } from "./levelScene.ts";

const DT = 1 / 60;
const FRAMES_TO_SEE = 3;
const pose = { x: 0, y: 0, z: 0, heading: 0 } as Pose;
const input: CabFxInput = {
  speed: 30,
  topSpeed: 40,
  drifting: false,
  handbrake: false,
  airborne: false,
  airTime: 0,
  dashCooldown: 0,
  turbo: false,
};

function frameOf(reducedMotion: boolean) {
  const kick = vi.fn();
  const scene = {
    reducedMotion,
    camera: { kick },
    effects: { teleported: vi.fn() },
    words: { hit: vi.fn() },
  } as unknown as LevelScene;
  const feel = new CabFeel(scene, { cue: vi.fn(), thud: vi.fn() } as unknown as Sound);
  const effects = new CabEffects(
    selectQuality({ coarsePointer: false, memoryGb: 16, cores: 8 }),
    new Particles(undefined, mulberry32(1)),
    mulberry32(1),
    reducedMotion,
  );
  const speedFeel = new SpeedFeel();
  const camera = new PerspectiveCamera();
  return {
    kick,
    step(next: CabFxInput) {
      const fx = feel.update(pose, next, DT, 0, 0);
      effects.update(pose, fx, DT, camera, 900);
      speedFeel.update(next.speed / next.topSpeed, fx.boost, DT, reducedMotion);
      return {
        flameCalls: effects.director.report().find((claim) => claim.label === "flame")?.calls,
        grade: speedFeel.grade,
        lines: speedLineLevel(fx.speedLines, speedFeel.grade),
        blur: speedFeel.blur,
        onset: fx.onset,
      };
    },
  };
}

describe("boost onset", () => {
  beforeEach(() => {
    const context = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
    vi.stubGlobal("document", { createElement: () => ({ getContext: () => context }) });
  });

  afterEach(() => vi.unstubAllGlobals());

  describe("on the frame a dash starts", () => {
    it("fires the kick, the grade, the lines and the blur floor together", () => {
      const { step, kick } = frameOf(false);
      const seen = step({ ...input, dashCooldown: 1 });
      expect(seen.onset).toBe(true);
      expect(kick).toHaveBeenCalledTimes(1);
      expect(seen.grade).toBeGreaterThan(0);
      expect(seen.lines).toBeGreaterThan(0);
      expect(seen.blur).toBeGreaterThan(0);
      expect(seen.flameCalls).toBeGreaterThan(0);
    });

    it("has every cue showing within three frames", () => {
      const { step } = frameOf(false);
      let seen = step({ ...input, dashCooldown: 1 });
      for (let frame = 1; frame < FRAMES_TO_SEE; frame++)
        seen = step({ ...input, dashCooldown: 1 });
      expect(seen.grade).toBeGreaterThan(0.2);
      expect(seen.flameCalls).toBeGreaterThan(0);
    });
  });

  describe("on the frame a nitro boost starts", () => {
    it("fires the same cues without a dash", () => {
      const { step, kick } = frameOf(false);
      const seen = step({ ...input, turbo: true });
      expect(kick).toHaveBeenCalledTimes(1);
      expect(seen.grade).toBeGreaterThan(0);
    });
  });

  describe("with reduced motion", () => {
    it("fires no kick and no colour pulse", () => {
      const { step, kick } = frameOf(true);
      const seen = step({ ...input, turbo: true });
      expect(kick).not.toHaveBeenCalled();
      expect(seen.grade).toBe(0);
      expect(seen.blur).toBe(0);
    });
  });

  describe("after the boost ends", () => {
    it("lets the lines fade out over about a second", () => {
      const { step } = frameOf(false);
      for (let i = 0; i < 60; i++) step({ ...input, turbo: true });
      const justAfter = step(input);
      expect(justAfter.lines).toBeGreaterThan(0.5);
      let last = justAfter;
      for (let i = 0; i < 70; i++) last = step(input);
      expect(last.lines).toBe(0);
    });
  });
});
