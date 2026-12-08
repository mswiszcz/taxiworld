import type { Pool } from "pg";
import type { Queryable } from "./transaction.ts";

export class WalletRepository {
  constructor(private readonly pool: Pool) {}

  async balance(ownerId: string): Promise<number> {
    const { rows } = await this.pool.query<{ coins: number }>(
      "SELECT coins FROM wallets WHERE owner_id = $1",
      [ownerId],
    );
    return rows[0]?.coins ?? 0;
  }

  async hasFirstShiftBonus(ownerId: string): Promise<boolean> {
    const { rowCount } = await this.pool.query(
      "SELECT 1 FROM wallet_ledger WHERE owner_id = $1 AND reason = 'firstShift' AND ref = 'first-shift'",
      [ownerId],
    );
    return (rowCount ?? 0) > 0;
  }

  async credit(
    client: Queryable,
    ownerId: string,
    delta: number,
    reason: string,
    ref: string,
  ): Promise<boolean> {
    const inserted = await client.query(
      `INSERT INTO wallet_ledger (owner_id, delta, reason, ref) VALUES ($1, $2, $3, $4)
       ON CONFLICT DO NOTHING`,
      [ownerId, delta, reason, ref],
    );
    if (inserted.rowCount === 0) return false;
    await client.query(
      `INSERT INTO wallets (owner_id, coins) VALUES ($1, $2)
       ON CONFLICT (owner_id) DO UPDATE SET coins = wallets.coins + EXCLUDED.coins, updated_at = now()`,
      [ownerId, delta],
    );
    return true;
  }

  async spend(
    client: Queryable,
    ownerId: string,
    price: number,
    reason: string,
    ref: string,
  ): Promise<boolean> {
    const updated = await client.query(
      `UPDATE wallets SET coins = coins - $2, updated_at = now()
       WHERE owner_id = $1 AND coins >= $2`,
      [ownerId, price],
    );
    if (updated.rowCount === 0) return false;
    await client.query(
      "INSERT INTO wallet_ledger (owner_id, delta, reason, ref) VALUES ($1, $2, $3, $4)",
      [ownerId, -price, reason, ref],
    );
    return true;
  }

  async transferOwner(client: Queryable, fromOwner: string, toOwner: string): Promise<void> {
    const { rows } = await client.query<{ coins: string }>(
      `WITH moved AS (
         UPDATE wallet_ledger moved
         SET owner_id = $2, ref = CASE WHEN kept.id IS NULL THEN moved.ref ELSE moved.ref || '#' || moved.id END
         FROM wallet_ledger guest
         LEFT JOIN wallet_ledger kept
           ON kept.owner_id = $2 AND kept.reason = guest.reason AND kept.ref = guest.ref
         WHERE moved.id = guest.id AND guest.owner_id = $1
           AND (kept.id IS NULL OR guest.reason = 'buy')
         RETURNING moved.delta
       )
       SELECT COALESCE(SUM(delta), 0) AS coins FROM moved`,
      [fromOwner, toOwner],
    );
    await client.query("DELETE FROM wallet_ledger WHERE owner_id = $1", [fromOwner]);
    await client.query("DELETE FROM wallets WHERE owner_id = $1", [fromOwner]);
    const coins = Number(rows[0]!.coins);
    if (coins === 0) return;
    if (coins < 0) {
      await client.query(
        "UPDATE wallets SET coins = GREATEST(coins + $2, 0), updated_at = now() WHERE owner_id = $1",
        [toOwner, coins],
      );
      return;
    }
    await client.query(
      `INSERT INTO wallets (owner_id, coins) VALUES ($1, $2)
       ON CONFLICT (owner_id) DO UPDATE SET coins = wallets.coins + EXCLUDED.coins, updated_at = now()`,
      [toOwner, coins],
    );
  }
}
