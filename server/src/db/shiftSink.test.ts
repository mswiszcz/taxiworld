import {
  activeChallenges,
  type CityId,
  emptyShiftStats,
  periodKey,
  type Goal,
  type ShiftStats,
} from "@taxiworld/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import type { ShiftOutcome } from "../game/progress.ts";
import { startTestDatabase, type TestDatabase } from "../test/database.ts";
import { DatabaseShiftSink, type SinkLogger } from "./shiftSink.ts";
import { PassportRepository } from "./passport.ts";
import { UserRepository } from "./users.ts";
import { WalletRepository } from "./wallet.ts";

const PLAYED_AT = new Date("2026-11-23T12:00:00Z");

let database: TestDatabase;
let sink: DatabaseShiftSink;
let wallet: WalletRepository;
let log: { error: Mock<SinkLogger["error"]> };
let userId: string;
let page: readonly string[] | null;

beforeAll(async () => {
  database = await startTestDatabase();
});
afterAll(async () => database.stop());
beforeEach(async () => {
  await database.reset();
  log = { error: vi.fn<SinkLogger["error"]>() };
  page = ["tower", "kiosk"];
  sink = new DatabaseShiftSink(database.pool, log, async (city: CityId) =>
    city === "london" ? page : null,
  );
  wallet = new WalletRepository(database.pool);
  userId = (await new UserRepository(database.pool).create("cabbie_carl", "hash"))!.id;
});

function outcome(overrides: Partial<ShiftOutcome> = {}): ShiftOutcome {
  return {
    ownerId: userId,
    guest: false,
    city: "london",
    car: "cabbie",
    money: 42.5,
    fares: 3,
    poaches: 1,
    grade: "C",
    rank: 2,
    ranked: 6,
    durationSeconds: 180,
    sessionShift: 1,
    stats: { ...emptyShiftStats(), fares: 3, tips: 2, tipMoney: 4.5 },
    walletEarned: 9,
    payout: 22,
    party: false,
    playedAt: PLAYED_AT,
    metrics: { carryingSeconds: 95.5, contestedPickups: 1, crowdAvg: 3.2 },
    stamps: [],
    ...overrides,
  };
}

async function record(...outcomes: ShiftOutcome[]): Promise<void> {
  for (const each of outcomes) {
    sink.record(each);
    await sink.flush();
  }
}

async function count(table: string): Promise<number> {
  const { rows } = await database.pool.query<{ count: string }>(`SELECT count(*) FROM ${table}`);
  return Number(rows[0]!.count);
}

async function passportLedger(ownerId: string) {
  const { rows } = await database.pool.query(
    `SELECT reason, ref, delta FROM wallet_ledger
     WHERE owner_id = $1 AND reason LIKE 'passport%' ORDER BY reason, ref`,
    [ownerId],
  );
  return rows;
}

function later(minutes: number, overrides: Partial<ShiftOutcome>): ShiftOutcome {
  return outcome({
    walletEarned: 0,
    payout: 0,
    sessionShift: 1 + minutes,
    playedAt: new Date(PLAYED_AT.getTime() + minutes * 60_000),
    ...overrides,
  });
}

function dailyGoalWithOwnStat(): Goal {
  const weeklyStats = new Set(activeChallenges("week", PLAYED_AT).map((goal) => goal.stat));
  return activeChallenges("day", PLAYED_AT).find(
    (goal) => goal.scope === "total" && !weeklyStats.has(goal.stat),
  )!;
}

function statsHitting(goal: Goal): ShiftStats {
  return { ...emptyShiftStats(), [goal.stat]: goal.target };
}

describe("DatabaseShiftSink", () => {
  describe("with an account shift", () => {
    it("stores the shift and its metrics", async () => {
      await record(outcome());
      const { rows: shifts } = await database.pool.query("SELECT * FROM shifts");
      const { rows: metrics } = await database.pool.query("SELECT * FROM shift_metrics");
      expect(shifts).toEqual([
        expect.objectContaining({ user_id: userId, money: "42.50", fares: 3, grade: "C" }),
      ]);
      expect(metrics).toEqual([
        expect.objectContaining({
          owner_id: userId,
          guest: false,
          tips: 2,
          tip_money: "4.50",
          carrying_seconds: 95.5,
          contested_pickups: 1,
        }),
      ]);
    });

    it("credits wallet coins plus payout", async () => {
      await record(outcome());
      expect(await wallet.balance(userId)).toBe(31);
    });

    it("advances challenge progress", async () => {
      await record(outcome());
      const { rows } = await database.pool.query(
        "SELECT period_key, goal_id FROM challenge_progress WHERE owner_id = $1",
        [userId],
      );
      expect(rows).toHaveLength(6);
      expect(rows.map((row) => row.period_key)).toEqual(
        expect.arrayContaining([periodKey("day", PLAYED_AT), periodKey("week", PLAYED_AT)]),
      );
    });
  });

  describe("with a guest shift", () => {
    it("pays the guest id without a shifts row", async () => {
      await record(outcome({ ownerId: "guest-1", guest: true }));
      expect(await count("shifts")).toBe(0);
      expect(await count("shift_metrics")).toBe(1);
      expect(await wallet.balance("guest-1")).toBe(31);
    });
  });

  describe("with a party shift", () => {
    it("flags the shift and its metrics as party", async () => {
      await record(outcome({ party: true }));
      const { rows: shifts } = await database.pool.query("SELECT party FROM shifts");
      const { rows: metrics } = await database.pool.query("SELECT party FROM shift_metrics");
      expect(shifts).toEqual([{ party: true }]);
      expect(metrics).toEqual([{ party: true }]);
    });
  });

  describe("with stamps", () => {
    const stamps = [{ landmark: "tower", gold: true }];

    it("saves them to the owner", async () => {
      await record(outcome({ stamps }));
      expect(await new PassportRepository(database.pool).load(userId, "london")).toEqual(stamps);
    });

    it("saves none for a party shift", async () => {
      await record(outcome({ party: true, stamps }));
      expect(await count("passport_stamps")).toBe(0);
    });

    it("keeps the first save of a repeat", async () => {
      await record(outcome({ stamps: [{ landmark: "tower", gold: false }] }), outcome({ stamps }));
      expect(await new PassportRepository(database.pool).load(userId, "london")).toEqual([
        { landmark: "tower", gold: false },
      ]);
    });

    it("saves a guest's stamps to the alias", async () => {
      await new UserRepository(database.pool).alias(database.pool, "guest-1", userId);
      await record(outcome({ ownerId: "guest-1", guest: true, stamps }));
      expect(await new PassportRepository(database.pool).load(userId, "london")).toEqual(stamps);
      expect(await new PassportRepository(database.pool).load("guest-1", "london")).toEqual([]);
    });
  });

  describe("with stamp coins", () => {
    const plain = [{ landmark: "tower", gold: false }];
    const gold = [{ landmark: "tower", gold: true }];

    it("credits 10 for a plain stamp", async () => {
      await record(later(1, { stamps: plain }));
      expect(await wallet.balance(userId)).toBe(10);
      expect(await passportLedger(userId)).toEqual([
        { reason: "passport", ref: "london:tower", delta: 10 },
      ]);
    });

    it("credits 20 for a gold stamp", async () => {
      await record(later(1, { stamps: gold }));
      expect(await wallet.balance(userId)).toBe(20);
      expect(await passportLedger(userId)).toEqual([
        { reason: "passport", ref: "london:tower", delta: 10 },
        { reason: "passport-gold", ref: "london:tower", delta: 10 },
      ]);
    });

    it("pays a stamp once across shifts", async () => {
      await record(later(1, { stamps: plain }), later(2, { stamps: plain }));
      expect(await wallet.balance(userId)).toBe(10);
    });

    it("pays once through a guest alias", async () => {
      await new UserRepository(database.pool).alias(database.pool, "guest-1", userId);
      await record(
        later(1, { ownerId: "guest-1", guest: true, stamps: plain }),
        later(2, { stamps: plain }),
      );
      expect(await wallet.balance(userId)).toBe(10);
      expect(await wallet.balance("guest-1")).toBe(0);
    });

    it("pays a gold upgrade once", async () => {
      await record(
        later(1, { stamps: plain }),
        later(2, { stamps: gold }),
        later(3, { stamps: gold }),
      );
      expect(await wallet.balance(userId)).toBe(20);
    });

    it("pays nothing for a party shift", async () => {
      await record(later(1, { party: true, stamps: gold }));
      expect(await passportLedger(userId)).toEqual([]);
    });

    describe("with a full page", () => {
      const both = (golden: boolean) => [
        { landmark: "tower", gold: golden },
        { landmark: "kiosk", gold: golden },
      ];

      it("pays the page bonus once", async () => {
        await record(
          later(1, { stamps: [{ landmark: "tower", gold: false }] }),
          later(2, { stamps: [{ landmark: "kiosk", gold: false }] }),
          later(3, { stamps: both(false) }),
        );
        expect(await wallet.balance(userId)).toBe(20 + 150);
        expect(await passportLedger(userId)).toContainEqual({
          reason: "passport-page",
          ref: "london",
          delta: 150,
        });
      });

      it("pays the all-gold bonus once", async () => {
        await record(later(1, { stamps: both(true) }), later(2, { stamps: both(true) }));
        expect(await wallet.balance(userId)).toBe(40 + 150 + 300);
        expect(await passportLedger(userId)).toContainEqual({
          reason: "passport-gold-page",
          ref: "london",
          delta: 300,
        });
      });

      it("ignores stamps off the page", async () => {
        await record(
          later(1, {
            stamps: [
              { landmark: "tower", gold: true },
              { landmark: "lost", gold: true },
            ],
          }),
        );
        expect(await wallet.balance(userId)).toBe(40);
      });
    });

    describe("without a page", () => {
      it("pays no bonus", async () => {
        page = null;
        await record(later(1, { stamps: gold }));
        expect(log.error).not.toHaveBeenCalled();
        expect(await wallet.balance(userId)).toBe(20);
      });

      it("pays no bonus for an empty page", async () => {
        page = [];
        await record(later(1, { stamps: gold }));
        expect(await wallet.balance(userId)).toBe(20);
      });
    });
  });

  describe("without shift money", () => {
    it("still stores metrics", async () => {
      await record(outcome({ money: 0, walletEarned: 0, payout: 0 }));
      expect(await count("shifts")).toBe(0);
      expect(await count("shift_metrics")).toBe(1);
      expect(await count("wallet_ledger")).toBe(0);
    });
  });

  it("records the same outcome once", async () => {
    const same = outcome();
    await record(same, same);
    expect(await wallet.balance(userId)).toBe(31);
    expect(await count("shift_metrics")).toBe(1);
  });

  it("pays a completed challenge once", async () => {
    const goal = dailyGoalWithOwnStat();
    const stats = statsHitting(goal);
    const quiet = { walletEarned: 0, payout: 0, stats };
    await record(
      outcome(quiet),
      outcome({ ...quiet, playedAt: new Date(PLAYED_AT.getTime() + 60_000) }),
    );
    expect(await wallet.balance(userId)).toBe(goal.reward);
    const { rows } = await database.pool.query(
      "SELECT progress, completed_at FROM challenge_progress WHERE goal_id = $1",
      [goal.id],
    );
    expect(rows).toHaveLength(1);
    expect(Number(rows[0].progress)).toBe(goal.target * 2);
    expect(rows[0].completed_at).toEqual(expect.any(Date));
  });

  describe("when the database fails", () => {
    it("logs and rolls back", async () => {
      await record(outcome({ city: null as never }));
      expect(log.error).toHaveBeenCalledOnce();
      expect(await count("shifts")).toBe(0);
      expect(await wallet.balance(userId)).toBe(0);
    });
  });

  it("credits firstShiftBonus once and coinBoostBonus per shift", async () => {
    await record(
      outcome({ firstShiftBonus: 100, coinBoostBonus: 31 }),
      later(1, { firstShiftBonus: 100, coinBoostBonus: 0, walletEarned: 5, payout: 0 }),
    );
    expect(await wallet.balance(userId)).toBe(31 + 100 + 31 + 5);
    expect(await wallet.hasFirstShiftBonus(userId)).toBe(true);
  });
});
