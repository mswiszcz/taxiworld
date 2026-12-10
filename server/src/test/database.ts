import { readFile, writeFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import pg from "pg";
import { inject } from "vitest";
import { MIGRATIONS_DIR, migrate } from "../db/migrate.ts";

declare module "vitest" {
  interface ProvidedContext {
    migratedDatabase?: string;
  }
}

export interface TestDatabase {
  pool: pg.Pool;
  reset(): Promise<void>;
  stop(): Promise<void>;
}

function providedSnapshot(): string | undefined {
  try {
    return inject("migratedDatabase");
  } catch {
    return undefined;
  }
}

async function snapshot(migrations: string): Promise<Blob | undefined> {
  const path = migrations === MIGRATIONS_DIR ? providedSnapshot() : undefined;
  return path ? new Blob([await readFile(path)]) : undefined;
}

async function open(db: PGlite, migrations: string): Promise<TestDatabase> {
  const server = new PGLiteSocketServer({ db, port: 0, maxConnections: 4 });
  await server.start();
  const [host, port] = server.getServerConn().split(":");
  const pool = new pg.Pool({
    host,
    port: Number(port),
    user: "postgres",
    database: "postgres",
    max: 1,
  });
  await migrate(pool, migrations);
  return {
    pool,
    reset: async () => {
      await pool.query(
        "TRUNCATE users, shifts, wallets, wallet_ledger, inventory, equipped_tuning, equipped_cosmetics, equipped_parts, cab_plates, personas, owner_progress, challenge_progress, school_stars, passport_stamps, shift_metrics, client_metrics, owner_aliases, wheel_spins, leaderboard_scores, ad_refund_parts, ad_impressions_daily, ad_campaign_creatives, ad_campaigns, ad_creatives, ad_topups, advertiser_ledger, advertisers",
      );
    },
    stop: async () => {
      await pool.end();
      await server.stop();
      await db.close();
    },
  };
}

export async function startTestDatabase(migrations = MIGRATIONS_DIR): Promise<TestDatabase> {
  return open(await PGlite.create({ loadDataDir: await snapshot(migrations) }), migrations);
}

export async function writeMigratedDatabase(path: string): Promise<void> {
  const db = await PGlite.create();
  const database = await open(db, MIGRATIONS_DIR);
  try {
    await writeFile(path, await (await db.dumpDataDir("none")).bytes());
  } finally {
    await database.stop();
  }
}
