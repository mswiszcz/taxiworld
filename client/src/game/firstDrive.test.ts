import { describe, expect, it } from "vitest";
import { FirstDrive } from "./firstDrive.ts";

describe("FirstDrive", () => {
  it("reports the first throttle on shift", () => {
    expect(new FirstDrive().observe(1, true, 4321.6)).toBe(4322);
  });

  it("reports only once", () => {
    const tracker = new FirstDrive();
    tracker.observe(0.5, true, 1000);
    expect(tracker.observe(1, true, 2000)).toBeUndefined();
  });

  describe("when off shift", () => {
    it("waits for the shift", () => {
      const tracker = new FirstDrive();
      expect(tracker.observe(1, false, 1000)).toBeUndefined();
      expect(tracker.observe(1, true, 3000)).toBe(3000);
    });
  });

  describe("without throttle", () => {
    it("ignores coasting and reversing", () => {
      const tracker = new FirstDrive();
      expect(tracker.observe(0, true, 1000)).toBeUndefined();
      expect(tracker.observe(-1, true, 1100)).toBeUndefined();
      expect(tracker.observe(0.2, true, 1200)).toBe(1200);
    });
  });
});
