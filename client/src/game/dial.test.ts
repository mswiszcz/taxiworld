import { describe, expect, it } from "vitest";
import {
  DIAL_START_DEGREES,
  DIAL_SWEEP_DEGREES,
  arcPath,
  dialFraction,
  dialMaxMph,
  dialTicks,
  needleDegrees,
  toMph,
} from "./dial.ts";

describe("toMph", () => {
  it("converts m/s to whole mph", () => {
    expect(toMph(10)).toBe(22);
  });

  describe("when reversing", () => {
    it("shows positive speed", () => {
      expect(toMph(-10)).toBe(22);
    });
  });
});

describe("dialMaxMph", () => {
  it("rounds top speed up to 20 mph", () => {
    expect(dialMaxMph(38 * 1.25)).toBe(120);
  });

  describe("with a standing car", () => {
    it("keeps one step of scale", () => {
      expect(dialMaxMph(0)).toBe(20);
    });
  });
});

describe("dialFraction", () => {
  it("maps speed onto the scale", () => {
    expect(dialFraction(60, 120)).toBe(0.5);
  });

  describe("when over the scale", () => {
    it("pins at full", () => {
      expect(dialFraction(150, 120)).toBe(1);
    });
  });

  describe("without a scale", () => {
    it("rests at zero", () => {
      expect(dialFraction(50, 0)).toBe(0);
    });
  });
});

describe("needleDegrees", () => {
  it("starts at the dial start", () => {
    expect(needleDegrees(0)).toBe(DIAL_START_DEGREES);
  });

  it("sweeps to the dial end", () => {
    expect(needleDegrees(1)).toBe(DIAL_START_DEGREES + DIAL_SWEEP_DEGREES);
  });

  describe("with an out-of-range fraction", () => {
    it("clamps to the sweep", () => {
      expect(needleDegrees(-1)).toBe(DIAL_START_DEGREES);
    });
  });
});

describe("dialTicks", () => {
  it("labels every step up to the max", () => {
    expect(dialTicks(60)).toEqual([0, 20, 40, 60]);
  });
});

describe("arcPath", () => {
  it("draws from start to end point", () => {
    expect(arcPath(0, 0, 10, 0, 90)).toBe("M10.00 0.00A10 10 0 0 1 0.00 10.00");
  });

  describe("with a sweep over 180°", () => {
    it("uses the large arc flag", () => {
      expect(arcPath(0, 0, 10, 0, 270)).toContain("A10 10 0 1 1");
    });
  });

  describe("with an empty sweep", () => {
    it("draws nothing", () => {
      expect(arcPath(0, 0, 10, 45, 45)).toBe("");
    });
  });
});
