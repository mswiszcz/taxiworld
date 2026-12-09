import { describe, expect, it } from "vitest";
import { AdaptiveDpr } from "./adaptiveDpr.ts";

function controller(
  overrides: Partial<ConstructorParameters<typeof AdaptiveDpr>[0]> = {},
): AdaptiveDpr {
  return new AdaptiveDpr({
    maxDpr: 2,
    minDpr: 0.75,
    targetMs: 10,
    cooldownFrames: 30,
    ...overrides,
  });
}

function feed(dpr: AdaptiveDpr, ms: number, count: number): (number | undefined)[] {
  return Array.from({ length: count }, () => dpr.sample(ms));
}

const hot = 20;
const neutral = 10;
const cool = 5;

describe("AdaptiveDpr", () => {
  describe("when constructed", () => {
    it("starts at the maximum DPR", () => {
      expect(controller().dpr).toBe(2);
    });

    it("never starts below the minimum DPR", () => {
      expect(controller({ maxDpr: 0.5 }).dpr).toBe(0.75);
    });
  });

  describe("when samples are invalid", () => {
    it("ignores non-finite and non-positive frame times", () => {
      const dpr = controller({ cooldownFrames: 1 });
      for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 0, -1]) {
        expect(dpr.sample(bad)).toBeUndefined();
      }
      expect(dpr.dpr).toBe(2);
      expect(feed(dpr, hot, 29).at(-1)).toBeUndefined();
      expect(dpr.sample(hot)).toBe(1.85);
    });
  });

  describe("when frames run hot", () => {
    it("steps down once the window is full", () => {
      const dpr = controller();
      const results = feed(dpr, hot, 30);
      expect(results.slice(0, 29)).toEqual(new Array(29).fill(undefined));
      expect(results.at(-1)).toBe(1.85);
      expect(dpr.dpr).toBe(1.85);
    });

    it("waits for the cooldown between steps", () => {
      const dpr = controller({ cooldownFrames: 45 });
      expect(feed(dpr, hot, 30).at(-1)).toBeUndefined();
      expect(feed(dpr, hot, 14).at(-1)).toBeUndefined();
      expect(dpr.sample(hot)).toBe(1.85);
      expect(feed(dpr, hot, 44).at(-1)).toBeUndefined();
      expect(dpr.sample(hot)).toBe(1.7);
    });

    it("uses a custom step down", () => {
      const dpr = controller({ stepDown: 0.3 });
      expect(feed(dpr, hot, 30).at(-1)).toBe(1.7);
    });

    it("clamps at the minimum DPR", () => {
      const dpr = controller({ maxDpr: 1, minDpr: 0.75, stepDown: 0.15 });
      expect(feed(dpr, hot, 30).at(-1)).toBe(0.85);
      expect(feed(dpr, hot, 30).at(-1)).toBe(0.75);
      expect(feed(dpr, hot, 30).at(-1)).toBeUndefined();
      expect(dpr.dpr).toBe(0.75);
    });
  });

  describe("when frames run cool at the maximum", () => {
    it("never steps above the maximum", () => {
      const dpr = controller();
      feed(dpr, cool, 90);
      expect(dpr.dpr).toBe(2);
    });
  });

  describe("when frames run cool below the maximum", () => {
    function steppedDown(): AdaptiveDpr {
      const dpr = controller();
      feed(dpr, hot, 30);
      return dpr;
    }

    it("needs two cool windows before stepping up", () => {
      const dpr = steppedDown();
      expect(feed(dpr, cool, 30).at(-1)).toBeUndefined();
      expect(dpr.dpr).toBe(1.85);
      expect(feed(dpr, cool, 30).at(-1)).toBe(1.9);
      expect(dpr.dpr).toBe(1.9);
    });

    it("uses a custom step up", () => {
      const dpr = controller({ stepUp: 0.2 });
      feed(dpr, hot, 30);
      feed(dpr, cool, 30);
      expect(feed(dpr, cool, 30).at(-1)).toBe(2);
    });

    it("forgets a cool window after a neutral window", () => {
      const dpr = steppedDown();
      feed(dpr, cool, 30);
      expect(feed(dpr, neutral, 30).at(-1)).toBeUndefined();
      // The ring still holds neutral samples, so a full cool window follows.
      expect(feed(dpr, cool, 30).at(-1)).toBeUndefined();
      expect(dpr.dpr).toBe(1.85);
      expect(feed(dpr, cool, 30).at(-1)).toBe(1.9);
    });

    it("forgets a cool window after a hot window", () => {
      const dpr = steppedDown();
      feed(dpr, cool, 30);
      expect(feed(dpr, hot, 30).at(-1)).toBe(1.7);
      expect(feed(dpr, cool, 30).at(-1)).toBeUndefined();
      expect(feed(dpr, cool, 30).at(-1)).toBe(1.75);
    });
  });

  describe("when frames are near target", () => {
    it("holds the DPR steady", () => {
      const dpr = controller();
      expect(feed(dpr, neutral, 90).every((value) => value === undefined)).toBe(true);
      expect(dpr.dpr).toBe(2);
    });
  });

  describe("when the p95 is computed", () => {
    it("steps down on two hot outliers in thirty", () => {
      const dpr = controller({ cooldownFrames: 1 });
      feed(dpr, neutral, 28);
      expect(dpr.sample(hot)).toBeUndefined();
      expect(dpr.sample(hot)).toBe(1.85);
    });

    it("ignores a single hot outlier in thirty", () => {
      const dpr = controller({ cooldownFrames: 31 });
      feed(dpr, neutral, 29);
      dpr.sample(hot);
      expect(dpr.sample(neutral)).toBeUndefined();
      expect(dpr.dpr).toBe(2);
    });
  });

  describe("when reset", () => {
    it("restores the maximum and clears the window", () => {
      const dpr = controller();
      feed(dpr, hot, 30);
      expect(dpr.dpr).toBe(1.85);
      dpr.reset();
      expect(dpr.dpr).toBe(2);
      expect(feed(dpr, hot, 29).at(-1)).toBeUndefined();
      expect(feed(dpr, hot, 1).at(-1)).toBe(1.85);
    });

    it("accepts a new maximum", () => {
      const dpr = controller();
      feed(dpr, hot, 30);
      dpr.reset(1.25);
      expect(dpr.dpr).toBe(1.25);
    });

    it("clears a cool streak", () => {
      const dpr = controller({ maxDpr: 1.5 });
      feed(dpr, hot, 30);
      feed(dpr, cool, 30);
      dpr.reset();
      feed(dpr, hot, 30);
      expect(feed(dpr, cool, 30).at(-1)).toBeUndefined();
      expect(dpr.dpr).toBe(1.35);
    });
  });
});
