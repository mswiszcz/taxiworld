import { copyFile, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestDatabase, type TestDatabase } from "../test/database.ts";
import { MIGRATIONS_DIR, migrate } from "./migrate.ts";

const BEARDS_MIGRATION = "013_persona_beards.sql";
const OWNER = "guest:ada";

let database: TestDatabase;
let directory: string;

async function rows(sql: string): Promise<unknown[]> {
  return (await database.pool.query(sql, [OWNER])).rows;
}

beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), "migrations-"));
  for (const name of await readdir(MIGRATIONS_DIR)) {
    if (name < BEARDS_MIGRATION) await copyFile(join(MIGRATIONS_DIR, name), join(directory, name));
  }
  database = await startTestDatabase(directory);
  await database.pool.query(
    `INSERT INTO inventory (owner_id, item) VALUES
       ($1, 'bag_backpack_orange'),
       ($1, 'bag_shopping_white'),
       ($1, 'gloves_fingerless_red'),
       ($1, 'hair_curly'),
       ($1, 'paintRacingGreen')`,
    [OWNER],
  );
  await database.pool.query(
    "INSERT INTO personas (owner_id, persona) VALUES ($1, '2m2100000100000201010002')",
    [OWNER],
  );
  await copyFile(join(MIGRATIONS_DIR, BEARDS_MIGRATION), join(directory, BEARDS_MIGRATION));
  await migrate(database.pool, directory);
});
afterAll(async () => {
  await database.stop();
  await rm(directory, { recursive: true });
});

describe("013_persona_beards migration", () => {
  it("removes owned bags and nothing else", async () => {
    expect(await rows("SELECT item FROM inventory WHERE owner_id = $1 ORDER BY item")).toEqual([
      { item: "gloves_fingerless_red" },
      { item: "hair_curly" },
      { item: "paintRacingGreen" },
    ]);
  });

  it("forgets every stored persona", async () => {
    expect(await rows("SELECT * FROM personas WHERE owner_id = $1")).toEqual([]);
  });
});
