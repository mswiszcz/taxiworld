import { LESSON_IDS } from "@taxiworld/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { startTestDatabase, type TestDatabase } from "../test/database.ts";
import { SchoolRepository } from "./school.ts";
import { inTransaction } from "./transaction.ts";

const [first, second] = LESSON_IDS;

let database: TestDatabase;
let school: SchoolRepository;

beforeAll(async () => {
  database = await startTestDatabase();
});
afterAll(async () => database.stop());
beforeEach(async () => {
  await database.reset();
  school = new SchoolRepository(database.pool);
});

function transfer(from: string, to: string): Promise<void> {
  return inTransaction(database.pool, (client) => school.transferOwner(client, from, to));
}

describe("SchoolRepository#stars", () => {
  describe("with a row for an unknown lesson", () => {
    it("ignores it", async () => {
      await database.pool.query(
        "INSERT INTO school_stars (owner_id, lesson_id, stars) VALUES ($1, $2, $3)",
        ["user-1", "retired-lesson", 3],
      );
      await school.record(database.pool, "user-1", first, 2);
      const stars = await school.stars("user-1");
      expect(Object.keys(stars).sort()).toEqual([...LESSON_IDS].sort());
      expect(stars[first]).toBe(2);
      expect(stars[second]).toBe(0);
    });
  });
});

describe("SchoolRepository#record", () => {
  it("never lowers the stored stars", async () => {
    await school.record(database.pool, "user-1", first, 3);
    await school.record(database.pool, "user-1", first, 1);
    expect((await school.stars("user-1"))[first]).toBe(3);
  });
});

describe("SchoolRepository#transferOwner", () => {
  it("moves the guest's stars", async () => {
    await school.record(database.pool, "guest-1", first, 2);
    await transfer("guest-1", "user-1");
    expect((await school.stars("user-1"))[first]).toBe(2);
    expect((await school.stars("guest-1"))[first]).toBe(0);
  });

  describe("when both hold the same lesson", () => {
    it("keeps the higher count", async () => {
      await school.record(database.pool, "user-1", first, 3);
      await school.record(database.pool, "guest-1", first, 2);
      await school.record(database.pool, "user-2", second, 1);
      await school.record(database.pool, "guest-2", second, 3);
      await transfer("guest-1", "user-1");
      await transfer("guest-2", "user-2");
      expect((await school.stars("user-1"))[first]).toBe(3);
      expect((await school.stars("user-2"))[second]).toBe(3);
    });
  });
});
