import { AD_ERRORS, type AdvertiserAuthResponse, type AdvertiserView } from "@taxiworld/shared";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { AdvertiserRepository } from "../ads/advertisers.ts";
import { AdvertiserSessionStore } from "../ads/advertiserSessions.ts";
import { buildTestApp, registerUser } from "../test/app.ts";
import { TEST_ADVERTISER_PASSWORD, signUpAdmin, signUpAdvertiser } from "../test/advertisers.ts";
import { startTestDatabase, type TestDatabase } from "../test/database.ts";
import { adGuards, advertiserOf } from "./adAuth.ts";

let database: TestDatabase;
let app: FastifyInstance;
let adminIds: string[];

beforeAll(async () => {
  database = await startTestDatabase();
});
afterAll(async () => database.stop());
beforeEach(async () => {
  await database.reset();
  adminIds = [];
  app = (await buildTestApp(database, { adAdmins: adminIds })).app;
});
afterEach(async () => app.close());

function bearer(token: string) {
  return { authorization: `Bearer ${token}` };
}

function signup(payload: Record<string, unknown>) {
  return app.inject({
    method: "POST",
    url: "/api/ads/auth/signup",
    payload: {
      email: "shop@example.com",
      password: TEST_ADVERTISER_PASSWORD,
      company: "Corner Shop",
      acceptTerms: true,
      ...payload,
    },
  });
}

function login(email: string, password: string) {
  return app.inject({ method: "POST", url: "/api/ads/auth/login", payload: { email, password } });
}

function me(token: string) {
  return app.inject({ url: "/api/ads/me", headers: bearer(token) });
}

describe("POST /api/ads/auth/signup", () => {
  it("creates an empty advertiser", async () => {
    const response = await signup({ email: " Shop@Example.com " });
    expect(response.statusCode).toBe(201);
    const { token, advertiser } = response.json<{ token: string; advertiser: AdvertiserView }>();
    expect(advertiser).toEqual({
      id: expect.any(String),
      email: "shop@example.com",
      company: "Corner Shop",
      balanceMicros: 0,
      admin: false,
    });
    expect((await me(token)).json()).toEqual(advertiser);
  });

  it("stores when the terms were accepted", async () => {
    await signup({});
    const { rows } = await database.pool.query(
      "SELECT terms_accepted_at FROM advertisers WHERE email = 'shop@example.com'",
    );
    expect(rows[0].terms_accepted_at).toBeInstanceOf(Date);
  });

  describe("when the email is taken in any case", () => {
    it("answers 409", async () => {
      await signup({});
      const response = await signup({ email: "SHOP@example.com" });
      expect(response.statusCode).toBe(409);
      expect(response.json()).toEqual({ error: AD_ERRORS.emailTaken });
    });
  });

  describe("without accepted terms", () => {
    it("answers 400 with the terms error", async () => {
      const response = await signup({ acceptTerms: false });
      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({ error: AD_ERRORS.termsRequired });
    });
  });

  describe("with a short password", () => {
    it("answers 400 with the length rule", async () => {
      const response = await signup({ password: "short" });
      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({ error: "Password must be at least 10 characters" });
    });
  });

  describe("with a malformed email", () => {
    it("answers 400", async () => {
      const response = await signup({ email: "not-an-email" });
      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({ error: "Enter a valid email address" });
    });
  });

  describe("with any email", () => {
    it.each(["admin@example.com", "root@taxiworld.test"])("never makes %s admin", async (email) => {
      adminIds.push(email);
      const response = await signup({ email });
      const { token, advertiser } = response.json<AdvertiserAuthResponse>();
      expect(advertiser.admin).toBe(false);
      expect((await me(token)).json().admin).toBe(false);
    });
  });
});

describe("POST /api/ads/auth/login", () => {
  it("returns a working token", async () => {
    const { id, email } = await signUpAdvertiser(app);
    const response = await login(email.toUpperCase(), TEST_ADVERTISER_PASSWORD);
    expect(response.statusCode).toBe(200);
    const { token, advertiser } = response.json<{ token: string; advertiser: AdvertiserView }>();
    expect(advertiser.id).toBe(id);
    expect((await me(token)).statusCode).toBe(200);
  });

  describe("with a wrong password or email", () => {
    it("answers the same 401", async () => {
      const { email } = await signUpAdvertiser(app);
      const wrongPassword = await login(email, "wrong-password-1");
      const unknownEmail = await login("nobody@example.com", TEST_ADVERTISER_PASSWORD);
      expect(wrongPassword.statusCode).toBe(401);
      expect(unknownEmail.statusCode).toBe(401);
      expect(wrongPassword.json()).toEqual({ error: AD_ERRORS.invalidCredentials });
      expect(unknownEmail.json()).toEqual(wrongPassword.json());
    });
  });

  describe("without a password", () => {
    it("answers 400", async () => {
      const response = await app.inject({
        method: "POST",
        url: "/api/ads/auth/login",
        payload: { email: "shop@example.com" },
      });
      expect(response.statusCode).toBe(400);
    });
  });
});

describe("POST /api/ads/auth/logout", () => {
  it("ends only that session", async () => {
    const { email, token } = await signUpAdvertiser(app);
    const other = (await login(email, TEST_ADVERTISER_PASSWORD)).json<{ token: string }>().token;
    const response = await app.inject({
      method: "POST",
      url: "/api/ads/auth/logout",
      headers: bearer(token),
    });
    expect(response.statusCode).toBe(204);
    expect((await me(token)).statusCode).toBe(401);
    expect((await me(other)).statusCode).toBe(200);
  });

  describe("without a token", () => {
    it("answers 401", async () => {
      const response = await app.inject({ method: "POST", url: "/api/ads/auth/logout" });
      expect(response.statusCode).toBe(401);
    });
  });
});

describe("GET /api/ads/me", () => {
  describe("without a token", () => {
    it("answers 401", async () => {
      const response = await app.inject({ url: "/api/ads/me" });
      expect(response.statusCode).toBe(401);
      expect(response.json()).toEqual({ error: AD_ERRORS.authRequired });
    });
  });

  describe("with a player token", () => {
    it("answers 401", async () => {
      const { token } = await registerUser(app);
      expect((await me(token)).statusCode).toBe(401);
    });
  });

  describe("with an advertiser token on player routes", () => {
    it("answers 401", async () => {
      const { token } = await signUpAdvertiser(app);
      const response = await app.inject({ url: "/api/me", headers: bearer(token) });
      expect(response.statusCode).toBe(401);
    });
  });

  describe("when the advertiser row is gone", () => {
    it("answers 401", async () => {
      const { id, token } = await signUpAdvertiser(app);
      await database.pool.query("DELETE FROM advertisers WHERE id = $1", [id]);
      expect((await me(token)).statusCode).toBe(401);
    });
  });

  describe("when the id is listed as admin", () => {
    it("reports admin", async () => {
      const { token } = await signUpAdmin(app, adminIds);
      expect((await me(token)).json().admin).toBe(true);
    });
  });
});

describe("admin guard", () => {
  let guarded: FastifyInstance;

  beforeEach(async () => {
    const testApp = await buildTestApp(database, { adAdmins: adminIds });
    guarded = testApp.app;
    const guards = adGuards({
      sessions: new AdvertiserSessionStore(testApp.redis),
      advertisers: new AdvertiserRepository(database.pool),
      adminIds,
    });
    guarded.get("/test/admin", { preHandler: guards.admin }, async (request) => ({
      email: advertiserOf(request).email,
    }));
  });
  afterEach(async () => guarded.close());

  function adminRoute(token?: string) {
    return guarded.inject({ url: "/test/admin", headers: token ? bearer(token) : {} });
  }

  it("lets an admin through", async () => {
    const { token, email } = await signUpAdmin(guarded, adminIds);
    const response = await adminRoute(token);
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ email });
  });

  describe("with a normal advertiser", () => {
    it("answers 403", async () => {
      const { token } = await signUpAdvertiser(guarded);
      const response = await adminRoute(token);
      expect(response.statusCode).toBe(403);
      expect(response.json()).toEqual({ error: AD_ERRORS.adminOnly });
    });
  });

  describe("without a token", () => {
    it("answers 401", async () => {
      const response = await adminRoute();
      expect(response.statusCode).toBe(401);
      expect(response.json()).toEqual({ error: AD_ERRORS.authRequired });
    });
  });
});

describe("advertiserOf", () => {
  describe("without the guard", () => {
    it("throws", () => {
      expect(() => advertiserOf({ advertiser: null } as FastifyRequest)).toThrow(
        "Route is missing the advertiser preHandler",
      );
    });
  });
});
