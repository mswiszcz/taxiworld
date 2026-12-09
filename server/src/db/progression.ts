import {
  EMPTY_PROGRESS,
  GRADE_ORDER,
  isLicenceGrade,
  maxGrade,
  shiftRep,
  type LicenceGrade,
  type OwnerProgress,
} from "@taxiworld/shared";
import type { Pool } from "pg";
import type { ShiftOutcome } from "../game/progress.ts";
import type { Queryable } from "./transaction.ts";

interface ProgressRow {
  rep: number;
  shifts: number;
  fares: number;
  money: number;
  best_grade: string;
  drifts: number;
  shaves: number;
  air_times: number;
  poaches: number;
  smashes: number;
  speedy: number;
}

function toGrade(raw: string | undefined): LicenceGrade {
  return raw && isLicenceGrade(raw) ? raw : "E";
}

function betterGradeSql(existing: string, incoming: string): string {
  const cases = GRADE_ORDER.map((grade, index) => `WHEN '${grade}' THEN ${index}`).join(" ");
  return `CASE WHEN (CASE ${existing} ${cases} ELSE 0 END) >= (CASE ${incoming} ${cases} ELSE 0 END) THEN ${existing} ELSE ${incoming} END`;
}

export class ProgressionRepository {
  constructor(private readonly pool: Pool) {}

  async load(ownerId: string, client: Queryable = this.pool): Promise<OwnerProgress> {
    const [progressResult, stampsResult, schoolResult] = await Promise.all([
      client.query<ProgressRow>(
        `SELECT rep, shifts, fares, money, best_grade, drifts, shaves, air_times, poaches, smashes, speedy
         FROM owner_progress WHERE owner_id = $1`,
        [ownerId],
      ),
      client.query<{ count: string }>(
        "SELECT count(*) AS count FROM passport_stamps WHERE owner_id = $1",
        [ownerId],
      ),
      client.query<{ stars: string }>(
        "SELECT COALESCE(SUM(stars), 0) AS stars FROM school_stars WHERE owner_id = $1",
        [ownerId],
      ),
    ]);
    const row = progressResult.rows[0];
    const stamps = Number(stampsResult.rows[0]?.count ?? 0);
    const schoolStars = Number(schoolResult.rows[0]?.stars ?? 0);
    if (!row) return { ...EMPTY_PROGRESS, stamps, schoolStars };
    return {
      rep: row.rep,
      shifts: row.shifts,
      fares: row.fares,
      money: row.money,
      bestGrade: toGrade(row.best_grade),
      drifts: row.drifts,
      shaves: row.shaves,
      airTimes: row.air_times,
      poaches: row.poaches,
      smashes: row.smashes,
      speedy: row.speedy,
      stamps,
      schoolStars,
    };
  }

  async recordShift(
    client: Queryable,
    ownerId: string,
    outcome: Pick<ShiftOutcome, "stats" | "grade" | "stamps" | "party">,
  ): Promise<number> {
    if (outcome.party) return 0;
    const stamps = outcome.stamps.length;
    const goldStamps = outcome.stamps.filter((stamp) => stamp.gold).length;
    const rep = shiftRep({ stats: outcome.stats, grade: outcome.grade, stamps, goldStamps });
    const earnedMoney = Math.max(0, Math.floor(outcome.stats.money));
    await client.query(
      `INSERT INTO owner_progress (
         owner_id, rep, shifts, fares, money, best_grade, drifts, shaves, air_times, poaches, smashes, speedy
       )
       VALUES ($1, $2, 1, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       ON CONFLICT (owner_id) DO UPDATE SET
         rep = owner_progress.rep + EXCLUDED.rep,
         shifts = owner_progress.shifts + 1,
         fares = owner_progress.fares + EXCLUDED.fares,
         money = owner_progress.money + EXCLUDED.money,
         best_grade = ${betterGradeSql("owner_progress.best_grade", "EXCLUDED.best_grade")},
         drifts = owner_progress.drifts + EXCLUDED.drifts,
         shaves = owner_progress.shaves + EXCLUDED.shaves,
         air_times = owner_progress.air_times + EXCLUDED.air_times,
         poaches = owner_progress.poaches + EXCLUDED.poaches,
         smashes = owner_progress.smashes + EXCLUDED.smashes,
         speedy = owner_progress.speedy + EXCLUDED.speedy,
         updated_at = now()`,
      [
        ownerId,
        rep,
        outcome.stats.fares,
        earnedMoney,
        outcome.grade,
        outcome.stats.drifts,
        outcome.stats.closeShaves,
        outcome.stats.airTimes,
        outcome.stats.poaches,
        outcome.stats.smashes,
        outcome.stats.speedy,
      ],
    );
    return rep;
  }

  async addRep(client: Queryable, ownerId: string, repDelta: number): Promise<void> {
    if (repDelta <= 0) return;
    await client.query(
      `INSERT INTO owner_progress (owner_id, rep)
       VALUES ($1, $2)
       ON CONFLICT (owner_id) DO UPDATE SET
         rep = owner_progress.rep + EXCLUDED.rep,
         updated_at = now()`,
      [ownerId, repDelta],
    );
  }

  async transferOwner(client: Queryable, fromOwner: string, toOwner: string): Promise<void> {
    const { rows } = await client.query<ProgressRow>(
      `SELECT rep, shifts, fares, money, best_grade, drifts, shaves, air_times, poaches, smashes, speedy
       FROM owner_progress WHERE owner_id = $1`,
      [fromOwner],
    );
    const guest = rows[0];
    if (!guest) return;
    await client.query(
      `INSERT INTO owner_progress (
         owner_id, rep, shifts, fares, money, best_grade, drifts, shaves, air_times, poaches, smashes, speedy
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       ON CONFLICT (owner_id) DO UPDATE SET
         rep = owner_progress.rep + EXCLUDED.rep,
         shifts = owner_progress.shifts + EXCLUDED.shifts,
         fares = owner_progress.fares + EXCLUDED.fares,
         money = owner_progress.money + EXCLUDED.money,
         best_grade = ${betterGradeSql("owner_progress.best_grade", "EXCLUDED.best_grade")},
         drifts = owner_progress.drifts + EXCLUDED.drifts,
         shaves = owner_progress.shaves + EXCLUDED.shaves,
         air_times = owner_progress.air_times + EXCLUDED.air_times,
         poaches = owner_progress.poaches + EXCLUDED.poaches,
         smashes = owner_progress.smashes + EXCLUDED.smashes,
         speedy = owner_progress.speedy + EXCLUDED.speedy,
         updated_at = now()`,
      [
        toOwner,
        guest.rep,
        guest.shifts,
        guest.fares,
        guest.money,
        maxGrade(toGrade(guest.best_grade), "E"),
        guest.drifts,
        guest.shaves,
        guest.air_times,
        guest.poaches,
        guest.smashes,
        guest.speedy,
      ],
    );
    await client.query("DELETE FROM owner_progress WHERE owner_id = $1", [fromOwner]);
  }
}
