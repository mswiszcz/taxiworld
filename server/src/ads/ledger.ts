import {
  MICROS_PER_PENNY,
  type LedgerEntryView,
  type LedgerReason,
  type UnsentRefundView,
} from "@taxiworld/shared";
import type { Pool } from "pg";
import type { Queryable } from "../db/transaction.ts";

export type RefundReservation = "reserved" | "replayed" | "insufficient" | "unbacked";

export interface RefundPart {
  checkoutSession: string;
  paymentIntent: string;
  amountPence: number;
  sent: boolean;
}

const MAX_ENTRIES = 200;

export class AdLedger {
  constructor(private readonly pool: Pool) {}

  async balance(advertiserId: string): Promise<number> {
    const { rows } = await this.pool.query<{ balance_micros: string }>(
      "SELECT balance_micros FROM advertisers WHERE id = $1",
      [advertiserId],
    );
    return Number(rows[0]?.balance_micros ?? 0);
  }

  async entries(advertiserId: string, limit = MAX_ENTRIES): Promise<LedgerEntryView[]> {
    const { rows } = await this.pool.query<{
      delta_micros: string;
      reason: LedgerReason;
      ref: string;
      at: Date;
    }>(
      `SELECT delta_micros, reason, ref, at FROM advertiser_ledger
       WHERE advertiser_id = $1 ORDER BY at DESC, id DESC LIMIT $2`,
      [advertiserId, Math.max(0, Math.min(limit, MAX_ENTRIES))],
    );
    return rows.map((row) => ({
      deltaMicros: Number(row.delta_micros),
      reason: row.reason,
      ref: row.ref,
      at: row.at.toISOString(),
    }));
  }

  async creditTopup(
    client: Queryable,
    advertiserId: string,
    amountPence: number,
    checkoutSession: string,
  ): Promise<boolean> {
    const delta = amountPence * MICROS_PER_PENNY;
    const inserted = await client.query(
      `INSERT INTO advertiser_ledger (advertiser_id, delta_micros, reason, ref)
       VALUES ($1, $2, 'topup', $3) ON CONFLICT DO NOTHING`,
      [advertiserId, delta, checkoutSession],
    );
    if (inserted.rowCount === 0) return false;
    await client.query(
      "UPDATE advertisers SET balance_micros = balance_micros + $2 WHERE id = $1",
      [advertiserId, delta],
    );
    return true;
  }

  async reserveRefund(
    client: Queryable,
    advertiserId: string,
    amountPence: number,
    requestId: string,
  ): Promise<RefundReservation> {
    const { rows: advertisers } = await client.query<{ balance_micros: string }>(
      "SELECT balance_micros FROM advertisers WHERE id = $1 FOR UPDATE",
      [advertiserId],
    );
    const replayed = await client.query(
      `SELECT 1 FROM advertiser_ledger
       WHERE advertiser_id = $1 AND reason = 'refund' AND ref = $2`,
      [advertiserId, requestId],
    );
    if (replayed.rowCount !== 0) return "replayed";
    const micros = amountPence * MICROS_PER_PENNY;
    if (Number(advertisers[0]?.balance_micros ?? 0) < micros) return "insufficient";

    const { rows: topups } = await client.query<{ checkout_session: string; available: number }>(
      `SELECT checkout_session, amount_pence - refunded_pence AS available FROM ad_topups
       WHERE advertiser_id = $1 AND status = 'paid' AND refunded_pence < amount_pence
       ORDER BY paid_at DESC NULLS LAST, checkout_session DESC
       FOR UPDATE`,
      [advertiserId],
    );
    const allocations: { checkoutSession: string; amountPence: number }[] = [];
    let remaining = amountPence;
    for (const topup of topups) {
      if (remaining === 0) break;
      const take = Math.min(remaining, topup.available);
      allocations.push({ checkoutSession: topup.checkout_session, amountPence: take });
      remaining -= take;
    }
    if (remaining > 0) return "unbacked";

    await client.query(
      "UPDATE advertisers SET balance_micros = balance_micros - $2 WHERE id = $1",
      [advertiserId, micros],
    );
    await client.query(
      `INSERT INTO advertiser_ledger (advertiser_id, delta_micros, reason, ref)
       VALUES ($1, $2, 'refund', $3)`,
      [advertiserId, -micros, requestId],
    );
    for (const allocation of allocations) {
      await client.query(
        "UPDATE ad_topups SET refunded_pence = refunded_pence + $2 WHERE checkout_session = $1",
        [allocation.checkoutSession, allocation.amountPence],
      );
      await client.query(
        `INSERT INTO ad_refund_parts (request_id, checkout_session, advertiser_id, amount_pence)
         VALUES ($1, $2, $3, $4)`,
        [requestId, allocation.checkoutSession, advertiserId, allocation.amountPence],
      );
    }
    return "reserved";
  }

  async refundParts(
    client: Queryable,
    advertiserId: string,
    requestId: string,
  ): Promise<RefundPart[]> {
    const { rows } = await client.query<{
      checkout_session: string;
      payment_intent: string;
      amount_pence: number;
      sent: boolean;
    }>(
      `SELECT p.checkout_session, t.payment_intent, p.amount_pence, p.sent_at IS NOT NULL AS sent
       FROM ad_refund_parts p JOIN ad_topups t ON t.checkout_session = p.checkout_session
       WHERE p.request_id = $1 AND p.advertiser_id = $2
       ORDER BY t.paid_at DESC NULLS LAST, p.checkout_session DESC`,
      [requestId, advertiserId],
    );
    return rows.map((row) => ({
      checkoutSession: row.checkout_session,
      paymentIntent: row.payment_intent,
      amountPence: row.amount_pence,
      sent: row.sent,
    }));
  }

  async unsentRefunds(): Promise<UnsentRefundView[]> {
    const { rows } = await this.pool.query<{
      request_id: string;
      advertiser_id: string;
      company: string;
      amount_pence: number;
      unsent_pence: number;
    }>(
      `SELECT p.request_id, p.advertiser_id, a.company,
              SUM(p.amount_pence)::int AS amount_pence,
              (SUM(p.amount_pence) FILTER (WHERE p.sent_at IS NULL))::int AS unsent_pence
       FROM ad_refund_parts p
       JOIN advertisers a ON a.id = p.advertiser_id
       JOIN advertiser_ledger l
         ON l.advertiser_id = p.advertiser_id AND l.reason = 'refund' AND l.ref = p.request_id::text
       GROUP BY p.request_id, p.advertiser_id, a.company, l.at, l.id
       HAVING bool_or(p.sent_at IS NULL)
       ORDER BY l.at, l.id`,
    );
    return rows.map((row) => ({
      requestId: row.request_id,
      advertiserId: row.advertiser_id,
      company: row.company,
      amountPence: row.amount_pence,
      unsentPence: row.unsent_pence,
    }));
  }

  async markRefundPartSent(
    client: Queryable,
    requestId: string,
    checkoutSession: string,
  ): Promise<void> {
    await client.query(
      `UPDATE ad_refund_parts SET sent_at = now()
       WHERE request_id = $1 AND checkout_session = $2 AND sent_at IS NULL`,
      [requestId, checkoutSession],
    );
  }
}
