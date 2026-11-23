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
         UPDATE wallet_ledger moved SET owner_id = $2
         WHERE moved.owner_id = $1 AND NOT EXISTS (
           SELECT 1 FROM wallet_ledger kept
           WHERE kept.owner_id = $2 AND kept.reason = moved.reason AND kept.ref = moved.ref
         )
         RETURNING delta
       )
       SELECT COALESCE(SUM(delta), 0) AS coins FROM moved`,
      [fromOwner, toOwner],
    );
    await client.query("DELETE FROM wallet_ledger WHERE owner_id = $1", [fromOwner]);
    await client.query("DELETE FROM wallets WHERE owner_id = $1", [fromOwner]);
    const coins = Number(rows[0]!.coins);
    if (coins === 0) return;
    await client.query(
      `INSERT INTO wallets (owner_id, coins) VALUES ($1, $2)
       ON CONFLICT (owner_id) DO UPDATE SET coins = wallets.coins + EXCLUDED.coins, updated_at = now()`,
      [toOwner, coins],
    );
  }
}
