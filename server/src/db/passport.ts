import type { CityId, StampView } from "@taxiworld/shared";
import type { Pool } from "pg";
import type { PassportSource } from "../game/progress.ts";
import type { Queryable } from "./transaction.ts";

export interface PageProgress {
  stamped: number;
  gold: number;
}

interface StampRow {
  landmark_id: string;
  gold: boolean;
}

export class PassportRepository implements PassportSource {
  constructor(private readonly pool: Pool) {}

  async load(ownerId: string, city: CityId): Promise<StampView[]> {
    const { rows } = await this.pool.query<StampRow>(
      "SELECT landmark_id, gold FROM passport_stamps WHERE owner_id = $1 AND city = $2 ORDER BY landmark_id",
      [ownerId, city],
    );
    return rows.map((row) => ({ landmark: row.landmark_id, gold: row.gold }));
  }

  async save(
    client: Queryable,
    ownerId: string,
    city: CityId,
    stamps: readonly StampView[],
  ): Promise<void> {
    if (stamps.length === 0) return;
    await client.query(
      `INSERT INTO passport_stamps (owner_id, city, landmark_id, gold, gold_at)
       SELECT $1, $2, s.landmark_id, s.gold, CASE WHEN s.gold THEN now() END
       FROM unnest($3::text[], $4::boolean[]) AS s (landmark_id, gold)
       ON CONFLICT (owner_id, city, landmark_id) DO UPDATE SET
         gold = passport_stamps.gold OR EXCLUDED.gold,
         gold_at = COALESCE(passport_stamps.gold_at, EXCLUDED.gold_at)`,
      [ownerId, city, stamps.map((stamp) => stamp.landmark), stamps.map((stamp) => stamp.gold)],
    );
  }

  async pageProgress(
    client: Queryable,
    ownerId: string,
    city: CityId,
    page: readonly string[],
  ): Promise<PageProgress> {
    const { rows } = await client.query<{ stamped: string; gold: string }>(
      `SELECT count(*) AS stamped, count(*) FILTER (WHERE gold) AS gold FROM passport_stamps
       WHERE owner_id = $1 AND city = $2 AND landmark_id = ANY($3::text[])`,
      [ownerId, city, page],
    );
    return { stamped: Number(rows[0]!.stamped), gold: Number(rows[0]!.gold) };
  }

  async transferOwner(client: Queryable, fromOwner: string, toOwner: string): Promise<void> {
    await client.query(
      `INSERT INTO passport_stamps (owner_id, city, landmark_id, gold, stamped_at, gold_at)
       SELECT $2, city, landmark_id, gold, stamped_at, gold_at FROM passport_stamps WHERE owner_id = $1
       ON CONFLICT (owner_id, city, landmark_id) DO UPDATE SET
         gold = passport_stamps.gold OR EXCLUDED.gold,
         stamped_at = LEAST(passport_stamps.stamped_at, EXCLUDED.stamped_at),
         gold_at = LEAST(passport_stamps.gold_at, EXCLUDED.gold_at)`,
      [fromOwner, toOwner],
    );
    await client.query("DELETE FROM passport_stamps WHERE owner_id = $1", [fromOwner]);
  }
}
