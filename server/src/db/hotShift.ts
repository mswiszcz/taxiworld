import {
  HOT_SHIFT_CITY,
  HOT_SHIFT_MEDALS,
  HOT_SHIFT_MEDAL_IDS,
  hotShiftBestMedal,
  hotShiftNextMedal,
  type CarId,
  type HotShiftLeaderboardEntry,
  type HotShiftMedalId,
  type HotShiftStatus,
  type LicenceGrade,
} from "@taxiworld/shared";
import type { Pool } from "pg";
import type { ShiftOutcome } from "../game/progress.ts";
import type { Queryable } from "./transaction.ts";

interface ScoreRow {
  money: string;
  grade: LicenceGrade;
  attempts: number;
}

interface LeaderboardRow {
  display_name: string;
  money: string;
  fares: number;
  grade: LicenceGrade;
  car: CarId;
  played_at: Date;
}

const MEDAL_SET: ReadonlySet<string> = new Set(HOT_SHIFT_MEDAL_IDS);

function sortMedals(raw: readonly string[]): HotShiftMedalId[] {
  const held = new Set(raw.filter((m): m is HotShiftMedalId => MEDAL_SET.has(m)));
  return HOT_SHIFT_MEDAL_IDS.filter((id) => held.has(id));
}

export class HotShiftRepository {
  constructor(private readonly pool: Pool) {}

  async status(ownerId: string, day: string, db: Queryable = this.pool): Promise<HotShiftStatus> {
    const [scoreResult, medals] = await Promise.all([
      db.query<ScoreRow>(
        "SELECT money, grade, attempts FROM hot_shift_scores WHERE day = $1 AND owner_id = $2",
        [day, ownerId],
      ),
      this.medals(ownerId, day, db),
    ]);
    const row = scoreResult.rows[0];
    const bestMoney = row ? Number(row.money) : 0;
    return {
      day,
      city: HOT_SHIFT_CITY,
      bestMoney,
      bestGrade: row ? row.grade : null,
      attempts: row ? row.attempts : 0,
      medals,
      nextMedal: hotShiftNextMedal(bestMoney),
      allMedals: HOT_SHIFT_MEDALS,
    };
  }

  async medals(
    ownerId: string,
    day: string,
    db: Queryable = this.pool,
  ): Promise<HotShiftMedalId[]> {
    const { rows } = await db.query<{ medal: string }>(
      "SELECT medal FROM hot_shift_medals WHERE day = $1 AND owner_id = $2",
      [day, ownerId],
    );
    return sortMedals(rows.map((r) => r.medal));
  }

  async recordAttempt(
    client: Queryable,
    outcome: Pick<
      ShiftOutcome,
      "hotShiftDay" | "ownerId" | "displayName" | "car" | "money" | "fares" | "grade" | "playedAt"
    >,
  ): Promise<void> {
    if (!outcome.hotShiftDay) return;
    await client.query(
      `INSERT INTO hot_shift_scores (
         day, owner_id, display_name, car, money, fares, grade, attempts, played_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, 1, $8)
       ON CONFLICT (day, owner_id) DO UPDATE SET
         attempts = hot_shift_scores.attempts + 1,
         display_name = CASE
           WHEN EXCLUDED.money > hot_shift_scores.money THEN EXCLUDED.display_name
           ELSE hot_shift_scores.display_name
         END,
         car = CASE
           WHEN EXCLUDED.money > hot_shift_scores.money THEN EXCLUDED.car
           ELSE hot_shift_scores.car
         END,
         fares = CASE
           WHEN EXCLUDED.money > hot_shift_scores.money THEN EXCLUDED.fares
           ELSE hot_shift_scores.fares
         END,
         grade = CASE
           WHEN EXCLUDED.money > hot_shift_scores.money THEN EXCLUDED.grade
           ELSE hot_shift_scores.grade
         END,
         played_at = CASE
           WHEN EXCLUDED.money > hot_shift_scores.money THEN EXCLUDED.played_at
           ELSE hot_shift_scores.played_at
         END,
         money = GREATEST(hot_shift_scores.money, EXCLUDED.money)`,
      [
        outcome.hotShiftDay,
        outcome.ownerId,
        outcome.displayName ?? "Cabby",
        outcome.car,
        outcome.money,
        outcome.fares,
        outcome.grade,
        outcome.playedAt.toISOString(),
      ],
    );
  }

  async awardMedal(
    client: Queryable,
    ownerId: string,
    day: string,
    medal: HotShiftMedalId,
  ): Promise<boolean> {
    const { rowCount } = await client.query(
      `INSERT INTO hot_shift_medals (day, owner_id, medal)
       VALUES ($1, $2, $3)
       ON CONFLICT DO NOTHING`,
      [day, ownerId, medal],
    );
    return (rowCount ?? 0) > 0;
  }

  async leaderboard(
    day: string,
    limit: number,
    db: Queryable = this.pool,
  ): Promise<HotShiftLeaderboardEntry[]> {
    const { rows } = await db.query<LeaderboardRow>(
      `SELECT display_name, money, fares, grade, car, played_at
       FROM hot_shift_scores
       WHERE day = $1 AND money > 0
       ORDER BY money DESC, played_at ASC
       LIMIT $2`,
      [day, limit],
    );
    return rows.map((row) => {
      const money = Number(row.money);
      return {
        username: row.display_name,
        money,
        fares: row.fares,
        grade: row.grade,
        car: row.car,
        medal: hotShiftBestMedal(money),
        playedAt: row.played_at.toISOString(),
      };
    });
  }

  async transferOwner(client: Queryable, fromOwner: string, toOwner: string): Promise<void> {
    await client.query(
      `INSERT INTO hot_shift_scores (
         day, owner_id, display_name, car, money, fares, grade, attempts, played_at
       )
       SELECT day, $2, display_name, car, money, fares, grade, attempts, played_at
       FROM hot_shift_scores WHERE owner_id = $1
       ON CONFLICT (day, owner_id) DO UPDATE SET
         attempts = hot_shift_scores.attempts + EXCLUDED.attempts,
         display_name = CASE
           WHEN EXCLUDED.money > hot_shift_scores.money THEN EXCLUDED.display_name
           ELSE hot_shift_scores.display_name
         END,
         car = CASE
           WHEN EXCLUDED.money > hot_shift_scores.money THEN EXCLUDED.car
           ELSE hot_shift_scores.car
         END,
         fares = CASE
           WHEN EXCLUDED.money > hot_shift_scores.money THEN EXCLUDED.fares
           ELSE hot_shift_scores.fares
         END,
         grade = CASE
           WHEN EXCLUDED.money > hot_shift_scores.money THEN EXCLUDED.grade
           ELSE hot_shift_scores.grade
         END,
         played_at = CASE
           WHEN EXCLUDED.money > hot_shift_scores.money THEN EXCLUDED.played_at
           ELSE hot_shift_scores.played_at
         END,
         money = GREATEST(hot_shift_scores.money, EXCLUDED.money)`,
      [fromOwner, toOwner],
    );
    await client.query(
      `INSERT INTO hot_shift_medals (day, owner_id, medal, awarded_at)
       SELECT day, $2, medal, awarded_at
       FROM hot_shift_medals WHERE owner_id = $1
       ON CONFLICT DO NOTHING`,
      [fromOwner, toOwner],
    );
    await client.query("DELETE FROM hot_shift_scores WHERE owner_id = $1", [fromOwner]);
    await client.query("DELETE FROM hot_shift_medals WHERE owner_id = $1", [fromOwner]);
  }
}
