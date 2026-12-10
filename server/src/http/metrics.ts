import { timingSafeEqual } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { SessionStore } from "../auth/sessions.ts";
import type { ClientMetricKind, MetricsRepository } from "../db/metrics.ts";
import { authenticate, sessionOf } from "./authenticate.ts";

export const METRICS_RATE_LIMIT = { max: 10, timeWindow: "1 minute" } as const;
export const LEAN_METRICS_RATE_LIMIT = { max: 30, timeWindow: "1 minute" } as const;
export const FIRST_DRIVE_MAX_MS = 600_000;

const CLIENT_METRIC_KINDS: readonly ClientMetricKind[] = [
  "firstDrive",
  "rookieToLive",
  "ad:podiumBoost",
  "ad:doubleCoins",
  "ad:testDrive",
  "ad:coinBoost",
  "ad:wheel",
];

const firstDriveSchema = z.object({
  ms: z.number().int().min(0).max(FIRST_DRIVE_MAX_MS),
  quality: z.enum(["desktop", "phone", "low"]).optional(),
  fromRookie: z.boolean().optional(),
});

const leanEventSchema = z.object({
  ownerId: z.string().regex(/^poki-[A-Za-z0-9_-]{8,64}$/),
  kind: z.enum(CLIENT_METRIC_KINDS as [ClientMetricKind, ...ClientMetricKind[]]),
  valueMs: z.number().int().min(0).max(FIRST_DRIVE_MAX_MS).default(0),
  meta: z.string().max(32).optional(),
});

export interface MetricsRecorder {
  recordClient(
    ownerId: string,
    guest: boolean,
    kind: ClientMetricKind,
    valueMs: number,
    meta?: string,
  ): void | Promise<void>;
}

export interface MetricsDeps {
  sessions: SessionStore | null;
  metrics: MetricsRepository | MetricsRecorder;
  leanMode?: boolean;
  metricsToken?: string;
  readMetrics?: () => unknown;
}

function bearerMatches(header: string | undefined, expectedToken: string): boolean {
  if (!header) return false;
  const expected = Buffer.from(`Bearer ${expectedToken}`, "utf8");
  const actual = Buffer.from(header, "utf8");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function registerMetricsRoutes(
  app: FastifyInstance,
  { sessions, metrics, leanMode = false, metricsToken, readMetrics }: MetricsDeps,
): void {
  if (sessions) {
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

  if (leanMode) {
    app.post(
      "/api/metrics/event",
      { config: { rateLimit: LEAN_METRICS_RATE_LIMIT } },
      async (request, reply) => {
        const parsed = leanEventSchema.safeParse(request.body);
        if (!parsed.success) return reply.code(400).send({ error: "Invalid metric event" });
        const { ownerId, kind, valueMs, meta } = parsed.data;
        void metrics.recordClient(ownerId, true, kind, valueMs, meta);
        return reply.code(204).send();
      },
    );
  }

  if (metricsToken && readMetrics) {
    app.get("/metrics", async (request, reply) => {
      if (!bearerMatches(request.headers.authorization, metricsToken)) {
        return reply.code(401).send({ error: "Unauthorized" });
      }
      return readMetrics();
    });
  }
}
