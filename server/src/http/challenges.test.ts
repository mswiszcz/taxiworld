import {
  activeChallenges,
  emptyShiftStats,
  periodKey,
  type ChallengesResponse,
} from "@taxiworld/shared";
import type { FastifyInstance } from "fastify";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ChallengeRepository } from "../db/challenges.ts";
import { buildTestApp, registerUser } from "../test/app.ts";
import { startTestDatabase, type TestDatabase } from "../test/database.ts";

let database: TestDatabase;
let app: FastifyInstance;

beforeAll(async () => {
  database = await startTestDatabase();
});
afterAll(async () => database.stop());
beforeEach(async () => {
  await database.reset();
  app = (await buildTestApp(database)).app;
});
afterEach(async () => app.close());

describe("GET /api/challenges", () => {
  it("requires a session", async () => {
    expect((await app.inject("/api/challenges")).statusCode).toBe(401);
  });

  it("lists today's and this week's goals with progress", async () => {
    const { token, user } = await registerUser(app);
    const now = new Date();
    const [first] = activeChallenges("day", now);
    await new ChallengeRepository(database.pool).advance(
      database.pool,
      user.id,
      [first!],
      periodKey("day", now),
      { ...emptyShiftStats(), [first!.stat]: first!.target },
    );
    const response = await app.inject({
      url: "/api/challenges",
      headers: { authorization: `Bearer ${token}` },
    });
    const body: ChallengesResponse = response.json();
    expect(body.daily).toMatchObject({ period: "day", key: periodKey("day", now) });
    expect(body.weekly).toMatchObject({ period: "week", key: periodKey("week", now) });
    expect(body.daily.goals).toHaveLength(3);
    expect(body.weekly.goals).toHaveLength(3);
    expect(body.daily.goals[0]).toMatchObject({
      id: first!.id,
      progress: first!.target,
      done: true,
    });
    expect(body.daily.goals.slice(1)).toEqual([
      expect.objectContaining({ progress: 0, done: false }),
      expect.objectContaining({ progress: 0, done: false }),
    ]);
    expect(new Date(body.daily.endsAt).getTime()).toBeGreaterThan(now.getTime());
  });

  describe("with a guest", () => {
    it("lists goals by guest id", async () => {
      const guest = await app.inject({
        method: "POST",
        url: "/api/auth/guest",
        payload: { name: "Night_Owl" },
      });
      const response = await app.inject({
        url: "/api/challenges",
        headers: { authorization: `Bearer ${guest.json().token}` },
      });
      expect(response.statusCode).toBe(200);
      expect(response.json().weekly.goals).toHaveLength(3);
    });
  });
});
