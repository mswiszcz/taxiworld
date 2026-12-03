import { describe, expect, it, vi } from "vitest";
import { doubleCoins, claimableBonus } from "./doubleCoins.ts";

describe("claimableBonus", () => {
  it("offers a bonus on the portal", () => {
    expect(claimableBonus("b0nus", "crazygames")).toBe("b0nus");
  });

  describe("on the web", () => {
    it("never offers", () => {
      expect(claimableBonus("b0nus", "web")).toBeUndefined();
    });
  });

  describe("without a bonus", () => {
    it("does not offer", () => {
      expect(claimableBonus(undefined, "crazygames")).toBeUndefined();
    });

    it("treats an empty bonus as none", () => {
      expect(claimableBonus("", "crazygames")).toBeUndefined();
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
    it("reports no reward", async () => {
      const claim = () => Promise.reject(new Error("404"));
      await expect(doubleCoins(() => Promise.resolve(true), claim)).resolves.toEqual({
        kind: "unavailable",
      });
    });
  });
});
