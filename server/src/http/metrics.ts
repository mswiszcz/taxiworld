import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { SessionStore } from "../auth/sessions.ts";
import type { MetricsRepository } from "../db/metrics.ts";
import { authenticate, sessionOf } from "./authenticate.ts";

export const METRICS_RATE_LIMIT = { max: 10, timeWindow: "1 minute" } as const;
export const FIRST_DRIVE_MAX_MS = 600_000;

const firstDriveSchema = z.object({
  ms: z.number().int().min(0).max(FIRST_DRIVE_MAX_MS),
  quality: z.enum(["desktop", "phone", "low"]).optional(),
  fromRookie: z.boolean().optional(),
});

export interface MetricsDeps {
  sessions: SessionStore;
  metrics: MetricsRepository;
}

export function registerMetricsRoutes(
  app: FastifyInstance,
  { sessions, metrics }: MetricsDeps,
): void {
  app.post(
    "/api/metrics/first-drive",
    { preHandler: authenticate(sessions), config: { rateLimit: METRICS_RATE_LIMIT } },
    async (request, reply) => {
      const parsed = firstDriveSchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: "ms must be 0-600000" });
      const { identity } = sessionOf(request);
      const { ms, quality, fromRookie } = parsed.data;
      await metrics.recordClient(identity.id, identity.guest, "firstDrive", ms, quality);
      if (fromRookie) {
        await metrics.recordClient(identity.id, identity.guest, "rookieToLive", ms, quality);
      }
      return reply.code(204).send();
    },
  );
}
