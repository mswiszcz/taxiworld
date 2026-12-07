import { describe, expect, it } from "vitest";
import { SIGNAL_CYCLE, signalAspect, type SignalPlan } from "./signals.ts";

const across: readonly [SignalPlan, SignalPlan] = [
  { offset: 7, group: 0 },
  { offset: 7, group: 1 },
];

const seconds = Array.from({ length: SIGNAL_CYCLE * 4 }, (_, k) => k / 2);

describe("signalAspect", () => {
  describe("with two crossing streets at one junction", () => {
    it("never shows green to both", () => {
      for (const time of seconds) {
        const aspects = across.map((plan) => signalAspect(time, plan));
        expect(aspects.filter((aspect) => aspect === "green").length).toBeLessThanOrEqual(1);
      }
    });

    it("never shows amber while the other street is green or amber", () => {
      for (const time of seconds) {
        const [a, b] = across.map((plan) => signalAspect(time, plan));
        if (a === "amber") expect(b).toBe("red");
        if (b === "amber") expect(a).toBe("red");
      }
    });
  });

  describe("over one cycle", () => {
    it("shows each aspect to each street", () => {
      for (const plan of across) {
        const shown = new Set(seconds.map((time) => signalAspect(time, plan)));
        expect(shown).toEqual(new Set(["red", "amber", "green"]));
      }
    });

    it("turns green to amber to red and back", () => {
      const next = { green: "amber", amber: "red", red: "green" };
      const aspects = seconds.map((time) => signalAspect(time, across[0]));
      aspects.forEach((aspect, i) => {
        const after = aspects[i + 1];
        if (after && after !== aspect) expect(after).toBe(next[aspect]);
      });
    });

    it("repeats", () => {
      for (const time of seconds) {
        expect(signalAspect(time + SIGNAL_CYCLE, across[0])).toBe(signalAspect(time, across[0]));
      }
    });
  });

  describe("with different junction offsets", () => {
    it("does not switch every junction at once", () => {
      const plans = [0, 10, 14, 20].map((offset): SignalPlan => ({ offset, group: 0 }));
      const aspects = new Set(plans.map((plan) => signalAspect(1, plan)));
      expect(aspects.size).toBeGreaterThan(1);
    });
  });

  describe("before time zero", () => {
    it("still returns an aspect", () => {
      expect(["red", "amber", "green"]).toContain(signalAspect(-13.5, across[0]));
    });
  });
});
