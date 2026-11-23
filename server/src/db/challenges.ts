import { advanceGoal, type Goal, type ShiftStats } from "@taxiworld/shared";
import type { Pool } from "pg";
import type { Queryable } from "./transaction.ts";

export interface GoalProgress {
  progress: number;
  done: boolean;
}

interface ProgressRow {
  goal_id: string;
  progress: string;
  completed_at: Date | null;
}

export class ChallengeRepository {
  constructor(private readonly pool: Pool) {}

  async progress(ownerId: string, periodKey: string): Promise<Map<string, GoalProgress>> {
    const { rows } = await this.pool.query<ProgressRow>(
      `SELECT goal_id, progress, completed_at FROM challenge_progress
       WHERE owner_id = $1 AND period_key = $2`,
      [ownerId, periodKey],
    );
    return new Map(
      rows.map((row) => [
        row.goal_id,
        { progress: Number(row.progress), done: row.completed_at !== null },
      ]),
    );
  }

  async advance(
    client: Queryable,
    ownerId: string,
    goals: readonly Goal[],
    periodKey: string,
    stats: ShiftStats,
  ): Promise<Goal[]> {
    const { rows } = await client.query<ProgressRow>(
      `SELECT goal_id, progress, completed_at FROM challenge_progress
       WHERE owner_id = $1 AND period_key = $2 AND goal_id = ANY($3) FOR UPDATE`,
      [ownerId, periodKey, goals.map((goal) => goal.id)],
    );
    const current = new Map(rows.map((row) => [row.goal_id, row]));
    const completed: Goal[] = [];
    for (const goal of goals) {
      const row = current.get(goal.id);
      const progress = advanceGoal(goal, Number(row?.progress ?? 0), stats);
      const newlyDone = !row?.completed_at && progress >= goal.target;
      await client.query(
        `INSERT INTO challenge_progress (owner_id, period_key, goal_id, progress, completed_at)
         VALUES ($1, $2, $3, $4, CASE WHEN $5::boolean THEN now() END)
         ON CONFLICT (owner_id, period_key, goal_id) DO UPDATE SET
           progress = EXCLUDED.progress,
           completed_at = COALESCE(challenge_progress.completed_at, EXCLUDED.completed_at)`,
        [ownerId, periodKey, goal.id, progress, newlyDone],
      );
      if (newlyDone) completed.push(goal);
    }
    return completed;
  }

  async transferOwner(client: Queryable, fromOwner: string, toOwner: string): Promise<void> {
    await client.query(
      `INSERT INTO challenge_progress (owner_id, period_key, goal_id, progress, completed_at)
       SELECT $2, period_key, goal_id, progress, completed_at FROM challenge_progress
       WHERE owner_id = $1
       ON CONFLICT (owner_id, period_key, goal_id) DO UPDATE SET
         progress = GREATEST(challenge_progress.progress, EXCLUDED.progress),
         completed_at = COALESCE(challenge_progress.completed_at, EXCLUDED.completed_at)`,
      [fromOwner, toOwner],
    );
    await client.query("DELETE FROM challenge_progress WHERE owner_id = $1", [fromOwner]);
  }
}
