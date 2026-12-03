import { TICK_RATE } from "@taxiworld/shared";
import type { WorldStats } from "../protocol.ts";

export const TICK_SAMPLES = 300;
const BUDGET_MS = 1000 / TICK_RATE;

export type TickSummary = Pick<
  WorldStats,
  "tickMeanMs" | "tickP50Ms" | "tickP95Ms" | "tickMaxMs" | "overruns" | "ticksPerSecond"
>;

export class TickStats {
  private readonly startedAt = new Float64Array(TICK_SAMPLES);
  private readonly durations = new Float64Array(TICK_SAMPLES);
  private count = 0;
  private next = 0;
  private total = 0;

  record(startedAt: number, durationMs: number): void {
    if (this.count === TICK_SAMPLES) this.total -= this.durations[this.next]!;
    else this.count++;
    this.startedAt[this.next] = startedAt;
    this.durations[this.next] = durationMs;
    this.total += durationMs;
    this.next = (this.next + 1) % TICK_SAMPLES;
  }

  get meanMs(): number {
    return this.count === 0 ? 0 : this.total / this.count;
  }

  summary(): TickSummary {
    const durations = this.durations.slice(0, this.count).sort();
    return {
      tickMeanMs: this.meanMs,
      tickP50Ms: durations[Math.ceil(this.count * 0.5) - 1] ?? 0,
      tickP95Ms: durations[Math.ceil(this.count * 0.95) - 1] ?? 0,
      tickMaxMs: durations[this.count - 1] ?? 0,
      overruns: durations.filter((duration) => duration > BUDGET_MS).length,
      ticksPerSecond: this.ticksPerSecond(),
    };
  }

  private ticksPerSecond(): number {
    if (this.count < 2) return 0;
    const oldest = this.count === TICK_SAMPLES ? this.next : 0;
    const newest = (this.next - 1 + TICK_SAMPLES) % TICK_SAMPLES;
    const span = this.startedAt[newest]! - this.startedAt[oldest]!;
    return span > 0 ? ((this.count - 1) * 1000) / span : 0;
  }
}
