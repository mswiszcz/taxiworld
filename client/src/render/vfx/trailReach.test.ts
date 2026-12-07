import { describe, expect, it } from "vitest";
import { MAX_REACH, trailReach } from "./trailReach.ts";

describe("trailReach", () => {
  describe("when cruising", () => {
    it("shows no trail", () => {
      expect(trailReach({ ratio: 0.5, boost: false, airTime: 0 })).toBe(0);
    });

    it("shows no trail when stopped", () => {
      expect(trailReach({ ratio: 0, boost: false, airTime: 0 })).toBe(0);
    });
  });

  describe("when driving fast", () => {
    it("shows a short trail", () => {
      const reach = trailReach({ ratio: 0.9, boost: false, airTime: 0 });
      expect(reach).toBeGreaterThan(0);
      expect(reach).toBeLessThan(5);
    });

    it("tops out at 5 m even beyond top speed", () => {
      expect(trailReach({ ratio: 1.3, boost: false, airTime: 0 })).toBe(5);
    });
  });

  describe("when boosting or dashing", () => {
    it("shows the full trail at any speed", () => {
      expect(trailReach({ ratio: 0.1, boost: true, airTime: 0 })).toBe(MAX_REACH);
    });
  });

  describe("when airborne", () => {
    it("shows nothing after 0.3 s", () => {
      expect(trailReach({ ratio: 0.5, boost: false, airTime: 0.3 })).toBe(0);
    });

    it("shows the full trail after 0.4 s", () => {
      expect(trailReach({ ratio: 0.5, boost: false, airTime: 0.4 })).toBe(MAX_REACH);
    });
  });
});
