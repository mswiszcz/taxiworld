import { copyFile, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestDatabase, type TestDatabase } from "../test/database.ts";
import { MIGRATIONS_DIR, migrate } from "./migrate.ts";

const PACK_PERSONA_MIGRATION = "016_pack_persona.sql";
const OWNER = "guest:ada";

let database: TestDatabase;
let directory: string;

async function rows(sql: string): Promise<unknown[]> {
  return (await database.pool.query(sql, [OWNER])).rows;
}

beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), "migrations-"));
  for (const name of await readdir(MIGRATIONS_DIR)) {
    if (name < PACK_PERSONA_MIGRATION) {
      await copyFile(join(MIGRATIONS_DIR, name), join(directory, name));
    }
  }
  database = await startTestDatabase(directory);
  await database.pool.query(
    `INSERT INTO inventory (owner_id, item) VALUES
       ($1, 'hair_curly'),
       ($1, 'beard_full'),
       ($1, 'hat_beanie_teal'),
       ($1, 'glasses_heart_pink'),
       ($1, 'top_blazer_gold'),
       ($1, 'bottom_cargo_khaki'),
       ($1, 'shoes_lightning_red'),
       ($1, 'gloves_fingerless_red'),
       ($1, 'paintRacingGreen'),
       ($1, 'pickup'),
       ($1, 'torqueCam')`,
    [OWNER],
  );
  await database.pool.query(
    "INSERT INTO personas (owner_id, persona) VALUES ($1, '3m21100000100000002010100')",
    [OWNER],
  );
  await copyFile(
    join(MIGRATIONS_DIR, PACK_PERSONA_MIGRATION),
    join(directory, PACK_PERSONA_MIGRATION),
  );
  await migrate(database.pool, directory);
});
afterAll(async () => {
  await database.stop();
  await rm(directory, { recursive: true });
});

describe("016_pack_persona migration", () => {
  it("removes legacy persona items and keeps cars, cosmetics, and tuning parts", async () => {
    expect(await rows("SELECT item FROM inventory WHERE owner_id = $1 ORDER BY item")).toEqual([
      { item: "paintRacingGreen" },
      { item: "pickup" },
      { item: "torqueCam" },
    ]);
  });

  it("forgets every stored persona", async () => {
    expect(await rows("SELECT * FROM personas WHERE owner_id = $1")).toEqual([]);
  });
});
