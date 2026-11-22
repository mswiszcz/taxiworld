import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import pg from "pg";
import { migrate } from "../db/migrate.ts";

export interface TestDatabase {
  pool: pg.Pool;
  reset(): Promise<void>;
  stop(): Promise<void>;
}

export async function startTestDatabase(): Promise<TestDatabase> {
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
  await migrate(pool);
  return {
    pool,
    reset: async () => {
      await pool.query("TRUNCATE users, shifts");
    },
    stop: async () => {
      await pool.end();
      await server.stop();
      await db.close();
    },
  };
}
