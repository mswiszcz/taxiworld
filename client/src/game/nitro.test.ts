import { describe, expect, it } from "vitest";
import { NITRO } from "@taxiworld/shared";
import { NITRO_SEGMENTS, NitroGauge, nitroFills } from "./nitro.ts";

const DT = 1 / 60;
const CHARGE = 1 / NITRO_SEGMENTS;

describe("nitroFills", () => {
  it("fills one segment per charge", () => {
    expect(nitroFills(1)).toEqual([1, 1, 1]);
  });

  it("splits a partial charge", () => {
    const fills = nitroFills(CHARGE * 1.5);
    expect(fills[0]).toBe(1);
    expect(fills[1]).toBeCloseTo(0.5, 6);
    expect(fills[2]).toBe(0);
  });

  describe("when empty", () => {
    it("shows no fill", () => {
      expect(nitroFills(0)).toEqual([0, 0, 0]);
    });
  });

  describe("with out-of-range input", () => {
    it("clamps", () => {
      expect(nitroFills(-1)).toEqual([0, 0, 0]);
      expect(nitroFills(2)).toEqual([1, 1, 1]);
    });
  });
});

describe("NitroGauge", () => {
  it("counts whole charges", () => {
    const view = new NitroGauge().update(CHARGE * 2.5, DT);
    expect(view.charges).toBe(2);
    expect(view.ready).toBe(true);
  });

  it("counts an exact charge as ready", () => {
    expect(new NitroGauge().update(1 / 3, DT).ready).toBe(true);
  });

  describe("when below one charge", () => {
    it("is not ready", () => {
      const view = new NitroGauge().update(CHARGE * 0.9, DT);
      expect(view.ready).toBe(false);
      expect(view.charges).toBe(0);
    });
  });

  describe("when a tip refills nitro", () => {
    it("flags the refill once", () => {
      const gauge = new NitroGauge();
      gauge.update(0.2, DT);
      expect(gauge.update(0.2 + NITRO.tipRefill, DT).refilled).toBe(true);
      expect(gauge.update(0.2 + NITRO.tipRefill, DT).refilled).toBe(false);
    });

    it("fills the bar smoothly", () => {
      const gauge = new NitroGauge();
      gauge.update(0.2, DT);
      const view = gauge.update(0.6, DT);
      expect(view.shown).toBeGreaterThan(0.2);
      expect(view.shown).toBeLessThan(0.6);
    });
  });

  describe("when regenerating", () => {
    it("does not flag a refill", () => {
      const gauge = new NitroGauge();
      gauge.update(0.5, DT);
      expect(gauge.update(0.5 + NITRO.regenPerSecond * DT, DT).refilled).toBe(false);
    });
  });

  describe("when a dash spends nitro", () => {
    it("drops at once", () => {
      const gauge = new NitroGauge();
      gauge.update(1, DT);
      expect(gauge.update(1 - CHARGE, DT).shown).toBeCloseTo(1 - CHARGE, 9);
    });
  });
});
