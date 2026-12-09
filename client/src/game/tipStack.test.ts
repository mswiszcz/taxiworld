import { describe, expect, it } from "vitest";
import { COMBO_WINDOW, ComboMeter, TIP_LIFETIME, TipStack } from "./tipStack.ts";

const panel = (key: string, value = "+£1.00", combo = 1) => ({
  key,
  title: key.toUpperCase(),
  value,
  combo,
});

describe("TipStack", () => {
  it("stacks different tips in order", () => {
    const stack = new TipStack();
    stack.push(panel("drift"), 0);
    stack.push(panel("air"), 0.1);
    expect(stack.entries.map((entry) => entry.key)).toEqual(["drift", "air"]);
  });

  describe("when the same tip repeats", () => {
    it("updates the newest panel in place", () => {
      const stack = new TipStack();
      const first = stack.push(panel("drift"), 0);
      const again = stack.push(panel("drift", "+£3.00", 2), 1);
      expect(again.id).toBe(first.id);
      expect(stack.entries).toHaveLength(1);
      expect(stack.entries[0]).toMatchObject({ value: "+£3.00", combo: 2, born: 1 });
    });
  });

  describe("when over the limit", () => {
    it("drops the oldest panel", () => {
      const stack = new TipStack(2);
      stack.push(panel("drift"), 0);
      stack.push(panel("air"), 0);
      stack.push(panel("smash"), 0);
      expect(stack.entries.map((entry) => entry.key)).toEqual(["air", "smash"]);
    });
  });

  describe("when panels age out", () => {
    it("prunes them and reports a change", () => {
      const stack = new TipStack();
      stack.push(panel("drift"), 0);
      stack.push(panel("air"), 1);
      expect(stack.prune(TIP_LIFETIME + 0.5)).toBe(true);
      expect(stack.entries.map((entry) => entry.key)).toEqual(["air"]);
    });

    it("reports no change while fresh", () => {
      const stack = new TipStack();
      stack.push(panel("drift"), 0);
      expect(stack.prune(0.5)).toBe(false);
    });

    it("starts a new panel for an expired repeat", () => {
      const stack = new TipStack();
      const first = stack.push(panel("drift"), 0);
      expect(stack.push(panel("drift"), TIP_LIFETIME + 1).id).not.toBe(first.id);
    });
  });
});

describe("ComboMeter", () => {
  it("shows a combo above one", () => {
    const meter = new ComboMeter();
    meter.record(3, 10);
    expect(meter.shown(11)).toBe(3);
  });

  describe("with a single tip", () => {
    it("shows nothing", () => {
      const meter = new ComboMeter();
      meter.record(1, 10);
      expect(meter.shown(10)).toBe(0);
    });
  });

  describe("when the window passes", () => {
    it("hides the combo", () => {
      const meter = new ComboMeter();
      meter.record(4, 10);
      expect(meter.shown(10 + COMBO_WINDOW)).toBe(0);
    });
  });

  describe("when reset", () => {
    it("hides the combo at once", () => {
      const meter = new ComboMeter();
      meter.record(4, 10);
      meter.reset();
      expect(meter.shown(10.5)).toBe(0);
      expect(meter.remaining(10.5)).toBe(0);
    });
  });

  describe("remaining fuse fraction", () => {
    it("decays linearly from 1 at record to 0 at window expiry", () => {
      const meter = new ComboMeter();
      meter.record(3, 10);
      expect(meter.remaining(10)).toBe(1);
      expect(meter.remaining(10 + COMBO_WINDOW / 2)).toBeCloseTo(0.5);
      expect(meter.remaining(10 + COMBO_WINDOW)).toBe(0);
      expect(meter.remaining(10 + COMBO_WINDOW + 1)).toBe(0);
    });
  });
});
