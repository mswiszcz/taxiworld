import { copyFile, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestDatabase, type TestDatabase } from "../test/database.ts";
import { MIGRATIONS_DIR, migrate } from "./migrate.ts";

const PERSONA_MIGRATION = "008_persona.sql";

let database: TestDatabase;
let directory: string;
let userId: string;

async function rows(sql: string): Promise<unknown[]> {
  return (await database.pool.query(sql, [userId])).rows;
}

beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), "migrations-"));
  for (const name of await readdir(MIGRATIONS_DIR)) {
    if (name < PERSONA_MIGRATION) await copyFile(join(MIGRATIONS_DIR, name), join(directory, name));
  }
  database = await startTestDatabase(directory);
  const { rows: users } = await database.pool.query<{ id: string }>(
    "INSERT INTO users (username, username_lower, password_hash) VALUES ('ada', 'ada', 'x') RETURNING id",
  );
  userId = users[0]!.id;
  await database.pool.query(
    `INSERT INTO inventory (user_id, item) VALUES
       ($1, 'outfitNavyBlazer'), ($1, 'outfitHiVis'), ($1, 'paintRacingGreen')`,
    [userId],
  );
  await database.pool.query(
    `INSERT INTO equipped_cosmetics (user_id, kind, item) VALUES
       ($1, 'outfit', 'outfitHiVis'), ($1, 'paint', 'paintRacingGreen')`,
    [userId],
  );
  await database.pool.query(
    `INSERT INTO shifts (user_id, city, car, driver, money, fares, duration_seconds)
     VALUES ($1, 'london', 'cabbie', 'pearl', 40, 3, 180)`,
    [userId],
  );
  await copyFile(join(MIGRATIONS_DIR, PERSONA_MIGRATION), join(directory, PERSONA_MIGRATION));
  await migrate(database.pool, directory);
});
afterAll(async () => {
  await database.stop();
  await rm(directory, { recursive: true });
});

describe("008_persona migration", () => {
  describe("with owned and worn outfits", () => {
    it("turns owned outfits into tops", async () => {
      expect(await rows("SELECT item FROM inventory WHERE user_id = $1 ORDER BY item")).toEqual([
        { item: "paintRacingGreen" },
        { item: "top_blazer" },
        { item: "top_hivis" },
      ]);
    });

    it("unequips the worn outfit only", async () => {
      expect(await rows("SELECT kind, item FROM equipped_cosmetics WHERE user_id = $1")).toEqual([
        { kind: "paint", item: "paintRacingGreen" },
      ]);
    });
  });

  it("keeps shifts without the driver", async () => {
    const shifts = await rows("SELECT * FROM shifts WHERE user_id = $1");
    expect(shifts).toHaveLength(1);
    expect(shifts[0]).not.toHaveProperty("driver");
  });

  it("creates an empty personas table", async () => {
    expect(await rows("SELECT * FROM personas WHERE user_id = $1")).toEqual([]);
  });
});
