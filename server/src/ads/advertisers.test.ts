import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { startTestDatabase, type TestDatabase } from "../test/database.ts";
import { AdvertiserRepository } from "./advertisers.ts";

let database: TestDatabase;
let advertisers: AdvertiserRepository;

beforeAll(async () => {
  database = await startTestDatabase();
  advertisers = new AdvertiserRepository(database.pool);
});
afterAll(async () => database.stop());
beforeEach(async () => database.reset());

function create(email: string) {
  return advertisers.create({ email, passwordHash: "hash", company: "Corner Shop" });
}

describe("AdvertiserRepository", () => {
  it("reads balance as a number", async () => {
    const created = await create("shop@example.com");
    await database.pool.query(
      "UPDATE advertisers SET balance_micros = 9007199254740 WHERE id = $1",
      [created!.id],
    );
    const found = await advertisers.findByEmail("shop@example.com");
    expect(found?.balanceMicros).toBe(9_007_199_254_740);
  });

  it("lists newest first", async () => {
    const older = await create("old@example.com");
    const newer = await create("new@example.com");
    await database.pool.query(
      "UPDATE advertisers SET created_at = now() - interval '1 day' WHERE id = $1",
      [older!.id],
    );
    expect((await advertisers.list()).map((a) => a.id)).toEqual([newer!.id, older!.id]);
  });

  describe("with a duplicate email", () => {
    it("returns null", async () => {
      await create("shop@example.com");
      expect(await create("shop@example.com")).toBeNull();
    });
  });

  describe("with a non-UUID id", () => {
    it("finds nothing", async () => {
      expect(await advertisers.findById("not-a-uuid")).toBeNull();
    });
  });

  describe("with an unknown email", () => {
    it("finds nothing", async () => {
      expect(await advertisers.findByEmail("nobody@example.com")).toBeNull();
    });
  });
});
