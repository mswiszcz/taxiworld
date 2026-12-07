import { describe, expect, it } from "vitest";
import { IMPACT_COOLDOWN, ImpactCooldown, impactJolt, impactStrength } from "./impact.ts";

describe("impactStrength", () => {
  describe("with a real impact", () => {
    it("is audible for the lightest touch", () => {
      expect(impactStrength("bump", 0)).toBeGreaterThan(0.25);
    });

    it("grows with the impact speed", () => {
      expect(impactStrength("wall", 8)).toBeLessThan(impactStrength("wall", 16));
    });

    it("tops out at full strength", () => {
      expect(impactStrength("wall", 25)).toBe(1);
      expect(impactStrength("wall", 90)).toBe(1);
    });

    it("rates a bump harder than a wall hit", () => {
      expect(impactStrength("bump", 12)).toBeGreaterThan(impactStrength("wall", 12));
    });
  });

  describe("without an impact", () => {
    it("is silent for a negative speed", () => {
      expect(impactStrength("splash", -4)).toBe(0);
    });

    it("is silent for a broken speed", () => {
      expect(impactStrength("bump", Number.NaN)).toBe(0);
    });
  });
});

describe("impactJolt", () => {
  it("points away from the contact", () => {
    const [x, y] = impactJolt(-3, 0, 1);
    expect(x).toBeLessThan(0);
    expect(y).toBeCloseTo(0);
  });

  it("ignores how far away the contact is", () => {
    expect(impactJolt(0, 2, 0.5)).toEqual(impactJolt(0, 40, 0.5));
  });

  it("grows with the strength", () => {
    expect(Math.hypot(...impactJolt(1, 1, 0.4))).toBeLessThan(Math.hypot(...impactJolt(1, 1, 0.8)));
  });

  it("stays put without a direction", () => {
    expect(impactJolt(0, 0, 1)).toEqual([0, 0]);
  });
});

describe("ImpactCooldown", () => {
  describe("when nothing was hit yet", () => {
    it("lets the first impact through", () => {
      expect(new ImpactCooldown().ready(0)).toBe(true);
    });
  });

  describe("when an impact just played", () => {
    it("holds back the next one", () => {
      const cooldown = new ImpactCooldown();
      cooldown.ready(10);
      expect(cooldown.ready(10 + IMPACT_COOLDOWN / 2)).toBe(false);
    });

    it("does not restart on a held impact", () => {
      const cooldown = new ImpactCooldown();
      cooldown.ready(10);
      cooldown.ready(10 + IMPACT_COOLDOWN * 0.9);
      expect(cooldown.ready(10 + IMPACT_COOLDOWN)).toBe(true);
    });

    it("lets one through once it has passed", () => {
      const cooldown = new ImpactCooldown();
      cooldown.ready(10);
      expect(cooldown.ready(10 + IMPACT_COOLDOWN)).toBe(true);
    });
  });
});
