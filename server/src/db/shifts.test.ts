import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { startTestDatabase, type TestDatabase } from "../test/database.ts";
import { ShiftRepository, type ShiftRecord } from "./shifts.ts";
import { UserRepository } from "./users.ts";

let database: TestDatabase;
let shifts: ShiftRepository;
let racerId: string;
let cabbieId: string;

beforeAll(async () => {
  database = await startTestDatabase();
});
afterAll(async () => database.stop());
beforeEach(async () => {
  await database.reset();
  shifts = new ShiftRepository(database.pool);
  const users = new UserRepository(database.pool);
  racerId = (await users.create("racer_ray", "hash"))!.id;
  cabbieId = (await users.create("cabbie_carl", "hash"))!.id;
});

function shift(overrides: Partial<ShiftRecord> = {}): ShiftRecord {
  return {
    userId: cabbieId,
    city: "london",
    car: "cabbie",
    driver: "pearl",
    money: 40,
    fares: 3,
    poaches: 0,
    grade: "C",
    durationSeconds: 180,
    party: false,
    ...overrides,
  };
}

describe("ShiftRepository", () => {
  describe("when a party shift pays more than a public one", () => {
    beforeEach(async () => {
      await shifts.record(shift({ userId: racerId, money: 90, party: true }));
      await shifts.record(shift({ userId: racerId, money: 30 }));
      await shifts.record(shift({ userId: cabbieId, money: 50 }));
    });

    it("stores the party flag on the shift", async () => {
      const { rows } = await database.pool.query<{ party: boolean }>(
        "SELECT party FROM shifts WHERE user_id = $1 ORDER BY money DESC",
        [racerId],
      );
      expect(rows).toEqual([{ party: true }, { party: false }]);
    });

    it("ranks the leaderboard on public money", async () => {
      const board = await shifts.leaderboard("london", "all", 10);
      expect(board.map((entry) => [entry.username, entry.money])).toEqual([
        ["cabbie_carl", 50],
        ["racer_ray", 30],
      ]);
    });

    it("keeps party shifts out of best by user", async () => {
      const best = await shifts.bestByUser(racerId);
      expect(best.map((entry) => entry.money)).toEqual([30]);
    });
  });
});
