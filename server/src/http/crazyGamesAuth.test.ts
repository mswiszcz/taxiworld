import type { FastifyInstance } from "fastify";
import {
  SignJWT,
  createLocalJWKSet,
  errors,
  exportJWK,
  generateKeyPair,
  type CryptoKey,
  type JWTVerifyGetKey,
} from "jose";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { LoadoutRepository } from "../db/loadouts.ts";
import { WalletRepository } from "../db/wallet.ts";
import { buildTestApp, registerUser } from "../test/app.ts";
import { startTestDatabase, type TestDatabase } from "../test/database.ts";
import { AUTH_RATE_LIMIT } from "./auth.ts";

const GAME_ID = "20267";
const KEY_ID = "ingame-auth";
const CLAIMS = {
  userId: "UOuZBKgjwpY9k4TSBB2NPugbsHD3",
  gameId: GAME_ID,
  username: "RustyCake.ZU9H",
  profilePictureUrl: "https://images.crazygames.com/userportal/avatars/16.png",
};

let database: TestDatabase;
let app: FastifyInstance;
let signingKey: CryptoKey;
let keys: JWTVerifyGetKey;

beforeAll(async () => {
  database = await startTestDatabase();
  const pair = await generateKeyPair("RS256");
  signingKey = pair.privateKey;
  keys = createLocalJWKSet({
    keys: [{ ...(await exportJWK(pair.publicKey)), kid: KEY_ID, alg: "RS256" }],
  });
});
afterAll(async () => database.stop());
beforeEach(async () => {
  await database.reset();
  app = (await buildTestApp(database, { crazyGames: { gameId: GAME_ID, keys } })).app;
});
afterEach(async () => app.close());

function bearer(token: string) {
  return { authorization: `Bearer ${token}` };
}

function sign(
  claims: Partial<typeof CLAIMS> = {},
  { key = signingKey, expiresAt = "1h" }: { key?: CryptoKey; expiresAt?: string | number } = {},
): Promise<string> {
  return new SignJWT({ ...CLAIMS, ...claims })
    .setProtectedHeader({ alg: "RS256", kid: KEY_ID })
    .setIssuedAt(typeof expiresAt === "number" ? expiresAt - 3600 : undefined)
    .setExpirationTime(expiresAt)
    .sign(key);
}

function signIn(payload: object, headers: Record<string, string> = {}) {
  return app.inject({ method: "POST", url: "/api/auth/crazygames", payload, headers });
}

async function signInWith(claims: Partial<typeof CLAIMS> = {}) {
  return signIn({ token: await sign(claims) });
}

async function userCount(): Promise<number> {
  const { rows } = await database.pool.query<{ count: string }>("SELECT count(*) FROM users");
  return Number(rows[0]!.count);
}

describe("POST /api/auth/crazygames", () => {
  describe("with a new CrazyGames user", () => {
    it("creates an account and a session", async () => {
      const response = await signInWith();
      expect(response.statusCode).toBe(201);
      const { token, user } = response.json();
      expect(user).toMatchObject({ username: "RustyCake_ZU9H", guest: false });
      const me = await app.inject({ url: "/api/me", headers: bearer(token) });
      expect(me.statusCode).toBe(200);
      expect(me.json().user).toEqual({ id: user.id, username: "RustyCake_ZU9H", guest: false });
    });

    it("falls back from an offensive name", async () => {
      const { user } = (await signInWith({ username: "Big.Sh1t" })).json();
      expect(user.username).toBe("cabbie");
    });

    it("suffixes a taken name", async () => {
      await registerUser(app, "rustycake_zu9h");
      const { user } = (await signInWith()).json();
      expect(user.username).toMatch(/^RustyCake_ZU9H_\d+$/);
      expect(user.username.length).toBeLessThanOrEqual(20);
    });

    it("cannot log in with a password", async () => {
      await signInWith();
      const login = (password: string, username = "RustyCake_ZU9H") =>
        app.inject({ method: "POST", url: "/api/auth/login", payload: { username, password } });
      const withoutPassword = await login("correct-horse");
      const unknownUser = await login("correct-horse", "nobody_here");
      expect(withoutPassword.statusCode).toBe(401);
      expect(withoutPassword.json()).toEqual(unknownUser.json());
      expect((await login("")).statusCode).toBe(401);
    });
  });

  describe("with a known CrazyGames user", () => {
    it("returns the same account", async () => {
      const first = (await signInWith()).json();
      const second = await signInWith();
      expect(second.statusCode).toBe(200);
      expect(second.json().user.id).toBe(first.user.id);
      expect(second.json().token).not.toBe(first.token);
      expect(await userCount()).toBe(1);
    });

    it("follows a CrazyGames rename", async () => {
      const first = (await signInWith()).json();
      const { user } = (await signInWith({ username: "NewName.42" })).json();
      expect(user).toMatchObject({ id: first.user.id, username: "NewName_42" });
      const me = await app.inject({ url: "/api/me", headers: bearer(first.token) });
      expect(me.json().user.username).toBe("NewName_42");
    });

    it("keeps a suffixed name", async () => {
      await registerUser(app, "rustycake_zu9h");
      const first = (await signInWith()).json();
      await database.pool.query("DELETE FROM users WHERE username = 'rustycake_zu9h'");
      const { user } = (await signInWith()).json();
      expect(user).toEqual(first.user);
    });

    it("keeps the name when the new one is unusable", async () => {
      const first = (await signInWith()).json();
      const { user } = (await signInWith({ username: "ü-!" })).json();
      expect(user).toEqual(first.user);
    });

    it("keeps the name when the new one is offensive", async () => {
      const first = (await signInWith()).json();
      const { user } = (await signInWith({ username: "xXfuckXx" })).json();
      expect(user).toEqual(first.user);
    });

    it("keeps the old name on a clash", async () => {
      const first = (await signInWith()).json();
      await registerUser(app, "taken_name");
      const { user } = (await signInWith({ username: "Taken.Name" })).json();
      expect(user).toMatchObject({ id: first.user.id, username: "RustyCake_ZU9H" });
    });
  });

  describe("with a guest session", () => {
    async function seedGuest(): Promise<{ token: string; id: string }> {
      const response = await app.inject({
        method: "POST",
        url: "/api/auth/guest",
        payload: { name: "Night_Owl" },
      });
      const { token, user } = response.json();
      await new WalletRepository(database.pool).credit(database.pool, user.id, 37, "shift", "s1");
      return { token, id: user.id };
    }

    it("moves the guest wallet to the new account", async () => {
      const guest = await seedGuest();
      const response = await signIn({ token: await sign() }, bearer(guest.token));
      const me = await app.inject({ url: "/api/me", headers: bearer(response.json().token) });
      expect(me.json().wallet).toBe(37);
      expect(await new WalletRepository(database.pool).balance(guest.id)).toBe(0);
      const guestMe = await app.inject({ url: "/api/me", headers: bearer(guest.token) });
      expect(guestMe.statusCode).toBe(401);
    });

    describe("with a known account", () => {
      it("moves the guest's wallet and cabs", async () => {
        await signInWith();
        const guest = await seedGuest();
        await database.pool.query("INSERT INTO inventory (owner_id, item) VALUES ($1, 'pickup')", [
          guest.id,
        ]);
        const response = await signIn({ token: await sign() }, bearer(guest.token));
        expect(response.statusCode).toBe(200);
        const { token, user } = response.json();
        const me = await app.inject({ url: "/api/me", headers: bearer(token) });
        expect(me.json().wallet).toBe(37);
        expect(await new LoadoutRepository(database.pool).owned(user.id)).toEqual(["pickup"]);
        expect(await new WalletRepository(database.pool).balance(guest.id)).toBe(0);
        const guestMe = await app.inject({ url: "/api/me", headers: bearer(guest.token) });
        expect(guestMe.statusCode).toBe(401);
      });
    });
  });

  describe("with a bad token", () => {
    it("rejects another game's token", async () => {
      expect((await signInWith({ gameId: "99999" })).statusCode).toBe(401);
    });

    it("rejects an expired token", async () => {
      const token = await sign({}, { expiresAt: Math.floor(Date.now() / 1000) - 60 });
      expect((await signIn({ token })).statusCode).toBe(401);
    });

    it("rejects a foreign signature", async () => {
      const { privateKey } = await generateKeyPair("RS256");
      expect((await signIn({ token: await sign({}, { key: privateKey }) })).statusCode).toBe(401);
    });

    it("rejects a token without an expiry", async () => {
      const token = await new SignJWT(CLAIMS)
        .setProtectedHeader({ alg: "RS256", kid: KEY_ID })
        .sign(signingKey);
      expect((await signIn({ token })).statusCode).toBe(401);
    });

    it("rejects garbage", async () => {
      expect((await signIn({ token: "not.a.jwt" })).statusCode).toBe(401);
    });

    it("creates nothing", async () => {
      await signInWith({ gameId: "99999" });
      expect(await userCount()).toBe(0);
    });
  });

  it("rejects a malformed body", async () => {
    expect((await signIn({})).statusCode).toBe(400);
    expect((await signIn({ token: 42 })).statusCode).toBe(400);
  });

  it("rate limits repeated attempts", async () => {
    const statuses: number[] = [];
    for (let i = 0; i <= AUTH_RATE_LIMIT.max; i++) {
      statuses.push((await signIn({ token: "not.a.jwt" })).statusCode);
    }
    expect(statuses.at(-1)).toBe(429);
  });

  describe("when the CrazyGames keys are unreachable", () => {
    const failures = {
      "a timeout": new errors.JWKSTimeout(),
      "a non-200 answer": new errors.JOSEError("Expected 200 OK"),
      "a network error": new TypeError("fetch failed"),
    };

    for (const [kind, failure] of Object.entries(failures)) {
      it(`answers 503 on ${kind}`, async () => {
        const down = await buildTestApp(database, {
          crazyGames: { gameId: GAME_ID, keys: () => Promise.reject(failure) },
        });
        const response = await down.app.inject({
          method: "POST",
          url: "/api/auth/crazygames",
          payload: { token: await sign() },
        });
        expect(response.statusCode).toBe(503);
        expect(response.json()).toEqual({ error: expect.any(String) });
        await down.app.close();
      });
    }
  });

  describe("behind a proxy", () => {
    async function limitedFor(trustProxy?: string[]): Promise<number> {
      const proxied = (
        await buildTestApp(database, { crazyGames: { gameId: GAME_ID, keys }, trustProxy })
      ).app;
      const from = (address: string) =>
        proxied.inject({
          method: "POST",
          url: "/api/auth/crazygames",
          payload: { token: "not.a.jwt" },
          headers: { "x-forwarded-for": address },
        });
      for (let i = 0; i < AUTH_RATE_LIMIT.max; i++) await from("203.0.113.1");
      const status = (await from("203.0.113.2")).statusCode;
      await proxied.close();
      return status;
    }

    it("limits each client separately when trusted", async () => {
      expect(await limitedFor(["127.0.0.1"])).toBe(401);
    });

    it("limits all clients together when not trusted", async () => {
      expect(await limitedFor()).toBe(429);
    });
  });

  describe("without a game id", () => {
    it("is not found", async () => {
      const plain = (await buildTestApp(database)).app;
      const response = await plain.inject({
        method: "POST",
        url: "/api/auth/crazygames",
        payload: { token: await sign() },
      });
      expect(response.statusCode).toBe(404);
      await plain.close();
    });
  });
});
