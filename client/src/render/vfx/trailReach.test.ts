import { describe, expect, it } from "vitest";
import { MAX_REACH, trailReach } from "./trailReach.ts";

describe("trailReach", () => {
  describe("when cruising", () => {
    it("shows no trail", () => {
      expect(trailReach(0.5, false, 0)).toBe(0);
    });

    it("shows no trail when stopped", () => {
      expect(trailReach(0, false, 0)).toBe(0);
    });
  });

  describe("when driving fast", () => {
    it("shows a short trail", () => {
      const reach = trailReach(0.9, false, 0);
      expect(reach).toBeGreaterThan(0);
      expect(reach).toBeLessThan(5);
    });

    it("tops out at 5 m even beyond top speed", () => {
      expect(trailReach(1.3, false, 0)).toBe(5);
    });
  });

  describe("when boosting or dashing", () => {
    it("shows the full trail at any speed", () => {
      expect(trailReach(0.1, true, 0)).toBe(MAX_REACH);
    });
  });

  describe("when airborne", () => {
    it("shows nothing after 0.3 s", () => {
      expect(trailReach(0.5, false, 0.3)).toBe(0);
    });

    it("shows the full trail after 0.4 s", () => {
      expect(trailReach(0.5, false, 0.4)).toBe(MAX_REACH);
    });
  });
});
