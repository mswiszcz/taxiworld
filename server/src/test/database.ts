import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import pg from "pg";
import { MIGRATIONS_DIR, migrate } from "../db/migrate.ts";

export interface TestDatabase {
  pool: pg.Pool;
  reset(): Promise<void>;
  stop(): Promise<void>;
}

export async function startTestDatabase(migrations = MIGRATIONS_DIR): Promise<TestDatabase> {
  const db = await PGlite.create();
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
        "TRUNCATE user_identities, users, shifts, wallets, wallet_ledger, inventory, equipped_tuning, equipped_cosmetics, equipped_parts, cab_plates, personas, challenge_progress, school_stars, passport_stamps, shift_metrics, client_metrics, owner_aliases, ad_refund_parts, ad_impressions_daily, ad_campaign_creatives, ad_campaigns, ad_creatives, ad_topups, advertiser_ledger, advertisers",
      );
    },
    stop: async () => {
      await pool.end();
      await server.stop();
      await db.close();
    },
  };
}
