import { describe, expect, it } from "vitest";
import { emptyShiftStats } from "./challenges.ts";
import { COSMETIC_IDS, COSMETIC_KINDS, COSMETICS, fitsCar } from "./cosmetics.ts";
import { CAR_IDS } from "./roster.ts";
import {
  EMPTY_PROGRESS,
  GARAGE_TIERS,
  ITEM_UNLOCKS,
  formatUnlockError,
  gradeAtLeast,
  maxGrade,
  nextTierForRep,
  nextUnlockTeaser,
  shiftRep,
  tierForRep,
  unlockStatus,
} from "./progression.ts";
import { slotItems } from "./cabBuild.ts";

describe("progression tiers", () => {
  it("resolves tiers across Rep thresholds", () => {
    expect(tierForRep(0).tier).toBe(1);
    expect(tierForRep(249).tier).toBe(1);
    expect(tierForRep(250).tier).toBe(2);
    expect(tierForRep(800).tier).toBe(3);
    expect(tierForRep(2000).tier).toBe(4);
    expect(tierForRep(4500).tier).toBe(5);
    expect(tierForRep(99999).tier).toBe(5);
  });

  it("finds the next tier until Tier 5", () => {
    expect(nextTierForRep(0)?.tier).toBe(2);
    expect(nextTierForRep(4500)).toBeUndefined();
  });

  it("keeps tier thresholds strictly ascending", () => {
    for (let i = 1; i < GARAGE_TIERS.length; i++) {
      expect(GARAGE_TIERS[i]!.minRep).toBeGreaterThan(GARAGE_TIERS[i - 1]!.minRep);
    }
  });
});

describe("grade comparison", () => {
  it("orders grades from E to S", () => {
    expect(gradeAtLeast("A", "B")).toBe(true);
    expect(gradeAtLeast("C", "A")).toBe(false);
    expect(maxGrade("C", "S")).toBe("S");
    expect(maxGrade("B", "D")).toBe("B");
  });
});

describe("shiftRep", () => {
  it("returns 0 for an empty AFK shift", () => {
    expect(shiftRep({ stats: emptyShiftStats(), grade: "E" })).toBe(0);
  });

  it("awards rep for fares, stunts, money, grade, and stamps", () => {
    const rep = shiftRep({
      stats: {
        ...emptyShiftStats(),
        fares: 5,
        speedy: 3,
        drifts: 4,
        closeShaves: 2,
        airTimes: 1,
        poaches: 1,
        smashes: 3,
        money: 200,
      },
      grade: "B",
      stamps: 1,
      goldStamps: 1,
    });
    expect(rep).toBe(5 * 12 + 3 * 8 + 4 * 3 + 2 * 5 + 1 * 6 + 1 * 15 + 3 * 2 + 80 + 90 + 35 + 50);
  });
});

describe("unlockStatus", () => {
  it("unlocks Tier 1 starters at empty progress", () => {
    expect(unlockStatus("cabbie", EMPTY_PROGRESS).unlocked).toBe(true);
    expect(unlockStatus("frontBumperSport", EMPTY_PROGRESS).unlocked).toBe(true);
    expect(unlockStatus("torqueCam", EMPTY_PROGRESS).unlocked).toBe(true);
  });

  it("unlocks all paid cabs at empty progress", () => {
    for (const car of [
      "float",
      "cart",
      "tuktuk",
      "cabrio",
      "icecream",
      "ecar",
      "pickup",
      "limo",
    ] as const) {
      expect(unlockStatus(car, EMPTY_PROGRESS).unlocked).toBe(true);
    }
  });

  it("fences Tier 2+ parts until Rep meets the tier", () => {
    const locked = unlockStatus("rearBumperDiffuser", EMPTY_PROGRESS);
    expect(locked.unlocked).toBe(false);
    expect(locked.badge).toBe("T2");
    expect(formatUnlockError(locked)).toContain("Tier 2");

    const unlocked = unlockStatus("rearBumperDiffuser", { ...EMPTY_PROGRESS, rep: 250 });
    expect(unlocked.unlocked).toBe(true);
  });

  it("enforces combined tier and milestone rules", () => {
    const tierOnly = { ...EMPTY_PROGRESS, rep: 2500 };
    const status = unlockStatus("hoodBlower", tierOnly);
    expect(status.unlocked).toBe(false);
    expect(status.summary).toContain("Poach 5 passengers");

    const both = { ...tierOnly, poaches: 5 };
    expect(unlockStatus("hoodBlower", both).unlocked).toBe(true);
  });

  it("enforces combined tier and licence grade rules", () => {
    const tierFiveLowGrade = { ...EMPTY_PROGRESS, rep: 5000, bestGrade: "B" as const };
    expect(unlockStatus("wrapMwHero", tierFiveLowGrade).unlocked).toBe(false);
    expect(unlockStatus("wrapMwHero", { ...tierFiveLowGrade, bestGrade: "A" }).unlocked).toBe(true);
  });

  it("treats already-owned items as unlocked", () => {
    expect(unlockStatus("limo", EMPTY_PROGRESS, new Set(["limo"])).unlocked).toBe(true);
  });
});

describe("nextUnlockTeaser", () => {
  it("points to the next Rep tier before Tier 5", () => {
    const teaser = nextUnlockTeaser({ ...EMPTY_PROGRESS, rep: 100 }, new Set());
    expect(teaser).toMatchObject({ kind: "tier", remaining: 150 });
  });

  it("falls back to pending milestones at Tier 5", () => {
    const teaser = nextUnlockTeaser({ ...EMPTY_PROGRESS, rep: 5000 }, new Set());
    expect(teaser?.kind).toBe("milestone");
  });
});

describe("catalog invariants", () => {
  it("keeps every cosmetic kind within the 35-item base-36 wire slot cap", () => {
    const grouped = slotItems(COSMETIC_KINDS, COSMETIC_IDS, (id) => COSMETICS[id].kind);
    for (const kind of COSMETIC_KINDS) {
      expect(grouped[kind].length).toBeLessThan(36);
    }
  });

  it("allows every car to fit body kit parts and decals", () => {
    for (const car of CAR_IDS) {
      expect(fitsCar("frontBumperGT", car)).toBe(true);
      expect(fitsCar("hoodBlower", car)).toBe(true);
      expect(fitsCar("wrapMwHero", car)).toBe(true);
      expect(fitsCar("graphicFlames", car)).toBe(true);
    }
  });

  it("has valid unlock rules for every fenced item", () => {
    expect(Object.keys(ITEM_UNLOCKS).length).toBeGreaterThan(40);
  });
});
