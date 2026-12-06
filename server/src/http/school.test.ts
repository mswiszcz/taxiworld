import {
  LESSONS,
  LESSON_IDS,
  SCHOOL,
  maxScore,
  type LessonResultResponse,
  type SchoolState,
} from "@taxiworld/shared";
import type { FastifyInstance } from "fastify";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { WalletRepository } from "../db/wallet.ts";
import { buildTestApp, registerUser } from "../test/app.ts";
import { startTestDatabase, type TestDatabase } from "../test/database.ts";

const slalom = LESSONS["drift-slalom"];

let database: TestDatabase;
let app: FastifyInstance;
let token: string;
let userId: string;

beforeAll(async () => {
  database = await startTestDatabase();
});
afterAll(async () => database.stop());
beforeEach(async () => {
  await database.reset();
  app = (await buildTestApp(database)).app;
  ({
    token,
    user: { id: userId },
  } = await registerUser(app));
});
afterEach(async () => app.close());

function scoreFor(stars: number): number {
  return stars === 0 ? slalom.thresholds[0] - 1 : slalom.thresholds[stars - 1]!;
}

function post(payload: object, as: string | null = token) {
  return app.inject({
    method: "POST",
    url: "/api/school/results",
    payload,
    headers: as ? { authorization: `Bearer ${as}` } : {},
  });
}

async function result(stars: number, as = token): Promise<LessonResultResponse> {
  const response = await post({ lesson: slalom.id, score: scoreFor(stars) }, as);
  expect(response.statusCode).toBe(200);
  return response.json();
}

async function school(as = token): Promise<SchoolState> {
  const response = await app.inject({
    url: "/api/school",
    headers: { authorization: `Bearer ${as}` },
  });
  expect(response.statusCode).toBe(200);
  return response.json();
}

async function guest(): Promise<{ token: string; id: string }> {
  const response = await app.inject({
    method: "POST",
    url: "/api/auth/guest",
    payload: { name: "Night_Owl" },
  });
  const { token: guestToken, user } = response.json();
  return { token: guestToken, id: user.id };
}

async function storedStars(ownerId: string): Promise<number[]> {
  const { rows } = await database.pool.query<{ stars: number }>(
    "SELECT stars FROM school_stars WHERE owner_id = $1",
    [ownerId],
  );
  return rows.map((row) => row.stars);
}

describe("GET /api/school", () => {
  it("requires a session", async () => {
    expect((await app.inject("/api/school")).statusCode).toBe(401);
  });

  it("lists every lesson at 0 stars", async () => {
    const state = await school();
    expect(state.stars).toEqual(Object.fromEntries(LESSON_IDS.map((id) => [id, 0])));
  });
});

describe("POST /api/school/results", () => {
  it("requires a session", async () => {
    expect((await post({ lesson: slalom.id, score: scoreFor(1) }, null)).statusCode).toBe(401);
  });

  describe("with a first result", () => {
    it("stores the stars and pays for them", async () => {
      const body = await result(2);
      expect(body.stars[slalom.id]).toBe(2);
      expect(body.paid).toBe(2 * SCHOOL.coinsPerStar);
      expect(body.coins).toBe(await new WalletRepository(database.pool).balance(userId));
      expect(body.coins).toBe(2 * SCHOOL.coinsPerStar);
    });
  });

  describe("when the same result repeats", () => {
    it("pays nothing more", async () => {
      await result(2);
      const body = await result(2);
      expect(body.paid).toBe(0);
      expect(body.coins).toBe(2 * SCHOOL.coinsPerStar);
      expect(body.stars[slalom.id]).toBe(2);
    });
  });

  describe("with a better result", () => {
    it("pays only for the new star", async () => {
      await result(2);
      const body = await result(3);
      expect(body.paid).toBe(SCHOOL.coinsPerStar);
      expect(body.stars[slalom.id]).toBe(3);
      expect(body.coins).toBe(3 * SCHOOL.coinsPerStar);
    });
  });

  describe("with a worse result", () => {
    it("keeps the best and pays nothing", async () => {
      await result(3);
      const body = await result(1);
      expect(body.paid).toBe(0);
      expect(body.stars[slalom.id]).toBe(3);
      expect((await school()).stars[slalom.id]).toBe(3);
    });
  });

  describe("with a score worth no stars", () => {
    it("stores and pays nothing", async () => {
      const body = await result(0);
      expect(body).toMatchObject({ paid: 0, coins: 0 });
      expect(body.stars[slalom.id]).toBe(0);
      expect(await storedStars(userId)).toEqual([]);
    });
  });

  describe("with a bad request", () => {
    it("rejects an unknown lesson", async () => {
      const response = await post({ lesson: "moon-landing", score: 1 });
      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({ error: "Unknown lesson" });
    });

    it("rejects a wrong-shaped body", async () => {
      const response = await post({ lesson: slalom.id, score: "lots" });
      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({ error: "Invalid result" });
      expect(await storedStars(userId)).toEqual([]);
    });

    it.each([
      ["a negative score", -1],
      ["a score above the maximum", maxScore(slalom) + 1],
      ["a fractional slalom score", slalom.thresholds[0] + 0.5],
    ])("rejects %s", async (_name, score) => {
      const response = await post({ lesson: slalom.id, score });
      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({ error: "Impossible score" });
      expect(await storedStars(userId)).toEqual([]);
    });
  });

  describe("with two concurrent first results", () => {
    it("pays once", async () => {
      const responses = await Promise.all([
        post({ lesson: slalom.id, score: scoreFor(2) }),
        post({ lesson: slalom.id, score: scoreFor(2) }),
      ]);
      const paid = responses.map((response) => response.json<LessonResultResponse>().paid);
      expect(paid.reduce((sum, value) => sum + value, 0)).toBe(2 * SCHOOL.coinsPerStar);
      expect(await new WalletRepository(database.pool).balance(userId)).toBe(
        2 * SCHOOL.coinsPerStar,
      );
    });
  });

  describe("with a guest", () => {
    it("records and reads by guest id", async () => {
      const { token: guestToken } = await guest();
      const body = await result(2, guestToken);
      expect(body.paid).toBe(2 * SCHOOL.coinsPerStar);
      expect((await school(guestToken)).stars[slalom.id]).toBe(2);
    });

    describe("when the guest registers", () => {
      it("moves the stars and their pay", async () => {
        const { token: guestToken, id: guestId } = await guest();
        await result(2, guestToken);
        const response = await app.inject({
          method: "POST",
          url: "/api/auth/register",
          payload: { username: "school_grad", password: "correct-horse" },
          headers: { authorization: `Bearer ${guestToken}` },
        });
        const account: string = response.json().token;
        expect((await school(account)).stars[slalom.id]).toBe(2);
        expect(await storedStars(guestId)).toEqual([]);
        const again = await result(2, account);
        expect(again.paid).toBe(0);
        expect(again.coins).toBe(2 * SCHOOL.coinsPerStar);
      });
    });
  });
});
