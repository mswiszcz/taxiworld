import {
  AD_ERRORS,
  MICROS_PER_PENNY,
  type AdminAdvertiserView,
  type LedgerEntryView,
  type UnsentRefundView,
} from "@taxiworld/shared";
import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { PaymentEvent, Payments } from "../ads/types.ts";
import { buildTestApp } from "../test/app.ts";
import { signUpAdmin, signUpAdvertiser } from "../test/advertisers.ts";
import { startTestDatabase, type TestDatabase } from "../test/database.ts";

const SIGNATURE = "t=1,v1=valid";

interface RefundCall {
  paymentIntent: string;
  amountPence: number;
  idempotencyKey: string;
}

class FakePayments implements Payments {
  sessions = 0;
  checkoutFails = false;
  refundFailsAfter = Infinity;
  refunds: RefundCall[] = [];

  async createCheckout(): Promise<{ sessionId: string; url: string }> {
    if (this.checkoutFails) throw new Error("stripe down");
    this.sessions += 1;
    const sessionId = `cs_test_${this.sessions}`;
    return { sessionId, url: `https://checkout.stripe.test/${sessionId}` };
  }

  parseWebhook(rawBody: Buffer, signature: string): PaymentEvent | null {
    if (signature !== SIGNATURE) throw new Error("bad signature");
    return JSON.parse(rawBody.toString()) as PaymentEvent | null;
  }

  async refund(input: RefundCall): Promise<void> {
    if (this.refunds.length >= this.refundFailsAfter) throw new Error("stripe down");
    this.refunds.push(input);
  }
}

let database: TestDatabase;
let app: FastifyInstance;
let payments: FakePayments;
let adminIds: string[];

beforeAll(async () => {
  database = await startTestDatabase();
});
afterAll(async () => database.stop());
beforeEach(async () => {
  await database.reset();
  payments = new FakePayments();
  adminIds = [];
  app = (await buildTestApp(database, { adAdmins: adminIds, payments })).app;
});
afterEach(async () => app.close());

function bearer(token: string) {
  return { authorization: `Bearer ${token}` };
}

function checkout(token: string, amountPence: number) {
  return app.inject({
    method: "POST",
    url: "/api/ads/billing/checkout",
    headers: bearer(token),
    payload: { amountPence },
  });
}

function webhook(event: PaymentEvent | Record<string, unknown>, signature = SIGNATURE) {
  return app.inject({
    method: "POST",
    url: "/api/ads/stripe/webhook",
    headers: { "content-type": "application/json", "stripe-signature": signature },
    payload: JSON.stringify(event),
  });
}

function paid(sessionId: string, amountPence: number, overrides: Partial<PaymentEvent> = {}) {
  return {
    type: "paid",
    sessionId,
    paymentIntent: `pi_${sessionId}`,
    amountPence,
    currency: "gbp",
    ...overrides,
  } as PaymentEvent;
}

async function topUp(token: string, amountPence: number): Promise<string> {
  await checkout(token, amountPence);
  const sessionId = `cs_test_${payments.sessions}`;
  await webhook(paid(sessionId, amountPence));
  return sessionId;
}

async function balanceOf(token: string): Promise<number> {
  const response = await app.inject({ url: "/api/ads/me", headers: bearer(token) });
  return response.json<{ balanceMicros: number }>().balanceMicros;
}

async function ledgerOf(token: string): Promise<LedgerEntryView[]> {
  const response = await app.inject({ url: "/api/ads/billing/ledger", headers: bearer(token) });
  return response.json<LedgerEntryView[]>();
}

let adminToken: string;

function refund(advertiserId: string, payload: Record<string, unknown>, token = adminToken) {
  return app.inject({
    method: "POST",
    url: `/api/ads/admin/advertisers/${advertiserId}/refund`,
    headers: bearer(token),
    payload,
  });
}

function unsentRefunds(token = adminToken) {
  return app.inject({ url: "/api/ads/admin/refunds/unsent", headers: bearer(token) });
}

async function topupRow(sessionId: string) {
  const { rows } = await database.pool.query(
    "SELECT status, payment_intent, paid_at FROM ad_topups WHERE checkout_session = $1",
    [sessionId],
  );
  return rows[0];
}

describe("POST /api/ads/billing/checkout", () => {
  it("creates an open top-up", async () => {
    const { token, id } = await signUpAdvertiser(app);
    const response = await checkout(token, 2500);
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ url: "https://checkout.stripe.test/cs_test_1" });
    const { rows } = await database.pool.query("SELECT * FROM ad_topups");
    expect(rows).toEqual([
      expect.objectContaining({
        checkout_session: "cs_test_1",
        advertiser_id: id,
        amount_pence: 2500,
        status: "open",
      }),
    ]);
  });

  it("requires an advertiser token", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/ads/billing/checkout",
      payload: { amountPence: 2500 },
    });
    expect(response.statusCode).toBe(401);
  });

  describe("with an amount below the minimum", () => {
    it("answers 400", async () => {
      const { token } = await signUpAdvertiser(app);
      expect((await checkout(token, 1999)).statusCode).toBe(400);
    });
  });

  describe("when the provider fails", () => {
    it("answers 502 and stores nothing", async () => {
      const { token } = await signUpAdvertiser(app);
      payments.checkoutFails = true;
      const response = await checkout(token, 2500);
      expect(response.statusCode).toBe(502);
      expect(response.json()).toEqual({ error: AD_ERRORS.paymentFailed });
      const { rowCount } = await database.pool.query("SELECT 1 FROM ad_topups");
      expect(rowCount).toBe(0);
    });
  });

  describe("without payments configured", () => {
    it("answers 503", async () => {
      await app.close();
      app = (await buildTestApp(database)).app;
      const { token } = await signUpAdvertiser(app);
      const response = await checkout(token, 2500);
      expect(response.statusCode).toBe(503);
      expect(response.json()).toEqual({ error: AD_ERRORS.paymentsOff });
    });
  });
});

describe("POST /api/ads/stripe/webhook", () => {
  it("credits a paid top-up once", async () => {
    const { token } = await signUpAdvertiser(app);
    await checkout(token, 2500);
    expect((await webhook(paid("cs_test_1", 2500))).json()).toEqual({ received: true });
    expect((await webhook(paid("cs_test_1", 2500))).statusCode).toBe(200);
    expect(await balanceOf(token)).toBe(2500 * MICROS_PER_PENNY);
    expect(await ledgerOf(token)).toHaveLength(1);
    expect(await topupRow("cs_test_1")).toMatchObject({
      status: "paid",
      payment_intent: "pi_cs_test_1",
      paid_at: expect.any(Date),
    });
  });

  it("ignores events it does not handle", async () => {
    const response = await webhook(null as unknown as PaymentEvent);
    expect(response.statusCode).toBe(200);
  });

  describe("with a bad signature", () => {
    it("answers 400 and credits nothing", async () => {
      const { token } = await signUpAdvertiser(app);
      await checkout(token, 2500);
      const response = await webhook(paid("cs_test_1", 2500), "t=1,v1=forged");
      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({ error: "Invalid signature" });
      expect(await balanceOf(token)).toBe(0);
    });
  });

  describe("without a signature header", () => {
    it("answers 400", async () => {
      const response = await app.inject({
        method: "POST",
        url: "/api/ads/stripe/webhook",
        headers: { "content-type": "application/json" },
        payload: JSON.stringify(paid("cs_test_1", 2500)),
      });
      expect(response.statusCode).toBe(400);
    });
  });

  describe("when the amount does not match", () => {
    it("credits nothing", async () => {
      const { token } = await signUpAdvertiser(app);
      await checkout(token, 2500);
      expect((await webhook(paid("cs_test_1", 250_000))).statusCode).toBe(200);
      expect(await balanceOf(token)).toBe(0);
      expect(await topupRow("cs_test_1")).toMatchObject({ status: "open" });
    });
  });

  describe("when the currency does not match", () => {
    it("credits nothing", async () => {
      const { token } = await signUpAdvertiser(app);
      await checkout(token, 2500);
      await webhook(paid("cs_test_1", 2500, { currency: "usd" }));
      expect(await balanceOf(token)).toBe(0);
    });
  });

  describe("with an unknown session", () => {
    it("answers 200 and credits nothing", async () => {
      const { token } = await signUpAdvertiser(app);
      const response = await webhook(paid("cs_unknown", 2500));
      expect(response.json()).toEqual({ received: true });
      expect(await ledgerOf(token)).toEqual([]);
    });
  });

  describe("when the session expired", () => {
    it("marks an open top-up expired", async () => {
      const { token } = await signUpAdvertiser(app);
      await checkout(token, 2500);
      await webhook({ type: "expired", sessionId: "cs_test_1" });
      expect(await topupRow("cs_test_1")).toMatchObject({ status: "expired" });
    });

    it("never un-pays a paid top-up", async () => {
      const { token } = await signUpAdvertiser(app);
      const sessionId = await topUp(token, 2500);
      await webhook({ type: "expired", sessionId });
      expect(await topupRow(sessionId)).toMatchObject({ status: "paid" });
      expect(await balanceOf(token)).toBe(2500 * MICROS_PER_PENNY);
    });
  });

  describe("without payments configured", () => {
    it("answers 503", async () => {
      await app.close();
      app = (await buildTestApp(database)).app;
      expect((await webhook(paid("cs_test_1", 2500))).statusCode).toBe(503);
    });
  });

  it("keeps JSON parsing on other routes", async () => {
    const { token } = await signUpAdvertiser(app);
    expect((await checkout(token, 2500)).statusCode).toBe(200);
  });
});

describe("GET /api/ads/billing/ledger", () => {
  it("lists entries newest first", async () => {
    const { token } = await signUpAdvertiser(app);
    const first = await topUp(token, 2000);
    const second = await topUp(token, 3000);
    expect((await ledgerOf(token)).map((entry) => [entry.ref, entry.deltaMicros])).toEqual([
      [second, 3000 * MICROS_PER_PENNY],
      [first, 2000 * MICROS_PER_PENNY],
    ]);
  });

  it("shows only the caller's entries", async () => {
    const owner = await signUpAdvertiser(app);
    const other = await signUpAdvertiser(app);
    await topUp(owner.token, 2000);
    expect(await ledgerOf(other.token)).toEqual([]);
  });
});

describe("GET /api/ads/admin/advertisers", () => {
  it("lists advertisers newest first", async () => {
    const admin = await signUpAdmin(app, adminIds);
    const shop = await signUpAdvertiser(app, { company: "Corner Shop" });
    await topUp(shop.token, 2000);
    const response = await app.inject({
      url: "/api/ads/admin/advertisers",
      headers: bearer(admin.token),
    });
    const advertisers = response.json<AdminAdvertiserView[]>();
    expect(advertisers.map((advertiser) => advertiser.id)).toEqual([shop.id, admin.id]);
    expect(advertisers[0]).toEqual({
      id: shop.id,
      email: shop.email,
      company: "Corner Shop",
      balanceMicros: 2000 * MICROS_PER_PENNY,
      createdAt: expect.any(String),
    });
  });

  describe("without admin rights", () => {
    it("answers 403", async () => {
      const { token } = await signUpAdvertiser(app);
      const response = await app.inject({
        url: "/api/ads/admin/advertisers",
        headers: bearer(token),
      });
      expect(response.statusCode).toBe(403);
    });
  });
});

describe("POST /api/ads/admin/advertisers/:id/refund", () => {
  beforeEach(async () => {
    adminToken = (await signUpAdmin(app, adminIds)).token;
  });

  it("refunds through the newest top-up", async () => {
    const shop = await signUpAdvertiser(app);
    await topUp(shop.token, 2000);
    const newest = await topUp(shop.token, 3000);
    const requestId = randomUUID();
    const response = await refund(shop.id, { amountPence: 1000, requestId });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      refundedPence: 1000,
      balanceMicros: 4000 * MICROS_PER_PENNY,
    });
    expect(payments.refunds).toEqual([
      {
        paymentIntent: `pi_${newest}`,
        amountPence: 1000,
        idempotencyKey: `${requestId}:${newest}`,
      },
    ]);
  });

  it("splits across top-ups when needed", async () => {
    const shop = await signUpAdvertiser(app);
    const oldest = await topUp(shop.token, 2000);
    const newest = await topUp(shop.token, 3000);
    const response = await refund(shop.id, { amountPence: 4000, requestId: randomUUID() });
    expect(response.json()).toMatchObject({ refundedPence: 4000 });
    expect(payments.refunds.map((call) => [call.paymentIntent, call.amountPence])).toEqual([
      [`pi_${newest}`, 3000],
      [`pi_${oldest}`, 1000],
    ]);
  });

  describe("when the refund exceeds the balance", () => {
    it("answers 400 and calls nobody", async () => {
      const shop = await signUpAdvertiser(app);
      await topUp(shop.token, 2000);
      const response = await refund(shop.id, { amountPence: 2001, requestId: randomUUID() });
      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({ error: AD_ERRORS.refundTooLarge });
      expect(payments.refunds).toEqual([]);
      expect(await balanceOf(shop.token)).toBe(2000 * MICROS_PER_PENNY);
    });
  });

  describe("when the balance is not backed by top-ups", () => {
    it("answers 400 refundUnbacked", async () => {
      const shop = await signUpAdvertiser(app);
      await database.pool.query("UPDATE advertisers SET balance_micros = $2 WHERE id = $1", [
        shop.id,
        5000 * MICROS_PER_PENNY,
      ]);
      const response = await refund(shop.id, { amountPence: 1000, requestId: randomUUID() });
      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({ error: AD_ERRORS.refundUnbacked });
      expect(payments.refunds).toEqual([]);
    });
  });

  describe("when the provider fails midway", () => {
    it("finishes only unsent parts on retry", async () => {
      const shop = await signUpAdvertiser(app);
      const oldest = await topUp(shop.token, 2000);
      const newest = await topUp(shop.token, 3000);
      const requestId = randomUUID();
      payments.refundFailsAfter = 1;
      const failed = await refund(shop.id, { amountPence: 4000, requestId });
      expect(failed.statusCode).toBe(502);
      expect(failed.json()).toEqual({ error: AD_ERRORS.paymentFailed });

      payments.refundFailsAfter = Infinity;
      const retried = await refund(shop.id, { amountPence: 4000, requestId });
      expect(retried.json()).toEqual({
        refundedPence: 4000,
        balanceMicros: 1000 * MICROS_PER_PENNY,
      });
      expect(payments.refunds.map((call) => call.idempotencyKey)).toEqual([
        `${requestId}:${newest}`,
        `${requestId}:${oldest}`,
      ]);
      const refunds = (await ledgerOf(shop.token)).filter((entry) => entry.reason === "refund");
      expect(refunds).toHaveLength(1);
    });
  });

  describe("when retried with another amount after a 502", () => {
    it("finishes the original amount", async () => {
      const shop = await signUpAdvertiser(app);
      const session = await topUp(shop.token, 5000);
      const requestId = randomUUID();
      payments.refundFailsAfter = 0;
      expect((await refund(shop.id, { amountPence: 2000, requestId })).statusCode).toBe(502);

      payments.refundFailsAfter = Infinity;
      const retried = await refund(shop.id, { amountPence: 4000, requestId });
      expect(retried.json()).toEqual({
        refundedPence: 2000,
        balanceMicros: 3000 * MICROS_PER_PENNY,
      });
      expect(payments.refunds).toEqual([
        {
          paymentIntent: `pi_${session}`,
          amountPence: 2000,
          idempotencyKey: `${requestId}:${session}`,
        },
      ]);
      expect((await unsentRefunds()).json()).toEqual([]);
    });
  });

  describe("with a replayed request id", () => {
    it("refunds nothing more", async () => {
      const shop = await signUpAdvertiser(app);
      await topUp(shop.token, 5000);
      const requestId = randomUUID();
      await refund(shop.id, { amountPence: 1000, requestId });
      const replay = await refund(shop.id, { amountPence: 3000, requestId });
      expect(replay.json()).toEqual({
        refundedPence: 1000,
        balanceMicros: 4000 * MICROS_PER_PENNY,
      });
      expect(payments.refunds).toHaveLength(1);
    });
  });

  describe("with an invalid body", () => {
    it("answers 400", async () => {
      const shop = await signUpAdvertiser(app);
      const response = await refund(shop.id, { amountPence: 1000, requestId: "nope" });
      expect(response.statusCode).toBe(400);
    });
  });

  describe("with a non-UUID advertiser id", () => {
    it("answers 404", async () => {
      const response = await refund("not-a-uuid", { amountPence: 1000, requestId: randomUUID() });
      expect(response.statusCode).toBe(404);
      expect(response.json()).toEqual({ error: AD_ERRORS.notFound });
    });
  });

  describe("with an unknown advertiser", () => {
    it("answers 404", async () => {
      const response = await refund(randomUUID(), { amountPence: 1000, requestId: randomUUID() });
      expect(response.statusCode).toBe(404);
    });
  });

  describe("without admin rights", () => {
    it("answers 403 and refunds nothing", async () => {
      const shop = await signUpAdvertiser(app);
      await topUp(shop.token, 2000);
      const response = await refund(
        shop.id,
        { amountPence: 1000, requestId: randomUUID() },
        shop.token,
      );
      expect(response.statusCode).toBe(403);
      expect(payments.refunds).toEqual([]);
    });
  });

  describe("without payments configured", () => {
    it("answers 503", async () => {
      await app.close();
      app = (await buildTestApp(database, { adAdmins: adminIds })).app;
      const admin = await signUpAdmin(app, adminIds);
      const shop = await signUpAdvertiser(app);
      const response = await refund(
        shop.id,
        { amountPence: 1000, requestId: randomUUID() },
        admin.token,
      );
      expect(response.statusCode).toBe(503);
    });
  });
});

describe("GET /api/ads/admin/refunds/unsent", () => {
  beforeEach(async () => {
    adminToken = (await signUpAdmin(app, adminIds)).token;
  });

  it("lists stranded refunds oldest first", async () => {
    const shop = await signUpAdvertiser(app, { company: "Corner Shop" });
    const cafe = await signUpAdvertiser(app, { company: "Cafe" });
    await topUp(shop.token, 2000);
    await topUp(shop.token, 3000);
    await topUp(cafe.token, 2000);
    const first = randomUUID();
    const second = randomUUID();
    payments.refundFailsAfter = 1;
    await refund(shop.id, { amountPence: 4000, requestId: first });
    await refund(cafe.id, { amountPence: 500, requestId: second });

    const response = await unsentRefunds();
    expect(response.statusCode).toBe(200);
    expect(response.json<UnsentRefundView[]>()).toEqual([
      {
        requestId: first,
        advertiserId: shop.id,
        company: "Corner Shop",
        amountPence: 4000,
        unsentPence: 1000,
      },
      {
        requestId: second,
        advertiserId: cafe.id,
        company: "Cafe",
        amountPence: 500,
        unsentPence: 500,
      },
    ]);
  });

  describe("when every part was sent", () => {
    it("lists nothing", async () => {
      const shop = await signUpAdvertiser(app);
      await topUp(shop.token, 2000);
      await refund(shop.id, { amountPence: 1000, requestId: randomUUID() });
      expect((await unsentRefunds()).json()).toEqual([]);
    });
  });

  describe("without admin rights", () => {
    it("answers 403", async () => {
      const { token } = await signUpAdvertiser(app);
      const response = await unsentRefunds(token);
      expect(response.statusCode).toBe(403);
      expect(response.json()).toEqual({ error: AD_ERRORS.adminOnly });
    });
  });
});
