import Stripe from "stripe";
import { describe, expect, it } from "vitest";
import { createStripePayments, REFUND_METADATA_KEY } from "./stripePayments.ts";

const WEBHOOK_SECRET = "whsec_test_secret";
const CONFIG = {
  secretKey: "sk_test_unused",
  webhookSecret: WEBHOOK_SECRET,
  publicUrl: "http://localhost:5174",
};
const payments = createStripePayments(CONFIG);

function session(overrides: Record<string, unknown> = {}) {
  return {
    id: "cs_test_1",
    object: "checkout.session",
    amount_total: 2500,
    currency: "gbp",
    payment_intent: "pi_test_1",
    payment_status: "paid",
    ...overrides,
  };
}

function signed(type: string, object: Record<string, unknown>) {
  const payload = JSON.stringify({ id: "evt_test_1", object: "event", type, data: { object } });
  const signature = Stripe.webhooks.generateTestHeaderString({ payload, secret: WEBHOOK_SECRET });
  return { body: Buffer.from(payload), signature };
}

describe("parseWebhook", () => {
  it("reads a paid completed session", () => {
    const { body, signature } = signed("checkout.session.completed", session());
    expect(payments.parseWebhook(body, signature)).toEqual({
      type: "paid",
      sessionId: "cs_test_1",
      paymentIntent: "pi_test_1",
      amountPence: 2500,
      currency: "gbp",
    });
  });

  it("reads an async payment success", () => {
    const { body, signature } = signed(
      "checkout.session.async_payment_succeeded",
      session({ payment_status: "paid" }),
    );
    expect(payments.parseWebhook(body, signature)).toMatchObject({ type: "paid" });
  });

  describe("when the completed session is unpaid", () => {
    it("ignores it", () => {
      const { body, signature } = signed(
        "checkout.session.completed",
        session({ payment_status: "unpaid" }),
      );
      expect(payments.parseWebhook(body, signature)).toBeNull();
    });
  });

  it("reads an expired session", () => {
    const { body, signature } = signed("checkout.session.expired", session());
    expect(payments.parseWebhook(body, signature)).toEqual({
      type: "expired",
      sessionId: "cs_test_1",
    });
  });

  it("ignores other event types", () => {
    const { body, signature } = signed("charge.refunded", { id: "ch_1", object: "charge" });
    expect(payments.parseWebhook(body, signature)).toBeNull();
  });

  describe("when the body was tampered with", () => {
    it("throws", () => {
      const { body, signature } = signed("checkout.session.completed", session());
      const tampered = Buffer.from(body.toString().replace("2500", "250000"));
      expect(() => payments.parseWebhook(tampered, signature)).toThrow();
    });
  });

  describe("when signed with another secret", () => {
    it("throws", () => {
      const payload = JSON.stringify({
        id: "evt_test_1",
        object: "event",
        type: "checkout.session.completed",
        data: { object: session() },
      });
      const signature = Stripe.webhooks.generateTestHeaderString({
        payload,
        secret: "whsec_other",
      });
      expect(() => payments.parseWebhook(Buffer.from(payload), signature)).toThrow();
    });
  });
});

class FakeRefunds {
  created: { params: Stripe.RefundCreateParams; options: Stripe.RequestOptions | undefined }[] = [];
  listed: Stripe.RefundListParams[] = [];

  constructor(
    private readonly existing: (Pick<Stripe.Refund, "metadata"> &
      Partial<Pick<Stripe.Refund, "status">>)[] = [],
  ) {}

  async list(params: Stripe.RefundListParams) {
    this.listed.push(params);
    return { data: this.existing };
  }

  async create(params: Stripe.RefundCreateParams, options?: Stripe.RequestOptions) {
    this.created.push({ params, options });
    return {};
  }
}

function paymentsWith(refunds: FakeRefunds) {
  return createStripePayments(CONFIG, { refunds } as unknown as Stripe);
}

const REFUND = { paymentIntent: "pi_test_1", amountPence: 1500, idempotencyKey: "req-1:cs_test_1" };

describe("refund", () => {
  it("tags the refund with its key", async () => {
    const refunds = new FakeRefunds();
    await paymentsWith(refunds).refund(REFUND);
    expect(refunds.listed).toEqual([{ payment_intent: "pi_test_1", limit: 100 }]);
    expect(refunds.created).toEqual([
      {
        params: {
          payment_intent: "pi_test_1",
          amount: 1500,
          metadata: { [REFUND_METADATA_KEY]: "req-1:cs_test_1" },
        },
        options: { idempotencyKey: "req-1:cs_test_1" },
      },
    ]);
  });

  describe("when a refund with that key exists", () => {
    it("creates nothing", async () => {
      const refunds = new FakeRefunds([{ metadata: { [REFUND_METADATA_KEY]: "req-1:cs_test_1" } }]);
      await paymentsWith(refunds).refund(REFUND);
      expect(refunds.created).toEqual([]);
    });
  });

  describe("when the refund with that key failed", () => {
    it("creates a new one", async () => {
      const refunds = new FakeRefunds([
        { status: "failed", metadata: { [REFUND_METADATA_KEY]: "req-1:cs_test_1" } },
      ]);
      await paymentsWith(refunds).refund(REFUND);
      expect(refunds.created).toHaveLength(1);
    });
  });

  describe("with refunds under other keys", () => {
    it("still creates the refund", async () => {
      const refunds = new FakeRefunds([
        { metadata: { [REFUND_METADATA_KEY]: "req-2:cs_test_1" } },
        { metadata: {} },
      ]);
      await paymentsWith(refunds).refund(REFUND);
      expect(refunds.created).toHaveLength(1);
    });
  });

  describe("when listing refunds fails", () => {
    it("rejects without creating", async () => {
      const refunds = new FakeRefunds();
      refunds.list = async () => {
        throw new Error("stripe down");
      };
      await expect(paymentsWith(refunds).refund(REFUND)).rejects.toThrow("stripe down");
      expect(refunds.created).toEqual([]);
    });
  });
});
