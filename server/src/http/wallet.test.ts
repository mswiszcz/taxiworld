import { PODIUM_BOOST, emptyShiftStats } from "@taxiworld/shared";
import type { FastifyInstance } from "fastify";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { WalletRepository } from "../db/wallet.ts";
import { AdBonusStore } from "../game/adBonusStore.ts";
import type { ShiftOutcome } from "../game/progress.ts";
import { buildTestApp, registerUser, type TestApp } from "../test/app.ts";
import { startTestDatabase, type TestDatabase } from "../test/database.ts";

let database: TestDatabase;
let app: FastifyInstance;
let redis: TestApp["redis"];

beforeAll(async () => {
  database = await startTestDatabase();
});
afterAll(async () => database.stop());
beforeEach(async () => {
  await database.reset();
  ({ app, redis } = await buildTestApp(database));
});
afterEach(async () => app.close());

function shift(ownerId: string, guest = false): ShiftOutcome {
  return {
    ownerId,
    guest,
    city: "london",
    car: "cabbie",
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
  };
}

function issue(outcome: ShiftOutcome): string {
  return new AdBonusStore(redis, app.log).issue(outcome)!;
}

function claim(token: string | null, payload: unknown) {
  return app.inject({
    method: "POST",
    url: "/api/wallet/ad-bonus",
    payload: payload as object,
    ...(token && { headers: { authorization: `Bearer ${token}` } }),
  });
}

async function walletOf(token: string): Promise<number> {
  const response = await app.inject({
    url: "/api/me",
    headers: { authorization: `Bearer ${token}` },
  });
  return response.json().wallet;
}

async function guest(): Promise<{ token: string; id: string }> {
  const response = await app.inject({
    method: "POST",
    url: "/api/auth/guest",
    payload: { name: "Night_Owl" },
  });
  const { token, user } = response.json();
  return { token, id: user.id };
}

describe("POST /api/wallet/ad-bonus", () => {
  it("requires a session", async () => {
    expect((await claim(null, { bonus: "abc" })).statusCode).toBe(401);
  });

  it("rejects a malformed body", async () => {
    const { token } = await registerUser(app);
    expect((await claim(token, { bonus: 42 })).statusCode).toBe(400);
  });

  it("rejects an unknown claim", async () => {
    const { token } = await registerUser(app);
    expect((await claim(token, { bonus: "nope" })).statusCode).toBe(404);
  });

  describe("with an owned claim", () => {
    it("credits the shift's earnings", async () => {
      const { token, user } = await registerUser(app);
      const bonus = issue(shift(user.id));
      const response = await claim(token, { bonus });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ wallet: 13 });
      expect(await walletOf(token)).toBe(13);
    });

    it("pays out only once", async () => {
      const { token, user } = await registerUser(app);
      const bonus = issue(shift(user.id));
      await claim(token, { bonus });
      expect((await claim(token, { bonus })).statusCode).toBe(404);
      expect(await walletOf(token)).toBe(13);
    });

    it("pays once per shift", async () => {
      const { token, user } = await registerUser(app);
      const first = issue(shift(user.id));
      const second = issue(shift(user.id));
      await claim(token, { bonus: first });
      expect((await claim(token, { bonus: second })).statusCode).toBe(404);
      expect(await walletOf(token)).toBe(13);
    });

    it("pays a guest", async () => {
      const visitor = await guest();
      const bonus = issue(shift(visitor.id, true));
      expect((await claim(visitor.token, { bonus })).json()).toEqual({ wallet: 13 });
    });
  });

  describe("with someone else's claim", () => {
    it("refuses and keeps it for the owner", async () => {
      const owner = await registerUser(app);
      const thief = await registerUser(app, "sly_sid");
      const bonus = issue(shift(owner.user.id));
      expect((await claim(thief.token, { bonus })).statusCode).toBe(404);
      expect(await walletOf(thief.token)).toBe(0);
      expect((await claim(owner.token, { bonus })).statusCode).toBe(200);
    });
  });

  describe("when crediting fails", () => {
    it("keeps the claim for a retry", async () => {
      const { token, user } = await registerUser(app);
      const bonus = issue(shift(user.id));
      const credit = vi.spyOn(WalletRepository.prototype, "credit");
      credit.mockRejectedValueOnce(new Error("db down"));
      expect((await claim(token, { bonus })).statusCode).toBe(500);
      credit.mockRestore();
      expect((await claim(token, { bonus })).json()).toEqual({ wallet: 13 });
    });
  });

  describe("when the guest registered after the shift", () => {
    it("credits the account", async () => {
      const visitor = await guest();
      const bonus = issue(shift(visitor.id, true));
      const registered = await app.inject({
        method: "POST",
        url: "/api/auth/register",
        headers: { authorization: `Bearer ${visitor.token}` },
        payload: { username: "night_owl", password: "correct-horse" },
      });
      const { token } = registered.json();
      expect((await claim(token, { bonus })).json()).toEqual({ wallet: 13 });
      expect(await walletOf(token)).toBe(13);
    });
  });
});

describe("rewarded ad perks routes", () => {
  it("grants and peeks a test drive for a paid unowned cab", async () => {
    const { token } = await registerUser(app);
    const freeRes = await app.inject({
      method: "POST",
      url: "/api/wallet/ad-test-drive",
      headers: { authorization: `Bearer ${token}` },
      payload: { car: "cabbie" },
    });
    expect(freeRes.statusCode).toBe(400);

    const grant = await app.inject({
      method: "POST",
      url: "/api/wallet/ad-test-drive",
      headers: { authorization: `Bearer ${token}` },
      payload: { car: "pickup" },
    });
    expect(grant.statusCode).toBe(200);
    expect(grant.json()).toMatchObject({ car: "pickup" });

    const perks = await app.inject({
      url: "/api/wallet/perks",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(perks.json()).toEqual({ coinBoostShifts: 0, testDriveCar: "pickup" });
  });

  it("grants 2x coin boost shifts", async () => {
    const { token } = await registerUser(app);
    const response = await app.inject({
      method: "POST",
      url: "/api/wallet/ad-coin-boost",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ shiftsLeft: 2 });

    const perks = await app.inject({
      url: "/api/wallet/perks",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(perks.json()).toEqual({ coinBoostShifts: 2, testDriveCar: null });
  });
});

describe("POST /api/wallet/podium-boost", () => {
  function podium(token: string | null, payload: unknown) {
    return app.inject({
      method: "POST",
      url: "/api/wallet/podium-boost",
      payload: payload as object,
      ...(token && { headers: { authorization: `Bearer ${token}` } }),
    });
  }

  it("requires a session and validates the claim", async () => {
    expect((await podium(null, { bonus: "abc" })).statusCode).toBe(401);
    const { token } = await registerUser(app);
    expect((await podium(token, { bonus: 42 })).statusCode).toBe(400);
    expect((await podium(token, { bonus: "missing" })).statusCode).toBe(404);
  });

  it("credits double coins, arms 1 coin boost + rare start item, and consumes token once", async () => {
    const owner = await registerUser(app);
    const thief = await registerUser(app, "sly_fox");
    const bonus = issue(shift(owner.user.id));

    expect((await podium(thief.token, { bonus })).statusCode).toBe(404);
    expect(await walletOf(thief.token)).toBe(0);

    const response = await podium(owner.token, { bonus });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.wallet).toBe(13);
    expect(body.shiftsLeft).toBe(PODIUM_BOOST.coinBoostShifts);
    expect(PODIUM_BOOST.startingItems).toContain(body.startItem);
    expect(await walletOf(owner.token)).toBe(13);

    const perks = await app.inject({
      url: "/api/wallet/perks",
      headers: { authorization: `Bearer ${owner.token}` },
    });
    expect(perks.json()).toEqual({
      coinBoostShifts: PODIUM_BOOST.coinBoostShifts,
      testDriveCar: null,
      startItem: body.startItem,
    });

    expect((await podium(owner.token, { bonus })).statusCode).toBe(404);
    expect((await claim(owner.token, { bonus })).statusCode).toBe(404);
    expect(await walletOf(owner.token)).toBe(13);
  });
});
