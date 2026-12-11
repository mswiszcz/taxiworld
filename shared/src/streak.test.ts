import { describe, expect, it } from "vitest";
import { COSMETIC_IDS } from "./cosmetics.ts";
import { STREAK_DAYS, STREAK_REWARDS, resolveStreakState, utcDayDiff } from "./streak.ts";

describe("7-day streak", () => {
  it("defines 7 escalating rewards with valid cosmetic IDs", () => {
    expect(STREAK_REWARDS).toHaveLength(STREAK_DAYS);
    const valid = new Set<string>(COSMETIC_IDS);
    for (const reward of STREAK_REWARDS) {
      if (reward.kind === "cosmetic") expect(valid.has(reward.item)).toBe(true);
    }
  });

  it("computes UTC day differences accurately across month/year boundaries", () => {
    expect(utcDayDiff("2026-12-31", "2027-01-01")).toBe(1);
    expect(utcDayDiff("2026-12-10", "2026-12-12")).toBe(2);
  });

  it("starts at Day 1 when no prior claim exists", () => {
    expect(resolveStreakState(null, "2026-12-11")).toMatchObject({
      activeDayIndex: 0,
      claimedToday: false,
      canClaim: true,
      graceUsed: false,
      reset: false,
    });
  });

  it("blocks repeat claims on the same UTC day", () => {
    expect(
      resolveStreakState({ dayIndex: 2, lastClaimedDate: "2026-12-11" }, "2026-12-11"),
    ).toMatchObject({
      activeDayIndex: 2,
      claimedToday: true,
      canClaim: false,
    });
  });

  it("advances consecutive days and wraps Day 7 back to Day 1", () => {
    expect(
      resolveStreakState({ dayIndex: 0, lastClaimedDate: "2026-12-10" }, "2026-12-11"),
    ).toMatchObject({
      activeDayIndex: 1,
      canClaim: true,
      graceUsed: false,
      reset: false,
    });
    expect(
      resolveStreakState({ dayIndex: 6, lastClaimedDate: "2026-12-10" }, "2026-12-11"),
    ).toMatchObject({
      activeDayIndex: 0,
      canClaim: true,
      graceUsed: false,
      reset: false,
    });
  });

  it("grants a 1-day grace window before resetting on 3+ missed days", () => {
    expect(
      resolveStreakState({ dayIndex: 3, lastClaimedDate: "2026-12-09" }, "2026-12-11"),
    ).toMatchObject({
      activeDayIndex: 4,
      canClaim: true,
      graceUsed: true,
      reset: false,
    });
    expect(
      resolveStreakState({ dayIndex: 3, lastClaimedDate: "2026-12-08" }, "2026-12-11"),
    ).toMatchObject({
      activeDayIndex: 0,
      canClaim: true,
      graceUsed: false,
      reset: true,
    });
  });
});
