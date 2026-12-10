import { availableParallelism } from "node:os";
import { monitorEventLoopDelay, performance } from "node:perf_hooks";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import {
  CAR_IDS,
  CITIES,
  PERSONA_BODIES,
  dayKey,
  defaultPersona,
  encodePersona,
  TICK_RATE,
  type CityId,
} from "@taxiworld/shared";
import { CityStore } from "../src/cities/cityStore.ts";
import type { FromWorkerBatch, WorldStats } from "../src/game/host/protocol.ts";
import type { HostClient, WorldHandle } from "../src/game/host/types.ts";
import { WorkerPool, spawnWorldWorker } from "../src/game/host/workerPool.ts";
import { STALE_FRAME_MS } from "../src/http/gameSocket.ts";
import { summariseWorld, verdict } from "./workerBenchReport.ts";

const WARMUP_MS = 5_000;
const DETAILS_WAIT_MS = 15_000;
const DELAY_RESOLUTION_MS = 1;
const INPUT_VARIANTS = 64;
const INPUT_HOLD_TICKS = 60;

const numberEnv = (name: string, fallback: number) => Number(process.env[name] ?? fallback);
const WORLDS = numberEnv("WORLDS", 4);
const WORKERS = numberEnv("WORKERS", Math.min(8, Math.max(1, availableParallelism() - 1)));
const HUMANS = numberEnv("HUMANS", 100);
const BOTS = numberEnv("BOTS", 20);
const SECONDS = numberEnv("SECONDS", 60);
const BINARY = process.env.BINARY === "1";
const CITY = (process.env.CITY ?? "london") as CityId;
if (!CITIES.includes(CITY))
  throw new Error(`unknown CITY ${CITY}; try one of ${CITIES.join(", ")}`);

let seed = 7;
const random = () => {
  seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
  return seed / 2_147_483_648;
};

const inputTails = Array.from(
  { length: INPUT_VARIANTS },
  () =>
    `,"throttle":${random() < 0.85 ? 1 : -1},"steer":${(random() * 2 - 1).toFixed(3)},` +
    `"handbrake":${random() < 0.1},"nitro":${random() < 0.1}}`,
);
const USE_ITEM = '{"t":"useItem"}';

let measuring = false;
const out = { frames: 0, bytes: 0, stale: 0, bad: 0, lost: 0 };
let inputs = 0;
const windows = new Map<string, WorldStats[]>();
const worldWorker = new Map<string, number>();
const workerUtilization = new Map<number, number[]>();

function observe(index: number, batch: FromWorkerBatch): void {
  if (!measuring) return;
  for (const item of batch.items) {
    if (item.t !== "stats") continue;
    workerUtilization.set(index, [
      ...(workerUtilization.get(index) ?? []),
      item.eventLoopUtilization,
    ]);
    for (const stats of item.details ?? []) {
      worldWorker.set(stats.wid, index);
      windows.set(stats.wid, [...(windows.get(stats.wid) ?? []), stats]);
    }
  }
}

function benchClient(): HostClient {
  const count = (data: string | Uint8Array, stale: boolean) => {
    if (!measuring) return;
    out.frames++;
    out.bytes += typeof data === "string" ? Buffer.byteLength(data) : data.byteLength;
    if (stale) out.stale++;
  };
  return {
    send: (message) => count(JSON.stringify(message), false),
    sendEncoded: (data, droppable, sentAt) =>
      count(data, droppable && sentAt !== undefined && Date.now() - sentAt > STALE_FRAME_MS),
    badMessage: () => out.bad++,
    lost: () => out.lost++,
  };
}

const logger = {
  error: (details: unknown, message?: string) => console.error("error", message, details),
  warn: (details: unknown, message?: string) => console.error("warn", message, details),
  info: () => undefined,
};

const cityDirectory = fileURLToPath(new URL("../../shared/data", import.meta.url));
const pool = new WorkerPool({
  size: WORKERS,
  cityDirectory,
  cities: new CityStore(cityDirectory, logger),
  today: () => dayKey(new Date()),
  catalog: { state: () => ({ version: 0, campaigns: [] }), onChange: () => () => undefined },
  effects: {
    shifts: { record: () => undefined },
    adBonus: { save: async () => undefined },
    impressions: { record: async () => undefined },
  },
  log: { ...logger, child: () => logger },
  spawn: (index, init) => {
    const worker = spawnWorldWorker(index, init);
    worker.on("message", (batch) => observe(index, batch as FromWorkerBatch));
    return worker;
  },
});

interface Driver {
  world: WorldHandle;
  id: string;
  seq: number;
  tail: string;
  phase: number;
}

const openedAt = performance.now();
const drivers: Driver[] = [];
const worlds = Array.from({ length: WORLDS }, (_, w) => {
  const world = pool.open(`bench-${w}`, CITY, {
    day: dayKey(new Date()),
    botTarget: HUMANS + BOTS,
    adBonus: false,
    onLost: (lost, reason) => console.error(`world ${lost.id} lost: ${reason}`),
  });
  world.start();
  for (let i = 0; i < HUMANS; i++) {
    const id = `w${w}-human-${i}`;
    world.add(
      {
        id,
        name: `Driver${i}`,
        car: CAR_IDS[i % CAR_IDS.length]!,
        persona: encodePersona(defaultPersona(PERSONA_BODIES[i % PERSONA_BODIES.length]!)),
        guest: true,
        bot: false,
        platform: "web",
        body: "hackney",
        loadout: { tuning: {}, cosmetics: {} },
        passport: null,
        ...(BINARY && { binary: true }),
      },
      benchClient(),
    );
    drivers.push({ world, id, seq: 0, tail: inputTails[0]!, phase: i % INPUT_HOLD_TICKS });
  }
  return world;
});

const ready = await Promise.all(worlds.map((world) => world.ready));
if (!ready.every(Boolean)) {
  await pool.close();
  throw new Error(`only ${ready.filter(Boolean).length}/${WORLDS} worlds opened`);
}
const readyMs = performance.now() - openedAt;

let inputTick = 0;
const inputLoop = setInterval(() => {
  inputTick++;
  for (const driver of drivers) {
    if ((inputTick + driver.phase) % INPUT_HOLD_TICKS === 0) {
      driver.tail = inputTails[Math.floor(random() * INPUT_VARIANTS)]!;
      if (random() < 0.3) driver.world.handleRaw(driver.id, USE_ITEM);
    }
    driver.world.handleRaw(driver.id, `{"t":"input","seq":${++driver.seq}${driver.tail}`);
    if (measuring) inputs++;
  }
}, 1000 / TICK_RATE);

await sleep(WARMUP_MS);
const delay = monitorEventLoopDelay({ resolution: DELAY_RESOLUTION_MS });
const mainBefore = performance.eventLoopUtilization();
delay.enable();
measuring = true;
const measureStart = performance.now();
await sleep(SECONDS * 1000);
const deadline = performance.now() + DETAILS_WAIT_MS;
while (worlds.some((world) => !windows.has(world.id)) && performance.now() < deadline) {
  await sleep(250);
}
measuring = false;
const measuredS = (performance.now() - measureStart) / 1000;
delay.disable();
const mainUtilization = performance.eventLoopUtilization(mainBefore).utilization;
clearInterval(inputLoop);
await pool.close();

const summaries = worlds.flatMap((world) => {
  const samples = windows.get(world.id);
  return samples ? [summariseWorld(samples)] : [];
});
const mainDelayP99Ms = Math.max(0, delay.percentile(99) / 1e6 - DELAY_RESOLUTION_MS);
const fixed = (value: number, digits = 1) => value.toFixed(digits);
const mean = (values: readonly number[]) =>
  values.reduce((sum, value) => sum + value, 0) / values.length;

const rows = [
  ["world", "worker", "humans", "bots", "mean", "p50", "p95", "max", "ticks/s", ">33ms", "windows"],
  ...summaries.map((world) => [
    world.wid,
    String(worldWorker.get(world.wid)),
    String(world.humans),
    String(world.bots),
    fixed(world.tickMeanMs, 2),
    fixed(world.tickP50Ms, 2),
    fixed(world.tickP95Ms, 2),
    fixed(world.tickMaxMs, 2),
    fixed(world.ticksPerSecond),
    String(world.overruns),
    String(world.windows),
  ]),
];
const widths = rows[0]!.map((_, column) => Math.max(...rows.map((row) => row[column]!.length)));
const result = verdict({ expectedWorlds: WORLDS, worlds: summaries, mainDelayP99Ms });
const workerLines = [...workerUtilization.entries()]
  .sort(([a], [b]) => a - b)
  .map(([index, samples]) => {
    const hosted = [...worldWorker.values()].filter((worker) => worker === index).length;
    return `worker ${index}: ELU ${fixed(mean(samples), 2)}, ${hosted} world(s)`;
  });

console.log(
  [
    `${WORLDS} worlds × (${HUMANS} humans + ${BOTS} bots) on ${CITY}, ${WORKERS} workers, ` +
      `${fixed(measuredS)} s measured after ${WARMUP_MS / 1000} s warm-up (ready in ${Math.round(readyMs)} ms)`,
    "tick ms per world (mean/p50 averaged, p95/max worst, ticks/s lowest over 10 s windows):",
    ...rows.map((row) =>
      row
        .map((cell, column) => cell.padEnd(widths[column]!))
        .join("  ")
        .trimEnd(),
    ),
    ...workerLines,
    `main: ELU ${fixed(mainUtilization, 2)}, event-loop delay p99 ${fixed(mainDelayP99Ms)} ms`,
    `out: ${Math.round(out.frames / measuredS)} frames/s, ${fixed(out.bytes / measuredS / 1e6, 2)} MB/s, ` +
      `${out.stale} stale (> ${STALE_FRAME_MS} ms) frames, ${out.bad} bad, ${out.lost} lost`,
    `in: ${Math.round(inputs / measuredS)} inputs/s`,
    `verdict: ${result}`,
  ].join("\n"),
);
process.exitCode = result === "OK" ? 0 : 1;
