import { describe, expect, it } from "vitest";
import {
  MixEnvelope,
  type DriveState,
  type MusicScene,
  nextSong,
  OPEN_CUTOFF,
  PANIC_ENTER_SECONDS,
  PANIC_EXIT_SECONDS,
  panicState,
  songRole,
} from "./musicDirector.ts";

const cruising: DriveState = { throttle: 0, speedRatio: 0, airborne: false, boosting: false };
const flatOut: DriveState = { throttle: 1, speedRatio: 1, airborne: false, boosting: false };

describe("songRole", () => {
  describe("when the scene is the menu", () => {
    it("picks the menu role", () => {
      expect(songRole("menu")).toBe("menu");
    });
  });

  describe("when the scene is a shift or school run", () => {
    it.each<MusicScene>(["shift", "school"])("picks the shift role for %s", (scene) => {
      expect(songRole(scene)).toBe("shift");
    });
  });

  describe("when the scene has no song", () => {
    it.each<MusicScene>(["results", "silent"])("picks no role for %s", (scene) => {
      expect(songRole(scene)).toBeUndefined();
    });
  });
});

describe("nextSong", () => {
  describe("when the pool is empty", () => {
    it("picks nothing", () => {
      expect(nextSong([], undefined, () => 0)).toBeUndefined();
    });
  });

  describe("when the pool has one song", () => {
    it("repeats it even when it was last", () => {
      expect(nextSong(["theme-a"], "theme-a", () => 0.5)).toBe("theme-a");
    });
  });

  describe("when the pool has two songs and one was last", () => {
    it("picks the other one", () => {
      expect(nextSong(["theme-a", "theme-b"], "theme-a", () => 0)).toBe("theme-b");
      expect(nextSong(["theme-a", "theme-b"], "theme-b", () => 0)).toBe("theme-a");
    });
  });

  describe("when the pool has three songs and one was last", () => {
    it("never picks the last song", () => {
      const pool = ["a", "b", "c"];
      const picks = [0, 0.2, 0.4, 0.6, 0.8, 0.999999].map((r) => nextSong(pool, "b", () => r));
      expect(picks).not.toContain("b");
    });
  });

  describe("when the last song is not in the pool", () => {
    it("picks from the whole pool", () => {
      expect(nextSong(["a", "b"], "gone", () => 0)).toBe("a");
      expect(nextSong(["a", "b"], "gone", () => 0.6)).toBe("b");
    });
  });

  describe("when random returns the edge values", () => {
    it("picks the first candidate at zero", () => {
      expect(nextSong(["a", "b", "c"], undefined, () => 0)).toBe("a");
    });

    it("picks the last candidate just below one", () => {
      expect(nextSong(["a", "b", "c"], undefined, () => 0.999999)).toBe("c");
    });

    it("clamps to the last candidate at one", () => {
      expect(nextSong(["a", "b", "c"], undefined, () => 1)).toBe("c");
    });

    it("clamps to the last candidate at one without last", () => {
      expect(nextSong(["a", "b"], "a", () => 1)).toBe("b");
    });
  });
});

describe("panicState", () => {
  describe("when no time is left on the clock", () => {
    it("is not panic when the clock is undefined", () => {
      expect(panicState(false, undefined)).toBe(false);
      expect(panicState(true, undefined)).toBe(false);
    });

    it("keeps the prior state at zero", () => {
      expect(panicState(false, 0)).toBe(false);
      expect(panicState(true, 0)).toBe(true);
      expect(panicState(true, -1)).toBe(true);
    });
  });

  describe("when entering panic from calm", () => {
    it("enters at the enter threshold", () => {
      expect(panicState(false, PANIC_ENTER_SECONDS)).toBe(true);
    });

    it("stays calm just above the enter threshold", () => {
      expect(panicState(false, 10.01)).toBe(false);
    });
  });

  describe("when already in panic", () => {
    it("stays in panic at 12 seconds", () => {
      expect(panicState(true, 12)).toBe(true);
    });

    it("stays in panic at the exit threshold", () => {
      expect(panicState(true, PANIC_EXIT_SECONDS)).toBe(true);
    });

    it("leaves panic just above the exit threshold", () => {
      expect(panicState(true, 15.01)).toBe(false);
    });
  });
});

describe("MixEnvelope", () => {
  describe("when there is no drive state and nothing happened", () => {
    it("holds the open mix", () => {
      expect(new MixEnvelope().update(0.016, undefined, false)).toEqual({
        gain: 1,
        cutoff: OPEN_CUTOFF,
      });
    });
  });

  describe("when driving at full throttle at full speed", () => {
    it("dips the gain by the throttle dip", () => {
      expect(new MixEnvelope().update(0.016, flatOut, false).gain).toBeCloseTo(0.71);
    });
  });

  describe("when throttle is reversed", () => {
    it("treats negative throttle as no dip", () => {
      const reverse = { ...flatOut, throttle: -1 };
      expect(new MixEnvelope().update(0.016, reverse, false).gain).toBe(1);
    });
  });

  describe("when throttle is held but the car is stopped", () => {
    it("treats a zero speed ratio as no dip", () => {
      const stopped = { ...flatOut, speedRatio: 0 };
      expect(new MixEnvelope().update(0.016, stopped, false).gain).toBe(1);
    });
  });

  describe("when boosting", () => {
    it("lifts the gain", () => {
      const boost = { ...cruising, boosting: true };
      expect(new MixEnvelope().update(0.016, boost, false).gain).toBeCloseTo(1.19);
    });
  });

  describe("when airborne", () => {
    it("muffles the cutoff", () => {
      const air = { ...cruising, airborne: true };
      expect(new MixEnvelope().update(0.016, air, false).cutoff).toBe(800);
    });
  });

  describe("when an impact is below the minimum", () => {
    it("keeps the open mix", () => {
      const envelope = new MixEnvelope();
      envelope.impact(0.2);
      expect(envelope.update(0.016, undefined, false)).toEqual({ gain: 1, cutoff: OPEN_CUTOFF });
    });
  });

  describe("when an impact is above the minimum", () => {
    it("drops the mix while the hit holds", () => {
      const envelope = new MixEnvelope();
      envelope.impact(0.8);
      expect(envelope.update(0.1, undefined, false)).toEqual({ gain: 0.63, cutoff: 1200 });
    });

    it("returns the open mix after the hold", () => {
      const envelope = new MixEnvelope();
      envelope.impact(0.8);
      expect(envelope.update(0.4, undefined, false)).toEqual({ gain: 1, cutoff: OPEN_CUTOFF });
    });

    it("still holds just before the hold ends", () => {
      const envelope = new MixEnvelope();
      envelope.impact(0.8);
      expect(envelope.update(0.39, undefined, false).gain).toBeCloseTo(0.63);
    });
  });

  describe("when an impact is not a finite number", () => {
    it.each([NaN, Infinity, -Infinity])("ignores %s", (strength) => {
      const envelope = new MixEnvelope();
      envelope.impact(strength);
      expect(envelope.update(0.016, undefined, false)).toEqual({ gain: 1, cutoff: OPEN_CUTOFF });
    });
  });

  describe("when a spin happens", () => {
    it("holds the hit longer than an impact", () => {
      const envelope = new MixEnvelope();
      envelope.spin();
      expect(envelope.update(0.5, undefined, false).gain).toBeCloseTo(0.63);
      expect(envelope.update(0.5, undefined, false).gain).toBe(1);
    });
  });

  describe("when an impact lands during a spin", () => {
    it("does not shorten the spin", () => {
      const envelope = new MixEnvelope();
      envelope.spin();
      envelope.impact(0.8);
      expect(envelope.update(0.5, undefined, false).gain).toBeCloseTo(0.63);
    });
  });

  describe("when the time step is negative", () => {
    it("does not extend the hit", () => {
      const envelope = new MixEnvelope();
      envelope.impact(0.8);
      envelope.update(-5, undefined, false);
      expect(envelope.update(0.4, undefined, false)).toEqual({ gain: 1, cutoff: OPEN_CUTOFF });
    });
  });

  describe("when paused", () => {
    it("muffles the cutoff", () => {
      expect(new MixEnvelope().update(0.016, undefined, true)).toEqual({
        gain: 1,
        cutoff: 1500,
      });
    });
  });

  describe("when airborne and paused", () => {
    it("takes the lower cutoff", () => {
      const air = { ...cruising, airborne: true };
      expect(new MixEnvelope().update(0.016, air, true).cutoff).toBe(800);
    });
  });

  describe("when drive values are not finite", () => {
    it("treats NaN throttle as no dip", () => {
      const broken = { ...flatOut, throttle: NaN };
      expect(new MixEnvelope().update(0.016, broken, false).gain).toBe(1);
    });

    it("treats NaN speed ratio as no dip", () => {
      const broken = { ...flatOut, speedRatio: NaN };
      expect(new MixEnvelope().update(0.016, broken, false).gain).toBe(1);
    });
  });
});
