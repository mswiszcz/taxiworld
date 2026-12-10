import { monitorEventLoopDelay, performance } from "node:perf_hooks";
import type { FastifyBaseLogger } from "fastify";
import type { WorldStats } from "./protocol.ts";

export const SUMMARY_INTERVAL_MS = 60_000;
export const WARN_INTERVAL_MS = 60_000;
export const WARN_TICK_P95_MS = 25;
export const WARN_TICKS_PER_SECOND = 29;
export const WARN_MAIN_DELAY_P99_MS = 20;
const DELAY_RESOLUTION_MS = 1;

export interface MainLoopSample {
  eventLoopUtilization: number;
  delayP99Ms: number;
}

export interface MainLoopProbe {
  sample(): MainLoopSample;
  stop(): void;
}

export interface FrameMetrics {
  staleFrame(): void;
}

export interface WorkerSnapshot {
  worker: number;
  alive: boolean;
  worlds: number;
  eventLoopUtilization: number | null;
  details: readonly WorldStats[];
}

export interface PoolMetricsDeps {
  log: Pick<FastifyBaseLogger, "info" | "warn">;
  workers: () => WorkerSnapshot[];
  mainLoop?: MainLoopProbe;
}

export function mainLoopProbe(): MainLoopProbe {
  const delay = monitorEventLoopDelay({ resolution: DELAY_RESOLUTION_MS });
  delay.enable();
  let last = performance.eventLoopUtilization();
  return {
    sample() {
      const now = performance.eventLoopUtilization();
      const eventLoopUtilization = performance.eventLoopUtilization(now, last).utilization;
      last = now;
      const delayP99Ms =
        delay.count > 0 ? Math.max(0, delay.percentile(99) / 1e6 - DELAY_RESOLUTION_MS) : 0;
      delay.reset();
      return { eventLoopUtilization, delayP99Ms };
    },
    stop: () => delay.disable(),
  };
}

export class PoolMetrics implements FrameMetrics {
  private staleDrops = 0;
  private totalStaleDrops = 0;
  private lastMain: MainLoopSample = { eventLoopUtilization: 0, delayP99Ms: 0 };
  private readonly warnedAt = new Map<string, number>();
  private readonly mainLoop: MainLoopProbe;
  private readonly timer: NodeJS.Timeout;

  constructor(private readonly deps: PoolMetricsDeps) {
    this.mainLoop = deps.mainLoop ?? mainLoopProbe();
    this.timer = setInterval(() => this.summarize(), SUMMARY_INTERVAL_MS);
    this.timer.unref();
  }

  staleFrame(): void {
    this.staleDrops++;
    this.totalStaleDrops++;
  }

  inspect(worker: number, details: readonly WorldStats[]): void {
    for (const { wid, city, tickP95Ms, ticksPerSecond } of details) {
      if (tickP95Ms > WARN_TICK_P95_MS) {
        this.warn(`p95:${wid}`, { worker, wid, city, tickP95Ms }, "world tick p95 over budget");
      }
      if (ticksPerSecond > 0 && ticksPerSecond < WARN_TICKS_PER_SECOND) {
        this.warn(`rate:${wid}`, { worker, wid, city, ticksPerSecond }, "world tick rate too low");
      }
    }
  }

  stop(): void {
    clearInterval(this.timer);
    this.mainLoop.stop();
  }

  snapshot() {
    return {
      main: this.lastMain,
      totalStaleDrops: this.totalStaleDrops,
      workers: this.deps.workers(),
    };
  }

  private summarize(): void {
    this.lastMain = this.mainLoop.sample();
    const main = { ...this.lastMain, staleDrops: this.staleDrops };
    this.staleDrops = 0;
    const workers = this.deps.workers();
    this.deps.log.info(
      {
        workers: workers.map(({ worker, alive, worlds, eventLoopUtilization, details }) => ({
          worker,
          alive,
          worlds,
          humans: details.reduce((sum, world) => sum + world.humans, 0),
          eventLoopUtilization,
        })),
        worlds: workers.flatMap(({ worker, details }) =>
          details.map((world) => ({ worker, ...world })),
        ),
        main,
      },
      "world pool summary",
    );
    if (main.delayP99Ms > WARN_MAIN_DELAY_P99_MS) {
      this.warn("main:delay", { delayP99Ms: main.delayP99Ms }, "main event loop delayed");
    }
    this.forgetOldWarnings();
  }

  private warn(key: string, details: Record<string, unknown>, message: string): void {
    const now = Date.now();
    const last = this.warnedAt.get(key);
    if (last !== undefined && now - last < WARN_INTERVAL_MS) return;
    this.warnedAt.set(key, now);
    this.deps.log.warn(details, message);
  }

  private forgetOldWarnings(): void {
    const now = Date.now();
    for (const [key, at] of this.warnedAt)
      if (now - at >= WARN_INTERVAL_MS) this.warnedAt.delete(key);
  }
}
