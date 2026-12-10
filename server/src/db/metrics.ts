import type { Pool } from "pg";
import type { ShiftOutcome } from "../game/progress.ts";
import type { Queryable } from "./transaction.ts";

export type ClientMetricKind =
  | "firstDrive"
  | "rookieToLive"
  | "ad:podiumBoost"
  | "ad:doubleCoins"
  | "ad:testDrive"
  | "ad:coinBoost"
  | "ad:wheel";

export class MetricsRepository {
  constructor(private readonly pool: Pool) {}

  async recordShift(client: Queryable, outcome: ShiftOutcome): Promise<boolean> {
    const { rowCount } = await client.query(
      `INSERT INTO shift_metrics (owner_id, guest, city, session_shift, duration_seconds, money, fares,
         poaches, tips, tip_money, carrying_seconds, contested_pickups, crowd_avg, played_at, party)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
       ON CONFLICT (owner_id, played_at, session_shift) DO NOTHING`,
      [
        outcome.ownerId,
        outcome.guest,
        outcome.city,
        outcome.sessionShift,
        Math.round(outcome.durationSeconds),
        outcome.money,
        outcome.fares,
        outcome.poaches,
        outcome.stats.tips,
        outcome.stats.tipMoney,
        outcome.metrics.carryingSeconds,
        outcome.metrics.contestedPickups,
        outcome.metrics.crowdAvg,
        outcome.playedAt,
        outcome.party,
      ],
    );
    return rowCount === 1;
  }

  async recordClient(
    ownerId: string,
    guest: boolean,
    kind: ClientMetricKind,
    valueMs: number,
    meta?: string,
  ): Promise<void> {
    await this.pool.query(
      "INSERT INTO client_metrics (owner_id, guest, kind, value_ms, meta) VALUES ($1, $2, $3, $4, $5)",
      [ownerId, guest, kind, valueMs, meta ?? null],
    );
  }
}
