import { describe, expect, it } from "vitest";
import { COMBO_WINDOW, comboTierOf, ComboMeter, TIP_LIFETIME, TipStack } from "./tipStack.ts";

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

  describe("combo tiers", () => {
    it("maps combo counts to none, warm, fire, overdrive, and unstoppable", () => {
      expect(comboTierOf(1)).toBe("none");
      expect(comboTierOf(2)).toBe("warm");
      expect(comboTierOf(4)).toBe("warm");
      expect(comboTierOf(5)).toBe("fire");
      expect(comboTierOf(7)).toBe("fire");
      expect(comboTierOf(8)).toBe("overdrive");
      expect(comboTierOf(10)).toBe("overdrive");
      expect(comboTierOf(11)).toBe("unstoppable");
      expect(comboTierOf(16)).toBe("unstoppable");
    });

    it("returns a tier only when escalating into a higher tier and resets cleanly", () => {
      const meter = new ComboMeter();
      expect(meter.record(1, 10)).toBeNull();
      expect(meter.record(2, 11)).toBe("warm");
      expect(meter.record(3, 12)).toBeNull();
      expect(meter.record(5, 13)).toBe("fire");
      // Even if the 3s HUD window ticks out, 5 -> 6 does not re-trigger fire
      expect(meter.record(6, 13 + COMBO_WINDOW + 0.5)).toBeNull();
      expect(meter.record(8, 17)).toBe("overdrive");
      expect(meter.record(11, 18)).toBe("unstoppable");

      meter.reset();
      expect(meter.record(5, 19)).toBe("fire");
    });
  });
});
