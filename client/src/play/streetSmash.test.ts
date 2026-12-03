import { describe, expect, it, vi } from "vitest";
import { Vector3 } from "three";
import { adSlotProp, type AdSlot } from "@taxiworld/shared";
import type { Sound } from "../audio/sound.ts";
import type { Particles } from "../render/particles.ts";
import type { StreetLife } from "../render/streetLife.ts";
import type { ComicWords } from "../render/vfx/comicWords.ts";
import { StreetSmash, type SmashingCab } from "./streetSmash.ts";

const billboard: AdSlot = { id: 7, kind: "billboard", position: [0, 0], heading: 0 };
const wall: AdSlot = { id: 8, kind: "wall", position: [0, 0], heading: 0 };
const listener = new Vector3(0, 0, 0);

function cabAt(x: number, own = true): SmashingCab {
  return { source: 3, x, y: 4.5, z: 0, vx: 20, vy: 0, radius: 1, own, traffic: false };
}

function smashRig() {
  const hit = vi.fn();
  const burst = vi.fn();
  const crunch = vi.fn();
  const shake = vi.fn();
  const smash = new StreetSmash({
    streetLife: { items: [] } as unknown as StreetLife,
    groundAt: () => 0,
    sound: { crunch } as unknown as Sound,
    words: { hit } as unknown as ComicWords,
    effects: () => undefined,
    particles: { burst } as unknown as Particles,
    shake,
    vfx: 1,
    shadows: false,
  });
  return { smash, hit, burst, crunch, shake };
}

describe("StreetSmash.shatterSlot", () => {
  describe("with the culprit's own cab", () => {
    it("throws chunks and a burst", () => {
      const { smash, burst } = smashRig();
      smash.shatterSlot(billboard, [cabAt(-1)], 0, listener);
      expect(smash.chunks.count).toBeGreaterThan(20);
      expect(burst).toHaveBeenCalledOnce();
    });

    it("pops a smash word at the slot", () => {
      const { smash, hit } = smashRig();
      smash.shatterSlot(billboard, [cabAt(-1)], 2, listener);
      expect(hit).toHaveBeenCalledWith(
        expect.objectContaining({ kind: "smash", seed: adSlotProp(7), source: 3, own: true }),
        2,
      );
    });

    it("crunches and shakes the camera", () => {
      const { smash, crunch, shake } = smashRig();
      smash.shatterSlot(billboard, [cabAt(-1)], 0, listener);
      expect(crunch).toHaveBeenCalledWith("metal", 1);
      expect(shake).toHaveBeenCalled();
    });
  });

  describe("without a cab nearby", () => {
    it("breaks with no word", () => {
      const { smash, hit } = smashRig();
      smash.shatterSlot(billboard, [cabAt(200)], 0, listener);
      expect(smash.chunks.count).toBeGreaterThan(0);
      expect(hit).not.toHaveBeenCalled();
    });
  });

  describe("with a wall mural", () => {
    it("does nothing", () => {
      const { smash, hit, burst } = smashRig();
      smash.shatterSlot(wall, [cabAt(-1)], 0, listener);
      expect(smash.chunks.count).toBe(0);
      expect([hit, burst].every((spy) => spy.mock.calls.length === 0)).toBe(true);
    });
  });
});
