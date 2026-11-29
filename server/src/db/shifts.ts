import type {
  CarId,
  CityId,
  DriverId,
  LeaderboardEntry,
  LeaderboardPeriod,
  LicenceGrade,
} from "@taxiworld/shared";
import type { Pool } from "pg";
import type { Queryable } from "./transaction.ts";

export interface ShiftRecord {
  userId: string;
  city: CityId;
  car: CarId;
  driver: DriverId;
  money: number;
  fares: number;
  poaches: number;
  grade: LicenceGrade;
  durationSeconds: number;
  party: boolean;
}

export type BestShift = Omit<LeaderboardEntry, "username"> & { city: CityId };

const PERIOD_START: Record<LeaderboardPeriod, string> = {
  day: "date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'",
  week: "date_trunc('week', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'",
  all: "'-infinity'::timestamptz",
};

interface ShiftRow {
  money: string;
  fares: number;
  grade: LicenceGrade;
  car: CarId;
  driver: DriverId;
  played_at: Date;
}

function toScore(row: ShiftRow): Omit<LeaderboardEntry, "username"> {
  return {
    money: Number(row.money),
    fares: row.fares,
    grade: row.grade,
    car: row.car,
    driver: row.driver,
    playedAt: row.played_at.toISOString(),
  };
}

export class ShiftRepository {
  constructor(private readonly pool: Pool) {}

  async record(shift: ShiftRecord, client: Queryable = this.pool): Promise<void> {
    await client.query(
      `INSERT INTO shifts (user_id, city, car, driver, money, fares, poaches, grade, duration_seconds, party)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        shift.userId,
        shift.city,
        shift.car,
        shift.driver,
        shift.money,
        shift.fares,
        shift.poaches,
        shift.grade,
        shift.durationSeconds,
        shift.party,
      ],
    );
  }

  async leaderboard(
    city: CityId,
    period: LeaderboardPeriod,
    limit: number,
  ): Promise<LeaderboardEntry[]> {
    const { rows } = await this.pool.query<ShiftRow & { username: string }>(
      `SELECT u.username, best.money, best.fares, best.grade, best.car, best.driver, best.played_at
       FROM (
         SELECT DISTINCT ON (user_id) user_id, money, fares, grade, car, driver, played_at
         FROM shifts WHERE city = $1 AND party = false AND played_at >= ${PERIOD_START[period]}
         ORDER BY user_id, money DESC, played_at ASC
       ) best
       JOIN users u ON u.id = best.user_id
       ORDER BY best.money DESC, best.played_at ASC
       LIMIT $2`,
      [city, limit],
    );
    return rows.map((row) => ({ username: row.username, ...toScore(row) }));
  }

  async bestByUser(userId: string): Promise<BestShift[]> {
    const { rows } = await this.pool.query<ShiftRow & { city: CityId }>(
      `SELECT DISTINCT ON (city) city, money, fares, grade, car, driver, played_at
       FROM shifts WHERE user_id = $1 AND party = false
       ORDER BY city, money DESC, played_at ASC`,
      [userId],
    );
    return rows.map((row) => ({ city: row.city, ...toScore(row) }));
  }
}
