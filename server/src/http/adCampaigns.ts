import { AD_ERRORS, campaignInputSchema, campaignPatchSchema } from "@taxiworld/shared";
import type { FastifyInstance, FastifyReply } from "fastify";
import type { AdCampaignRepository, CampaignSave } from "../ads/campaigns.ts";
import { advertiserOf, type AdGuards } from "./adAuth.ts";

interface AdCampaignDeps {
  campaigns: AdCampaignRepository;
  guards: AdGuards;
}

function sendSave(reply: FastifyReply, result: CampaignSave, status: number) {
  if (result === "missing") return reply.code(404).send({ error: AD_ERRORS.notFound });
  if ("error" in result) return reply.code(400).send({ error: result.error });
  return reply.code(status).send(result);
}

function firstIssue(error: { issues: readonly { message: string }[] }): string {
  return error.issues[0]!.message;
}

export function registerAdCampaignRoutes(
  app: FastifyInstance,
  { campaigns, guards }: AdCampaignDeps,
): void {
  app.post("/api/ads/campaigns", { preHandler: guards.advertiser }, async (request, reply) => {
    const parsed = campaignInputSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: firstIssue(parsed.error) });
    const result = await campaigns.create(advertiserOf(request).advertiserId, parsed.data);
    return sendSave(reply, result, 201);
  });

  app.get("/api/ads/campaigns", { preHandler: guards.advertiser }, async (request) =>
    campaigns.list(advertiserOf(request).advertiserId),
  );

  app.patch<{ Params: { id: string } }>(
    "/api/ads/campaigns/:id",
    { preHandler: guards.advertiser },
    async (request, reply) => {
      const parsed = campaignPatchSchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: firstIssue(parsed.error) });
      const result = await campaigns.update(
        advertiserOf(request).advertiserId,
        request.params.id,
        parsed.data,
      );
      return sendSave(reply, result, 200);
    },
  );

  app.get<{ Params: { id: string } }>(
    "/api/ads/campaigns/:id/report",
    { preHandler: guards.advertiser },
    async (request, reply) => {
      const result = await campaigns.report(advertiserOf(request).advertiserId, request.params.id);
      if (result === "missing") return reply.code(404).send({ error: AD_ERRORS.notFound });
      return result;
    },
  );
}
