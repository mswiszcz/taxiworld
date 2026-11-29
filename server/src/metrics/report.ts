import type { Pool } from "pg";

export interface ShiftMetricRow {
  sessionShift: number;
  durationSeconds: number;
  fares: number;
  poaches: number;
  tips: number;
  carryingSeconds: number;
  contestedPickups: number;
  crowdAvg: number;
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

const FIRST_DRIVE_TARGET_MS = 5000;

const sum = (values: readonly number[]): number =>
  values.reduce((total, value) => total + value, 0);

function ratio(numerator: number, denominator: number): number | null {
  return denominator === 0 ? null : numerator / denominator;
}

function nearestRank(sorted: readonly number[], percentile: number): number | null {
  if (sorted.length === 0) return null;
  return sorted[Math.ceil(percentile * sorted.length) - 1]!;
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

function show(value: number | null, unit = ""): string {
  return value === null ? "n/a" : `${value.toFixed(2)}${unit}`;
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

export function formatReport(report: MetricsReport, days: number): string {
  const rows = [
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
  const header = `Metrics, last ${days} day(s): ${report.shifts} shifts, ${report.sessions} sessions, ${report.partyShifts} party shifts (excluded)`;
  return `${header}\n\n${renderTable(rows)}`;
}

export async function loadMetrics(
  pool: Pick<Pool, "query">,
  days: number,
): Promise<{ shifts: ShiftMetricRow[]; firstDriveMs: number[]; partyShifts: number }> {
  const since = `now() - ($1::int * interval '1 day')`;
  const shifts = await pool.query<ShiftMetricRow>(
    `SELECT session_shift AS "sessionShift",
            duration_seconds AS "durationSeconds",
            fares, poaches, tips,
            carrying_seconds AS "carryingSeconds",
            contested_pickups AS "contestedPickups",
            crowd_avg AS "crowdAvg"
       FROM shift_metrics
      WHERE party = false AND played_at >= ${since}`,
    [days],
  );
  const partyShifts = await pool.query<{ count: string }>(
    `SELECT count(*) AS count FROM shift_metrics
      WHERE party = true AND played_at >= ${since}`,
    [days],
  );
  const firstDrives = await pool.query<{ value_ms: number }>(
    `SELECT value_ms FROM client_metrics
      WHERE kind = 'firstDrive' AND at >= ${since}`,
    [days],
  );
  return {
    shifts: shifts.rows,
    firstDriveMs: firstDrives.rows.map((row) => row.value_ms),
    partyShifts: Number(partyShifts.rows[0]!.count),
  };
}
