import { describe, expect, it } from "vitest";
import { wheelActionState, wheelRewardMessage, wheelTargetAngle } from "./wheelModal.ts";

describe("wheelTargetAngle", () => {
  it("lands slice 0 under the 12 o'clock pointer after multiple turns", () => {
    const angle = wheelTargetAngle(0, 8, 0);
    expect(angle).toBeCloseTo(5 * 360 + (360 - 22.5), 5);
  });

  it("advances turns on subsequent spins", () => {
    const first = wheelTargetAngle(2, 8, 0);
    const second = wheelTargetAngle(2, 8, 6);
    expect(second - first).toBe(6 * 360);
  });
});

describe("wheelActionState", () => {
  it("shows free spin first and hides ad spin until free spin is used", () => {
    expect(wheelActionState({ freeAvailable: true, adSpinsLeft: 3 }, true)).toEqual({
      showFree: true,
      showAd: false,
      showEmpty: false,
    });
  });

  it("shows ad spin on portal builds when free spin is used and spins remain", () => {
    expect(wheelActionState({ freeAvailable: false, adSpinsLeft: 3 }, true)).toEqual({
      showFree: false,
      showAd: true,
      showEmpty: false,
    });
  });

  it("hides ad spin on non-portal builds and shows tomorrow notice", () => {
    expect(wheelActionState({ freeAvailable: false, adSpinsLeft: 3 }, false)).toEqual({
      showFree: false,
      showAd: false,
      showEmpty: true,
    });
  });

  it("shows tomorrow notice when ad spins are exhausted", () => {
    expect(wheelActionState({ freeAvailable: false, adSpinsLeft: 0 }, true)).toEqual({
      showFree: false,
      showAd: false,
      showEmpty: true,
    });
  });
});

describe("wheelRewardMessage", () => {
  it("formats coin, cosmetic, and boost rewards", () => {
    expect(wheelRewardMessage({ kind: "coins", amount: 60, label: "60 Coins" })).toBe(
      "Won +60 Cab Coins! (60 Coins)",
    );
    expect(wheelRewardMessage({ kind: "cosmetic", item: "roofSignGold", name: "Gold Sign" })).toBe(
      "Unlocked Gold Sign!",
    );
    expect(wheelRewardMessage({ kind: "boost", shifts: 1, label: "2× Coins (1 Shift)" })).toBe(
      "Won 2× Cab Coins for 1 shift!",
    );
  });
});
