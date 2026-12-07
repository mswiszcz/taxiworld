import { WHEEL_MAX_AD_SPINS, WHEEL_SLICES } from "@taxiworld/shared";
import type { FastifyInstance } from "fastify";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AdPerksStore } from "../game/adPerksStore.ts";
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
afterEach(async () => {
  vi.restoreAllMocks();
  await app.close();
});

describe("Daily Wheel HTTP routes", () => {
  it("requires authentication", async () => {
    expect((await app.inject({ url: "/api/wheel" })).statusCode).toBe(401);
    expect(
      (await app.inject({ method: "POST", url: "/api/wheel/spin", payload: { mode: "free" } }))
        .statusCode,
    ).toBe(401);
  });

  it("returns daily availability and slices", async () => {
    const { token } = await registerUser(app);
    const response = await app.inject({
      url: "/api/wheel",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      freeAvailable: true,
      adSpinsLeft: WHEEL_MAX_AD_SPINS,
      maxAdSpins: WHEEL_MAX_AD_SPINS,
      slices: WHEEL_SLICES,
    });
  });

  it("grants coins on free spin and enforces one free spin per day", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const { token } = await registerUser(app);
    const first = await app.inject({
      method: "POST",
      url: "/api/wheel/spin",
      headers: { authorization: `Bearer ${token}` },
      payload: { mode: "free" },
    });
    expect(first.statusCode).toBe(200);
    expect(first.json()).toMatchObject({
      sliceIndex: 0,
      reward: { kind: "coins", amount: 25 },
      freeAvailable: false,
      adSpinsLeft: WHEEL_MAX_AD_SPINS,
      shop: { balance: 25 },
    });

    const repeat = await app.inject({
      method: "POST",
      url: "/api/wheel/spin",
      headers: { authorization: `Bearer ${token}` },
      payload: { mode: "free" },
    });
    expect(repeat.statusCode).toBe(409);
  });

  it("grants mystery cosmetic and coin boost on ad spins and enforces daily limit", async () => {
    const { token, user } = await registerUser(app);
    const total = WHEEL_SLICES.reduce((sum, slice) => sum + slice.weight, 0);
    const cosmeticAt = (WHEEL_SLICES.slice(0, 6).reduce((sum, s) => sum + s.weight, 0) + 1) / total;
    const boostAt = 0.99;

    vi.spyOn(Math, "random").mockReturnValueOnce(cosmeticAt).mockReturnValueOnce(0);
    const cosmeticSpin = await app.inject({
      method: "POST",
      url: "/api/wheel/spin",
      headers: { authorization: `Bearer ${token}` },
      payload: { mode: "ad" },
    });
    expect(cosmeticSpin.statusCode).toBe(200);
    expect(cosmeticSpin.json().reward.kind).toBe("cosmetic");
    expect(cosmeticSpin.json().shop.owned).toHaveLength(1);
    expect(cosmeticSpin.json().adSpinsLeft).toBe(WHEEL_MAX_AD_SPINS - 1);

    vi.spyOn(Math, "random").mockReturnValue(boostAt);
    const boostSpin = await app.inject({
      method: "POST",
      url: "/api/wheel/spin",
      headers: { authorization: `Bearer ${token}` },
      payload: { mode: "ad" },
    });
    expect(boostSpin.statusCode).toBe(200);
    expect(boostSpin.json().reward).toMatchObject({ kind: "boost", shifts: 1 });
    expect(await new AdPerksStore(redis).getCoinBoost(user.id)).toBe(1);

    const third = await app.inject({
      method: "POST",
      url: "/api/wheel/spin",
      headers: { authorization: `Bearer ${token}` },
      payload: { mode: "ad" },
    });
    expect(third.statusCode).toBe(200);
    expect(third.json().adSpinsLeft).toBe(0);

    const fourth = await app.inject({
      method: "POST",
      url: "/api/wheel/spin",
      headers: { authorization: `Bearer ${token}` },
      payload: { mode: "ad" },
    });
    expect(fourth.statusCode).toBe(409);
  });
});
