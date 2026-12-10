import RedisMock from "ioredis-mock";
import { describe, expect, it } from "vitest";
import { AdPerksStore, MAX_COIN_BOOST_SHIFTS } from "./adPerksStore.ts";

describe("AdPerksStore", () => {
  it("grants, peeks, and consumes a test drive once", async () => {
    const store = new AdPerksStore(new RedisMock());
    expect(await store.peekTestDrive("u1")).toBeNull();
    await store.grantTestDrive("u1", "pickup");
    expect(await store.peekTestDrive("u1")).toBe("pickup");
    expect(await store.consumeTestDrive("u1", "limo")).toBe(false);
    expect(await store.peekTestDrive("u1")).toBe("pickup");
    expect(await store.consumeTestDrive("u1", "pickup")).toBe(true);
    expect(await store.peekTestDrive("u1")).toBeNull();
    expect(await store.consumeTestDrive("u1", "pickup")).toBe(false);
  });

  it("accumulates, caps, and consumes coin boost shifts", async () => {
    const store = new AdPerksStore(new RedisMock());
    expect(await store.getCoinBoost("u1")).toBe(0);
    expect(await store.addCoinBoost("u1", 2)).toBe(2);
    expect(await store.addCoinBoost("u1", 20)).toBe(MAX_COIN_BOOST_SHIFTS);
    expect(await store.consumeCoinBoost("u1")).toBe(true);
    expect(await store.getCoinBoost("u1")).toBe(MAX_COIN_BOOST_SHIFTS - 1);
  });

  it("transfers guest perks to an account", async () => {
    const store = new AdPerksStore(new RedisMock());
    await store.grantTestDrive("guest-1", "limo");
    await store.addCoinBoost("guest-1", 2);
    await store.grantStartItem("guest-1", "juggernaut");
    await store.transferOwner("guest-1", "user-1");
    expect(await store.peekTestDrive("guest-1")).toBeNull();
    expect(await store.getCoinBoost("guest-1")).toBe(0);
    expect(await store.peekStartItem("guest-1")).toBeNull();
    expect(await store.peekTestDrive("user-1")).toBe("limo");
    expect(await store.getCoinBoost("user-1")).toBe(2);
    expect(await store.peekStartItem("user-1")).toBe("juggernaut");
  });

  it("grants, overwrites without stacking, and consumes a starting item once", async () => {
    const store = new AdPerksStore(new RedisMock());
    expect(await store.peekStartItem("u1")).toBeNull();
    await store.grantStartItem("u1", "juggernaut");
    await store.grantStartItem("u1", "tubeExpress");
    expect(await store.peekStartItem("u1")).toBe("tubeExpress");
    expect(await store.consumeStartItem("u1")).toBe("tubeExpress");
    expect(await store.peekStartItem("u1")).toBeNull();
    expect(await store.consumeStartItem("u1")).toBeNull();
  });
});
