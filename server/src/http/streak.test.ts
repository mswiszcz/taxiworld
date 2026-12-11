import { STREAK_REWARDS } from "@taxiworld/shared";
import type { FastifyInstance } from "fastify";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildTestApp, registerUser } from "../test/app.ts";
import { startTestDatabase, type TestDatabase } from "../test/database.ts";

let database: TestDatabase;
let app: FastifyInstance;
let currentDay = "2026-12-10";

beforeAll(async () => {
  database = await startTestDatabase();
});
afterAll(async () => database.stop());
beforeEach(async () => {
  await database.reset();
  currentDay = "2026-12-10";
  ({ app } = await buildTestApp(database, { today: () => currentDay }));
});
afterEach(async () => {
  await app.close();
});

describe("7-Day Streak HTTP routes", () => {
  it("requires authentication", async () => {
    expect((await app.inject({ url: "/api/streak" })).statusCode).toBe(401);
    expect((await app.inject({ method: "POST", url: "/api/streak/claim" })).statusCode).toBe(401);
  });

  it("claims consecutive UTC days, enforces same-day idempotency, grants grace, and resets after 3+ missed days", async () => {
    const { token } = await registerUser(app);
    const headers = { authorization: `Bearer ${token}` };

    const initial = await app.inject({ url: "/api/streak", headers });
    expect(initial.statusCode).toBe(200);
    expect(initial.json()).toMatchObject({
      today: "2026-12-10",
      activeDayIndex: 0,
      canClaim: true,
      claimedToday: false,
      rewards: STREAK_REWARDS,
    });

    // Day 1: 100 Coins
    const day1 = await app.inject({ method: "POST", url: "/api/streak/claim", headers });
    expect(day1.statusCode).toBe(200);
    expect(day1.json()).toMatchObject({
      claimedDayIndex: 0,
      reward: { kind: "coins", amount: 100 },
      state: { activeDayIndex: 0, claimedToday: true, canClaim: false },
      shop: { balance: 100 },
    });

    // Repeat claim on same UTC day -> 409
    const repeat = await app.inject({ method: "POST", url: "/api/streak/claim", headers });
    expect(repeat.statusCode).toBe(409);

    // Day 2: Exclusive Decal (graphicBolt)
    currentDay = "2026-12-11";
    const day2 = await app.inject({ method: "POST", url: "/api/streak/claim", headers });
    expect(day2.statusCode).toBe(200);
    expect(day2.json()).toMatchObject({
      claimedDayIndex: 1,
      reward: { kind: "cosmetic", item: "graphicBolt" },
      shop: { owned: ["graphicBolt"] },
    });

    // Miss 1 day (2-day gap) -> grace preserves streak and advances to Day 3 (250 Coins)
    currentDay = "2026-12-13";
    const stateGrace = await app.inject({ url: "/api/streak", headers });
    expect(stateGrace.json()).toMatchObject({
      activeDayIndex: 2,
      canClaim: true,
      graceUsed: true,
      reset: false,
    });
    const day3 = await app.inject({ method: "POST", url: "/api/streak/claim", headers });
    expect(day3.statusCode).toBe(200);
    expect(day3.json()).toMatchObject({
      claimedDayIndex: 2,
      reward: { kind: "coins", amount: 250 },
      shop: { balance: 350 },
    });

    // Day 4 (neonCyan) -> Day 5 (2x Coins 3 shifts)
    currentDay = "2026-12-14";
    const day4 = await app.inject({ method: "POST", url: "/api/streak/claim", headers });
    expect(day4.json().reward).toMatchObject({ kind: "cosmetic", item: "neonCyan" });

    currentDay = "2026-12-15";
    const day5 = await app.inject({ method: "POST", url: "/api/streak/claim", headers });
    expect(day5.statusCode).toBe(200);
    expect(day5.json()).toMatchObject({
      claimedDayIndex: 4,
      reward: { kind: "boost", shifts: 3 },
      coinBoostShifts: 3,
    });

    // Miss 2 full days (3-day diff) -> resets back to Day 1
    currentDay = "2026-12-18";
    const stateReset = await app.inject({ url: "/api/streak", headers });
    expect(stateReset.json()).toMatchObject({
      activeDayIndex: 0,
      canClaim: true,
      graceUsed: false,
      reset: true,
    });
  });

  it("pays fallback coins when cosmetic reward is already owned", async () => {
    const { token, user } = await registerUser(app, "bolt_owner");
    const headers = { authorization: `Bearer ${token}` };

    await database.pool.query("INSERT INTO inventory (owner_id, item) VALUES ($1, 'graphicBolt')", [
      user.id,
    ]);
    await app.inject({ method: "POST", url: "/api/streak/claim", headers });
    currentDay = "2026-12-11";
    const day2 = await app.inject({ method: "POST", url: "/api/streak/claim", headers });
    expect(day2.statusCode).toBe(200);
    expect(day2.json().reward).toEqual({
      kind: "coins",
      amount: 180,
      label: "180 Coins",
    });
    expect(day2.json().shop.balance).toBe(280);
  });
});
