import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { emptyShiftStats, periodKey, pickCityEvents, type CityData } from "@taxiworld/shared";
import type { ShiftOutcome } from "../game/progress.ts";
import { ChallengeRepository } from "../db/challenges.ts";
import { LoadoutRepository } from "../db/loadouts.ts";
import { DatabaseShiftSink } from "../db/shiftSink.ts";
import { PassportRepository } from "../db/passport.ts";
import { ShiftRepository, type ShiftRecord } from "../db/shifts.ts";
import { SessionStore } from "../auth/sessions.ts";
import { WalletRepository } from "../db/wallet.ts";
import { migrate } from "../db/migrate.ts";
import { createCityRuntime } from "../game/simulation.ts";
import { buildTestApp, registerUser, type TestApp } from "../test/app.ts";
import { TEST_DAY, TEST_YESTERDAY, buildTestCity } from "../test/fixtures.ts";
import { startTestDatabase, type TestDatabase } from "../test/database.ts";
import { AUTH_RATE_LIMIT, GUEST_RATE_LIMIT } from "./auth.ts";
import { METRICS_RATE_LIMIT } from "./metrics.ts";

vi.mock(import("../game/simulation.ts"), async (original) => {
  const module = await original();
  return { ...module, createCityRuntime: vi.fn(module.createCityRuntime) };
});

let database: TestDatabase;
let testApp: TestApp;
let app: FastifyInstance;

beforeAll(async () => {
  database = await startTestDatabase();
});
afterAll(async () => database.stop());
beforeEach(async () => {
  await database.reset();
  testApp = await buildTestApp(database);
  app = testApp.app;
});
afterEach(async () => app.close());

function bearer(token: string) {
  return { authorization: `Bearer ${token}` };
}

function login(username: string, password: string, token?: string) {
  return app.inject({
    method: "POST",
    url: "/api/auth/login",
    payload: { username, password },
    headers: token ? bearer(token) : {},
  });
}

async function sessionTtl(): Promise<number[]> {
  const keys = await testApp.redis.keys("session:*");
  return Promise.all(keys.map((key) => testApp.redis.ttl(key)));
}

describe("migrations", () => {
  it("skips already applied migrations", async () => {
    expect(await migrate(database.pool)).toEqual([]);
  });
});

describe("GET /health", () => {
  it("is ok when stores respond", async () => {
    const response = await app.inject("/health");
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ ok: true });
  });

  describe("when Redis is down", () => {
    it("reports unavailable", async () => {
      vi.spyOn(testApp.redis, "ping").mockRejectedValue(new Error("connection refused"));
      const response = await app.inject("/health");
      expect(response.statusCode).toBe(503);
      expect(response.json()).toEqual({ ok: false });
    });
  });
});

describe("POST /api/auth/register", () => {
  it("creates a user and a session", async () => {
    const { token, user } = await registerUser(app, "Night_Owl");
    expect(user.username).toBe("Night_Owl");
    const me = await app.inject({ url: "/api/me", headers: bearer(token) });
    expect(me.json()).toEqual({ user, best: [], wallet: 0 });
  });

  it("rejects a taken name in any case", async () => {
    await registerUser(app, "Night_Owl");
    const response = await app.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: { username: "night_owl", password: "another-pass" },
    });
    expect(response.statusCode).toBe(409);
  });

  it("rejects an offensive username", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: { username: "xX_sh1t_Xx", password: "long-enough" },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().error).toBe("Pick a different name.");
  });

  it.each([
    ["a short username", { username: "ab", password: "long-enough" }],
    ["a username with spaces", { username: "night owl", password: "long-enough" }],
    ["a short password", { username: "night_owl", password: "short" }],
    ["a huge password", { username: "night_owl", password: "x".repeat(129) }],
    ["a missing password", { username: "night_owl" }],
  ])("rejects %s", async (_case, payload) => {
    const response = await app.inject({ method: "POST", url: "/api/auth/register", payload });
    expect(response.statusCode).toBe(400);
    expect(response.json().error).toEqual(expect.any(String));
  });

  describe("with a guest session", () => {
    const goal = {
      id: "d-test",
      text: "Test",
      stat: "fares",
      target: 10,
      reward: 5,
      scope: "total",
    } as const;
    const key = periodKey("day", new Date());

    async function seedGuest(): Promise<{ token: string; id: string }> {
      const response = await app.inject({
        method: "POST",
        url: "/api/auth/guest",
        payload: { name: "Night_Owl" },
      });
      const { token, user } = response.json();
      await new WalletRepository(database.pool).credit(database.pool, user.id, 37, "shift", "s1");
      await new ChallengeRepository(database.pool).advance(database.pool, user.id, [goal], key, {
        ...emptyShiftStats(),
        fares: 4,
      });
      return { token, id: user.id };
    }

    function parkedGuestShift(guestId: string): ShiftOutcome {
      return {
        ownerId: guestId,
        guest: true,
        city: "london",
        car: "cabbie",
        money: 30,
        fares: 2,
        poaches: 0,
        grade: "C",
        rank: 1,
        ranked: 1,
        durationSeconds: 60,
        sessionShift: 1,
        stats: { ...emptyShiftStats(), fares: 2, money: 30 },
        walletEarned: 3,
        payout: 12,
        party: false,
        playedAt: new Date(),
        metrics: { carryingSeconds: 20, contestedPickups: 0, crowdAvg: 1 },
        stamps: [],
      };
    }

    function registerAs(token?: string) {
      return app.inject({
        method: "POST",
        url: "/api/auth/register",
        payload: { username: "night_owl", password: "correct-horse" },
        headers: token ? bearer(token) : {},
      });
    }

    it("moves the guest wallet and challenges", async () => {
      const guest = await seedGuest();
      const { token, user } = (await registerAs(guest.token)).json();
      const me = await app.inject({ url: "/api/me", headers: bearer(token) });
      expect(me.json().wallet).toBe(37);
      const challenges = new ChallengeRepository(database.pool);
      expect((await challenges.progress(user.id, key)).get(goal.id)).toEqual({
        progress: 4,
        done: false,
      });
      expect((await challenges.progress(guest.id, key)).size).toBe(0);
      expect(await new WalletRepository(database.pool).balance(guest.id)).toBe(0);
    });

    it("moves the guest passport", async () => {
      const guest = await seedGuest();
      const passport = new PassportRepository(database.pool);
      await passport.save(database.pool, guest.id, "london", [{ landmark: "tower", gold: true }]);
      const { user } = (await registerAs(guest.token)).json();
      expect(await passport.load(user.id, "london")).toEqual([{ landmark: "tower", gold: true }]);
      expect(await passport.load(guest.id, "london")).toEqual([]);
    });

    it("revokes the guest token", async () => {
      const guest = await seedGuest();
      expect((await registerAs(guest.token)).statusCode).toBe(201);
      const me = await app.inject({ url: "/api/me", headers: bearer(guest.token) });
      expect(me.statusCode).toBe(401);
    });

    it("credits a later guest shift to the account", async () => {
      const guest = await seedGuest();
      const { token, user } = (await registerAs(guest.token)).json();
      const sink = new DatabaseShiftSink(database.pool, { error: vi.fn() }, async () => null);
      sink.record(parkedGuestShift(guest.id));
      await sink.flush();
      const me = await app.inject({ url: "/api/me", headers: bearer(token) });
      expect(me.json().wallet).toBe(37 + 15);
      const progress = await new ChallengeRepository(database.pool).progress(user.id, key);
      expect([...progress.values()].some((goal) => goal.progress > 0)).toBe(true);
      expect(await new WalletRepository(database.pool).balance(guest.id)).toBe(0);
      const { rows } = await database.pool.query("SELECT owner_id, guest FROM shift_metrics");
      expect(rows).toEqual([{ owner_id: user.id, guest: false }]);
      expect(await new ShiftRepository(database.pool).bestByUser(user.id)).toHaveLength(1);
    });

    describe("when the handover fails", () => {
      afterEach(() => vi.restoreAllMocks());

      it("creates nothing", async () => {
        const guest = await seedGuest();
        vi.spyOn(ChallengeRepository.prototype, "transferOwner").mockRejectedValueOnce(
          new Error("boom"),
        );
        expect((await registerAs(guest.token)).statusCode).toBe(500);
        expect((await login("night_owl", "correct-horse")).statusCode).toBe(401);
        expect(await new WalletRepository(database.pool).balance(guest.id)).toBe(37);
        const { rows } = await database.pool.query("SELECT 1 FROM owner_aliases");
        expect(rows).toHaveLength(0);
      });
    });

    it("leaves the guest alone without its token", async () => {
      const guest = await seedGuest();
      const { token } = (await registerAs()).json();
      const me = await app.inject({ url: "/api/me", headers: bearer(token) });
      expect(me.json().wallet).toBe(0);
      expect(await new WalletRepository(database.pool).balance(guest.id)).toBe(37);
    });
  });

  it("stores an argon2id hash", async () => {
    await registerUser(app, "night_owl", "correct-horse");
    const { rows } = await database.pool.query("SELECT password_hash FROM users");
    expect(rows[0].password_hash).toMatch(/^\$argon2id\$/);
  });
});

describe("POST /api/auth/login", () => {
  beforeEach(async () => {
    await registerUser(app, "night_owl", "correct-horse");
  });

  it("returns a session for valid credentials", async () => {
    const response = await login("NIGHT_OWL", "correct-horse");
    expect(response.statusCode).toBe(200);
    const { token, user } = response.json();
    expect(user.username).toBe("night_owl");
    expect((await app.inject({ url: "/api/me", headers: bearer(token) })).statusCode).toBe(200);
  });

  it("gives one answer for any failure", async () => {
    const wrongPassword = await login("night_owl", "wrong-horse");
    const unknownUser = await login("day_owl", "correct-horse");
    expect(wrongPassword.statusCode).toBe(401);
    expect(unknownUser.statusCode).toBe(401);
    expect(wrongPassword.json()).toEqual(unknownUser.json());
  });

  it("rate limits repeated attempts", async () => {
    const statuses: number[] = [];
    for (let i = 0; i <= AUTH_RATE_LIMIT.max; i++) {
      statuses.push((await login("night_owl", "wrong-horse")).statusCode);
    }
    expect(statuses.at(-1)).toBe(429);
  });

  describe("with a guest session", () => {
    const loadouts = () => new LoadoutRepository(database.pool);

    async function guestWithCab(): Promise<{ token: string; id: string }> {
      const response = await app.inject({
        method: "POST",
        url: "/api/auth/guest",
        payload: { name: "Night_Owl" },
      });
      const { token, user } = response.json();
      await database.pool.query("INSERT INTO inventory (owner_id, item) VALUES ($1, 'float')", [
        user.id,
      ]);
      await new WalletRepository(database.pool).credit(database.pool, user.id, 37, "shift", "s1");
      return { token, id: user.id };
    }

    it("moves a guest's cabs on login", async () => {
      const guest = await guestWithCab();
      const { token, user } = (await login("night_owl", "correct-horse", guest.token)).json();
      expect(await loadouts().owned(user.id)).toEqual(["float"]);
      expect(await loadouts().owned(guest.id)).toEqual([]);
      expect((await app.inject({ url: "/api/me", headers: bearer(token) })).json().wallet).toBe(37);
      const me = await app.inject({ url: "/api/me", headers: bearer(guest.token) });
      expect(me.statusCode).toBe(401);
    });

    it("hands nothing over on a wrong password", async () => {
      const guest = await guestWithCab();
      expect((await login("night_owl", "wrong-horse", guest.token)).statusCode).toBe(401);
      expect(await loadouts().owned(guest.id)).toEqual(["float"]);
      const me = await app.inject({ url: "/api/me", headers: bearer(guest.token) });
      expect(me.statusCode).toBe(200);
    });

    it("ignores a guest token it cannot resolve", async () => {
      const { token: account } = await registerUser(app, "day_owl");
      for (const token of ["unknown-token", account]) {
        expect((await login("night_owl", "correct-horse", token)).statusCode).toBe(200);
      }
      const { rows } = await database.pool.query("SELECT 1 FROM owner_aliases");
      expect(rows).toHaveLength(0);
    });

    describe("when revoking the guest token fails", () => {
      afterEach(() => vi.restoreAllMocks());

      it("still logs in", async () => {
        const guest = await guestWithCab();
        vi.spyOn(SessionStore.prototype, "destroy").mockRejectedValueOnce(new Error("redis down"));
        const response = await login("night_owl", "correct-horse", guest.token);
        expect(response.statusCode).toBe(200);
        expect(await loadouts().owned(response.json().user.id)).toEqual(["float"]);
      });
    });
  });
});

describe("POST /api/auth/guest", () => {
  function guest(name: unknown) {
    return app.inject({ method: "POST", url: "/api/auth/guest", payload: { name } });
  }

  it("creates a guest session", async () => {
    const response = await guest("Night_Owl");
    expect(response.statusCode).toBe(201);
    const { token, user } = response.json();
    expect(user).toEqual({
      id: expect.stringMatching(/^guest-/),
      username: "Night_Owl",
      guest: true,
    });
    const me = await app.inject({ url: "/api/me", headers: bearer(token) });
    expect(me.json()).toEqual({ user, best: [], wallet: 0 });
  });

  it("rejects an offensive name", async () => {
    const response = await guest("TurboFuuuck");
    expect(response.statusCode).toBe(400);
    expect(response.json().error).toBe("Pick a different name.");
  });

  it("allows names that are already taken", async () => {
    await registerUser(app, "night_owl");
    expect((await guest("night_owl")).statusCode).toBe(201);
  });

  it("keeps the session for 400 days", async () => {
    await guest("Night_Owl");
    expect(await sessionTtl()).toEqual([400 * 24 * 60 * 60]);
  });

  it("slides the session on use", async () => {
    const { token } = (await guest("Night_Owl")).json();
    const [key] = await testApp.redis.keys("session:*");
    await testApp.redis.expire(key!, 60);
    expect((await app.inject({ url: "/api/me", headers: bearer(token) })).statusCode).toBe(200);
    expect(await sessionTtl()).toEqual([400 * 24 * 60 * 60]);
  });

  describe("with an account session", () => {
    it("does not slide it", async () => {
      const { token } = await registerUser(app);
      const [key] = await testApp.redis.keys("session:*");
      await testApp.redis.expire(key!, 60);
      expect((await app.inject({ url: "/api/me", headers: bearer(token) })).statusCode).toBe(200);
      expect(await sessionTtl()).toEqual([60]);
    });
  });

  it.each([
    ["a short name", "ab"],
    ["a long name", "x".repeat(17)],
    ["a name with spaces", "night owl"],
    ["a missing name", undefined],
  ])("rejects %s", async (_case, name) => {
    expect((await guest(name)).statusCode).toBe(400);
  });

  it("rate limits guest creation", async () => {
    const statuses: number[] = [];
    for (let i = 0; i <= GUEST_RATE_LIMIT.max; i++)
      statuses.push((await guest(`guest${i}`)).statusCode);
    expect(statuses.at(-1)).toBe(429);
    expect(statuses.slice(0, -1).every((status) => status === 201)).toBe(true);
  });

  it("logs out", async () => {
    const { token } = (await guest("Night_Owl")).json();
    await app.inject({ method: "POST", url: "/api/auth/logout", headers: bearer(token) });
    expect((await app.inject({ url: "/api/me", headers: bearer(token) })).statusCode).toBe(401);
  });

  describe("when renaming with an existing guest token", () => {
    function renameAs(token: string, name: string) {
      return app.inject({
        method: "POST",
        url: "/api/auth/guest",
        headers: bearer(token),
        payload: { name },
      });
    }

    it("keeps the guest id and issues a new token", async () => {
      const first = (await guest("Night_Owl")).json();
      const response = await renameAs(first.token, "Dawn_Rider");
      expect(response.statusCode).toBe(201);
      const renamed = response.json();
      expect(renamed.user).toEqual({ id: first.user.id, username: "Dawn_Rider", guest: true });
      expect(renamed.token).not.toBe(first.token);
      const me = await app.inject({ url: "/api/me", headers: bearer(renamed.token) });
      expect(me.json().user).toEqual(renamed.user);
    });

    it("revokes the old token", async () => {
      const first = (await guest("Night_Owl")).json();
      await renameAs(first.token, "Dawn_Rider");
      const me = await app.inject({ url: "/api/me", headers: bearer(first.token) });
      expect(me.statusCode).toBe(401);
    });

    it("gives an account token a new guest id", async () => {
      const account = await registerUser(app);
      const response = await renameAs(account.token, "Dawn_Rider");
      expect(response.statusCode).toBe(201);
      expect(response.json().user.id).not.toBe(account.user.id);
      expect(response.json().user.id).toMatch(/^guest-/);
      const me = await app.inject({ url: "/api/me", headers: bearer(account.token) });
      expect(me.statusCode).toBe(200);
    });

    it("gives an unknown token a new guest id", async () => {
      const response = await renameAs("not-a-real-token", "Dawn_Rider");
      expect(response.statusCode).toBe(201);
      expect(response.json().user.id).toMatch(/^guest-/);
    });

    it("never takes an id from the request body", async () => {
      const response = await app.inject({
        method: "POST",
        url: "/api/auth/guest",
        payload: { name: "Dawn_Rider", id: "guest-chosen" },
      });
      expect(response.json().user.id).not.toBe("guest-chosen");
    });
  });
});

describe("POST /api/auth/logout", () => {
  it("invalidates the session", async () => {
    const { token } = await registerUser(app);
    const logout = await app.inject({
      method: "POST",
      url: "/api/auth/logout",
      headers: bearer(token),
    });
    expect(logout.statusCode).toBe(204);
    expect((await app.inject({ url: "/api/me", headers: bearer(token) })).statusCode).toBe(401);
  });
});

describe("GET /api/me", () => {
  it("requires a session", async () => {
    expect((await app.inject("/api/me")).statusCode).toBe(401);
  });

  it("rejects an unknown token", async () => {
    const response = await app.inject({ url: "/api/me", headers: bearer("not-a-session") });
    expect(response.statusCode).toBe(401);
  });

  it("shows the wallet balance", async () => {
    const { token, user } = await registerUser(app);
    await new WalletRepository(database.pool).credit(database.pool, user.id, 12, "shift", "s1");
    const response = await app.inject({ url: "/api/me", headers: bearer(token) });
    expect(response.json().wallet).toBe(12);
  });

  it("lists the best shift per city", async () => {
    const { token, user } = await registerUser(app);
    const shifts = new ShiftRepository(database.pool);
    await shifts.record(shift(user.id, 40.5));
    await shifts.record(shift(user.id, 90.25));
    const response = await app.inject({ url: "/api/me", headers: bearer(token) });
    expect(response.json().best).toEqual([
      expect.objectContaining({ city: "london", money: 90.25, fares: 3 }),
    ]);
  });
});

function shift(userId: string, money: number): ShiftRecord {
  return {
    userId,
    city: "london",
    car: "cabbie",
    money,
    fares: 3,
    poaches: 1,
    grade: "E",
    durationSeconds: 75,
    party: false,
  };
}

async function backdate(days: number): Promise<void> {
  await database.pool.query(
    `UPDATE shifts SET played_at = now() - make_interval(days => $1)
     WHERE id = (SELECT max(id) FROM shifts)`,
    [days],
  );
}

describe("GET /api/leaderboard", () => {
  it("ranks each user's best shift", async () => {
    const shifts = new ShiftRepository(database.pool);
    const ann = await registerUser(app, "ann");
    const bob = await registerUser(app, "bob");
    const cat = await registerUser(app, "cat");
    await shifts.record(shift(ann.user.id, 50));
    await shifts.record(shift(ann.user.id, 120));
    await shifts.record(shift(bob.user.id, 80));
    await shifts.record(shift(cat.user.id, 10));
    const response = await app.inject("/api/leaderboard?city=london&limit=2");
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual([
      {
        username: "ann",
        money: 120,
        fares: 3,
        grade: "E",
        car: "cabbie",
        playedAt: expect.any(String),
      },
      expect.objectContaining({ username: "bob", money: 80 }),
    ]);
  });

  it("rejects an unknown city", async () => {
    expect((await app.inject("/api/leaderboard?city=atlantis")).statusCode).toBe(400);
  });

  it("rejects an unknown period", async () => {
    expect((await app.inject("/api/leaderboard?city=london&period=year")).statusCode).toBe(400);
  });

  describe("with periods", () => {
    async function seed() {
      const shifts = new ShiftRepository(database.pool);
      const ann = await registerUser(app, "ann");
      const bob = await registerUser(app, "bob");
      const cat = await registerUser(app, "cat");
      await shifts.record(shift(ann.user.id, 300));
      await backdate(30);
      await shifts.record(shift(bob.user.id, 200));
      await backdate(8);
      await shifts.record(shift(cat.user.id, 100));
    }

    async function names(period: string) {
      const response = await app.inject(`/api/leaderboard?city=london&period=${period}`);
      return response.json().map((entry: { username: string }) => entry.username);
    }

    it("ranks today's shifts for day", async () => {
      await seed();
      expect(await names("day")).toEqual(["cat"]);
    });

    it("ranks this week's shifts for week", async () => {
      await seed();
      expect(await names("week")).toEqual(["cat"]);
    });

    it("ranks every shift for all", async () => {
      await seed();
      expect(await names("all")).toEqual(["ann", "bob", "cat"]);
    });
  });

  it("rejects an oversized limit", async () => {
    expect((await app.inject("/api/leaderboard?city=london&limit=5000")).statusCode).toBe(400);
  });
});

describe("POST /api/metrics/first-drive", () => {
  function firstDrive(payload: object, headers = {}) {
    return app.inject({ method: "POST", url: "/api/metrics/first-drive", payload, headers });
  }

  it("stores the time to first drive", async () => {
    const { token, user } = await registerUser(app);
    expect((await firstDrive({ ms: 4200 }, bearer(token))).statusCode).toBe(204);
    const { rows } = await database.pool.query("SELECT * FROM client_metrics");
    expect(rows).toEqual([
      expect.objectContaining({
        owner_id: user.id,
        guest: false,
        kind: "firstDrive",
        value_ms: 4200,
      }),
    ]);
  });

  it.each([
    ["a negative time", { ms: -1 }],
    ["a fractional time", { ms: 1.5 }],
    ["a time over ten minutes", { ms: 600_001 }],
    ["a missing time", {}],
  ])("rejects %s", async (_case, payload) => {
    const { token } = await registerUser(app);
    expect((await firstDrive(payload, bearer(token))).statusCode).toBe(400);
  });

  it("requires a session", async () => {
    expect((await firstDrive({ ms: 100 })).statusCode).toBe(401);
  });

  it("rate limits reports", async () => {
    const { token } = await registerUser(app);
    const statuses: number[] = [];
    for (let i = 0; i <= METRICS_RATE_LIMIT.max; i++) {
      statuses.push((await firstDrive({ ms: 100 }, bearer(token))).statusCode);
    }
    expect(statuses.at(-1)).toBe(429);
  });
});

describe("GET /api/cities/:id", () => {
  it("serves the city data", async () => {
    const response = await app.inject("/api/cities/london");
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ id: "london", name: "Test Town" });
  });

  it("does not build the city runtime", async () => {
    vi.mocked(createCityRuntime).mockClear();
    await app.inject("/api/cities/london");
    expect(createCityRuntime).not.toHaveBeenCalled();
  });

  it("compresses when asked", async () => {
    const response = await app.inject({
      url: "/api/cities/london",
      headers: { "accept-encoding": "gzip" },
    });
    expect(response.headers["content-encoding"]).toBe("gzip");
  });

  it("asks browsers to revalidate", async () => {
    const response = await app.inject("/api/cities/london");
    expect(response.headers["cache-control"]).toBe("no-cache");
    expect(response.headers.etag).toMatch(/^".+"$/);
  });

  describe("with the current etag", () => {
    it("answers 304 without a body", async () => {
      const { etag } = (await app.inject("/api/cities/london")).headers;
      const response = await app.inject({
        url: "/api/cities/london",
        headers: { "if-none-match": String(etag) },
      });
      expect(response.statusCode).toBe(304);
      expect(response.body).toBe("");
    });
  });

  describe("with a stale etag", () => {
    it("sends the data again", async () => {
      const response = await app.inject({
        url: "/api/cities/london",
        headers: { "if-none-match": '"old"' },
      });
      expect(response.statusCode).toBe(200);
    });
  });

  it("returns 404 for an unknown city", async () => {
    expect((await app.inject("/api/cities/atlantis")).statusCode).toBe(404);
  });

  describe("without generated data", () => {
    it("returns 503", async () => {
      const empty = await buildTestApp(database, {
        cityDirectory: await mkdtemp(join(tmpdir(), "taxiworld-empty-")),
      });
      expect((await empty.app.inject("/api/cities/london")).statusCode).toBe(503);
      await empty.app.close();
    });
  });
});

describe("GET /api/cities/:id/events", () => {
  function fixtureEvents(day: string) {
    const city = JSON.parse(JSON.stringify(buildTestCity())) as CityData;
    return pickCityEvents(city, day);
  }

  it("serves today's events", async () => {
    const response = await app.inject("/api/cities/london/events");
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ day: TEST_DAY, events: fixtureEvents(TEST_DAY) });
    expect(response.headers["cache-control"]).toBe("public, max-age=300");
  });

  it("serves yesterday's events", async () => {
    const response = await app.inject(`/api/cities/london/events?day=${TEST_YESTERDAY}`);
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ day: TEST_YESTERDAY, events: fixtureEvents(TEST_YESTERDAY) });
  });

  it("does not build the city runtime", async () => {
    vi.mocked(createCityRuntime).mockClear();
    await app.inject("/api/cities/london/events");
    expect(createCityRuntime).not.toHaveBeenCalled();
  });

  it.each(["2026-12-04", "2026-12-07", "2026-12-6", "2026-02-30", "today"])(
    "returns 404 for day %s",
    async (day) => {
      const response = await app.inject(`/api/cities/london/events?day=${day}`);
      expect(response.statusCode).toBe(404);
      expect(response.json()).toEqual({ error: "Unknown day" });
    },
  );

  it("returns 404 for an unknown city", async () => {
    const response = await app.inject("/api/cities/atlantis/events");
    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({ error: "Unknown city" });
  });

  describe("without generated data", () => {
    it("returns 503", async () => {
      const empty = await buildTestApp(database, {
        cityDirectory: await mkdtemp(join(tmpdir(), "taxiworld-empty-")),
      });
      expect((await empty.app.inject("/api/cities/london/events")).statusCode).toBe(503);
      await empty.app.close();
    });
  });
});

describe("with a client build", () => {
  it("serves the SPA outside /api", async () => {
    const clientDirectory = await mkdtemp(join(tmpdir(), "taxiworld-client-"));
    await writeFile(join(clientDirectory, "index.html"), "<title>Taxiworld</title>");
    const withClient = await buildTestApp(database, { clientDirectory });
    const page = await withClient.app.inject("/garage");
    const api = await withClient.app.inject("/api/nope");
    expect(page.body).toContain("Taxiworld");
    expect(api.statusCode).toBe(404);
    await withClient.app.close();
  });
});

describe("GET /metrics", () => {
  it("is disabled when metricsToken is not set", async () => {
    const response = await app.inject("/metrics");
    expect(response.statusCode).toBe(404);
  });

  it("requires the matching Bearer token and returns server metrics when authorized", async () => {
    const metered = await buildTestApp(database, {
      storageMode: "lean",
      redis: null,
      metricsToken: "secret-metrics-token",
      maxCcu: 500,
    });
    expect((await metered.app.inject("/metrics")).statusCode).toBe(401);
    expect(
      (
        await metered.app.inject({
          url: "/metrics",
          headers: { authorization: "Bearer wrong-token" },
        })
      ).statusCode,
    ).toBe(401);

    const ok = await metered.app.inject({
      url: "/metrics",
      headers: { authorization: "Bearer secret-metrics-token" },
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toMatchObject({
      storageMode: "lean",
      ccu: 0,
      maxCcu: 500,
      lobby: { worlds: 0, humans: 0 },
      ws: {
        connected: 0,
        activePlayers: 0,
        maxCcu: 500,
        slowConsumerCloses: 0,
        overloadRejects: 0,
      },
      batchedMetrics: { shiftQueue: 0, clientQueue: 0, flushErrors: 0 },
    });
    await metered.app.close();
  });
});
