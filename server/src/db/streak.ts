import {
  STREAK_REWARDS,
  resolveStreakState,
  type StreakDayReward,
  type StreakRecord,
  type StreakState,
} from "@taxiworld/shared";
import type { Pool } from "pg";
import type { Queryable } from "./transaction.ts";

interface StreakRow {
  day_index: number;
  last_claimed_date: string;
}

export interface StreakClaimOutcome {
  dayIndex: number;
  rewardDef: StreakDayReward;
  state: StreakState;
}

export class StreakRepository {
  constructor(private readonly pool: Pool) {}

  async load(ownerId: string, db: Queryable = this.pool): Promise<StreakRecord | null> {
    const { rows } = await db.query<StreakRow>(
      "SELECT day_index, last_claimed_date FROM login_streaks WHERE owner_id = $1",
      [ownerId],
    );
    const row = rows[0];
    return row ? { dayIndex: row.day_index, lastClaimedDate: row.last_claimed_date } : null;
  }

  async state(ownerId: string, today: string, db: Queryable = this.pool): Promise<StreakState> {
    return resolveStreakState(await this.load(ownerId, db), today);
  }

  async claim(
    client: Queryable,
    ownerId: string,
    today: string,
  ): Promise<StreakClaimOutcome | null> {
    const { rows } = await client.query<StreakRow>(
      "SELECT day_index, last_claimed_date FROM login_streaks WHERE owner_id = $1 FOR UPDATE",
      [ownerId],
    );
    const current = rows[0]
      ? { dayIndex: rows[0].day_index, lastClaimedDate: rows[0].last_claimed_date }
      : null;
    const resolved = resolveStreakState(current, today);
    if (!resolved.canClaim) return null;

    const dayIndex = resolved.activeDayIndex;
    await client.query(
      `INSERT INTO login_streaks (owner_id, day_index, last_claimed_date, updated_at)
       VALUES ($1, $2, $3, now())
       ON CONFLICT (owner_id) DO UPDATE SET
         day_index = EXCLUDED.day_index,
         last_claimed_date = EXCLUDED.last_claimed_date,
         updated_at = now()`,
      [ownerId, dayIndex, today],
    );
    const state = resolveStreakState({ dayIndex, lastClaimedDate: today }, today);
    return {
      dayIndex,
      rewardDef: STREAK_REWARDS[dayIndex]!,
      state,
    };
  }

  async transferOwner(client: Queryable, fromOwner: string, toOwner: string): Promise<void> {
    const guest = await this.load(fromOwner, client);
    if (!guest) return;
    await client.query(
      `INSERT INTO login_streaks (owner_id, day_index, last_claimed_date, updated_at)
       VALUES ($1, $2, $3, now())
       ON CONFLICT (owner_id) DO UPDATE SET
         day_index = CASE
           WHEN EXCLUDED.last_claimed_date > login_streaks.last_claimed_date THEN EXCLUDED.day_index
           WHEN EXCLUDED.last_claimed_date = login_streaks.last_claimed_date
             THEN GREATEST(login_streaks.day_index, EXCLUDED.day_index)
           ELSE login_streaks.day_index
         END,
         last_claimed_date = GREATEST(login_streaks.last_claimed_date, EXCLUDED.last_claimed_date),
         updated_at = now()`,
      [toOwner, guest.dayIndex, guest.lastClaimedDate],
    );
    await client.query("DELETE FROM login_streaks WHERE owner_id = $1", [fromOwner]);
  }
}
