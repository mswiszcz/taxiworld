import { WHEEL_MAX_AD_SPINS, type WheelSpinMode } from "@taxiworld/shared";
import type { Pool } from "pg";
import type { Queryable } from "./transaction.ts";

export interface WheelSpinCounts {
  freeAvailable: boolean;
  adSpinsLeft: number;
}

export class WheelRepository {
  constructor(private readonly pool: Pool) {}

  async state(ownerId: string, day: string, db: Queryable = this.pool): Promise<WheelSpinCounts> {
    const { rows } = await db.query<{ free_used: boolean; ad_spins: number }>(
      "SELECT free_used, ad_spins FROM wheel_spins WHERE owner_id = $1 AND day = $2",
      [ownerId, day],
    );
    const row = rows[0];
    if (!row) return { freeAvailable: true, adSpinsLeft: WHEEL_MAX_AD_SPINS };
    return {
      freeAvailable: !row.free_used,
      adSpinsLeft: Math.max(0, WHEEL_MAX_AD_SPINS - row.ad_spins),
    };
  }

  async consumeSpin(
    client: Queryable,
    ownerId: string,
    day: string,
    mode: WheelSpinMode,
  ): Promise<boolean> {
    if (mode === "free") {
      const { rowCount } = await client.query(
        `INSERT INTO wheel_spins (owner_id, day, free_used, ad_spins)
         VALUES ($1, $2, true, 0)
         ON CONFLICT (owner_id, day) DO UPDATE
           SET free_used = true
           WHERE wheel_spins.free_used = false`,
        [ownerId, day],
      );
      return (rowCount ?? 0) > 0;
    }
    const { rowCount } = await client.query(
      `INSERT INTO wheel_spins (owner_id, day, free_used, ad_spins)
       VALUES ($1, $2, false, 1)
       ON CONFLICT (owner_id, day) DO UPDATE
         SET ad_spins = wheel_spins.ad_spins + 1
         WHERE wheel_spins.ad_spins < $3`,
      [ownerId, day, WHEEL_MAX_AD_SPINS],
    );
    return (rowCount ?? 0) > 0;
  }

  async transferOwner(client: Queryable, fromOwner: string, toOwner: string): Promise<void> {
    await client.query(
      `INSERT INTO wheel_spins (owner_id, day, free_used, ad_spins)
       SELECT $2, day, free_used, ad_spins FROM wheel_spins WHERE owner_id = $1
       ON CONFLICT (owner_id, day) DO UPDATE
         SET free_used = wheel_spins.free_used OR EXCLUDED.free_used,
             ad_spins = LEAST($3, wheel_spins.ad_spins + EXCLUDED.ad_spins)`,
      [fromOwner, toOwner, WHEEL_MAX_AD_SPINS],
    );
    await client.query("DELETE FROM wheel_spins WHERE owner_id = $1", [fromOwner]);
  }
}
