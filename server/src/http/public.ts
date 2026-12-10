import { promisify } from "node:util";
import { brotliDecompress, gunzip } from "node:zlib";
import {
  CITIES,
  CITY_PACK_QUALITIES,
  DATA_LEVEL_IDS,
  LEADERBOARD_PERIODS,
  PACK_LEVEL_IDS,
  PUBLIC_CITIES,
  isDayKey,
} from "@taxiworld/shared";
import type { FastifyInstance } from "fastify";
import type { Redis } from "ioredis";
import type { Pool } from "pg";
import { z } from "zod";
import type { CityStore } from "../cities/cityStore.ts";
import { isAcceptedDay, type Today } from "../cities/days.ts";
import type { LeaderboardSource } from "../db/batchedMetrics.ts";
import type { WorldHost } from "../game/host/types.ts";

const brotliDecompressAsync = promisify(brotliDecompress);
const gunzipAsync = promisify(gunzip);

export const LEADERBOARD_MAX_LIMIT = 100;

const leaderboardQuery = z.object({
  city: z.enum(PUBLIC_CITIES),
  period: z.enum(LEADERBOARD_PERIODS).default("all"),
  limit: z.coerce.number().int().min(1).max(LEADERBOARD_MAX_LIMIT).default(20),
});

const levelParams = z.object({ id: z.enum(DATA_LEVEL_IDS) });
const packParams = z.object({ id: z.enum(PACK_LEVEL_IDS), quality: z.enum(CITY_PACK_QUALITIES) });
const packQuery = z.object({ v: z.string().optional() });
const cityParams = z.object({ id: z.enum(CITIES) });
const eventsQuery = z.object({ day: z.string().refine(isDayKey).optional() });

export interface PublicDeps {
  pool: Pick<Pool, "query">;
  redis: Pick<Redis, "ping"> | null;
  cities: CityStore;
  shifts: LeaderboardSource;
  worlds: Pick<WorldHost, "healthy">;
  today: Today;
}

export function registerPublicRoutes(
  app: FastifyInstance,
  { pool, redis, cities, shifts, worlds, today }: PublicDeps,
): void {
  app.get("/health", async (request, reply) => {
    try {
      await Promise.all([pool.query("SELECT 1"), ...(redis ? [redis.ping()] : [])]);
    } catch (error) {
      request.log.error({ err: error }, "health check failed");
      return reply.code(503).send({ ok: false });
    }
    if (!worlds.healthy()) {
      request.log.error("health check failed: no world worker is alive");
      return reply.code(503).send({ ok: false });
    }
    return { ok: true };
  });

  app.get("/api/cities/:id", async (request, reply) => {
    const params = levelParams.safeParse(request.params);
    if (!params.success) return reply.code(404).send({ error: "Unknown city" });
    const city = await cities.load(params.data.id);
    if (!city) return reply.code(503).send({ error: "City data is not available yet" });
    reply.header("cache-control", "no-cache").header("etag", city.etag);
    if (request.headers["if-none-match"] === city.etag) return reply.code(304).send();
    return reply.type("application/json").send(city.json);
  });

  app.get("/api/cities/:id/pack/:quality", async (request, reply) => {
    const params = packParams.safeParse(request.params);
    if (!params.success) return reply.code(404).send({ error: "Unknown city pack" });
    const pack = await cities.pack(params.data.id, params.data.quality);
    if (!pack) return reply.code(404).send({ error: "City pack is not available" });
    const query = packQuery.safeParse(request.query);
    const versioned = query.success && query.data.v === pack.hash;
    reply
      .header("vary", "accept-encoding")
      .header("etag", pack.etag)
      .header("cache-control", versioned ? "public, max-age=31536000, immutable" : "no-cache");
    if (request.headers["if-none-match"] === pack.etag) return reply.code(304).send();
    const accept = request.headers["accept-encoding"] ?? "";
    if (pack.br && accept.includes("br")) {
      return reply.header("content-encoding", "br").type("application/octet-stream").send(pack.br);
    }
    if (pack.gz && accept.includes("gzip")) {
      return reply
        .header("content-encoding", "gzip")
        .type("application/octet-stream")
        .send(pack.gz);
    }
    const raw = pack.br ? await brotliDecompressAsync(pack.br) : await gunzipAsync(pack.gz!);
    return reply.type("application/octet-stream").send(raw);
  });

  app.get("/api/cities/:id/events", async (request, reply) => {
    const params = cityParams.safeParse(request.params);
    if (!params.success) return reply.code(404).send({ error: "Unknown city" });
    const query = eventsQuery.safeParse(request.query);
    const current = today();
    const day = query.success ? (query.data.day ?? current) : null;
    if (!day || !isAcceptedDay(day, current)) {
      return reply.code(404).send({ error: "Unknown day" });
    }
    const events = await cities.events(params.data.id, day);
    if (!events) return reply.code(503).send({ error: "City data is not available yet" });
    return reply.header("cache-control", "public, max-age=300").send(events);
  });

  app.get("/api/leaderboard", async (request, reply) => {
    const query = leaderboardQuery.safeParse(request.query);
    if (!query.success) return reply.code(400).send({ error: query.error.issues[0]!.message });
    const { city, period, limit } = query.data;
    return shifts.leaderboard(city, period, limit);
  });
}
