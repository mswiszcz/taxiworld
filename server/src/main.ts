import { existsSync } from "node:fs";
import { availableParallelism } from "node:os";
import { fileURLToPath } from "node:url";
import { Redis } from "ioredis";
import pg from "pg";
import { createStripePayments } from "./ads/stripePayments.ts";
import { buildApp } from "./app.ts";
import { todayFrom } from "./cities/days.ts";
import { loadConfig, type Config } from "./config.ts";
import { migrate } from "./db/migrate.ts";

const CITY_DIRECTORY = fileURLToPath(new URL("../../shared/data", import.meta.url));
const AD_DIRECTORY = fileURLToPath(new URL("../ads", import.meta.url));
const CLIENT_DIRECTORY = fileURLToPath(new URL("../../client/dist", import.meta.url));
const PORTAL_DIRECTORY = fileURLToPath(new URL("../../portal/dist", import.meta.url));

function productionDirectory(config: Config, directory: string): string | undefined {
  if (config.NODE_ENV !== "production") return undefined;
  return existsSync(directory) ? directory : undefined;
}

function defaultWorldWorkers(): number {
  return Math.min(Math.max(availableParallelism() - 1, 1), 8);
}

async function main(): Promise<void> {
  const config = loadConfig();
  const pool = new pg.Pool({
    connectionString: config.DATABASE_URL,
    max: config.PG_POOL_MAX,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
  });
  const redis = config.REDIS_URL ? new Redis(config.REDIS_URL, { lazyConnect: true }) : null;
  const clientDirectory = productionDirectory(config, CLIENT_DIRECTORY);
  const payments =
    config.PAID_ADS_ENABLED &&
    config.STRIPE_SECRET_KEY &&
    config.STRIPE_WEBHOOK_SECRET &&
    config.PUBLIC_URL
      ? createStripePayments({
          secretKey: config.STRIPE_SECRET_KEY,
          webhookSecret: config.STRIPE_WEBHOOK_SECRET,
          publicUrl: config.PUBLIC_URL,
        })
      : null;
  const app = await buildApp({
    pool,
    redis,
    cityDirectory: CITY_DIRECTORY,
    adDirectory: AD_DIRECTORY,
    adAdmins: config.AD_ADMIN_IDS,
    payments,
    corsOrigins: config.CORS_ORIGINS,
    trustProxy: config.TRUST_PROXY,
    publicUrl: config.PUBLIC_URL,
    clientDirectory,
    portalDirectory: config.PAID_ADS_ENABLED
      ? productionDirectory(config, PORTAL_DIRECTORY)
      : undefined,
    paidAds: config.PAID_ADS_ENABLED,
    ownAccounts: config.OWN_ACCOUNTS_ENABLED,
    chaosOrbBots: config.CHAOS_ORB_BOTS_ENABLED,
    logger: { level: config.NODE_ENV === "production" ? "info" : "debug" },
    worldWorkers: config.WORLD_WORKERS ?? defaultWorldWorkers(),
    today: todayFrom(config.CITY_EVENTS_DAY),
    storageMode: config.STORAGE_MODE,
    metricsSampleRate: config.METRICS_SAMPLE_RATE,
    maxCcu: config.MAX_CCU,
    metricsToken: config.METRICS_TOKEN,
  });
  pool.on("error", (error) => app.log.error({ err: error }, "postgres client error"));
  redis?.on("error", (error: Error) => app.log.error({ err: error }, "redis error"));
  if (config.PAID_ADS_ENABLED && !payments) {
    app.log.info("Stripe not configured; ad payments disabled");
  }
  if (config.NODE_ENV === "production" && !clientDirectory) {
    app.log.warn({ path: CLIENT_DIRECTORY }, "client build not found; serving API only");
  }

  if (redis) await redis.connect();
  const applied = await migrate(pool);
  if (applied.length > 0) app.log.info({ applied }, "migrations applied");

  const shutdown = async (signal: string) => {
    app.log.info({ signal }, "shutting down");
    await app.close();
    await Promise.allSettled([pool.end(), ...(redis ? [redis.quit()] : [])]);
    process.exit(0);
  };
  process.once("SIGINT", () => void shutdown("SIGINT"));
  process.once("SIGTERM", () => void shutdown("SIGTERM"));

  await app.listen({ port: config.PORT, host: "0.0.0.0" });
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
