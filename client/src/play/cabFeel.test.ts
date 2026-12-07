import { describe, expect, it, vi } from "vitest";
import type { Sound } from "../audio/sound.ts";
import type { Pose } from "../net/interpolation.ts";
import type { CabFxInput } from "../render/vfx/cabFx.ts";
import { CabFeel } from "./cabFeel.ts";
import type { LevelScene } from "./levelScene.ts";

const DT = 1 / 60;
const pose = { x: 0, y: 0, z: 0, heading: 0 } as Pose;

const cruising: CabFxInput = {
  speed: 20,
  topSpeed: 40,
  drifting: false,
  handbrake: false,
  airborne: false,
  airTime: 0,
  dashCooldown: 0,
  turbo: false,
};

function feelFor(reducedMotion: boolean) {
  const kick = vi.fn();
  const cue = vi.fn();
  const scene = {
    reducedMotion,
    camera: { kick },
    effects: { teleported: vi.fn() },
    words: { hit: vi.fn() },
  } as unknown as LevelScene;
  const sound = { cue, thud: vi.fn() } as unknown as Sound;
  return { feel: new CabFeel(scene, sound), kick, cue };
}

describe("CabFeel boost onset", () => {
  describe("when a dash starts", () => {
    it("kicks the camera once and whooshes", () => {
      const { feel, kick, cue } = feelFor(false);
      feel.update(pose, { ...cruising, dashCooldown: 1 }, DT, 0, 0);
      feel.update(pose, { ...cruising, dashCooldown: 0.9 }, DT, 0, 0);
      expect(kick).toHaveBeenCalledTimes(1);
      expect(cue).toHaveBeenCalledWith("whoosh");
    });
  });

  describe("when a nitro boost starts without a dash", () => {
    it("kicks the camera on that frame", () => {
      const { feel, kick, cue } = feelFor(false);
      const fx = feel.update(pose, { ...cruising, turbo: true }, DT, 0, 0);
      expect(fx.onset).toBe(true);
      expect(kick).toHaveBeenCalledTimes(1);
      expect(cue).not.toHaveBeenCalled();
    });

    it("does not kick again while it lasts", () => {
      const { feel, kick } = feelFor(false);
      feel.update(pose, { ...cruising, turbo: true }, DT, 0, 0);
      feel.update(pose, { ...cruising, turbo: true }, DT, 0, 0);
      expect(kick).toHaveBeenCalledTimes(1);
    });
  });

  describe("with reduced motion", () => {
    it("never kicks the camera", () => {
      const { feel, kick, cue } = feelFor(true);
      feel.update(pose, { ...cruising, turbo: true, dashCooldown: 1 }, DT, 0, 0);
      expect(kick).not.toHaveBeenCalled();
      expect(cue).toHaveBeenCalledWith("whoosh");
    });
  });
});
