import { emptyShiftStats } from "@taxiworld/shared";
import RedisMock from "ioredis-mock";
import { describe, expect, it, vi } from "vitest";
import { AdBonusStore, adBonusClaim, newAdBonusToken, type AdBonusRedis } from "./adBonusStore.ts";
import type { ShiftOutcome } from "./progress.ts";

function outcome(overrides: Partial<ShiftOutcome> = {}): ShiftOutcome {
  return {
    ownerId: "owner-1",
    guest: false,
    city: "london",
    car: "cabbie",
    driver: "ruby",
    money: 120,
    fares: 2,
    poaches: 0,
    grade: "C",
    rank: 1,
    ranked: 1,
    durationSeconds: 90,
    sessionShift: 1,
    stats: emptyShiftStats(),
    walletEarned: 4,
    payout: 9,
    party: false,
    playedAt: new Date("2026-12-03T10:00:00.000Z"),
    metrics: { carryingSeconds: 0, contestedPickups: 0, crowdAvg: 0 },
    stamps: [],
    ...overrides,
  };
}

describe("newAdBonusToken", () => {
  it("makes a url-safe token", () => {
    expect(newAdBonusToken()).toMatch(/^[\w-]{24}$/);
  });

  it("makes a different token each time", () => {
    expect(newAdBonusToken()).not.toBe(newAdBonusToken());
  });
});

describe("adBonusClaim", () => {
  describe("when the shift earned money", () => {
    it("claims wallet earnings plus payout", () => {
      expect(adBonusClaim(outcome())).toEqual({
        owner: "owner-1",
        amount: 13,
        ref: "owner-1:2026-12-03T10:00:00.000Z",
      });
    });
  });

  describe("when the shift earned nothing", () => {
    it("claims nothing", () => {
      expect(adBonusClaim(outcome({ walletEarned: 0, payout: 0 }))).toBeUndefined();
    });
  });

  describe("when the shift was in a party", () => {
    it("claims nothing", () => {
      expect(adBonusClaim(outcome({ party: true }))).toBeUndefined();
    });
  });
});

describe("AdBonusStore#save", () => {
  const claim = { owner: "owner-1", amount: 13, ref: "owner-1:2026-12-03T10:00:00.000Z" };

  it("stores the claim under the token", async () => {
    const store = new AdBonusStore(new RedisMock(), { error: vi.fn() });
    await store.save("token-1", claim);
    expect(await store.peek("token-1")).toEqual(claim);
  });

  describe("when redis fails", () => {
    it("logs instead of throwing", async () => {
      const redis = { set: vi.fn().mockRejectedValue(new Error("down")) };
      const log = { error: vi.fn() };
      await new AdBonusStore(redis as unknown as AdBonusRedis, log).save("token-1", claim);
      expect(log.error).toHaveBeenCalledWith(
        expect.objectContaining({ ownerId: "owner-1" }),
        "failed to store ad bonus",
      );
    });
  });
});
