import type { Pool } from "pg";

export type QualityBucket = "desktop" | "phone" | "low";

export interface ShiftMetricRow {
  ownerId?: string;
  playedAt?: Date | string;
  sessionShift: number;
  durationSeconds: number;
  fares: number;
  poaches: number;
  tips: number;
  carryingSeconds: number;
  contestedPickups: number;
  crowdAvg: number;
}

export interface FirstDriveSample {
  ms: number;
  quality?: string | null;
}

export interface RewardedAdCounts {
  podiumBoost: number;
  doubleCoins: number;
  testDrive: number;
  coinBoost: number;
  wheel: number;
}

export interface RetentionMetrics {
  d1Rate: number | null;
  d1Eligible: number;
  d7Rate: number | null;
  d7Eligible: number;
}

export interface QualityLatencyStats {
  count: number;
  p50Ms: number | null;
  p95Ms: number | null;
}

export interface MetricsReport {
  shifts: number;
  sessions: number;
  partyShifts: number;
  firstDriveMedianMs: number | null;
  firstDriveP90Ms: number | null;
  contestedPerShift: number | null;
  tipsPerCarryingMinute: number | null;
  nextShiftRate: number | null;
  crowdAvg: number | null;
}

export interface FullMetricsReport extends MetricsReport {
  firstDriveP95Ms: number | null;
  firstDriveByQuality: Record<QualityBucket, QualityLatencyStats>;
  avgSessionSeconds: number | null;
  medianSessionSeconds: number | null;
  pctSessionsOver3Min: number | null;
  pctSessionsOver10Min: number | null;
  shift1To2Rate: number | null;
  rookieToLiveCount: number;
  d1Retention: number | null;
  d1Eligible: number;
  d7Retention: number | null;
  d7Eligible: number;
  rewardedAds: RewardedAdCounts;
  rewardedAdsTotal: number;
  rewardedAdsPerSession: number | null;
}

export interface LoadedMetrics {
  shifts: ShiftMetricRow[];
  firstDriveMs: number[];
  partyShifts: number;
  firstDriveSamples: FirstDriveSample[];
  rookieToLiveCount: number;
  rewardedAds: RewardedAdCounts;
  retention: RetentionMetrics;
}

const FIRST_DRIVE_TARGET_MS = 5000;
const THREE_MIN_SECONDS = 180;
const TEN_MIN_SECONDS = 600;
const QUALITY_BUCKETS: readonly QualityBucket[] = ["desktop", "phone", "low"];

const EMPTY_ADS: RewardedAdCounts = {
  podiumBoost: 0,
  doubleCoins: 0,
  testDrive: 0,
  coinBoost: 0,
  wheel: 0,
};

const sum = (values: readonly number[]): number =>
  values.reduce((total, value) => total + value, 0);

function ratio(numerator: number, denominator: number): number | null {
  return denominator === 0 ? null : numerator / denominator;
}

function nearestRank(sorted: readonly number[], percentile: number): number | null {
  if (sorted.length === 0) return null;
  return sorted[Math.ceil(percentile * sorted.length) - 1]!;
}

function latencyStats(values: readonly number[]): QualityLatencyStats {
  const sorted = [...values].sort((a, b) => a - b);
  return {
    count: sorted.length,
    p50Ms: nearestRank(sorted, 0.5),
    p95Ms: nearestRank(sorted, 0.95),
  };
}

interface SessionSummary {
  durationSeconds: number;
  shifts: number;
}

function groupSessions(shifts: readonly ShiftMetricRow[]): SessionSummary[] {
  if (shifts.length === 0) return [];
  const withTime = shifts.map((shift, index) => ({
    shift,
    index,
    timeMs: shift.playedAt ? new Date(shift.playedAt).getTime() : index,
  }));
  const hasOwner = withTime.some((entry) => entry.shift.ownerId !== undefined);
  const buckets = new Map<string, typeof withTime>();
  for (const entry of withTime) {
    const key = hasOwner ? (entry.shift.ownerId ?? "__unknown__") : "__stream__";
    const list = buckets.get(key);
    if (list) list.push(entry);
    else buckets.set(key, [entry]);
  }
  const sessions: SessionSummary[] = [];
  for (const entries of buckets.values()) {
    entries.sort((a, b) => a.timeMs - b.timeMs || a.shift.sessionShift - b.shift.sessionShift);
    let current: SessionSummary | undefined;
    for (const { shift } of entries) {
      if (!current || shift.sessionShift === 1) {
        current = { durationSeconds: shift.durationSeconds, shifts: 1 };
        sessions.push(current);
      } else {
        current.durationSeconds += shift.durationSeconds;
        current.shifts += 1;
      }
    }
  }
  return sessions;
}

export function summarize(
  shifts: readonly ShiftMetricRow[],
  firstDriveMs: readonly number[],
  partyShifts = 0,
): MetricsReport {
  const shiftCount = shifts.length;
  const sessions = shifts.filter((shift) => shift.sessionShift === 1).length;
  const sortedFirstDrive = [...firstDriveMs].sort((a, b) => a - b);
  const carryingMinutes = sum(shifts.map((shift) => shift.carryingSeconds)) / 60;

  return {
    shifts: shiftCount,
    sessions,
    partyShifts,
    firstDriveMedianMs: nearestRank(sortedFirstDrive, 0.5),
    firstDriveP90Ms: nearestRank(sortedFirstDrive, 0.9),
    contestedPerShift: ratio(
      sum(shifts.map((shift) => shift.contestedPickups + shift.poaches)),
      shiftCount,
    ),
    tipsPerCarryingMinute: ratio(sum(shifts.map((shift) => shift.tips)), carryingMinutes),
    nextShiftRate: ratio(shiftCount - sessions, shiftCount),
    crowdAvg: ratio(sum(shifts.map((shift) => shift.crowdAvg)), shiftCount),
  };
}

export function summarizeFull(input: {
  shifts: readonly ShiftMetricRow[];
  firstDriveMs?: readonly number[];
  firstDriveSamples?: readonly FirstDriveSample[];
  partyShifts?: number;
  rookieToLiveCount?: number;
  rewardedAds?: Partial<RewardedAdCounts>;
  retention?: RetentionMetrics;
}): FullMetricsReport {
  const samples: readonly FirstDriveSample[] =
    input.firstDriveSamples ?? (input.firstDriveMs ?? []).map((ms) => ({ ms, quality: null }));
  const allMs = samples.map((sample) => sample.ms);
  const base = summarize(input.shifts, allMs, input.partyShifts ?? 0);
  const sortedMs = [...allMs].sort((a, b) => a - b);
  const byQuality = Object.fromEntries(
    QUALITY_BUCKETS.map((bucket) => [
      bucket,
      latencyStats(samples.filter((s) => s.quality === bucket).map((s) => s.ms)),
    ]),
  ) as Record<QualityBucket, QualityLatencyStats>;

  const sessionSummaries = groupSessions(input.shifts);
  const sessionDurations = sessionSummaries.map((s) => s.durationSeconds).sort((a, b) => a - b);
  const sessionDenominator = sessionSummaries.length;
  const multiShiftSessions = sessionSummaries.filter((s) => s.shifts >= 2).length;
  const over3Min = sessionSummaries.filter((s) => s.durationSeconds >= THREE_MIN_SECONDS).length;
  const over10Min = sessionSummaries.filter((s) => s.durationSeconds >= TEN_MIN_SECONDS).length;

  const ads: RewardedAdCounts = { ...EMPTY_ADS, ...input.rewardedAds };
  const rewardedAdsTotal =
    ads.podiumBoost + ads.doubleCoins + ads.testDrive + ads.coinBoost + ads.wheel;
  const retention: RetentionMetrics = input.retention ?? {
    d1Rate: null,
    d1Eligible: 0,
    d7Rate: null,
    d7Eligible: 0,
  };

  return {
    ...base,
    firstDriveP95Ms: nearestRank(sortedMs, 0.95),
    firstDriveByQuality: byQuality,
    avgSessionSeconds: ratio(sum(sessionDurations), sessionDenominator),
    medianSessionSeconds: nearestRank(sessionDurations, 0.5),
    pctSessionsOver3Min: ratio(over3Min * 100, sessionDenominator),
    pctSessionsOver10Min: ratio(over10Min * 100, sessionDenominator),
    shift1To2Rate: ratio(multiShiftSessions * 100, sessionDenominator),
    rookieToLiveCount: input.rookieToLiveCount ?? 0,
    d1Retention: retention.d1Rate === null ? null : retention.d1Rate * 100,
    d1Eligible: retention.d1Eligible,
    d7Retention: retention.d7Rate === null ? null : retention.d7Rate * 100,
    d7Eligible: retention.d7Eligible,
    rewardedAds: ads,
    rewardedAdsTotal,
    rewardedAdsPerSession: ratio(rewardedAdsTotal, Math.max(base.sessions, sessionDenominator)),
  };
}

function show(value: number | null, unit = ""): string {
  return value === null ? "n/a" : `${value.toFixed(2)}${unit}`;
}

function showInt(value: number | null, unit = ""): string {
  return value === null ? "n/a" : `${Math.round(value)}${unit}`;
}

function renderTable(rows: readonly (readonly string[])[]): string {
  const widths = rows[0]!.map((_, column) => Math.max(...rows.map((row) => row[column]!.length)));
  const line = (row: readonly string[]) =>
    row
      .map((cell, column) => cell.padEnd(widths[column]!))
      .join("  ")
      .trimEnd();
  const separator = widths.map((width) => "-".repeat(width)).join("  ");
  return [line(rows[0]!), separator, ...rows.slice(1).map(line)].join("\n");
}

function isFullReport(report: MetricsReport | FullMetricsReport): report is FullMetricsReport {
  return "avgSessionSeconds" in report;
}

export function formatReport(report: MetricsReport | FullMetricsReport, days: number): string {
  const rows: string[][] = [
    ["Signal", "Value", "Target / notes"],
    [
      "Time to first drive (median)",
      show(report.firstDriveMedianMs, " ms"),
      `target ≤ ${FIRST_DRIVE_TARGET_MS} ms`,
    ],
    [
      "Time to first drive (p90)",
      show(report.firstDriveP90Ms, " ms"),
      `target ≤ ${FIRST_DRIVE_TARGET_MS} ms`,
    ],
    [
      "Contested per shift",
      show(report.contestedPerShift),
      "(contested pickups + poaches) / shifts",
    ],
    ["Tips per carrying minute", show(report.tipsPerCarryingMinute), "tips / carrying minutes"],
    ["Next-shift rate", show(report.nextShiftRate), "share of shifts followed by another"],
    ["Crowd density", show(report.crowdAvg), "average cabs within 150 m"],
  ];

  if (isFullReport(report)) {
    rows.push(
      ["Time to first drive (p95)", show(report.firstDriveP95Ms, " ms"), "cold-start tail latency"],
      [
        "First drive · desktop / phone / low",
        `${showInt(report.firstDriveByQuality.desktop.p50Ms, " ms")} / ${showInt(report.firstDriveByQuality.phone.p50Ms, " ms")} / ${showInt(report.firstDriveByQuality.low.p50Ms, " ms")}`,
        `counts ${report.firstDriveByQuality.desktop.count} / ${report.firstDriveByQuality.phone.count} / ${report.firstDriveByQuality.low.count}`,
      ],
      [
        "Avg session playtime",
        show(report.avgSessionSeconds, " s"),
        "Poki target > 180 s (600+ s scaling)",
      ],
      [
        "Median session playtime",
        show(report.medianSessionSeconds, " s"),
        "50th percentile session duration",
      ],
      ["Sessions >= 3 min", show(report.pctSessionsOver3Min, "%"), "Poki Player Fit floor >= 25%"],
      ["Sessions >= 10 min", show(report.pctSessionsOver10Min, "%"), "deep engagement share"],
      ["Shift 1 -> Shift 2 rate", show(report.shift1To2Rate, "%"), "multi-shift session share"],
      [
        "Rookie -> Live conversions",
        String(report.rookieToLiveCount),
        "rookie solo runs entering live",
      ],
      [
        "D1 / D7 retention",
        `${show(report.d1Retention, "%")} / ${show(report.d7Retention, "%")}`,
        `eligible owners: ${report.d1Eligible} D1 / ${report.d7Eligible} D7`,
      ],
      [
        "Rewarded ads / session",
        show(report.rewardedAdsPerSession),
        `total ${report.rewardedAdsTotal} (podium ${report.rewardedAds.podiumBoost}, 2x ${report.rewardedAds.doubleCoins}, td ${report.rewardedAds.testDrive}, boost ${report.rewardedAds.coinBoost}, wheel ${report.rewardedAds.wheel})`,
      ],
    );
  }

  const header = `Metrics, last ${days} day(s): ${report.shifts} shifts, ${report.sessions} sessions, ${report.partyShifts} party shifts (excluded)`;
  return `${header}\n\n${renderTable(rows)}`;
}

export async function loadMetrics(pool: Pick<Pool, "query">, days: number): Promise<LoadedMetrics> {
  const since = `now() - ($1::int * interval '1 day')`;
  const [shifts, partyShifts, clientRows, retentionRows] = await Promise.all([
    pool.query<ShiftMetricRow>(
      `SELECT owner_id AS "ownerId",
              played_at AS "playedAt",
              session_shift AS "sessionShift",
              duration_seconds AS "durationSeconds",
              fares, poaches, tips,
              carrying_seconds AS "carryingSeconds",
              contested_pickups AS "contestedPickups",
              crowd_avg AS "crowdAvg"
         FROM shift_metrics
        WHERE party = false AND played_at >= ${since}`,
      [days],
    ),
    pool.query<{ count: string }>(
      `SELECT count(*) AS count FROM shift_metrics
        WHERE party = true AND played_at >= ${since}`,
      [days],
    ),
    pool.query<{ kind: string; value_ms: number; meta: string | null }>(
      `SELECT kind, value_ms, meta FROM client_metrics
        WHERE at >= ${since}`,
      [days],
    ),
    pool.query<{ d1Eligible: number; d1Retained: number; d7Eligible: number; d7Retained: number }>(
      `WITH cohorts AS (
         SELECT owner_id,
                MIN((played_at AT TIME ZONE 'UTC')::date) AS first_day
           FROM shift_metrics
          WHERE party = false
          GROUP BY owner_id
         HAVING MIN((played_at AT TIME ZONE 'UTC')::date) >= ((now() AT TIME ZONE 'UTC')::date - $1::int)
       ),
       active_days AS (
         SELECT DISTINCT owner_id,
                (played_at AT TIME ZONE 'UTC')::date AS day
           FROM shift_metrics
          WHERE party = false
       )
       SELECT
         COUNT(*) FILTER (WHERE c.first_day <= ((now() AT TIME ZONE 'UTC')::date - 1))::int AS "d1Eligible",
         COUNT(*) FILTER (
           WHERE c.first_day <= ((now() AT TIME ZONE 'UTC')::date - 1)
             AND EXISTS (
               SELECT 1 FROM active_days a WHERE a.owner_id = c.owner_id AND a.day = c.first_day + 1
             )
         )::int AS "d1Retained",
         COUNT(*) FILTER (WHERE c.first_day <= ((now() AT TIME ZONE 'UTC')::date - 7))::int AS "d7Eligible",
         COUNT(*) FILTER (
           WHERE c.first_day <= ((now() AT TIME ZONE 'UTC')::date - 7)
             AND EXISTS (
               SELECT 1 FROM active_days a WHERE a.owner_id = c.owner_id AND a.day = c.first_day + 7
             )
         )::int AS "d7Retained"
       FROM cohorts c`,
      [days],
    ),
  ]);

  const firstDriveSamples: FirstDriveSample[] = [];
  let rookieToLiveCount = 0;
  const rewardedAds: RewardedAdCounts = { ...EMPTY_ADS };

  for (const row of clientRows.rows) {
    switch (row.kind) {
      case "firstDrive":
        firstDriveSamples.push({ ms: row.value_ms, quality: row.meta });
        break;
      case "rookieToLive":
        rookieToLiveCount += 1;
        break;
      case "ad:podiumBoost":
        rewardedAds.podiumBoost += 1;
        break;
      case "ad:doubleCoins":
        rewardedAds.doubleCoins += 1;
        break;
      case "ad:testDrive":
        rewardedAds.testDrive += 1;
        break;
      case "ad:coinBoost":
        rewardedAds.coinBoost += 1;
        break;
      case "ad:wheel":
        rewardedAds.wheel += 1;
        break;
    }
  }

  const r = retentionRows.rows[0] ?? {
    d1Eligible: 0,
    d1Retained: 0,
    d7Eligible: 0,
    d7Retained: 0,
  };
  const retention: RetentionMetrics = {
    d1Rate: ratio(r.d1Retained, r.d1Eligible),
    d1Eligible: r.d1Eligible,
    d7Rate: ratio(r.d7Retained, r.d7Eligible),
    d7Eligible: r.d7Eligible,
  };

  return {
    shifts: shifts.rows,
    firstDriveMs: firstDriveSamples.map((s) => s.ms),
    partyShifts: Number(partyShifts.rows[0]!.count),
    firstDriveSamples,
    rookieToLiveCount,
    rewardedAds,
    retention,
  };
}
