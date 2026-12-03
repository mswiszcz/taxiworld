import { describe, expect, it } from "vitest";
import type { WorldStats } from "../src/game/host/protocol.ts";
import { summariseWorld, verdict, type WorldSummary } from "./workerBenchReport.ts";

function window(overrides: Partial<WorldStats> = {}): WorldStats {
  return {
    wid: "w0",
    city: "london",
    humans: 100,
    bots: 20,
    tickMeanMs: 6,
    tickP50Ms: 5,
    tickP95Ms: 10,
    tickMaxMs: 14,
    overruns: 0,
    ticksPerSecond: 30,
    ...overrides,
  };
}

function healthy(wid: string, overrides: Partial<WorldSummary> = {}): WorldSummary {
  return { ...summariseWorld([window({ wid })]), ...overrides };
}

describe("summariseWorld", () => {
  it("keeps the worst window of each limit", () => {
    const summary = summariseWorld([
      window({ tickMeanMs: 4, tickP50Ms: 3, tickP95Ms: 12, tickMaxMs: 40, overruns: 2 }),
      window({ tickMeanMs: 8, tickP50Ms: 7, tickP95Ms: 9, ticksPerSecond: 29, overruns: 1 }),
    ]);
    expect(summary).toEqual({
      wid: "w0",
      humans: 100,
      bots: 20,
      tickMeanMs: 6,
      tickP50Ms: 5,
      tickP95Ms: 12,
      tickMaxMs: 40,
      overruns: 3,
      ticksPerSecond: 29,
      windows: 2,
    });
  });

  it("takes the population from the last window", () => {
    expect(summariseWorld([window({ humans: 3 }), window({ humans: 7 })]).humans).toBe(7);
  });

  describe("without windows", () => {
    it("throws", () => {
      expect(() => summariseWorld([])).toThrow("no stats windows");
    });
  });
});

describe("verdict", () => {
  const worlds = [healthy("w0"), healthy("w1")];

  it("passes worlds within budget", () => {
    expect(verdict({ expectedWorlds: 2, worlds, mainDelayP99Ms: 19.9 })).toBe("OK");
  });

  it("passes the rate at its floor", () => {
    const atFloor = [healthy("w0", { ticksPerSecond: 29.5 })];
    expect(verdict({ expectedWorlds: 1, worlds: atFloor, mainDelayP99Ms: 1 })).toBe("OK");
  });

  describe("when a world misses its limits", () => {
    it("names the slow tick and the rate", () => {
      const slow = [healthy("w0"), healthy("w1", { tickP95Ms: 25, ticksPerSecond: 28.2 })];
      expect(verdict({ expectedWorlds: 2, worlds: slow, mainDelayP99Ms: 1 })).toBe(
        "OVER BUDGET: w1 tick p95 25.0 ms ≥ 25; w1 28.2 ticks/s < 29.5",
      );
    });
  });

  describe("when main lags", () => {
    it("names the event-loop delay", () => {
      expect(verdict({ expectedWorlds: 2, worlds, mainDelayP99Ms: 20 })).toBe(
        "OVER BUDGET: main delay p99 20.0 ms ≥ 20",
      );
    });
  });

  describe("when worlds are missing", () => {
    it("counts the silent ones", () => {
      expect(verdict({ expectedWorlds: 3, worlds, mainDelayP99Ms: 1 })).toBe(
        "OVER BUDGET: only 2/3 worlds reported stats",
      );
    });
  });
});
