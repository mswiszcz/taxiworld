import { describe, expect, it } from "vitest";
import { NITRO } from "@taxiworld/shared";
import { NitroGauge } from "./nitro.ts";

const DT = 1 / 60;
const BELOW_IGNITE = NITRO.igniteMin - 0.01;

describe("NitroGauge", () => {
  describe("when the meter reaches the ignite minimum", () => {
    it("is ready without firing becameReady on first frame", () => {
      const view = new NitroGauge().update(NITRO.igniteMin, false, DT);
      expect(view.ready).toBe(true);
      expect(view.becameReady).toBe(false);
    });

    it("flags becameReady once when crossing from unready back to ready", () => {
      const gauge = new NitroGauge();
      expect(gauge.update(BELOW_IGNITE, false, DT).becameReady).toBe(false);
      expect(gauge.update(NITRO.igniteMin, false, DT).becameReady).toBe(true);
      expect(gauge.update(NITRO.igniteMin + 0.05, false, DT).becameReady).toBe(false);
    });
  });

  describe("when just below the ignite minimum", () => {
    it("is not ready", () => {
      expect(new NitroGauge().update(BELOW_IGNITE, false, DT).ready).toBe(false);
    });

    it("stays ready while burning", () => {
      expect(new NitroGauge().update(BELOW_IGNITE, true, DT).ready).toBe(true);
    });
  });

  describe("when a style event refills nitro", () => {
    it("flags the refill once", () => {
      const gauge = new NitroGauge();
      gauge.update(0.2, false, DT);
      expect(gauge.update(0.2 + NITRO.styleRefill / 2, false, DT).refilled).toBe(true);
      expect(gauge.update(0.2 + NITRO.styleRefill / 2, false, DT).refilled).toBe(false);
    });

    it("fills the bar smoothly", () => {
      const gauge = new NitroGauge();
      gauge.update(0.2, false, DT);
      const view = gauge.update(0.6, false, DT);
      expect(view.shown).toBeGreaterThan(0.2);
      expect(view.shown).toBeLessThan(0.6);
    });
  });

  describe("when regenerating", () => {
    it("does not flag a refill", () => {
      const gauge = new NitroGauge();
      gauge.update(0.5, false, DT);
      expect(gauge.update(0.5 + NITRO.regenPerSecond * DT, false, DT).refilled).toBe(false);
    });
  });

  describe("when a burn drains nitro", () => {
    it("follows the meter down at once", () => {
      const gauge = new NitroGauge();
      gauge.update(1, true, DT);
      const level = 1 - DT / NITRO.burnSeconds;
      expect(gauge.update(level, true, DT).shown).toBeCloseTo(level, 9);
    });
  });
});
