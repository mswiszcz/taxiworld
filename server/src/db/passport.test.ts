import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { startTestDatabase, type TestDatabase } from "../test/database.ts";
import { PassportRepository } from "./passport.ts";

let database: TestDatabase;
let passport: PassportRepository;

beforeAll(async () => {
  database = await startTestDatabase();
});
afterAll(async () => database.stop());
beforeEach(async () => {
  await database.reset();
  passport = new PassportRepository(database.pool);
});

async function setTimes(owner: string, landmark: string, stampedAt: string, goldAt: string | null) {
  await database.pool.query(
    "UPDATE passport_stamps SET stamped_at = $3, gold_at = $4 WHERE owner_id = $1 AND landmark_id = $2",
    [owner, landmark, stampedAt, goldAt],
  );
}

describe("PassportRepository", () => {
  describe("when the owner has no stamps", () => {
    it("loads an empty list", async () => {
      expect(await passport.load("cabbie", "london")).toEqual([]);
    });
  });

  describe("when stamps are saved", () => {
    it("loads them ordered by landmark id", async () => {
      await passport.save(database.pool, "cabbie", "london", [
        { landmark: "tower", gold: false },
        { landmark: "kiosk", gold: true },
      ]);
      expect(await passport.load("cabbie", "london")).toEqual([
        { landmark: "kiosk", gold: true },
        { landmark: "tower", gold: false },
      ]);
    });

    it("scopes stamps to owner and city", async () => {
      await passport.save(database.pool, "cabbie", "london", [{ landmark: "tower", gold: false }]);
      expect(await passport.load("someone-else", "london")).toEqual([]);
      expect(await passport.load("cabbie", "london-soho")).toEqual([]);
    });

    it("keeps gold over a plain save", async () => {
      await passport.save(database.pool, "cabbie", "london", [{ landmark: "tower", gold: true }]);
      await passport.save(database.pool, "cabbie", "london", [{ landmark: "tower", gold: false }]);
      expect(await passport.load("cabbie", "london")).toEqual([{ landmark: "tower", gold: true }]);
    });

    it("upgrades to gold, keeps stamp time", async () => {
      await passport.save(database.pool, "cabbie", "london", [{ landmark: "tower", gold: false }]);
      await setTimes("cabbie", "tower", "2026-01-01T00:00:00Z", null);
      await passport.save(database.pool, "cabbie", "london", [{ landmark: "tower", gold: true }]);
      const { rows } = await database.pool.query(
        `SELECT gold, gold_at IS NOT NULL AS has_gold_at,
                stamped_at = '2026-01-01T00:00:00Z'::timestamptz AS kept_stamp
         FROM passport_stamps WHERE owner_id = 'cabbie'`,
      );
      expect(rows).toEqual([{ gold: true, has_gold_at: true, kept_stamp: true }]);
    });

    it("writes nothing when there are no stamps", async () => {
      await passport.save(database.pool, "cabbie", "london", []);
      expect(await passport.load("cabbie", "london")).toEqual([]);
    });
  });

  describe("when a guest hands over to an account", () => {
    it("moves guest stamps to the account", async () => {
      await passport.save(database.pool, "guest-1", "london", [{ landmark: "tower", gold: false }]);
      await passport.transferOwner(database.pool, "guest-1", "cabbie");
      expect(await passport.load("cabbie", "london")).toEqual([{ landmark: "tower", gold: false }]);
      expect(await passport.load("guest-1", "london")).toEqual([]);
    });

    it("keeps gold and the earliest times", async () => {
      await passport.save(database.pool, "guest-1", "london", [
        { landmark: "tower", gold: true },
        { landmark: "kiosk", gold: false },
      ]);
      await passport.save(database.pool, "cabbie", "london", [
        { landmark: "tower", gold: false },
        { landmark: "kiosk", gold: true },
      ]);
      await setTimes("guest-1", "tower", "2026-01-01T00:00:00Z", "2026-01-01T00:00:00Z");
      await setTimes("guest-1", "kiosk", "2026-04-01T00:00:00Z", null);
      await setTimes("cabbie", "tower", "2026-02-01T00:00:00Z", null);
      await setTimes("cabbie", "kiosk", "2026-03-01T00:00:00Z", "2026-03-01T00:00:00Z");
      await passport.transferOwner(database.pool, "guest-1", "cabbie");
      const { rows } = await database.pool.query(
        `SELECT landmark_id, gold,
           stamped_at = CASE landmark_id WHEN 'tower' THEN '2026-01-01T00:00:00Z' ELSE '2026-03-01T00:00:00Z' END::timestamptz AS earliest_stamp,
           gold_at = CASE landmark_id WHEN 'tower' THEN '2026-01-01T00:00:00Z' ELSE '2026-03-01T00:00:00Z' END::timestamptz AS earliest_gold
         FROM passport_stamps WHERE owner_id = 'cabbie' ORDER BY landmark_id`,
      );
      expect(rows).toEqual([
        { landmark_id: "kiosk", gold: true, earliest_stamp: true, earliest_gold: true },
        { landmark_id: "tower", gold: true, earliest_stamp: true, earliest_gold: true },
      ]);
    });

    it("does nothing for a guest with no stamps", async () => {
      await passport.save(database.pool, "cabbie", "london", [{ landmark: "tower", gold: false }]);
      await passport.transferOwner(database.pool, "guest-1", "cabbie");
      expect(await passport.load("cabbie", "london")).toEqual([{ landmark: "tower", gold: false }]);
    });
  });
});
