import { describe, expect, it } from "vitest";
import { COSMETIC_IDS } from "./cosmetics.ts";
import { CAR_IDS } from "./roster.ts";
import {
  RUSH_PASS_CYCLE_DAYS,
  RUSH_PASS_EPOCH_MS,
  RUSH_PASS_MAX_TIER,
  RUSH_PASS_TIERS,
  cumulativeXpForTier,
  currentRushSeason,
  rushPassClaimableCount,
  rushPassProgress,
} from "./rushPass.ts";

describe("London Rush Pass", () => {
  it("defines 30 tiers with valid cosmetic and car rewards", () => {
    expect(RUSH_PASS_TIERS).toHaveLength(RUSH_PASS_MAX_TIER);
    const cosmetics = new Set<string>(COSMETIC_IDS);
    const cars = new Set<string>(CAR_IDS);
    for (let i = 0; i < RUSH_PASS_TIERS.length; i++) {
      const tier = RUSH_PASS_TIERS[i]!;
      expect(tier.tier).toBe(i + 1);
      for (const reward of [tier.free, tier.premium]) {
        if (reward.kind === "cosmetic") expect(cosmetics.has(reward.item)).toBe(true);
        if (reward.kind === "car") expect(cars.has(reward.car)).toBe(true);
      }
    }
  });

  it("advances across tiers and caps cleanly at Tier 30", () => {
    expect(rushPassProgress(0)).toEqual({
      tier: 0,
      currentTierXp: 0,
      nextTierXp: 150,
      fraction: 0,
    });
    expect(rushPassProgress(150)).toEqual({
      tier: 1,
      currentTierXp: 0,
      nextTierXp: 150,
      fraction: 0,
    });
    const maxXp = cumulativeXpForTier(RUSH_PASS_MAX_TIER);
    expect(rushPassProgress(maxXp + 500)).toEqual({
      tier: RUSH_PASS_MAX_TIER,
      currentTierXp: 0,
      nextTierXp: null,
      fraction: 1,
    });
  });

  it("rotates seasons on a 60-day UTC cycle", () => {
    const s1 = currentRushSeason(new Date(RUSH_PASS_EPOCH_MS + 1000));
    const s2 = currentRushSeason(
      new Date(RUSH_PASS_EPOCH_MS + RUSH_PASS_CYCLE_DAYS * 86_400_000 + 1000),
    );
    expect(s1.seasonNumber).toBe(1);
    expect(s2.seasonNumber).toBe(2);
    expect(s1.seasonId).not.toBe(s2.seasonId);
  });

  it("counts claimable rewards respecting free vs premium gating", () => {
    const season = currentRushSeason(new Date(RUSH_PASS_EPOCH_MS));
    const state = {
      ...season,
      xp: cumulativeXpForTier(3),
      ...rushPassProgress(cumulativeXpForTier(3)),
      premiumUnlocked: true,
      claimedFree: [1],
      claimedPremium: [1, 2],
      tiers: RUSH_PASS_TIERS,
    };
    expect(rushPassClaimableCount(state, false)).toBe(2);
    expect(rushPassClaimableCount(state, true)).toBe(3);
  });
});
