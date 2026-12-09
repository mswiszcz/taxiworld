import { describe, expect, it, vi } from "vitest";
import {
  claimableBonus,
  doubleCoins,
  doubleCoinsNotice,
  podiumBoost,
  podiumBoostNotice,
} from "./doubleCoins.ts";

describe("claimableBonus", () => {
  it("offers a bonus with ads available", () => {
    expect(claimableBonus("b0nus", true)).toBe("b0nus");
  });

  describe("without ads available", () => {
    it("never offers", () => {
      expect(claimableBonus("b0nus", false)).toBeUndefined();
    });
  });

  describe("without a bonus", () => {
    it("does not offer", () => {
      expect(claimableBonus(undefined, true)).toBeUndefined();
    });

    it("treats an empty bonus as none", () => {
      expect(claimableBonus("", true)).toBeUndefined();
    });
  });
});

describe("doubleCoins", () => {
  it("claims after a finished ad", async () => {
    const claim = vi.fn(() => Promise.resolve(240));
    await expect(doubleCoins(() => Promise.resolve(true), claim)).resolves.toEqual({
      kind: "claimed",
      wallet: 240,
    });
    expect(claim).toHaveBeenCalledOnce();
  });

  describe("when the ad does not finish", () => {
    it("gives no reward", async () => {
      const claim = vi.fn(() => Promise.resolve(240));
      await expect(doubleCoins(() => Promise.resolve(false), claim)).resolves.toEqual({
        kind: "unavailable",
      });
      expect(claim).not.toHaveBeenCalled();
    });
  });

  describe("when the claim fails", () => {
    it("reports a failed claim", async () => {
      const claim = () => Promise.reject(new Error("404"));
      await expect(doubleCoins(() => Promise.resolve(true), claim)).resolves.toEqual({
        kind: "claimFailed",
      });
    });
  });
});

describe("doubleCoinsNotice", () => {
  it("explains a missing ad", () => {
    expect(doubleCoinsNotice({ kind: "unavailable" })).toBe("No ad available right now");
  });

  it("explains a failed claim", () => {
    expect(doubleCoinsNotice({ kind: "claimFailed" })).toBe(
      "Couldn't add your bonus. Try again later.",
    );
  });
});

describe("podiumBoost", () => {
  it("claims wallet, coin boost, and start item after an ad", async () => {
    const claim = vi.fn(() =>
      Promise.resolve({ wallet: 300, shiftsLeft: 1, startItem: "juggernaut" as const }),
    );
    await expect(podiumBoost(() => Promise.resolve(true), claim)).resolves.toEqual({
      kind: "claimed",
      wallet: 300,
      shiftsLeft: 1,
      startItem: "juggernaut",
    });
    expect(claim).toHaveBeenCalledOnce();
  });

  it("gives no boost when the ad is unavailable", async () => {
    const claim = vi.fn();
    await expect(podiumBoost(() => Promise.resolve(false), claim)).resolves.toEqual({
      kind: "unavailable",
    });
    expect(claim).not.toHaveBeenCalled();
  });

  it("reports failure when the claim rejects", async () => {
    await expect(
      podiumBoost(
        () => Promise.resolve(true),
        () => Promise.reject(new Error("500")),
      ),
    ).resolves.toEqual({ kind: "claimFailed" });
    expect(podiumBoostNotice({ kind: "unavailable" })).toBe("No ad available right now");
    expect(podiumBoostNotice({ kind: "claimFailed" })).toBe(
      "Couldn't add your boost. Try again later.",
    );
  });
});
