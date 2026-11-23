import { describe, expect, it } from "vitest";
import { formatReport, summarize, type ShiftMetricRow } from "./report.ts";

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

  it("rounds values to two decimals", () => {
    const output = formatReport(summarize([shift({ sessionShift: 2 }), shift(), shift()], []), 7);
    expect(output).toContain("0.33");
  });
});
