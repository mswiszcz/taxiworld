import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { inTransaction } from "../db/transaction.ts";
import { startTestDatabase, type TestDatabase } from "../test/database.ts";
import { AdLedger, type RefundReservation } from "./ledger.ts";

let database: TestDatabase;
let ledger: AdLedger;
let advertiserId: string;

beforeAll(async () => {
  database = await startTestDatabase();
});
afterAll(async () => database.stop());
beforeEach(async () => {
  await database.reset();
  ledger = new AdLedger(database.pool);
  advertiserId = await createAdvertiser();
});

async function createAdvertiser(): Promise<string> {
  const { rows } = await database.pool.query<{ id: string }>(
    `INSERT INTO advertisers (email, password_hash, company, terms_accepted_at)
     VALUES ($1, 'hash', 'Acme', now()) RETURNING id`,
    [`${randomUUID()}@example.com`],
  );
  return rows[0]!.id;
}

async function createTopup(
  session: string,
  amountPence: number,
  options: { status?: string; paidAt?: string; refundedPence?: number } = {},
): Promise<void> {
  await database.pool.query(
    `INSERT INTO ad_topups (checkout_session, advertiser_id, amount_pence, status, payment_intent, refunded_pence, paid_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      session,
      advertiserId,
      amountPence,
      options.status ?? "paid",
      `pi_${session}`,
      options.refundedPence ?? 0,
      options.paidAt ?? "2026-11-01T00:00:00Z",
    ],
  );
}

async function setBalance(micros: number): Promise<void> {
  await database.pool.query("UPDATE advertisers SET balance_micros = $2 WHERE id = $1", [
    advertiserId,
    micros,
  ]);
}

function reserve(amountPence: number, requestId: string): Promise<RefundReservation> {
  return inTransaction(database.pool, (client) =>
    ledger.reserveRefund(client, advertiserId, amountPence, requestId),
  );
}

async function refundedPence(): Promise<Record<string, number>> {
  const { rows } = await database.pool.query<{ checkout_session: string; refunded_pence: number }>(
    "SELECT checkout_session, refunded_pence FROM ad_topups",
  );
  return Object.fromEntries(rows.map((row) => [row.checkout_session, row.refunded_pence]));
}

async function partCount(): Promise<number> {
  const { rows } = await database.pool.query<{ n: string }>(
    "SELECT count(*) AS n FROM ad_refund_parts",
  );
  return Number(rows[0]!.n);
}

describe("AdLedger#creditTopup", () => {
  it("credits the top-up in micros", async () => {
    expect(await ledger.creditTopup(database.pool, advertiserId, 2_000, "cs_1")).toBe(true);
    expect(await ledger.balance(advertiserId)).toBe(20_000_000);
  });

  describe("with the same session twice", () => {
    it("credits it once", async () => {
      await ledger.creditTopup(database.pool, advertiserId, 2_000, "cs_1");
      expect(await ledger.creditTopup(database.pool, advertiserId, 2_000, "cs_1")).toBe(false);
      expect(await ledger.balance(advertiserId)).toBe(20_000_000);
      expect(await ledger.entries(advertiserId)).toHaveLength(1);
    });
  });
});

describe("AdLedger#balance", () => {
  describe("without an advertiser", () => {
    it("is zero", async () => {
      expect(await ledger.balance(randomUUID())).toBe(0);
    });
  });
});

describe("AdLedger#entries", () => {
  it("lists newest first", async () => {
    await ledger.creditTopup(database.pool, advertiserId, 2_000, "cs_1");
    await ledger.creditTopup(database.pool, advertiserId, 3_000, "cs_2");
    const entries = await ledger.entries(advertiserId);
    expect(entries.map((entry) => entry.ref)).toEqual(["cs_2", "cs_1"]);
    expect(entries[0]).toEqual({
      deltaMicros: 30_000_000,
      reason: "topup",
      ref: "cs_2",
      at: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T.*Z$/),
    });
  });

  it("honours the limit", async () => {
    for (let i = 0; i < 3; i += 1) {
      await ledger.creditTopup(database.pool, advertiserId, 2_000, `cs_${i}`);
    }
    expect(await ledger.entries(advertiserId, 2)).toHaveLength(2);
  });

  describe("with a limit above 200", () => {
    it("caps it at 200", async () => {
      await database.pool.query(
        `INSERT INTO advertiser_ledger (advertiser_id, delta_micros, reason, ref)
         SELECT $1, 1, 'topup', 'cs_' || n FROM generate_series(1, 201) AS n`,
        [advertiserId],
      );
      expect(await ledger.entries(advertiserId, 500)).toHaveLength(200);
      expect(await ledger.entries(advertiserId)).toHaveLength(200);
    });
  });

  describe("with another advertiser's rows", () => {
    it("leaves them out", async () => {
      const other = await createAdvertiser();
      await ledger.creditTopup(database.pool, other, 2_000, "cs_other");
      expect(await ledger.entries(advertiserId)).toEqual([]);
    });
  });
});

describe("AdLedger#reserveRefund", () => {
  describe("with paid top-ups", () => {
    beforeEach(async () => {
      await createTopup("cs_old", 5_000, { paidAt: "2026-11-01T00:00:00Z" });
      await createTopup("cs_new", 3_000, { paidAt: "2026-11-10T00:00:00Z" });
      await setBalance(80_000_000);
    });

    it("debits the balance", async () => {
      const requestId = randomUUID();
      expect(await reserve(4_000, requestId)).toBe("reserved");
      expect(await ledger.balance(advertiserId)).toBe(40_000_000);
      expect(await ledger.entries(advertiserId)).toEqual([
        expect.objectContaining({ deltaMicros: -40_000_000, reason: "refund", ref: requestId }),
      ]);
    });

    it("splits newest top-up first", async () => {
      const requestId = randomUUID();
      await reserve(4_000, requestId);
      expect(await refundedPence()).toEqual({ cs_old: 1_000, cs_new: 3_000 });
      const parts = await ledger.refundParts(database.pool, advertiserId, requestId);
      expect(parts).toEqual([
        { checkoutSession: "cs_new", paymentIntent: "pi_cs_new", amountPence: 3_000, sent: false },
        { checkoutSession: "cs_old", paymentIntent: "pi_cs_old", amountPence: 1_000, sent: false },
      ]);
    });

    it("uses one top-up when it covers it", async () => {
      const requestId = randomUUID();
      await reserve(2_000, requestId);
      expect(await refundedPence()).toEqual({ cs_old: 0, cs_new: 2_000 });
      expect(await partCount()).toBe(1);
    });

    describe("when the request is replayed", () => {
      it("does not debit twice", async () => {
        const requestId = randomUUID();
        await reserve(4_000, requestId);
        expect(await reserve(4_000, requestId)).toBe("replayed");
        expect(await ledger.balance(advertiserId)).toBe(40_000_000);
        expect(await refundedPence()).toEqual({ cs_old: 1_000, cs_new: 3_000 });
        expect(await partCount()).toBe(2);
      });
    });

    describe("when the balance is too low", () => {
      it("writes nothing", async () => {
        await setBalance(10_000_000);
        expect(await reserve(4_000, randomUUID())).toBe("insufficient");
        expect(await ledger.balance(advertiserId)).toBe(10_000_000);
        expect(await ledger.entries(advertiserId)).toEqual([]);
        expect(await refundedPence()).toEqual({ cs_old: 0, cs_new: 0 });
        expect(await partCount()).toBe(0);
      });
    });
  });

  describe("when top-ups are already refunded", () => {
    it("is unbacked and writes nothing", async () => {
      await createTopup("cs_1", 5_000, { refundedPence: 4_000 });
      await setBalance(50_000_000);
      expect(await reserve(2_000, randomUUID())).toBe("unbacked");
      expect(await ledger.balance(advertiserId)).toBe(50_000_000);
      expect(await ledger.entries(advertiserId)).toEqual([]);
      expect(await refundedPence()).toEqual({ cs_1: 4_000 });
      expect(await partCount()).toBe(0);
    });
  });

  describe("with open and expired top-ups", () => {
    it("never refunds them", async () => {
      await createTopup("cs_open", 5_000, { status: "open" });
      await createTopup("cs_expired", 5_000, { status: "expired" });
      await createTopup("cs_paid", 1_000, { paidAt: "2026-10-01T00:00:00Z" });
      await setBalance(50_000_000);
      expect(await reserve(2_000, randomUUID())).toBe("unbacked");
      expect(await reserve(1_000, randomUUID())).toBe("reserved");
      expect(await refundedPence()).toEqual({ cs_open: 0, cs_expired: 0, cs_paid: 1_000 });
    });
  });

  describe("with another advertiser's top-ups", () => {
    it("does not touch them", async () => {
      const mine = advertiserId;
      advertiserId = await createAdvertiser();
      await createTopup("cs_theirs", 5_000);
      advertiserId = mine;
      await setBalance(50_000_000);
      expect(await reserve(1_000, randomUUID())).toBe("unbacked");
    });
  });
});

describe("AdLedger#markRefundPartSent", () => {
  it("keeps parts per advertiser", async () => {
    await createTopup("cs_new", 1_000, { paidAt: "2026-11-10T00:00:00Z" });
    await setBalance(20_000_000);
    const requestId = randomUUID();
    await reserve(1_000, requestId);
    expect(await ledger.refundParts(database.pool, randomUUID(), requestId)).toEqual([]);
  });

  it("marks only that part", async () => {
    await createTopup("cs_old", 1_000, { paidAt: "2026-11-01T00:00:00Z" });
    await createTopup("cs_new", 1_000, { paidAt: "2026-11-10T00:00:00Z" });
    await setBalance(20_000_000);
    const requestId = randomUUID();
    await reserve(2_000, requestId);
    await ledger.markRefundPartSent(database.pool, requestId, "cs_new");
    const parts = await ledger.refundParts(database.pool, advertiserId, requestId);
    expect(parts.map((part) => [part.checkoutSession, part.sent])).toEqual([
      ["cs_new", true],
      ["cs_old", false],
    ]);
  });
});
