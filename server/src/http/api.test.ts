import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ShiftRepository, type ShiftRecord } from "../db/shifts.ts";
import { migrate } from "../db/migrate.ts";
import { buildTestApp, registerUser, type TestApp } from "../test/app.ts";
import { startTestDatabase, type TestDatabase } from "../test/database.ts";
import { AUTH_RATE_LIMIT, GUEST_RATE_LIMIT } from "./auth.ts";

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

function login(username: string, password: string) {
  return app.inject({ method: "POST", url: "/api/auth/login", payload: { username, password } });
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
    expect(me.json()).toEqual({ user, best: [] });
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
    expect(me.json()).toEqual({ user, best: [] });
  });

  it("allows names that are already taken", async () => {
    await registerUser(app, "night_owl");
    expect((await guest("night_owl")).statusCode).toBe(201);
  });

  it("expires the session after a day", async () => {
    const { token } = (await guest("Night_Owl")).json();
    const keys = await testApp.redis.keys("session:*");
    expect(await testApp.redis.ttl(keys[0]!)).toBe(24 * 60 * 60);
    expect(token).toEqual(expect.any(String));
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
    driver: "pearl",
    money,
    fares: 3,
    poaches: 1,
    grade: "E",
    durationSeconds: 75,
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
        driver: "pearl",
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

describe("GET /api/cities/:id", () => {
  it("serves the city data", async () => {
    const response = await app.inject("/api/cities/london");
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ id: "london", name: "Test Town" });
  });

  it("compresses when asked", async () => {
    const response = await app.inject({
      url: "/api/cities/london",
      headers: { "accept-encoding": "gzip" },
    });
    expect(response.headers["content-encoding"]).toBe("gzip");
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
