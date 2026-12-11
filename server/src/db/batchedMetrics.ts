import {
  periodKey,
  type CarId,
  type CityId,
  type LeaderboardEntry,
  type LeaderboardPeriod,
  type LicenceGrade,
} from "@taxiworld/shared";
import type { Pool } from "pg";
import type { ShiftOutcome, ShiftSink } from "../game/progress.ts";
import type { ClientMetricKind } from "./metrics.ts";

export interface BatchedMetricsLogger {
  error(details: object, message: string): void;
}

export interface BatchedMetricsOptions {
  pool: Pool;
  log: BatchedMetricsLogger;
  flushIntervalMs?: number;
  maxBatchSize?: number;
  sampleRate?: number;
  enableLeaderboard?: boolean;
}

interface ClientMetricEntry {
  ownerId: string;
  guest: boolean;
  kind: ClientMetricKind;
  valueMs: number;
  meta: string | null;
}

interface LeaderboardEntryRow {
  city: CityId;
  periodKey: string;
  ownerId: string;
  displayName: string;
  car: CarId;
  money: number;
  fares: number;
  grade: LicenceGrade;
  playedAt: string;
}

interface HotShiftScoreRow {
  day: string;
  ownerId: string;
  displayName: string;
  car: CarId;
  money: number;
  fares: number;
  grade: LicenceGrade;
  attempts: number;
  playedAt: string;
}

export function ownerSampleHit(ownerId: string, sampleRate: number): boolean {
  if (sampleRate >= 1) return true;
  if (sampleRate <= 0) return false;
  let hash = 0x811c9dc5;
  for (let i = 0; i < ownerId.length; i++) {
    hash ^= ownerId.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0) / 0x1_0000_0000 < sampleRate;
}

export function leaderboardPeriodKey(period: LeaderboardPeriod, at: Date): string {
  return period === "all" ? "all" : periodKey(period, at);
}

/**
 * Buffers shift_metrics, client_metrics, and leaderboard_scores in memory and flushes them in
 * batched multi-row UNNEST statements so high-CCU game waves never contend on Postgres.
 */
export class BatchedMetricsSink implements ShiftSink {
  private readonly pool: Pool;
  private readonly log: BatchedMetricsLogger;
  private readonly maxBatchSize: number;
  private readonly sampleRate: number;
  private readonly enableLeaderboard: boolean;
  private readonly timer: NodeJS.Timeout | null;

  private shiftQueue: ShiftOutcome[] = [];
  private clientQueue: ClientMetricEntry[] = [];
  private leaderboardQueue: LeaderboardEntryRow[] = [];
  private hotShiftQueue: HotShiftScoreRow[] = [];
  private flushedShifts = 0;
  private flushedClients = 0;
  private flushedLeaderboard = 0;
  private flushedHotShift = 0;
  private flushErrors = 0;
  private inFlight: Promise<void> | null = null;
  private stopped = false;

  constructor(options: BatchedMetricsOptions) {
    this.pool = options.pool;
    this.log = options.log;
    this.maxBatchSize = options.maxBatchSize ?? 200;
    this.sampleRate = options.sampleRate ?? 1;
    this.enableLeaderboard = options.enableLeaderboard ?? true;
    const interval = options.flushIntervalMs ?? 15_000;
    if (interval > 0) {
      this.timer = setInterval(() => void this.flush(), interval);
      this.timer.unref();
    } else {
      this.timer = null;
    }
  }

  record(outcome: ShiftOutcome): void {
    if (this.stopped) return;
    if (ownerSampleHit(outcome.ownerId, this.sampleRate)) {
      this.shiftQueue.push(outcome);
    }
    if (this.enableLeaderboard && !outcome.party && outcome.money > 0) {
      const playedAt = outcome.playedAt.toISOString();
      const displayName = outcome.displayName ?? "Cabby";
      if (outcome.hotShiftDay) {
        this.hotShiftQueue.push({
          day: outcome.hotShiftDay,
          ownerId: outcome.ownerId,
          displayName,
          car: outcome.car,
          money: outcome.money,
          fares: outcome.fares,
          grade: outcome.grade,
          attempts: 1,
          playedAt,
        });
      } else {
        for (const period of ["all", "day", "week"] as const) {
          this.leaderboardQueue.push({
            city: outcome.city,
            periodKey: leaderboardPeriodKey(period, outcome.playedAt),
            ownerId: outcome.ownerId,
            displayName,
            car: outcome.car,
            money: outcome.money,
            fares: outcome.fares,
            grade: outcome.grade,
            playedAt,
          });
        }
      }
    }
    if (this.pendingCount() >= this.maxBatchSize) void this.flush();
  }

  recordClient(
    ownerId: string,
    guest: boolean,
    kind: ClientMetricKind,
    valueMs: number,
    meta?: string,
  ): void {
    if (this.stopped) return;
    if (!ownerSampleHit(ownerId, this.sampleRate)) return;
    this.clientQueue.push({
      ownerId,
      guest,
      kind,
      valueMs: Math.round(valueMs),
      meta: meta ?? null,
    });
    if (this.pendingCount() >= this.maxBatchSize) void this.flush();
  }

  async flush(): Promise<void> {
    if (this.inFlight) {
      await this.inFlight;
      if (this.pendingCount() === 0) return;
    }
    const task = this.drain();
    this.inFlight = task;
    try {
      await task;
    } finally {
      if (this.inFlight === task) this.inFlight = null;
    }
  }

  async stop(): Promise<void> {
    this.stopped = true;
    if (this.timer) clearInterval(this.timer);
    while (this.inFlight || this.pendingCount() > 0) {
      await this.flush();
    }
  }

  stats() {
    return {
      shiftQueue: this.shiftQueue.length,
      clientQueue: this.clientQueue.length,
      leaderboardQueue: this.leaderboardQueue.length,
      hotShiftQueue: this.hotShiftQueue.length,
      flushedShifts: this.flushedShifts,
      flushedClients: this.flushedClients,
      flushedLeaderboard: this.flushedLeaderboard,
      flushedHotShift: this.flushedHotShift,
      flushErrors: this.flushErrors,
      sampleRate: this.sampleRate,
    };
  }

  private pendingCount(): number {
    return (
      this.shiftQueue.length +
      this.clientQueue.length +
      this.leaderboardQueue.length +
      this.hotShiftQueue.length
    );
  }

  private async drain(): Promise<void> {
    const shifts = this.shiftQueue;
    const clients = this.clientQueue;
    const leaders = this.leaderboardQueue;
    const hotShifts = this.hotShiftQueue;
    this.shiftQueue = [];
    this.clientQueue = [];
    this.leaderboardQueue = [];
    this.hotShiftQueue = [];

    if (shifts.length > 0) {
      try {
        await this.flushShifts(shifts);
        this.flushedShifts += shifts.length;
      } catch (err: unknown) {
        this.flushErrors++;
        this.log.error({ err, count: shifts.length }, "failed to flush shift_metrics batch");
      }
    }
    if (clients.length > 0) {
      try {
        await this.flushClients(clients);
        this.flushedClients += clients.length;
      } catch (err: unknown) {
        this.flushErrors++;
        this.log.error({ err, count: clients.length }, "failed to flush client_metrics batch");
      }
    }
    if (leaders.length > 0) {
      try {
        await this.flushLeaderboard(leaders);
        this.flushedLeaderboard += leaders.length;
      } catch (err: unknown) {
        this.flushErrors++;
        this.log.error({ err, count: leaders.length }, "failed to flush leaderboard_scores batch");
      }
    }
    if (hotShifts.length > 0) {
      try {
        await this.flushHotShift(hotShifts);
        this.flushedHotShift += hotShifts.length;
      } catch (err: unknown) {
        this.flushErrors++;
        this.log.error({ err, count: hotShifts.length }, "failed to flush hot_shift_scores batch");
      }
    }
  }

  private async flushShifts(rows: ShiftOutcome[]): Promise<void> {
    await this.pool.query(
      `INSERT INTO shift_metrics (
         owner_id, guest, city, session_shift, duration_seconds, money, fares,
         poaches, tips, tip_money, carrying_seconds, contested_pickups, crowd_avg, played_at, party
       )
       SELECT * FROM UNNEST(
         $1::text[], $2::boolean[], $3::text[], $4::int4[], $5::int4[], $6::numeric[],
         $7::int4[], $8::int4[], $9::int4[], $10::numeric[], $11::real[], $12::int4[],
         $13::real[], $14::timestamptz[], $15::boolean[]
       )
       ON CONFLICT (owner_id, played_at, session_shift) DO NOTHING`,
      [
        rows.map((r) => r.ownerId),
        rows.map((r) => r.guest),
        rows.map((r) => r.city),
        rows.map((r) => r.sessionShift),
        rows.map((r) => Math.round(r.durationSeconds)),
        rows.map((r) => r.money),
        rows.map((r) => r.fares),
        rows.map((r) => r.poaches),
        rows.map((r) => r.stats.tips),
        rows.map((r) => r.stats.tipMoney),
        rows.map((r) => r.metrics.carryingSeconds),
        rows.map((r) => r.metrics.contestedPickups),
        rows.map((r) => r.metrics.crowdAvg),
        rows.map((r) => r.playedAt.toISOString()),
        rows.map((r) => r.party),
      ],
    );
  }

  private async flushClients(rows: ClientMetricEntry[]): Promise<void> {
    await this.pool.query(
      `INSERT INTO client_metrics (owner_id, guest, kind, value_ms, meta)
       SELECT * FROM UNNEST($1::text[], $2::boolean[], $3::text[], $4::int4[], $5::text[])`,
      [
        rows.map((r) => r.ownerId),
        rows.map((r) => r.guest),
        rows.map((r) => r.kind),
        rows.map((r) => r.valueMs),
        rows.map((r) => r.meta),
      ],
    );
  }

  private async flushLeaderboard(rows: LeaderboardEntryRow[]): Promise<void> {
    const best = new Map<string, LeaderboardEntryRow>();
    for (const row of rows) {
      const key = `${row.city}:${row.periodKey}:${row.ownerId}`;
      const prev = best.get(key);
      if (!prev || row.money > prev.money) best.set(key, row);
    }
    const deduped = [...best.values()];
    await this.pool.query(
      `INSERT INTO leaderboard_scores (
         city, period_key, owner_id, display_name, car, money, fares, grade, played_at
       )
       SELECT * FROM UNNEST(
         $1::text[], $2::text[], $3::text[], $4::text[], $5::text[],
         $6::numeric[], $7::int4[], $8::text[], $9::timestamptz[]
       )
       ON CONFLICT (city, period_key, owner_id) DO UPDATE SET
         display_name = EXCLUDED.display_name,
         car = EXCLUDED.car,
         money = EXCLUDED.money,
         fares = EXCLUDED.fares,
         grade = EXCLUDED.grade,
         played_at = EXCLUDED.played_at
       WHERE EXCLUDED.money > leaderboard_scores.money`,
      [
        deduped.map((r) => r.city),
        deduped.map((r) => r.periodKey),
        deduped.map((r) => r.ownerId),
        deduped.map((r) => r.displayName),
        deduped.map((r) => r.car),
        deduped.map((r) => r.money),
        deduped.map((r) => r.fares),
        deduped.map((r) => r.grade),
        deduped.map((r) => r.playedAt),
      ],
    );
  }

  private async flushHotShift(rows: HotShiftScoreRow[]): Promise<void> {
    const best = new Map<string, HotShiftScoreRow>();
    for (const row of rows) {
      const key = `${row.day}:${row.ownerId}`;
      const prev = best.get(key);
      if (!prev) {
        best.set(key, { ...row });
      } else {
        const attempts = prev.attempts + row.attempts;
        const winner = row.money > prev.money ? row : prev;
        best.set(key, { ...winner, attempts });
      }
    }
    const deduped = [...best.values()];
    await this.pool.query(
      `INSERT INTO hot_shift_scores (
         day, owner_id, display_name, car, money, fares, grade, attempts, played_at
       )
       SELECT * FROM UNNEST(
         $1::text[], $2::text[], $3::text[], $4::text[],
         $5::numeric[], $6::int4[], $7::text[], $8::int4[], $9::timestamptz[]
       )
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
      [
        deduped.map((r) => r.day),
        deduped.map((r) => r.ownerId),
        deduped.map((r) => r.displayName),
        deduped.map((r) => r.car),
        deduped.map((r) => r.money),
        deduped.map((r) => r.fares),
        deduped.map((r) => r.grade),
        deduped.map((r) => r.attempts),
        deduped.map((r) => r.playedAt),
      ],
    );
  }
}

export interface LeaderboardSource {
  leaderboard(city: CityId, period: LeaderboardPeriod, limit: number): Promise<LeaderboardEntry[]>;
}

interface CacheBucket {
  expiresAt: number;
  entries: LeaderboardEntry[];
}

export class CachedLeaderboard implements LeaderboardSource {
  private readonly cache = new Map<string, CacheBucket>();

  constructor(
    private readonly pool: Pool,
    private readonly ttlMs = 30_000,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  async leaderboard(
    city: CityId,
    period: LeaderboardPeriod,
    limit: number,
  ): Promise<LeaderboardEntry[]> {
    const now = this.clock();
    const key = leaderboardPeriodKey(period, now);
    const cacheKey = `${city}:${key}:${limit}`;
    const cached = this.cache.get(cacheKey);
    if (cached && cached.expiresAt > now.getTime()) return cached.entries;

    const { rows } = await this.pool.query<{
      display_name: string;
      money: string;
      fares: number;
      grade: LicenceGrade;
      car: CarId;
      played_at: Date;
    }>(
      `SELECT display_name, money, fares, grade, car, played_at
       FROM leaderboard_scores
       WHERE city = $1 AND period_key = $2
       ORDER BY money DESC, played_at ASC
       LIMIT $3`,
      [city, key, limit],
    );
    const entries: LeaderboardEntry[] = rows.map((row) => ({
      username: row.display_name,
      money: Number(row.money),
      fares: row.fares,
      grade: row.grade,
      car: row.car,
      playedAt: row.played_at.toISOString(),
    }));
    this.cache.set(cacheKey, { expiresAt: now.getTime() + this.ttlMs, entries });
    return entries;
  }
}
