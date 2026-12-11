import {
  PASSPORT,
  PODIUM_BOOST,
  SCHOOL,
  WALLET,
  WHEEL_MAX_AD_SPINS,
  activeChallenges,
  emptyShiftStats,
  type GameEvent,
} from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import { ApiError } from "./apiError.ts";
import { LOCAL_PROFILE_KEY, LocalProfileStore, type StorageLike } from "./localProfile.ts";

function memoryStorage(
  initial: Record<string, string> = {},
): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>(Object.entries(initial));
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
  };
}

function throwingStorage(): StorageLike {
  return {
    getItem: () => {
      throw new Error("SecurityError");
    },
    setItem: () => {
      throw new Error("QuotaExceededError");
    },
  };
}

function shiftOverEvent(
  overrides: Partial<Extract<GameEvent, { kind: "shiftOver" }>> = {},
): Extract<GameEvent, { kind: "shiftOver" }> {
  return {
    kind: "shiftOver",
    net: 1,
    money: 600,
    fares: 4,
    poaches: 1,
    rank: 2,
    ranked: 8,
    grade: "B",
    payout: 45,
    walletEarned: 15,
    repEarned: 120,
    tierBefore: 1,
    tierAfter: 1,
    shiftRef: "shift-1",
    stats: emptyShiftStats(),
    ...overrides,
  };
}

describe("LocalProfileStore", () => {
  it("creates and persists guest profiles under taxiworld.profile.v1", () => {
    const storage = memoryStorage();
    const store = new LocalProfileStore({ storage, uuid: () => "abcd1234efgh" });
    const auth = store.createGuest("AceCab_7");
    expect(auth).toEqual({
      token: "poki-abcd1234efgh",
      user: { id: "poki-abcd1234efgh", username: "AceCab_7", guest: true },
    });
    expect(storage.data.has(LOCAL_PROFILE_KEY)).toBe(true);

    const reloaded = new LocalProfileStore({ storage });
    expect(reloaded.id).toBe("poki-abcd1234efgh");
    expect(reloaded.name).toBe("AceCab_7");
  });

  it("rejects invalid or offensive guest names", () => {
    const store = new LocalProfileStore({ storage: memoryStorage(), uuid: () => "abcd1234efgh" });
    expect(() => store.createGuest("ab")).toThrowError(ApiError);
    expect(() => store.createGuest("fuckyou")).toThrowError(ApiError);
  });

  it("keeps working in memory when storage throws", () => {
    const store = new LocalProfileStore({ storage: throwingStorage(), uuid: () => "12345678" });
    store.applyShift(shiftOverEvent({ walletEarned: 20, payout: 30 }), "london", []);
    expect(store.shopState().balance).toBe(50);
  });

  it("applies shifts idempotently, updates passport & challenges, and pays page bonuses once", () => {
    const now = Date.UTC(2026, 11, 10, 12, 0, 0);
    const store = new LocalProfileStore({
      storage: memoryStorage(),
      now: () => now,
      uuid: () => "12345678",
    });
    const page = ["big-ben", "london-eye"];
    const first = shiftOverEvent({
      shiftRef: "s1",
      bonus: "s1",
      walletEarned: 10,
      payout: 30,
      firstShiftBonus: WALLET.firstShiftBonus,
      stamps: [
        { landmark: "big-ben", gold: false },
        { landmark: "london-eye", gold: true },
      ],
    });
    store.applyShift(first, "london", page);
    // Duplicate delivery is ignored
    const afterDup = store.applyShift(first, "london", page);
    const expectedPassportCoins = PASSPORT.stampCoins * 2 + PASSPORT.goldCoins + PASSPORT.pageCoins;
    expect(afterDup.balance).toBe(10 + 30 + WALLET.firstShiftBonus + expectedPassportCoins);
    expect(afterDup.progress.shifts).toBe(1);
    expect(afterDup.progress.stamps).toBe(2);
    expect(store.helloProfile("london", "cabbie").firstShiftEligible).toBe(false);

    // Upgrading big-ben to gold triggers gold + goldPageCoins
    store.applyShift(
      shiftOverEvent({
        shiftRef: "s2",
        walletEarned: 0,
        payout: 10,
        stamps: [{ landmark: "big-ben", gold: true }],
      }),
      "london",
      page,
    );
    expect(store.shopState().balance).toBe(
      10 +
        30 +
        WALLET.firstShiftBonus +
        expectedPassportCoins +
        10 +
        PASSPORT.goldCoins +
        PASSPORT.goldPageCoins,
    );
  });

  it("credits newly completed daily/weekly challenges from shift stats", () => {
    const now = Date.UTC(2026, 11, 10, 12, 0, 0);
    const daily = activeChallenges("day", new Date(now));
    const targetGoal = daily[0]!;
    const stats = { ...emptyShiftStats(), [targetGoal.stat]: targetGoal.target };
    const store = new LocalProfileStore({
      storage: memoryStorage(),
      now: () => now,
      uuid: () => "12345678",
    });
    store.applyShift(
      shiftOverEvent({ shiftRef: "c1", walletEarned: 0, payout: 0, stats }),
      "london",
      [],
    );
    const boards = store.challenges();
    expect(boards.daily.goals.find((g) => g.id === targetGoal.id)?.done).toBe(true);
    expect(store.shopState().balance).toBeGreaterThanOrEqual(targetGoal.reward);
  });

  it("handles shop buy, equip, unequip, plate, and persona rules", () => {
    const store = new LocalProfileStore({ storage: memoryStorage(), uuid: () => "12345678" });
    store.applyShift(shiftOverEvent({ walletEarned: 500, payout: 0 }), "london", []);
    const afterBuy = store.buy("paintRacingGreen");
    expect(afterBuy.owned).toContain("paintRacingGreen");
    const equipped = store.equip("paintRacingGreen", "cabbie");
    expect(equipped.cosmetics.cabbie.paint).toBe("paintRacingGreen");
    const unequipped = store.unequip({ kind: "paint", car: "cabbie" });
    expect(unequipped.cosmetics.cabbie.paint).toBeUndefined();

    expect(() => store.buy("cabbie")).toThrowError(ApiError);
    expect(() => store.buy("yoink")).toThrowError(ApiError);

    const boughtEmote = store.buy("cooked");
    expect(boughtEmote.owned).toContain("cooked");
    expect(() => store.equip("cooked", "cabbie")).toThrowError(ApiError);
    const withWheel = store.setEmoteWheel([
      "cooked",
      "innit",
      "laugh",
      "fire",
      "sorry",
      "beep",
      "crown",
      "tea",
    ]);
    expect(withWheel.emoteWheel?.[0]).toBe("cooked");
    expect(withWheel.emoteWheel).not.toContain("innit");
    expect(() => store.equip("hornDuck", "cabbie")).toThrowError(ApiError);
    expect(() => store.setPlate("TAXI1")).not.toThrow();
    expect(store.shopState().plate).toBe("TAXI1");
  });

  it("pays school stars idempotently and resets daily wheel on UTC day change", () => {
    let now = Date.UTC(2026, 11, 10, 12, 0, 0);
    const store = new LocalProfileStore({
      storage: memoryStorage(),
      now: () => now,
      random: () => 0.1,
      uuid: () => "12345678",
    });

    const first = store.recordSchoolResult("drift-slalom", 10);
    expect(first.paid).toBe(3 * SCHOOL.coinsPerStar);
    const replay = store.recordSchoolResult("drift-slalom", 10);
    expect(replay.paid).toBe(0);

    expect(store.wheel().freeAvailable).toBe(true);
    store.spinWheel("free");
    expect(store.wheel().freeAvailable).toBe(false);
    expect(() => store.spinWheel("free")).toThrowError(ApiError);

    for (let i = 0; i < WHEEL_MAX_AD_SPINS; i++) store.spinWheel("ad");
    expect(() => store.spinWheel("ad")).toThrowError(ApiError);

    now += 86_400_000;
    expect(store.wheel().freeAvailable).toBe(true);
    expect(store.wheel().adSpinsLeft).toBe(WHEEL_MAX_AD_SPINS);
  });

  it("issues Podium Boost + Test Drive perks and exports them in shiftUpdate", () => {
    let now = 1_000_000;
    const store = new LocalProfileStore({
      storage: memoryStorage(),
      now: () => now,
      random: () => 0,
      uuid: () => "12345678",
    });
    store.applyShift(
      shiftOverEvent({ shiftRef: "s1", bonus: "s1", walletEarned: 20, payout: 30 }),
      "london",
      [],
    );
    const boost = store.claimPodiumBoost("s1");
    expect(boost.wallet).toBe(100);
    expect(boost.shiftsLeft).toBe(PODIUM_BOOST.coinBoostShifts);
    expect(PODIUM_BOOST.startingItems).toContain(boost.startItem);
    expect(() => store.claimPodiumBoost("s1")).toThrowError(ApiError);

    const td = store.claimAdTestDrive("float");
    expect(td.car).toBe("float");
    const update = store.shiftUpdate("london", "float");
    expect(update.coinBoostShifts).toBe(1);
    expect(update.startItem).toBe(boost.startItem);
    expect(update.testDrive).toBe(true);

    now += td.expiresInSeconds * 1000 + 1;
    expect(store.perks().testDriveCar).toBeNull();
  });

  it("tracks 7-day UTC streak, Rush Pass XP/claims, and Hot Shift medals offline", () => {
    let now = Date.parse("2026-12-10T12:00:00Z");
    const store = new LocalProfileStore({
      storage: memoryStorage(),
      now: () => now,
      random: () => 0,
      uuid: () => "12345678",
    });

    // Streak Day 1 -> 100 coins, repeat claim blocked
    const s1 = store.claimStreak();
    expect(s1.claimedDayIndex).toBe(0);
    expect(s1.shop.balance).toBe(100);
    expect(() => store.claimStreak()).toThrowError(ApiError);

    // Next UTC day -> Day 2 decal
    now += 86_400_000;
    const s2 = store.claimStreak();
    expect(s2.claimedDayIndex).toBe(1);
    expect(s2.shop.owned).toContain("graphicBolt");

    // Hot Shift shift awards progressive medals & Rush Pass XP
    store.applyShift(
      {
        ...shiftOverEvent({
          shiftRef: "hs-1",
          money: 380,
          walletEarned: 0,
          payout: 0,
          repEarned: 200,
        }),
        hotShift: {
          day: "2026-12-11",
          medals: ["bronze", "silver"],
          newMedals: ["bronze", "silver"],
          medalCoins: 115,
        },
      },
      "london-westminster",
      [],
    );
    expect(store.hotShift()).toMatchObject({
      day: "2026-12-11",
      bestMoney: 380,
      attempts: 1,
      medals: ["bronze", "silver"],
    });
    expect(store.shopState().balance).toBe(215);
    expect(store.shiftUpdate("london-westminster", "cabbie").hotShiftMedals).toEqual([
      "bronze",
      "silver",
    ]);

    const pass = store.rushPass();
    expect(pass.tier).toBeGreaterThanOrEqual(2);
    const claimed = store.claimRushPass(1, "free");
    expect(claimed.reward).toMatchObject({ kind: "coins", amount: 75 });
    expect(() => store.claimRushPass(1, "free")).toThrowError(ApiError);
    expect(() => store.claimRushPass(1, "premium")).toThrowError(ApiError);
  });
});
