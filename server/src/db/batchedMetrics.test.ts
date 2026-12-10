import { emptyShiftStats } from "@taxiworld/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { startTestDatabase, type TestDatabase } from "../test/database.ts";
import type { ShiftOutcome } from "../game/progress.ts";
import { BatchedMetricsSink, CachedLeaderboard, ownerSampleHit } from "./batchedMetrics.ts";

let database: TestDatabase;

beforeAll(async () => {
  database = await startTestDatabase();
});
afterAll(async () => database.stop());
beforeEach(async () => {
  await database.reset();
});

function outcome(overrides: Partial<ShiftOutcome> = {}): ShiftOutcome {
  return {
    ownerId: "poki-12345678",
    displayName: "Cabby1",
    guest: true,
    city: "london",
    car: "cabbie",
    money: 450,
    fares: 5,
    poaches: 1,
    grade: "C",
    rank: 2,
    ranked: 10,
    durationSeconds: 180,
    sessionShift: 1,
    stats: { ...emptyShiftStats(), fares: 5, poaches: 1, tips: 4, tipMoney: 12, money: 450 },
    walletEarned: 20,
    payout: 18,
    party: false,
    playedAt: new Date(Date.UTC(2026, 11, 10, 12, 0, 0)),
    stamps: [],
    metrics: { carryingSeconds: 95, contestedPickups: 2, crowdAvg: 3.5 },
    ...overrides,
  };
}

describe("BatchedMetricsSink", () => {
  it("batches shift_metrics, client_metrics, and leaderboard_scores in one flush", async () => {
    const log = { error: vi.fn() };
    const sink = new BatchedMetricsSink({ pool: database.pool, log, flushIntervalMs: 0 });
    sink.record(outcome({ ownerId: "poki-aaa11111", displayName: "Alpha", money: 300 }));
    sink.record(
      outcome({ ownerId: "poki-aaa11111", displayName: "Alpha", money: 650, sessionShift: 2 }),
    );
    sink.record(outcome({ ownerId: "poki-bbb22222", displayName: "Bravo", money: 500 }));
    sink.recordClient("poki-aaa11111", true, "firstDrive", 2400, "phone");
    await sink.stop();

    expect(log.error).not.toHaveBeenCalled();

    const shifts = await database.pool.query<{ count: string }>(
      "SELECT count(*) AS count FROM shift_metrics",
    );
    expect(Number(shifts.rows[0]!.count)).toBe(3);

    const clients = await database.pool.query<{ kind: string; value_ms: number; meta: string }>(
      "SELECT kind, value_ms, meta FROM client_metrics",
    );
    expect(clients.rows).toEqual([{ kind: "firstDrive", value_ms: 2400, meta: "phone" }]);

    const board = new CachedLeaderboard(
      database.pool,
      30_000,
      () => new Date(Date.UTC(2026, 11, 10, 13, 0, 0)),
    );
    const top = await board.leaderboard("london", "day", 10);
    expect(top.map((e) => [e.username, e.money])).toEqual([
      ["Alpha", 650],
      ["Bravo", 500],
    ]);

    // Higher score updates existing row; lower score does not overwrite
    const sink2 = new BatchedMetricsSink({ pool: database.pool, log, flushIntervalMs: 0 });
    sink2.record(
      outcome({ ownerId: "poki-bbb22222", displayName: "Bravo", money: 100, sessionShift: 2 }),
    );
    sink2.record(
      outcome({ ownerId: "poki-bbb22222", displayName: "Bravo", money: 900, sessionShift: 3 }),
    );
    await sink2.stop();

    const freshBoard = new CachedLeaderboard(
      database.pool,
      30_000,
      () => new Date(Date.UTC(2026, 11, 10, 13, 0, 0)),
    );
    const updated = await freshBoard.leaderboard("london", "all", 10);
    expect(updated.map((e) => [e.username, e.money])).toEqual([
      ["Bravo", 900],
      ["Alpha", 650],
    ]);
  });

  it("samples owners deterministically", () => {
    const first = ownerSampleHit("poki-user-42", 0.25);
    for (let i = 0; i < 10; i++) {
      expect(ownerSampleHit("poki-user-42", 0.25)).toBe(first);
    }
    expect(ownerSampleHit("poki-user-42", 1)).toBe(true);
    expect(ownerSampleHit("poki-user-42", 0)).toBe(false);
  });
});
