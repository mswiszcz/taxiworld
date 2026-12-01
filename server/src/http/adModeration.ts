import {
  AD_ERRORS,
  CREATIVE_STATUSES,
  reviewNoteSchema,
  type CreativeStatus,
} from "@taxiworld/shared";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { AdCreativeRepository, StatusChange } from "../ads/creatives.ts";
import type { AdCatalog } from "../ads/types.ts";
import type { AdGuards } from "./adAuth.ts";

interface AdModerationDeps {
  creatives: AdCreativeRepository;
  catalog: Pick<AdCatalog, "refresh">;
  guards: AdGuards;
}

interface CreativeParams {
  Params: { id: string };
}

const UNKNOWN_STATUS = "Unknown status";
const APPROVE_FROM: readonly CreativeStatus[] = ["pending", "rejected", "pulled"];
const REJECT_FROM: readonly CreativeStatus[] = ["pending"];
const PULL_FROM: readonly CreativeStatus[] = ["approved"];

function isCreativeStatus(value: string): value is CreativeStatus {
  return (CREATIVE_STATUSES as readonly string[]).includes(value);
}

function sendChange(reply: FastifyReply, result: StatusChange, from: readonly CreativeStatus[]) {
  if (result === "missing") return reply.code(404).send({ error: AD_ERRORS.notFound });
  if (result === "wrongState") {
    return reply
      .code(409)
      .send({ error: AD_ERRORS.notState.replace("{status}", from.join(" or ")) });
  }
  return reply.send(result);
}

async function refreshCatalog(request: FastifyRequest, catalog: Pick<AdCatalog, "refresh">) {
  try {
    await catalog.refresh();
  } catch (err) {
    request.log.error({ err }, "ad catalog refresh failed");
  }
}

export function registerAdModerationRoutes(
  app: FastifyInstance,
  { creatives, catalog, guards }: AdModerationDeps,
): void {
  app.get<{ Querystring: { status?: string } }>(
    "/api/ads/admin/creatives",
    { preHandler: guards.admin },
    async (request, reply) => {
      const status = request.query.status ?? "pending";
      if (!isCreativeStatus(status)) return reply.code(400).send({ error: UNKNOWN_STATUS });
      return creatives.listByStatus(status);
    },
  );

  app.post<CreativeParams>(
    "/api/ads/admin/creatives/:id/approve",
    { preHandler: guards.admin },
    async (request, reply) => {
      const result = await creatives.setStatus(request.params.id, APPROVE_FROM, "approved", null);
      if (typeof result !== "string") await refreshCatalog(request, catalog);
      return sendChange(reply, result, APPROVE_FROM);
    },
  );

  app.post<CreativeParams>(
    "/api/ads/admin/creatives/:id/reject",
    { preHandler: guards.admin },
    async (request, reply) => {
      const parsed = reviewNoteSchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: parsed.error.issues[0]!.message });
      const result = await creatives.setStatus(
        request.params.id,
        REJECT_FROM,
        "rejected",
        parsed.data.note,
      );
      return sendChange(reply, result, REJECT_FROM);
    },
  );

  app.post<CreativeParams>(
    "/api/ads/admin/creatives/:id/pull",
    { preHandler: guards.admin },
    async (request, reply) => {
      const parsed = reviewNoteSchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: parsed.error.issues[0]!.message });
      const result = await creatives.setStatus(
        request.params.id,
        PULL_FROM,
        "pulled",
        parsed.data.note,
      );
      if (typeof result !== "string") await refreshCatalog(request, catalog);
      return sendChange(reply, result, PULL_FROM);
    },
  );
}
