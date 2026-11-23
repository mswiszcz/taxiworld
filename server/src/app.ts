import fastifyCompress from "@fastify/compress";
import fastifyRateLimit from "@fastify/rate-limit";
import fastifyStatic from "@fastify/static";
import fastifyWebsocket from "@fastify/websocket";
import Fastify, { type FastifyInstance, type FastifyServerOptions } from "fastify";
import type { Redis } from "ioredis";
import type { Pool } from "pg";
import { SessionStore } from "./auth/sessions.ts";
import { CityStore } from "./cities/cityStore.ts";
import { ChallengeRepository } from "./db/challenges.ts";
import { LoadoutRepository } from "./db/loadouts.ts";
import { MetricsRepository } from "./db/metrics.ts";
import { DatabaseShiftSink } from "./db/shiftSink.ts";
import { ShiftRepository } from "./db/shifts.ts";
import { UserRepository } from "./db/users.ts";
import { WalletRepository } from "./db/wallet.ts";
import { Lobby } from "./game/lobby.ts";
import { registerAccountRoutes } from "./http/account.ts";
import { registerAuthRoutes } from "./http/auth.ts";
import { registerChallengeRoutes } from "./http/challenges.ts";
import { MAX_MESSAGE_BYTES, registerGameSocket } from "./http/gameSocket.ts";
import { registerMetricsRoutes } from "./http/metrics.ts";
import { registerPublicRoutes } from "./http/public.ts";
import { registerShopRoutes } from "./http/shop.ts";

export interface AppOptions {
  pool: Pool;
  redis: Pick<Redis, "ping" | "get" | "set" | "del">;
  cityDirectory: string;
  clientDirectory?: string;
  logger?: FastifyServerOptions["logger"];
}

export async function buildApp(options: AppOptions): Promise<FastifyInstance> {
  const app = Fastify({ logger: options.logger ?? false, bodyLimit: 16 * 1024 });
  app.decorateRequest("session", null);

  const users = new UserRepository(options.pool);
  const shifts = new ShiftRepository(options.pool);
  const sessions = new SessionStore(options.redis);
  const wallet = new WalletRepository(options.pool);
  const loadouts = new LoadoutRepository(options.pool);
  const challenges = new ChallengeRepository(options.pool);
  const metrics = new MetricsRepository(options.pool);
  const cities = new CityStore(options.cityDirectory, app.log);
  const shiftSink = new DatabaseShiftSink(options.pool, app.log);
  const lobby = new Lobby(async (id) => (await cities.load(id))?.runtime ?? null, shiftSink);
  app.addHook("onClose", async () => lobby.close());
  app.addHook("onClose", async () => shiftSink.flush());

  await app.register(fastifyCompress);
  await app.register(fastifyRateLimit, { global: false });
  await app.register(fastifyWebsocket, { options: { maxPayload: MAX_MESSAGE_BYTES } });

  registerPublicRoutes(app, { pool: options.pool, redis: options.redis, cities, shifts });
  registerAuthRoutes(app, { pool: options.pool, users, sessions, wallet, challenges });
  registerAccountRoutes(app, { users, shifts, sessions, wallet });
  registerShopRoutes(app, { sessions, loadouts });
  registerChallengeRoutes(app, { sessions, challenges });
  registerMetricsRoutes(app, { sessions, metrics });
  registerGameSocket(app, { sessions, users, lobby, loadouts });

  if (options.clientDirectory) {
    await app.register(fastifyStatic, { root: options.clientDirectory });
    app.setNotFoundHandler((request, reply) => {
      if (request.method !== "GET" || request.url.startsWith("/api/")) {
        return reply.code(404).send({ error: "Not found" });
      }
      return reply.sendFile("index.html");
    });
  }

  return app;
}
