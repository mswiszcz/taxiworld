import { copyFile, mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PERSONA_PIECE_IDS, PIECE_ITEMS } from "@taxiworld/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestDatabase, type TestDatabase } from "../test/database.ts";
import { MIGRATIONS_DIR, migrate } from "./migrate.ts";

const ITEMS_MIGRATION = "011_persona_items.sql";

let database: TestDatabase;
let directory: string;
let userId: string;

async function rows(sql: string): Promise<unknown[]> {
  return (await database.pool.query(sql, [userId])).rows;
}

beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), "migrations-"));
  for (const name of await readdir(MIGRATIONS_DIR)) {
    if (name < ITEMS_MIGRATION) await copyFile(join(MIGRATIONS_DIR, name), join(directory, name));
  }
  database = await startTestDatabase(directory);
  const { rows: users } = await database.pool.query<{ id: string }>(
    "INSERT INTO users (username, username_lower, password_hash) VALUES ('ada', 'ada', 'x') RETURNING id",
  );
  userId = users[0]!.id;
  await database.pool.query(
    `INSERT INTO inventory (user_id, item, acquired_at) VALUES
       ($1, 'top_blazer', '2026-01-01'),
       ($1, 'top_hoodie', '2026-02-01'),
       ($1, 'top_hoodie_purple', '2026-03-01'),
       ($1, 'hair_curly', '2026-04-01'),
       ($1, 'paintRacingGreen', '2026-05-01')`,
    [userId],
  );
  await database.pool.query(
    "INSERT INTO personas (user_id, persona) VALUES ($1, '1m2100001000001819100000')",
    [userId],
  );
  await copyFile(join(MIGRATIONS_DIR, ITEMS_MIGRATION), join(directory, ITEMS_MIGRATION));
  await migrate(database.pool, directory);
});
afterAll(async () => {
  await database.stop();
  await rm(directory, { recursive: true });
});

describe("011_persona_items migration", () => {
  it("turns owned pieces into first items", async () => {
    expect(
      await rows("SELECT item, acquired_at::date::text AS day FROM inventory WHERE user_id = $1"),
    ).toEqual(
      expect.arrayContaining([
        { item: "top_blazer_navy", day: "2026-01-01" },
        { item: "hair_curly", day: "2026-04-01" },
        { item: "paintRacingGreen", day: "2026-05-01" },
      ]),
    );
  });

  describe("with the first item already owned", () => {
    it("keeps the existing row only", async () => {
      expect(
        await rows(
          "SELECT acquired_at::date::text AS day FROM inventory WHERE user_id = $1 AND item = 'top_hoodie_purple'",
        ),
      ).toEqual([{ day: "2026-03-01" }]);
    });
  });

  it("leaves no piece ids but hair", async () => {
    expect(await rows("SELECT item FROM inventory WHERE user_id = $1 ORDER BY item")).toEqual([
      { item: "hair_curly" },
      { item: "paintRacingGreen" },
      { item: "top_blazer_navy" },
      { item: "top_hoodie_purple" },
    ]);
  });

  it("forgets every stored persona", async () => {
    expect(await rows("SELECT * FROM personas WHERE user_id = $1")).toEqual([]);
  });

  it("maps each piece to its first item", async () => {
    const sql = await readFile(join(MIGRATIONS_DIR, ITEMS_MIGRATION), "utf8");
    const pairs = [...sql.matchAll(/\('(\w+)', '(\w+)'\)/g)].map(([, piece, item]) => [
      piece,
      item,
    ]);
    const deleted = [...sql.split("DELETE FROM inventory")[1]!.matchAll(/'(\w+)'/g)].map(
      ([, piece]) => piece,
    );
    const pieces = PERSONA_PIECE_IDS.filter((piece) => !piece.startsWith("hair_"));

    expect(pairs).toEqual(pieces.map((piece) => [piece, PIECE_ITEMS[piece][0]]));
    expect(deleted).toEqual(pieces);
  });
});
