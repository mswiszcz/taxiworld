import { describe, expect, it } from "vitest";
import { CAB_TIERS, ITEMS, PODIUM_BOOST, cabTierBonus, nextLicenceGrade } from "./constants.ts";

describe("nextLicenceGrade", () => {
  it("returns D with full gap at £0", () => {
    expect(nextLicenceGrade(0)).toEqual({ grade: "D", remaining: 150, floor: 0, target: 150 });
  });

  it("computes remaining pounds for intermediate grades", () => {
    expect(nextLicenceGrade(200)).toEqual({ grade: "C", remaining: 125, floor: 150, target: 325 });
    expect(nextLicenceGrade(708.25)).toEqual({
      grade: "A",
      remaining: 141.75,
      floor: 550,
      target: 850,
    });
  });

  it("returns null once grade S is reached", () => {
    expect(nextLicenceGrade(1200)).toBeNull();
    expect(nextLicenceGrade(1650)).toBeNull();
  });
});

describe("cabTierBonus", () => {
  it("returns the streak bonus fraction for each tier", () => {
    expect(CAB_TIERS.map((entry) => cabTierBonus(entry.tier))).toEqual([0, 0.15, 0.35, 0.6]);
  });
});

describe("PODIUM_BOOST", () => {
  it("grants 1 coin boost shift and picks from rare starting items", () => {
    expect(PODIUM_BOOST.coinBoostShifts).toBe(1);
    for (const item of PODIUM_BOOST.startingItems) {
      expect(ITEMS[item].tier).toBe("rare");
    }
  });
});
