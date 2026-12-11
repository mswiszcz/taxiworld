import { RUSH_PASS_CHALLENGE_XP, emptyShiftStats } from "@taxiworld/shared";
import type { FastifyInstance } from "fastify";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { RushPassRepository } from "../db/rushPass.ts";
import { DatabaseShiftSink } from "../db/shiftSink.ts";
import { buildTestApp, registerUser } from "../test/app.ts";
import { startTestDatabase, type TestDatabase } from "../test/database.ts";

let database: TestDatabase;
let app: FastifyInstance;
const FIXED_DAY = "2026-12-11";

beforeAll(async () => {
  database = await startTestDatabase();
});
afterAll(async () => database.stop());
beforeEach(async () => {
  await database.reset();
  ({ app } = await buildTestApp(database, { today: () => FIXED_DAY }));
});
afterEach(async () => {
  await app.close();
});

describe("London Rush Pass HTTP & progression", () => {
  it("requires authentication", async () => {
    expect((await app.inject({ url: "/api/rush-pass" })).statusCode).toBe(401);
    expect(
      (
        await app.inject({
          method: "POST",
          url: "/api/rush-pass/claim",
          payload: { tier: 1, track: "free" },
        })
      ).statusCode,
    ).toBe(401);
  });

  it("accumulates XP from Shift Rep and Challenges, gates locked/premium tiers, and enforces claim idempotency", async () => {
    const { token, user } = await registerUser(app, "pass_runner");
    const headers = { authorization: `Bearer ${token}` };

    const initial = await app.inject({ url: "/api/rush-pass", headers });
    expect(initial.statusCode).toBe(200);
    expect(initial.json()).toMatchObject({
      tier: 0,
      xp: 0,
      premiumUnlocked: false,
      claimedFree: [],
      claimedPremium: [],
    });

    // Claiming locked tier -> 403
    const locked = await app.inject({
      method: "POST",
      url: "/api/rush-pass/claim",
      headers,
      payload: { tier: 1, track: "free" },
    });
    expect(locked.statusCode).toBe(403);

    // Record a shift that earns enough Rep + daily/weekly challenge completions to unlock Tier 1+
    const sink = new DatabaseShiftSink(database.pool, { error: () => undefined }, async () => []);
    const stats = {
      ...emptyShiftStats(),
      fares: 15,
      speedy: 10,
      drifts: 20,
      closeShaves: 8,
      airTimes: 5,
      smashes: 10,
      poaches: 3,
      coins: 60,
      tips: 5,
      tipMoney: 30,
      money: 220,
    };
    sink.record({
      ownerId: user.id,
      displayName: user.username,
      guest: false,
      city: "london",
      car: "cabbie",
      money: 220,
      fares: 15,
      poaches: 3,
      grade: "D",
      rank: 1,
      ranked: 1,
      durationSeconds: 180,
      sessionShift: 1,
      stats,
      walletEarned: 10,
      payout: 12,
      party: false,
      playedAt: new Date(`${FIXED_DAY}T12:00:00Z`),
      metrics: { carryingSeconds: 60, contestedPickups: 1, crowdAvg: 2 },
      stamps: [],
    });
    await sink.flush();

    const afterShift = await app.inject({ url: "/api/rush-pass", headers });
    const pass = afterShift.json();
    expect(pass.tier).toBeGreaterThanOrEqual(2);
    expect(pass.xp).toBeGreaterThanOrEqual(RUSH_PASS_CHALLENGE_XP.day);

    // Claim free Tier 1 (75 Coins)
    const claimFree = await app.inject({
      method: "POST",
      url: "/api/rush-pass/claim",
      headers,
      payload: { tier: 1, track: "free" },
    });
    expect(claimFree.statusCode).toBe(200);
    expect(claimFree.json().reward).toMatchObject({ kind: "coins", amount: 75 });
    expect(claimFree.json().state.claimedFree).toContain(1);

    // Duplicate free claim -> 409
    const duplicate = await app.inject({
      method: "POST",
      url: "/api/rush-pass/claim",
      headers,
      payload: { tier: 1, track: "free" },
    });
    expect(duplicate.statusCode).toBe(409);

    // Premium claim while locked -> 403
    const premLocked = await app.inject({
      method: "POST",
      url: "/api/rush-pass/claim",
      headers,
      payload: { tier: 1, track: "premium" },
    });
    expect(premLocked.statusCode).toBe(403);

    // Unlock premium and claim Tier 1 + Tier 2 premium
    await new RushPassRepository(database.pool).unlockPremium(
      database.pool,
      user.id,
      pass.seasonId,
    );
    const claimPrem = await app.inject({
      method: "POST",
      url: "/api/rush-pass/claim",
      headers,
      payload: { tier: 1, track: "premium" },
    });
    expect(claimPrem.statusCode).toBe(200);
    expect(claimPrem.json().reward).toMatchObject({ kind: "coins", amount: 150 });
    expect(claimPrem.json().state.claimedPremium).toContain(1);
  });
});
