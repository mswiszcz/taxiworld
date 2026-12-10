import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { startTestDatabase, type TestDatabase } from "../test/database.ts";
import {
  formatReport,
  loadMetrics,
  summarize,
  summarizeFull,
  type ShiftMetricRow,
} from "./report.ts";

function shift(overrides: Partial<ShiftMetricRow> = {}): ShiftMetricRow {
  return {
    sessionShift: 1,
    durationSeconds: 600,
    fares: 0,
    poaches: 0,
    tips: 0,
    carryingSeconds: 0,
    contestedPickups: 0,
    crowdAvg: 0,
    ...overrides,
  };
}

describe("summarize", () => {
  it("returns zero counts and null rates for empty input", () => {
    expect(summarize([], [])).toEqual({
      shifts: 0,
      sessions: 0,
      partyShifts: 0,
      firstDriveMedianMs: null,
      firstDriveP90Ms: null,
      contestedPerShift: null,
      tipsPerCarryingMinute: null,
      nextShiftRate: null,
      crowdAvg: null,
    });
  });

  it("counts sessions as shifts numbered one", () => {
    const shifts = [
      shift({ sessionShift: 1 }),
      shift({ sessionShift: 2 }),
      shift({ sessionShift: 1 }),
    ];
    expect(summarize(shifts, []).sessions).toBe(2);
  });

  it("computes next-shift rate from sessions and shifts", () => {
    const shifts = [
      shift({ sessionShift: 1 }),
      shift({ sessionShift: 2 }),
      shift({ sessionShift: 3 }),
      shift({ sessionShift: 1 }),
    ];
    const report = summarize(shifts, []);
    expect(report.nextShiftRate).toBe(0.5);
  });

  it("computes tips per carrying minute across shifts", () => {
    const shifts = [
      shift({ tips: 4, carryingSeconds: 60 }),
      shift({ tips: 2, carryingSeconds: 120 }),
    ];
    expect(summarize(shifts, []).tipsPerCarryingMinute).toBe(2);
  });

  it("returns null tips per minute without carrying time", () => {
    expect(
      summarize([shift({ tips: 3, carryingSeconds: 0 })], []).tipsPerCarryingMinute,
    ).toBeNull();
  });

  it("counts poaches as contested pickups", () => {
    const shifts = [
      shift({ contestedPickups: 2, poaches: 1 }),
      shift({ contestedPickups: 1, poaches: 0 }),
    ];
    expect(summarize(shifts, []).contestedPerShift).toBe(2);
  });

  it("takes the nearest-rank percentile of an odd count", () => {
    const report = summarize([], [300, 100, 200]);
    expect(report.firstDriveMedianMs).toBe(200);
    expect(report.firstDriveP90Ms).toBe(300);
  });

  it("takes the nearest-rank percentile of an even count", () => {
    const report = summarize([], [4000, 1000, 3000, 2000]);
    expect(report.firstDriveMedianMs).toBe(2000);
    expect(report.firstDriveP90Ms).toBe(4000);
  });

  it("averages crowd density across shifts", () => {
    const shifts = [shift({ crowdAvg: 2 }), shift({ crowdAvg: 4 })];
    expect(summarize(shifts, []).crowdAvg).toBe(3);
  });
});

describe("formatReport", () => {
  const signals = [
    "Time to first drive (median)",
    "Time to first drive (p90)",
    "Contested per shift",
    "Tips per carrying minute",
    "Next-shift rate",
    "Crowd density",
  ];

  it("names every signal in the table", () => {
    const output = formatReport(summarize([], []), 7);
    for (const signal of signals) expect(output).toContain(signal);
  });

  it("shows n/a for null signals", () => {
    const output = formatReport(summarize([], []), 7);
    expect(output.match(/n\/a/g)).toHaveLength(signals.length);
  });

  it("states the first-drive target", () => {
    expect(formatReport(summarize([], []), 7)).toContain("≤ 5000 ms");
  });

  it("counts party shifts apart", () => {
    const output = formatReport(summarize([shift()], [], 4), 7);
    expect(output).toContain(
      "Metrics, last 7 day(s): 1 shifts, 1 sessions, 4 party shifts (excluded)",
    );
  });

  it("rounds values to two decimals", () => {
    const output = formatReport(summarize([shift({ sessionShift: 2 }), shift(), shift()], []), 7);
    expect(output).toContain("0.33");
  });
});

describe("loadMetrics", () => {
  let database: TestDatabase;

  beforeAll(async () => {
    database = await startTestDatabase();
  });
  afterAll(async () => database.stop());
  beforeEach(async () => {
    await database.reset();
  });

  async function insertShift(sessionShift: number, party: boolean): Promise<void> {
    await database.pool.query(
      `INSERT INTO shift_metrics (owner_id, guest, city, session_shift, duration_seconds, money, fares,
         poaches, tips, tip_money, carrying_seconds, contested_pickups, crowd_avg, party)
       VALUES ('owner', false, 'london', $1, 180, 10, 1, 0, 0, 0, 0, 0, 0, $2)`,
      [sessionShift, party],
    );
  }

  describe("when party shifts are recorded", () => {
    beforeEach(async () => {
      await insertShift(1, false);
      await insertShift(2, true);
      await insertShift(3, true);
    });

    it("excludes them from shifts", async () => {
      const { shifts } = await loadMetrics(database.pool, 7);
      expect(shifts).toHaveLength(1);
    });

    it("counts them as party shifts", async () => {
      const { partyShifts } = await loadMetrics(database.pool, 7);
      expect(partyShifts).toBe(2);
    });
  });

  describe("without party shifts", () => {
    it("counts none", async () => {
      await insertShift(1, false);
      const { partyShifts } = await loadMetrics(database.pool, 7);
      expect(partyShifts).toBe(0);
    });
  });

  it("loads quality breakdown, rookie conversions, rewarded ads, and D1/D7 cohorts from Postgres", async () => {
    const dayAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
    await database.pool.query(
      `INSERT INTO shift_metrics (owner_id, guest, city, session_shift, duration_seconds, money, fares,
         poaches, tips, tip_money, carrying_seconds, contested_pickups, crowd_avg, party, played_at)
       VALUES
         ('u-d1', false, 'london', 1, 200, 50, 2, 0, 1, 2, 60, 0, 2, false, $1),
         ('u-d1', false, 'london', 1, 210, 60, 2, 0, 1, 2, 60, 0, 2, false, $2),
         ('u-d7', false, 'london', 1, 180, 40, 1, 0, 0, 0, 30, 0, 1, false, $3),
         ('u-d7', false, 'london', 2, 180, 45, 2, 0, 0, 0, 30, 0, 1, false, $4)`,
      [dayAgo(2), dayAgo(1), dayAgo(8), dayAgo(1)],
    );
    await database.pool.query(
      `INSERT INTO client_metrics (owner_id, guest, kind, value_ms, meta)
       VALUES
         ('u-d1', false, 'firstDrive', 3100, 'low'),
         ('u-d1', false, 'rookieToLive', 3100, 'low'),
         ('u-d7', false, 'firstDrive', 4200, 'desktop'),
         ('u-d1', false, 'ad:podiumBoost', 100, null),
         ('u-d7', false, 'ad:wheel', 0, null)`,
    );

    const loaded = await loadMetrics(database.pool, 14);
    const full = summarizeFull(loaded);

    expect(full.firstDriveByQuality.low).toEqual({ count: 1, p50Ms: 3100, p95Ms: 3100 });
    expect(full.firstDriveByQuality.desktop).toEqual({ count: 1, p50Ms: 4200, p95Ms: 4200 });
    expect(full.rookieToLiveCount).toBe(1);
    expect(full.rewardedAdsTotal).toBe(2);
    expect(full.rewardedAds.podiumBoost).toBe(1);
    expect(full.rewardedAds.wheel).toBe(1);
    expect(full.d1Eligible).toBe(2);
    expect(full.d1Retention).toBe(50);
    expect(full.d7Eligible).toBe(1);
    expect(full.d7Retention).toBe(100);
  });
});

describe("summarizeFull", () => {
  it("computes session playtime buckets, Shift 1->2 rate, quality p95, and ads/session", () => {
    const report = summarizeFull({
      shifts: [
        shift({
          ownerId: "a",
          sessionShift: 1,
          durationSeconds: 180,
          playedAt: "2026-12-09T10:00:00Z",
        }),
        shift({
          ownerId: "a",
          sessionShift: 2,
          durationSeconds: 450,
          playedAt: "2026-12-09T10:05:00Z",
        }),
        shift({
          ownerId: "b",
          sessionShift: 1,
          durationSeconds: 120,
          playedAt: "2026-12-09T11:00:00Z",
        }),
      ],
      firstDriveSamples: [
        { ms: 2000, quality: "low" },
        { ms: 4000, quality: "low" },
        { ms: 6000, quality: "desktop" },
      ],
      rookieToLiveCount: 2,
      rewardedAds: { podiumBoost: 2, testDrive: 1 },
    });

    expect(report.sessions).toBe(2);
    expect(report.avgSessionSeconds).toBe(375);
    expect(report.medianSessionSeconds).toBe(120);
    expect(report.pctSessionsOver3Min).toBe(50);
    expect(report.pctSessionsOver10Min).toBe(50);
    expect(report.shift1To2Rate).toBe(50);
    expect(report.firstDriveP95Ms).toBe(6000);
    expect(report.firstDriveByQuality.low).toEqual({ count: 2, p50Ms: 2000, p95Ms: 4000 });
    expect(report.rookieToLiveCount).toBe(2);
    expect(report.rewardedAdsTotal).toBe(3);
    expect(report.rewardedAdsPerSession).toBe(1.5);

    const rendered = formatReport(report, 7);
    expect(rendered).toContain("Avg session playtime");
    expect(rendered).toContain("Sessions >= 3 min");
    expect(rendered).toContain("Rookie -> Live conversions");
    expect(rendered).toContain("Rewarded ads / session");
  });
});
