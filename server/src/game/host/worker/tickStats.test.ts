import { TICK_RATE } from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import { TICK_SAMPLES, TickStats } from "./tickStats.ts";

const tickMs = 1000 / TICK_RATE;

function recorded(durations: readonly number[], spacingMs = tickMs) {
  const stats = new TickStats();
  durations.forEach((duration, index) => stats.record(index * spacingMs, duration));
  return stats;
}

describe("TickStats", () => {
  describe("without ticks", () => {
    it("reports zeros", () => {
      expect(new TickStats().summary()).toEqual({
        tickMeanMs: 0,
        tickP50Ms: 0,
        tickP95Ms: 0,
        tickMaxMs: 0,
        overruns: 0,
        ticksPerSecond: 0,
      });
    });
  });

  describe("with a hundred ticks", () => {
    const durations = Array.from({ length: 100 }, (_, index) => index + 1);

    it("summarises the durations", () => {
      expect(recorded(durations).summary()).toMatchObject({
        tickMeanMs: 50.5,
        tickP50Ms: 50,
        tickP95Ms: 95,
        tickMaxMs: 100,
      });
    });

    it("counts ticks over budget", () => {
      expect(recorded(durations).summary().overruns).toBe(100 - Math.floor(tickMs));
    });
  });

  it("measures the achieved rate", () => {
    expect(recorded(Array(61).fill(1), 50).summary().ticksPerSecond).toBeCloseTo(20);
    expect(recorded(Array(31).fill(1)).summary().ticksPerSecond).toBeCloseTo(TICK_RATE);
  });

  describe("when the ring wraps", () => {
    it("keeps only the latest ticks", () => {
      const stats = recorded([...Array(TICK_SAMPLES).fill(80), ...Array(TICK_SAMPLES).fill(2)]);
      expect(stats.summary()).toMatchObject({ tickMeanMs: 2, tickMaxMs: 2, overruns: 0 });
      expect(stats.summary().ticksPerSecond).toBeCloseTo(TICK_RATE);
    });
  });
});
