import fastifyCompress from "@fastify/compress";
import fastifyRateLimit from "@fastify/rate-limit";
import fastifyStatic from "@fastify/static";
import fastifyWebsocket from "@fastify/websocket";
import Fastify, { type FastifyInstance, type FastifyServerOptions } from "fastify";
import type { Redis } from "ioredis";
import type { Pool } from "pg";
import { SessionStore } from "./auth/sessions.ts";
import { CityStore } from "./cities/cityStore.ts";
import { ShiftRepository } from "./db/shifts.ts";
import { UserRepository } from "./db/users.ts";
import { Lobby } from "./game/lobby.ts";
import type { ShiftRecorder } from "./game/simulation.ts";
import { registerAccountRoutes } from "./http/account.ts";
import { registerAuthRoutes } from "./http/auth.ts";
import { MAX_MESSAGE_BYTES, registerGameSocket } from "./http/gameSocket.ts";
import { registerPublicRoutes } from "./http/public.ts";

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
  const cities = new CityStore(options.cityDirectory, app.log);
  const recorder: ShiftRecorder = {
    record: (shift) => {
      shifts.record(shift).catch((error: unknown) => {
        app.log.error({ err: error, userId: shift.userId }, "failed to persist shift");
      });
    },
  };
  const lobby = new Lobby(async (id) => (await cities.load(id))?.runtime ?? null, recorder);
  app.addHook("onClose", async () => lobby.close());

  await app.register(fastifyCompress);
  await app.register(fastifyRateLimit, { global: false });
  await app.register(fastifyWebsocket, { options: { maxPayload: MAX_MESSAGE_BYTES } });

  registerPublicRoutes(app, { pool: options.pool, redis: options.redis, cities, shifts });
  registerAuthRoutes(app, { users, sessions });
  registerAccountRoutes(app, { users, shifts, sessions });
  registerGameSocket(app, { sessions, users, lobby });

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
