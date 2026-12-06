import { describe, expect, it } from "vitest";
import { formatSummary, FrameStats } from "./crowdStats.ts";

function steady(stats: FrameStats, frames: number, ms: number, start = 0): number {
  let at = start;
  for (let i = 0; i < frames; i += 1) {
    at += ms;
    stats.record(at, ms);
  }
  return at;
}

describe("FrameStats", () => {
  it("reports zero without samples", () => {
    const stats = new FrameStats();
    expect([stats.fps1s, stats.fps10s, stats.p95Ms]).toEqual([0, 0, 0]);
  });

  it("derives fps from the frame times", () => {
    const stats = new FrameStats();
    steady(stats, 300, 20);
    expect(stats.fps1s).toBeCloseTo(50, 5);
    expect(stats.fps10s).toBeCloseTo(50, 5);
  });

  it("favours recent frames in the 1 s mean", () => {
    const stats = new FrameStats();
    const end = steady(stats, 200, 50);
    steady(stats, 100, 10, end);
    expect(stats.fps1s).toBeCloseTo(100, 5);
    expect(stats.fps10s).toBeLessThan(stats.fps1s);
  });

  it("forgets frames older than ten seconds", () => {
    const stats = new FrameStats();
    const end = steady(stats, 100, 100);
    steady(stats, 700, 16, end);
    expect(stats.fps10s).toBeCloseTo(1000 / 16, 5);
  });

  it("takes p95 by nearest rank", () => {
    const stats = new FrameStats();
    for (let i = 1; i <= 100; i += 1) stats.record(i, i);
    expect(stats.p95Ms).toBe(95);
  });

  it("shows a lone slow frame as p95", () => {
    const stats = new FrameStats();
    steady(stats, 9, 16);
    stats.record(1000, 120);
    expect(stats.p95Ms).toBe(120);
  });

  it("starts over after reset", () => {
    const stats = new FrameStats();
    steady(stats, 50, 16);
    stats.reset();
    expect([stats.fps1s, stats.fps10s, stats.p95Ms]).toEqual([0, 0, 0]);
  });
});

describe("formatSummary", () => {
  it("joins key=value pairs on one line", () => {
    expect(
      formatSummary([
        ["variant", "morph"],
        ["count", 160],
      ]),
    ).toBe("variant=morph count=160");
  });

  it("quotes values with spaces", () => {
    expect(formatSummary([["gpu", "Adreno (TM) 710"]])).toBe('gpu="Adreno (TM) 710"');
  });

  it("writes booleans as yes or no", () => {
    expect(
      formatSummary([
        ["multi_draw", true],
        ["float_linear", false],
      ]),
    ).toBe("multi_draw=yes float_linear=no");
  });

  it("escapes embedded quotes", () => {
    expect(formatSummary([["gpu", 'a "b"']])).toBe('gpu="a \\"b\\""');
  });
});
