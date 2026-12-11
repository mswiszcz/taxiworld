import { isDayKey } from "@taxiworld/shared";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { SessionStore } from "../auth/sessions.ts";
import type { Today } from "../cities/days.ts";
import type { HotShiftRepository } from "../db/hotShift.ts";
import { authenticate, sessionOf } from "./authenticate.ts";

const leaderboardQuery = z.object({
  day: z.string().refine(isDayKey).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export interface HotShiftPublicDeps {
  hotShift: HotShiftRepository;
  today: Today;
}

export interface HotShiftAuthDeps extends HotShiftPublicDeps {
  sessions: SessionStore;
}

export function registerHotShiftPublicRoutes(
  app: FastifyInstance,
  { hotShift, today }: HotShiftPublicDeps,
): void {
  app.get("/api/hot-shift/leaderboard", async (request, reply) => {
    const query = leaderboardQuery.safeParse(request.query);
    if (!query.success) return reply.code(400).send({ error: "Invalid query" });
    const day = query.data.day ?? today();
    return hotShift.leaderboard(day, query.data.limit);
  });
}

export function registerHotShiftAuthRoutes(
  app: FastifyInstance,
  { sessions, hotShift, today }: HotShiftAuthDeps,
): void {
  const preHandler = authenticate(sessions);

  app.get("/api/hot-shift", { preHandler }, async (request) => {
    const ownerId = sessionOf(request).identity.id;
    return hotShift.status(ownerId, today());
  });
}
