import { describe, expect, it } from "vitest";
import {
  HOT_SHIFT_MEDALS,
  hotShiftBestMedal,
  hotShiftEarnedMedals,
  hotShiftMedalCoins,
  hotShiftNewlyEarnedMedals,
  hotShiftNextMedal,
  hotShiftSeed,
} from "./hotShift.ts";

describe("Daily Hot Shift", () => {
  it("produces deterministic seeds per UTC date and differs across dates", () => {
    expect(hotShiftSeed("2026-12-11")).toBe(hotShiftSeed("2026-12-11"));
    expect(hotShiftSeed("2026-12-11")).not.toBe(hotShiftSeed("2026-12-12"));
  });

  it("computes progressive medals and delta-only coin payouts", () => {
    expect(hotShiftEarnedMedals(199.99)).toEqual([]);
    expect(hotShiftEarnedMedals(200)).toEqual(["bronze"]);
    expect(hotShiftEarnedMedals(560)).toEqual(["bronze", "silver", "gold"]);
    expect(hotShiftBestMedal(800)).toBe("ace");
    expect(hotShiftNextMedal(400)?.id).toBe("gold");
    expect(hotShiftNextMedal(900)).toBeNull();

    const fresh = hotShiftNewlyEarnedMedals(560, ["bronze"]);
    expect(fresh).toEqual(["silver", "gold"]);
    expect(hotShiftMedalCoins(fresh)).toBe(HOT_SHIFT_MEDALS[1]!.coins + HOT_SHIFT_MEDALS[2]!.coins);
  });
});
