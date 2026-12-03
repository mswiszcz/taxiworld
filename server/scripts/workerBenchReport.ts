import type { WorldStats } from "../src/game/host/protocol.ts";

export const BUDGET = { tickP95Ms: 25, ticksPerSecond: 29.5, mainDelayP99Ms: 20 };

export type WorldSummary = Omit<WorldStats, "city"> & { windows: number };

export function summariseWorld(windows: readonly WorldStats[]): WorldSummary {
  const last = windows.at(-1);
  if (!last) throw new Error("no stats windows to summarise");
  const average = (pick: (stats: WorldStats) => number) =>
    windows.reduce((sum, stats) => sum + pick(stats), 0) / windows.length;
  return {
    wid: last.wid,
    humans: last.humans,
    bots: last.bots,
    tickMeanMs: average((stats) => stats.tickMeanMs),
    tickP50Ms: average((stats) => stats.tickP50Ms),
    tickP95Ms: Math.max(...windows.map((stats) => stats.tickP95Ms)),
    tickMaxMs: Math.max(...windows.map((stats) => stats.tickMaxMs)),
    overruns: windows.reduce((sum, stats) => sum + stats.overruns, 0),
    ticksPerSecond: Math.min(...windows.map((stats) => stats.ticksPerSecond)),
    windows: windows.length,
  };
}

export interface VerdictInput {
  expectedWorlds: number;
  worlds: readonly WorldSummary[];
  mainDelayP99Ms: number;
}

export function verdict({ expectedWorlds, worlds, mainDelayP99Ms }: VerdictInput): string {
  const reasons: string[] = [];
  if (worlds.length < expectedWorlds) {
    reasons.push(`only ${worlds.length}/${expectedWorlds} worlds reported stats`);
  }
  for (const world of worlds) {
    if (world.tickP95Ms >= BUDGET.tickP95Ms) {
      reasons.push(`${world.wid} tick p95 ${world.tickP95Ms.toFixed(1)} ms ≥ ${BUDGET.tickP95Ms}`);
    }
    if (world.ticksPerSecond < BUDGET.ticksPerSecond) {
      reasons.push(
        `${world.wid} ${world.ticksPerSecond.toFixed(1)} ticks/s < ${BUDGET.ticksPerSecond}`,
      );
    }
  }
  if (mainDelayP99Ms >= BUDGET.mainDelayP99Ms) {
    reasons.push(`main delay p99 ${mainDelayP99Ms.toFixed(1)} ms ≥ ${BUDGET.mainDelayP99Ms}`);
  }
  return reasons.length === 0 ? "OK" : `OVER BUDGET: ${reasons.join("; ")}`;
}
