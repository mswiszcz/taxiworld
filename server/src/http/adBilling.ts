import {
  AD_CURRENCY,
  AD_ERRORS,
  checkoutSchema,
  refundSchema,
  type AdminAdvertiserView,
  type CheckoutResponse,
  type RefundResponse,
} from "@taxiworld/shared";
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import type { AdvertiserRepository } from "../ads/advertisers.ts";
import type { AdLedger } from "../ads/ledger.ts";
import type { Payments } from "../ads/types.ts";
import { inTransaction } from "../db/transaction.ts";
import { advertiserOf, type AdGuards } from "./adAuth.ts";

export const CHECKOUT_RATE_LIMIT = { max: 10, timeWindow: "1 minute" } as const;
const WEBHOOK_BODY_LIMIT = 1024 * 1024;
const INVALID_SIGNATURE = "Invalid signature";

export interface AdBillingDeps {
  pool: Pool;
  payments: Payments | null;
  ledger: AdLedger;
  advertisers: AdvertiserRepository;
  guards: AdGuards;
}

interface TopupRow {
  advertiser_id: string;
  amount_pence: number;
  status: "open" | "paid" | "expired";
}

export async function registerAdBillingRoutes(
  app: FastifyInstance,
  { pool, payments, ledger, advertisers, guards }: AdBillingDeps,
): Promise<void> {
  app.post(
    "/api/ads/billing/checkout",
    { preHandler: guards.advertiser, config: { rateLimit: CHECKOUT_RATE_LIMIT } },
    async (request, reply) => {
      if (!payments) return reply.code(503).send({ error: AD_ERRORS.paymentsOff });
      const parsed = checkoutSchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: parsed.error.issues[0]!.message });
      const { advertiserId, email } = advertiserOf(request);
      const { amountPence } = parsed.data;
      let session: { sessionId: string; url: string };
      try {
        session = await payments.createCheckout({ advertiserId, email, amountPence });
      } catch (error) {
        request.log.error({ err: error, advertiserId }, "stripe checkout failed");
        return reply.code(502).send({ error: AD_ERRORS.paymentFailed });
      }
      await pool.query(
        "INSERT INTO ad_topups (checkout_session, advertiser_id, amount_pence) VALUES ($1, $2, $3)",
        [session.sessionId, advertiserId, amountPence],
      );
      const response: CheckoutResponse = { url: session.url };
      return response;
    },
  );

  app.get("/api/ads/billing/ledger", { preHandler: guards.advertiser }, async (request) =>
    ledger.entries(advertiserOf(request).advertiserId),
  );

  await app.register(async (scope) => {
    scope.addContentTypeParser(
      "application/json",
      { parseAs: "buffer", bodyLimit: WEBHOOK_BODY_LIMIT },
      (_request, body, done) => done(null, body),
    );

    scope.post(
      "/api/ads/stripe/webhook",
      { bodyLimit: WEBHOOK_BODY_LIMIT },
      async (request, reply) => {
        if (!payments) return reply.code(503).send({ error: AD_ERRORS.paymentsOff });
        const signature = request.headers["stripe-signature"];
        if (typeof signature !== "string" || !Buffer.isBuffer(request.body)) {
          return reply.code(400).send({ error: INVALID_SIGNATURE });
        }
        let event;
        try {
          event = payments.parseWebhook(request.body, signature);
        } catch (error) {
          request.log.warn({ err: error }, "stripe webhook rejected");
          return reply.code(400).send({ error: INVALID_SIGNATURE });
        }
        if (event?.type === "expired") {
          await pool.query(
            "UPDATE ad_topups SET status = 'expired' WHERE checkout_session = $1 AND status = 'open'",
            [event.sessionId],
          );
        }
        if (event?.type === "paid") {
          const paid = event;
          await inTransaction(pool, async (client) => {
            const { rows } = await client.query<TopupRow>(
              `SELECT advertiser_id, amount_pence, status FROM ad_topups
               WHERE checkout_session = $1 FOR UPDATE`,
              [paid.sessionId],
            );
            const topup = rows[0];
            if (!topup) {
              request.log.warn({ sessionId: paid.sessionId }, "stripe payment for unknown top-up");
              return;
            }
            if (paid.currency !== AD_CURRENCY || paid.amountPence !== topup.amount_pence) {
              request.log.error(
                {
                  sessionId: paid.sessionId,
                  currency: paid.currency,
                  amountPence: paid.amountPence,
                  expectedPence: topup.amount_pence,
                },
                "stripe payment does not match its top-up",
              );
              return;
            }
            if (topup.status === "paid") return;
            await client.query(
              `UPDATE ad_topups SET status = 'paid', payment_intent = $2, paid_at = now()
               WHERE checkout_session = $1`,
              [paid.sessionId, paid.paymentIntent],
            );
            await ledger.creditTopup(client, topup.advertiser_id, paid.amountPence, paid.sessionId);
          });
        }
        return { received: true };
      },
    );
  });

  app.get("/api/ads/admin/advertisers", { preHandler: guards.admin }, async () => {
    const records = await advertisers.list();
    return records.map((record): AdminAdvertiserView => ({
      id: record.id,
      email: record.email,
      company: record.company,
      balanceMicros: record.balanceMicros,
      createdAt: record.createdAt.toISOString(),
    }));
  });

  app.get("/api/ads/admin/refunds/unsent", { preHandler: guards.admin }, async () =>
    ledger.unsentRefunds(),
  );

  app.post<{ Params: { id: string } }>(
    "/api/ads/admin/advertisers/:id/refund",
    { preHandler: guards.admin },
    async (request, reply) => {
      const advertiser = await advertisers.findById(request.params.id);
      if (!advertiser) return reply.code(404).send({ error: AD_ERRORS.notFound });
      if (!payments) return reply.code(503).send({ error: AD_ERRORS.paymentsOff });
      const parsed = refundSchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: parsed.error.issues[0]!.message });
      const { amountPence, requestId } = parsed.data;

      const reservation = await inTransaction(pool, (client) =>
        ledger.reserveRefund(client, advertiser.id, amountPence, requestId),
      );
      if (reservation === "insufficient") {
        return reply.code(400).send({ error: AD_ERRORS.refundTooLarge });
      }
      if (reservation === "unbacked") {
        return reply.code(400).send({ error: AD_ERRORS.refundUnbacked });
      }

      const parts = await ledger.refundParts(pool, advertiser.id, requestId);
      for (const part of parts.filter((candidate) => !candidate.sent)) {
        try {
          await payments.refund({
            paymentIntent: part.paymentIntent,
            amountPence: part.amountPence,
            idempotencyKey: `${requestId}:${part.checkoutSession}`,
          });
        } catch (error) {
          request.log.error(
            { err: error, requestId, checkoutSession: part.checkoutSession },
            "stripe refund failed",
          );
          return reply.code(502).send({ error: AD_ERRORS.paymentFailed });
        }
        await ledger.markRefundPartSent(pool, requestId, part.checkoutSession);
      }

      const response: RefundResponse = {
        refundedPence: parts.reduce((sum, part) => sum + part.amountPence, 0),
        balanceMicros: await ledger.balance(advertiser.id),
      };
      return response;
    },
  );
}
