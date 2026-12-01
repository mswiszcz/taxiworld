import { AD_CURRENCY } from "@taxiworld/shared";
import Stripe from "stripe";
import type { PaymentEvent, Payments } from "./types.ts";

export interface StripePaymentsConfig {
  secretKey: string;
  webhookSecret: string;
  publicUrl: string;
}

function paidEvent(session: Stripe.Checkout.Session): PaymentEvent | null {
  const intent = session.payment_intent;
  const paymentIntent = typeof intent === "string" ? intent : intent?.id;
  if (!paymentIntent || session.amount_total === null || session.currency === null) return null;
  return {
    type: "paid",
    sessionId: session.id,
    paymentIntent,
    amountPence: session.amount_total,
    currency: session.currency,
  };
}

export const REFUND_METADATA_KEY = "taxiworld_refund";
const REFUND_LOOKUP_LIMIT = 100;

export function createStripePayments(
  config: StripePaymentsConfig,
  stripe: Stripe = new Stripe(config.secretKey),
): Payments {
  const billingUrl = `${config.publicUrl.replace(/\/+$/, "")}/advertise/#/billing`;

  return {
    async createCheckout({ advertiserId, email, amountPence }) {
      const session = await stripe.checkout.sessions.create({
        mode: "payment",
        line_items: [
          {
            price_data: {
              currency: AD_CURRENCY,
              unit_amount: amountPence,
              product_data: { name: "Taxiworld Ads balance top-up" },
            },
            quantity: 1,
          },
        ],
        customer_email: email,
        client_reference_id: advertiserId,
        metadata: { advertiser_id: advertiserId },
        success_url: `${billingUrl}?paid=1`,
        cancel_url: billingUrl,
      });
      if (!session.url) throw new Error(`Checkout session ${session.id} has no URL`);
      return { sessionId: session.id, url: session.url };
    },

    parseWebhook(rawBody, signature) {
      const event = stripe.webhooks.constructEvent(rawBody, signature, config.webhookSecret);
      switch (event.type) {
        case "checkout.session.completed":
          return event.data.object.payment_status === "paid" ? paidEvent(event.data.object) : null;
        case "checkout.session.async_payment_succeeded":
          return paidEvent(event.data.object);
        case "checkout.session.expired":
          return { type: "expired", sessionId: event.data.object.id };
        default:
          return null;
      }
    },

    async refund({ paymentIntent, amountPence, idempotencyKey }) {
      const existing = await stripe.refunds.list({
        payment_intent: paymentIntent,
        limit: REFUND_LOOKUP_LIMIT,
      });
      if (
        existing.data.some(
          (refund) =>
            refund.metadata?.[REFUND_METADATA_KEY] === idempotencyKey &&
            refund.status !== "failed" &&
            refund.status !== "canceled",
        )
      ) {
        return;
      }
      await stripe.refunds.create(
        {
          payment_intent: paymentIntent,
          amount: amountPence,
          metadata: { [REFUND_METADATA_KEY]: idempotencyKey },
        },
        { idempotencyKey },
      );
    },
  };
}
