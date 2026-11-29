import { parseArgs } from "node:util";
import pg from "pg";
import { formatReport, loadMetrics, summarize } from "../src/metrics/report.ts";

const MIN_DAYS = 1;
const MAX_DAYS = 365;
const DEFAULT_DAYS = 7;

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function parseDays(raw: string): number {
  const days = Number(raw);
  if (!/^\d+$/.test(raw) || days < MIN_DAYS || days > MAX_DAYS) {
    fail(`--days must be an integer between ${MIN_DAYS} and ${MAX_DAYS}, got "${raw}"`);
  }
  return days;
}

const { values } = parseArgs({
  options: { days: { type: "string", default: String(DEFAULT_DAYS) } },
});
const days = parseDays(values.days);

const connectionString = process.env.DATABASE_URL;
if (!connectionString) fail("DATABASE_URL is not set");

const pool = new pg.Pool({ connectionString });
try {
  const { shifts, firstDriveMs, partyShifts } = await loadMetrics(pool, days);
  console.log(formatReport(summarize(shifts, firstDriveMs, partyShifts), days));
} finally {
  await pool.end();
}
