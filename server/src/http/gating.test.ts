import { fileURLToPath } from "node:url";
import { PARODY_CREATIVES } from "@taxiworld/shared";
import type { FastifyInstance } from "fastify";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildTestApp } from "../test/app.ts";
import { startTestDatabase, type TestDatabase } from "../test/database.ts";

let database: TestDatabase;
let app: FastifyInstance;

const SHIPPED_DIRECTORY = fileURLToPath(new URL("../../ads", import.meta.url));
const SHIPPED_PARODY = PARODY_CREATIVES.billboard[0]!;

beforeAll(async () => {
  database = await startTestDatabase();
});
afterAll(async () => database.stop());

beforeEach(async () => {
  await database.reset();
  app = (
    await buildTestApp(database, {
      adDirectory: SHIPPED_DIRECTORY,
      paidAds: false,
      ownAccounts: false,
    })
  ).app;
});
afterEach(async () => app.close());

describe("when paidAds and ownAccounts are disabled", () => {
  it("still serves shipped parody billboard webps", async () => {
    const response = await app.inject(`/api/ads/creatives/${SHIPPED_PARODY}.webp`);
    expect(response.statusCode).toBe(200);
  });

  it("blocks paid-ad endpoints with 404", async () => {
    const responses = await Promise.all([
      app.inject({
        method: "POST",
        url: "/api/ads/auth/signup",
        payload: { email: "a@example.com", password: "correct-horse", acceptTerms: true },
      }),
      app.inject({ method: "POST", url: "/api/ads/creatives" }),
      app.inject({ method: "GET", url: "/api/ads/campaigns" }),
      app.inject({
        method: "POST",
        url: "/api/ads/billing/checkout",
        payload: { amountPence: 2000 },
      }),
      app.inject("/api/ads/creatives/ad-000000000000000000000000.png"),
    ]);
    for (const response of responses) {
      expect(response.statusCode).toBe(404);
    }
  });

  it("still issues guest sessions", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/auth/guest",
      payload: { name: "Cabby_01" },
    });
    expect(response.statusCode).toBe(201);
  });

  it("blocks account register and login endpoints with 404", async () => {
    const register = await app.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: { username: "cabbie_carl", password: "correct-horse" },
    });
    const login = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { username: "cabbie_carl", password: "correct-horse" },
    });
    expect(register.statusCode).toBe(404);
    expect(login.statusCode).toBe(404);
  });
});
