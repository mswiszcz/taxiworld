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
import { CabFeel } from "./cabFeel.ts";
import type { LevelScene } from "./levelScene.ts";

const DT = 1 / 60;
const pose = { x: 0, y: 0, z: 0, heading: 0 } as Pose;
const cruising: CabFxInput = {
  speed: 10,
  topSpeed: 40,
  drifting: false,
  handbrake: false,
  airborne: false,
  airTime: 0,
  dashCooldown: 0,
  turbo: false,
};

function drive(reducedMotion: boolean) {
  const kick = vi.fn();
  const speedFeel = new SpeedFeel();
  const scene = {
    reducedMotion,
    camera: { kick },
    effects: { teleported: vi.fn() },
    words: { hit: vi.fn() },
    stage: {
      driveSpeedFeel: (share: number, boost: boolean, dt: number, reduced: boolean) => {
        speedFeel.update(share, boost, dt, reduced);
        return speedFeel.grade;
      },
    },
  } as unknown as LevelScene;
  const feel = new CabFeel(scene, { cue: vi.fn(), thud: vi.fn() } as unknown as Sound);
  const effects = new CabEffects(
    selectQuality({ coarsePointer: false, memoryGb: 16, cores: 8 }),
    new Particles(undefined, mulberry32(1)),
    mulberry32(1),
    reducedMotion,
  );
  const camera = new PerspectiveCamera();
  return {
    kick,
    step(input: CabFxInput) {
      const fx = feel.update(pose, input, DT, 0, 0);
      effects.update(pose, fx, DT, camera, 900);
      const cues = feel.boostCues(fx, input.speed / input.topSpeed, DT);
      return { fx, cues, pop: effects.flamePop, blur: speedFeel.blur };
    },
  };
}

describe("boost onset", () => {
  beforeEach(() => {
    const context = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
    vi.stubGlobal("document", { createElement: () => ({ getContext: () => context }) });
  });

  afterEach(() => vi.unstubAllGlobals());

  describe("with a dash", () => {
    const dash = { ...cruising, dashCooldown: 1 };

    it("starts every cue on the frame it starts", () => {
      const { step, kick } = drive(false);
      const first = step(dash);
      expect(kick).toHaveBeenCalledTimes(1);
      expect(first.pop).toBe(1);
      expect(first.cues.hudBoost).toBe(true);
      expect(first.cues.grade).toBeGreaterThan(0);
      expect(first.cues.speedLines).toBeCloseTo(0.7);
      expect(first.blur).toBeGreaterThan(0);
    });

    it("lets the pop and the kick pass after the first frame", () => {
      const { step, kick } = drive(false);
      step(dash);
      const second = step(dash);
      expect(kick).toHaveBeenCalledTimes(1);
      expect(second.pop).toBeLessThan(1);
    });
  });

  describe("with a nitro boost", () => {
    const nitro = { ...cruising, turbo: true };

    it("starts every cue on the frame it starts", () => {
      const { step, kick } = drive(false);
      const first = step(nitro);
      expect(kick).toHaveBeenCalledTimes(1);
      expect(first.pop).toBe(1);
      expect(first.cues.hudBoost).toBe(true);
      expect(first.cues.grade).toBeGreaterThan(0);
      expect(first.cues.speedLines).toBe(1);
      expect(first.blur).toBeGreaterThan(0);
    });

    it("takes the lines and the grade up in about 0.2 s", () => {
      const { step } = drive(false);
      let seen = step(nitro);
      for (let frame = 1; frame < 12; frame++) seen = step(nitro);
      expect(seen.cues.grade).toBe(1);
      expect(seen.cues.speedLines).toBe(1);
    });

    it("kicks again for a nitro used during a dash", () => {
      const { step, kick } = drive(false);
      step({ ...cruising, dashCooldown: 1 });
      step({ ...cruising, dashCooldown: 0.9 });
      step({ ...cruising, dashCooldown: 0.8, turbo: true });
      expect(kick).toHaveBeenCalledTimes(2);
    });
  });

  describe("when the boost ends", () => {
    it("fades the lines and the class out with the grade, without a step", () => {
      const { step } = drive(false);
      for (let frame = 0; frame < 60; frame++) step({ ...cruising, turbo: true });
      const trail = [step(cruising)];
      for (let frame = 0; frame < 70; frame++) trail.push(step(cruising));
      expect(trail[0]!.cues.speedLines).toBeGreaterThan(0.9);
      const steps = trail.slice(1).map((now, i) => trail[i]!.cues.speedLines - now.cues.speedLines);
      expect(Math.max(...steps)).toBeLessThan(0.05);
      expect(trail[0]!.cues.hudBoost).toBe(true);
      expect(trail.at(-1)!.cues).toMatchObject({ speedLines: 0, hudBoost: false });
    });
  });

  describe("with reduced motion", () => {
    it("fires no kick, no pop and no colour pulse", () => {
      const { step, kick } = drive(true);
      const seen = step({ ...cruising, turbo: true });
      expect(kick).not.toHaveBeenCalled();
      expect(seen.pop).toBe(0);
      expect(seen.cues.grade).toBe(0);
      expect(seen.blur).toBe(0);
    });
  });
});
