const WINDOW_MS = 10_000;
const SHORT_WINDOW_MS = 1_000;
const P95 = 0.95;

interface FrameSample {
  at: number;
  ms: number;
}

export class FrameStats {
  private samples: FrameSample[] = [];

  record(at: number, ms: number): void {
    this.samples.push({ at, ms });
    const oldest = at - WINDOW_MS;
    let stale = 0;
    while (stale < this.samples.length && this.samples[stale]!.at <= oldest) stale += 1;
    if (stale > 0) this.samples.splice(0, stale);
  }

  reset(): void {
    this.samples = [];
  }

  get fps1s(): number {
    return this.fpsOver(SHORT_WINDOW_MS);
  }

  get fps10s(): number {
    return this.fpsOver(WINDOW_MS);
  }

  get p95Ms(): number {
    if (this.samples.length === 0) return 0;
    const sorted = this.samples.map((sample) => sample.ms).sort((a, b) => a - b);
    return sorted[Math.ceil(P95 * sorted.length) - 1]!;
  }

  private fpsOver(windowMs: number): number {
    const latest = this.samples.at(-1);
    if (!latest) return 0;
    const recent = this.samples.filter((sample) => sample.at > latest.at - windowMs);
    const total = recent.reduce((sum, sample) => sum + sample.ms, 0);
    return total > 0 ? (recent.length * 1000) / total : 0;
  }
}

export type SummaryEntry = readonly [key: string, value: string | number | boolean];

export function formatSummary(entries: readonly SummaryEntry[]): string {
  return entries
    .map(([key, value]) => {
      const text = typeof value === "boolean" ? (value ? "yes" : "no") : String(value);
      return `${key}=${/[\s"]/.test(text) ? JSON.stringify(text) : text}`;
    })
    .join(" ");
}
