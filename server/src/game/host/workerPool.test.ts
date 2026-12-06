import { EventEmitter } from "node:events";
import { MessageChannel, type MessagePort } from "node:worker_threads";
import type { CityEvent, CityId, ServerMessage } from "@taxiworld/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CatalogState } from "../../ads/catalog.ts";
import { cityDirectoryWithFixture } from "../../test/app.ts";
import {
  SOUTH_ROAD_Y,
  TEST_DAY,
  TEST_YESTERDAY,
  profileFor,
  stretchEvent,
} from "../../test/fixtures.ts";
import { hostRecorder } from "../../test/host.ts";
import type { ShiftOutcome } from "../progress.ts";
import type {
  FromWorkerItem,
  ToWorkerBatch,
  ToWorkerItem,
  WorkerInit,
  WorldLoad,
  WorldStats,
} from "./protocol.ts";
import {
  SUMMARY_INTERVAL_MS,
  WARN_INTERVAL_MS,
  WARN_MAIN_DELAY_P99_MS,
  WARN_TICK_P95_MS,
  WARN_TICKS_PER_SECOND,
  type MainLoopSample,
} from "./poolMetrics.ts";
import type { HostedWorldOptions } from "./types.ts";
import { runWorldWorker } from "./worker/runWorldWorker.ts";
import {
  DRAIN_TIMEOUT_MS,
  HEARTBEAT_TIMEOUT_MS,
  RESTART_BACKOFF_MS,
  RESTART_LIMIT,
  RESTART_WINDOW_MS,
  WorkerPool,
  type WorkerLike,
} from "./workerPool.ts";

const quiet: HostedWorldOptions = { day: TEST_DAY, botTarget: 0, adBonus: false };
const EMPTY_CATALOG: CatalogState = { version: 0, campaigns: [] };

let ports: MessagePort[] = [];
let pools: WorkerPool[] = [];

class ThreadlessWorker extends EventEmitter implements WorkerLike {
  readonly items: ToWorkerItem[] = [];
  readonly terminate = vi.fn(async () => {
    this.port.close();
    queueMicrotask(() => this.emit("exit", 1));
    return 1;
  });
  private readonly port: MessagePort;
  private hung = false;
  private stalled: unknown[] | null = null;

  constructor(
    readonly init: WorkerInit,
    private readonly onShutdown?: (worker: ThreadlessWorker) => void,
  ) {
    super();
    const { port1, port2 } = new MessageChannel();
    ports.push(port1, port2);
    runWorldWorker(port1, init);
    port2.on("message", (batch) => {
      if (this.hung) return;
      if (this.stalled) this.stalled.push(batch);
      else this.emit("message", batch);
    });
    this.port = port2;
  }

  postMessage(value: unknown): void {
    const { items } = value as ToWorkerBatch;
    this.items.push(...items);
    this.port.postMessage(value);
    if (items.some((item) => item.t === "shutdown")) this.onShutdown?.(this);
  }

  hang(): void {
    this.hung = true;
  }

  stall(): void {
    this.stalled = [];
  }

  resume(): void {
    const batches = this.stalled ?? [];
    this.stalled = null;
    for (const batch of batches) this.emit("message", batch);
  }

  reply(...items: FromWorkerItem[]): void {
    this.emit("message", { t: "batch", sentAt: Date.now(), items });
  }

  stats(...worlds: WorldLoad[]): void {
    this.reply({ t: "stats", eventLoopUtilization: 0, worlds });
  }

  details(eventLoopUtilization: number, ...details: WorldStats[]): void {
    this.reply({ t: "stats", eventLoopUtilization, worlds: details, details });
  }

  sent(): ToWorkerItem["t"][] {
    return this.items.map((item) => item.t).filter((t) => t !== "prewarm");
  }

  created(): string[] {
    return this.items.flatMap((item) => (item.t === "create" ? [item.wid] : []));
  }
}

beforeEach(() =>
  vi.useFakeTimers({
    toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"],
  }),
);
afterEach(async () => {
  const closing = Promise.all(pools.map((pool) => pool.close()));
  await vi.advanceTimersByTimeAsync(DRAIN_TIMEOUT_MS);
  await closing;
  for (const port of ports) port.close();
  pools = [];
  ports = [];
  vi.useRealTimers();
});

async function startPool({
  size = 1,
  onShutdown,
}: { size?: number; onShutdown?: (worker: ThreadlessWorker) => void } = {}) {
  const spawned: ThreadlessWorker[][] = Array.from({ length: size }, () => []);
  let catalogState = EMPTY_CATALOG;
  let catalogListener: ((state: CatalogState) => void) | null = null;
  const log = { error: vi.fn(), warn: vi.fn(), info: vi.fn() };
  const poolLog = { warn: vi.fn(), info: vi.fn() };
  const mainLoop = {
    current: { eventLoopUtilization: 0.25, delayP99Ms: 3 } as MainLoopSample,
    sample: () => mainLoop.current,
    stop: vi.fn(),
  };
  const effects = {
    shifts: { record: vi.fn() },
    adBonus: { save: vi.fn(async () => undefined) },
    impressions: { record: vi.fn(async () => undefined) },
  };
  const cities = {
    load: async (id: CityId) => (id === "london" ? { json: "{}", etag: '"x"' } : null),
    events: vi.fn(async (id: CityId, day: string) =>
      id === "london" ? { day, events: [] as CityEvent[] } : null,
    ),
  };
  const pool = new WorkerPool({
    size,
    cityDirectory: await cityDirectoryWithFixture(),
    cities,
    today: () => TEST_DAY,
    catalog: {
      state: () => catalogState,
      onChange: (listener) => {
        catalogListener = listener;
        return () => (catalogListener = null);
      },
    },
    effects,
    log: { child: () => log, ...poolLog },
    mainLoop,
    spawn: (index, init) => {
      const worker = new ThreadlessWorker(init, onShutdown);
      spawned[index]!.push(worker);
      return worker;
    },
  });
  pools.push(pool);
  const current = (index = 0) => spawned[index]!.at(-1)!;
  function changeCatalog(state: CatalogState) {
    catalogState = state;
    catalogListener?.(state);
  }
  return { pool, spawned, current, cities, log, poolLog, mainLoop, effects, changeCatalog };
}

function flushed() {
  return new Promise((resolve) => setImmediate(resolve));
}

function worldStats(overrides: Partial<WorldStats> = {}): WorldStats {
  return {
    wid: "w",
    city: "london",
    humans: 0,
    bots: 0,
    tickMeanMs: 4,
    tickP50Ms: 4,
    tickP95Ms: 6,
    tickMaxMs: 9,
    overruns: 0,
    ticksPerSecond: 30,
    ...overrides,
  };
}

async function join(world: ReturnType<WorkerPool["open"]>, id = "a") {
  const recorder = hostRecorder();
  world.add(profileFor(id), recorder.client);
  await vi.waitFor(() =>
    expect(recorder.messages.some((message: ServerMessage) => message.t === "welcome")).toBe(true),
  );
  return recorder;
}

describe("WorkerPool", () => {
  describe("when opening a world", () => {
    it("welcomes a client through its worker", async () => {
      const { pool } = await startPool();
      const world = pool.open("w", "london", quiet);
      await join(world);
      expect(await world.ready).toBe(true);
    });

    it("spreads fresh worlds across workers", async () => {
      const { pool, current } = await startPool({ size: 2 });
      for (const id of ["a", "b", "c"]) pool.open(id, "london", quiet);
      await flushed();
      expect(current(0).created()).toEqual(["a", "c"]);
      expect(current(1).created()).toEqual(["b"]);
    });

    it("picks the worker with the lowest tick load", async () => {
      const { pool, current } = await startPool({ size: 2 });
      pool.open("a", "london", quiet);
      pool.open("b", "london", quiet);
      current(0).stats({ wid: "a", tickMeanMs: 9 });
      current(1).stats({ wid: "b", tickMeanMs: 1 });
      pool.open("c", "london", quiet);
      pool.open("d", "london", quiet);
      await flushed();
      expect(current(1).created()).toEqual(["b", "c", "d"]);
    });

    it("passes the city directory and catalog", async () => {
      const { current } = await startPool();
      expect(current().init).toEqual({
        cityDirectory: await cityDirectoryWithFixture(),
        catalog: EMPTY_CATALOG,
      });
    });

    it("sends the day's events with the create", async () => {
      const { pool, current, cities } = await startPool();
      const events = [stretchEvent("protest", [-14, SOUTH_ROAD_Y], [14, SOUTH_ROAD_Y])];
      cities.events.mockResolvedValueOnce({ day: TEST_YESTERDAY, events });
      pool.open("w", "london", { ...quiet, day: TEST_YESTERDAY });
      await vi.waitFor(() => expect(current().created()).toEqual(["w"]));
      expect(current().items).toContainEqual(expect.objectContaining({ t: "create", events }));
      expect(cities.events).toHaveBeenCalledWith("london", TEST_YESTERDAY);
    });

    it("prewarms today's cities with their events", async () => {
      const { current } = await startPool();
      await vi.waitFor(() =>
        expect(current().items).toContainEqual({
          t: "prewarm",
          city: "london",
          day: TEST_DAY,
          events: [],
        }),
      );
      expect(current().items.filter((item) => item.t === "prewarm")).toHaveLength(1);
    });

    describe("without the day's events", () => {
      it("loses the world as unavailable", async () => {
        const { pool, current, cities } = await startPool();
        cities.events.mockResolvedValueOnce(null);
        const onLost = vi.fn();
        const world = pool.open("w", "london", { ...quiet, onLost });
        expect(await world.ready).toBe(false);
        expect(onLost).toHaveBeenCalledWith(world, "unavailable");
        await flushed();
        expect(current().created()).toEqual([]);
      });
    });

    it("welcomes with the world's day", async () => {
      const { pool } = await startPool();
      const world = pool.open("w", "london", { ...quiet, day: TEST_YESTERDAY });
      const recorder = await join(world);
      expect(world.day).toBe(TEST_YESTERDAY);
      expect(recorder.messages[0]).toMatchObject({ t: "welcome", day: TEST_YESTERDAY });
    });
  });

  it("knows which cities exist", async () => {
    const { pool } = await startPool();
    expect(await pool.hasCity("london")).toBe(true);
    expect(await pool.hasCity("london-soho")).toBe(false);
  });

  describe("when stopping a world", () => {
    it("destroys it on its worker", async () => {
      const { pool, current } = await startPool();
      const world = pool.open("w", "london", quiet);
      await vi.waitFor(() => expect(current().created()).toEqual(["w"]));
      world.stop();
      await flushed();
      expect(current().sent()).toEqual(["create", "destroy"]);
    });

    it("frees its worker for placement", async () => {
      const { pool, current } = await startPool({ size: 2 });
      pool.open("a", "london", quiet).stop();
      pool.open("b", "london", quiet);
      current(0).stats({ wid: "a", tickMeanMs: 5 });
      current(1).stats({ wid: "b", tickMeanMs: 1 });
      pool.open("c", "london", quiet);
      await flushed();
      expect(current(0).created()).toEqual(["c"]);
    });
  });

  it("finds the round's cabs once it starts", async () => {
    const { pool } = await startPool();
    const party = { roundSeconds: 1, hardCapSeconds: 2, countdownSeconds: 0, sharedClock: false };
    const world = pool.open("p", "london", { ...quiet, party });
    await join(world);
    await world.startRound(["a"]);
    expect(world.find("a")).toEqual({ money: 0, onShift: false });
  });

  it("rejects a round the worker failed to start", async () => {
    const { pool, current } = await startPool();
    const world = pool.open("w", "london", quiet);
    const started = world.startRound(["a"]);
    await flushed();
    const request = current().items.find((item) => item.t === "startRound");
    if (request?.t !== "startRound") throw new Error("no startRound");
    current().reply({ t: "roundFailed", wid: "w", rid: request.rid, message: "no cabs" });
    await expect(started).rejects.toThrow("no cabs");
  });

  describe("when the catalog changes", () => {
    it("broadcasts it to every worker", async () => {
      const { current, changeCatalog } = await startPool({ size: 2 });
      const catalog = { version: 3, campaigns: [] };
      changeCatalog(catalog);
      await flushed();
      expect(current(0).items).toContainEqual({ t: "catalog", catalog });
      expect(current(1).items).toContainEqual({ t: "catalog", catalog });
    });

    it("hands a respawned worker the current catalog", async () => {
      const { current, changeCatalog } = await startPool();
      const catalog = { version: 3, campaigns: [] };
      changeCatalog(catalog);
      current().emit("exit", 1);
      await vi.advanceTimersByTimeAsync(RESTART_BACKOFF_MS);
      expect(current().init.catalog).toEqual(catalog);
    });
  });

  describe("when a worker crashes", () => {
    it("tells its clients the world crashed", async () => {
      const { pool, current } = await startPool();
      const onLost = vi.fn();
      const world = pool.open("w", "london", { ...quiet, onLost });
      const { lost } = await join(world);
      current().emit("exit", 1);
      expect(lost).toEqual(["crashed"]);
      expect(onLost).toHaveBeenCalledWith(world, "crashed");
    });

    it("treats a worker error as a crash", async () => {
      const { pool, current, log } = await startPool();
      const world = pool.open("w", "london", quiet);
      const { lost } = await join(world);
      const failure = new Error("boom");
      current().emit("error", failure);
      expect(lost).toEqual(["crashed"]);
      expect(log.error).toHaveBeenCalledWith({ err: failure, worlds: 1 }, "world worker crashed");
    });

    it("drops items queued for the dead worker", async () => {
      const { pool, spawned, current } = await startPool();
      const crashed = current();
      pool.open("w", "london", quiet);
      crashed.emit("exit", 1);
      await flushed();
      await vi.advanceTimersByTimeAsync(RESTART_BACKOFF_MS);
      await flushed();
      expect(spawned[0]).toHaveLength(2);
      expect(crashed.sent()).toEqual([]);
      expect(current().sent()).toEqual([]);
    });

    it("turns clients away until the slot respawns", async () => {
      const { pool, current } = await startPool();
      current().emit("exit", 1);
      const onLost = vi.fn();
      const world = pool.open("w", "london", { ...quiet, onLost });
      const { client, lost } = hostRecorder();
      world.add(profileFor("a"), client);
      expect(await world.ready).toBe(false);
      expect(lost).toEqual(["unavailable"]);
      expect(onLost).toHaveBeenCalledWith(world, "unavailable");
    });

    it("respawns the slot after a backoff", async () => {
      const { pool, spawned, current } = await startPool();
      current().emit("exit", 1);
      await vi.advanceTimersByTimeAsync(RESTART_BACKOFF_MS - 1);
      expect(spawned[0]).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(spawned[0]).toHaveLength(2);
      await join(pool.open("w", "london", quiet));
    });

    it("backs off longer on each restart", async () => {
      const { spawned, current } = await startPool();
      current().emit("exit", 1);
      await vi.advanceTimersByTimeAsync(RESTART_BACKOFF_MS);
      current().emit("exit", 1);
      await vi.advanceTimersByTimeAsync(RESTART_BACKOFF_MS);
      expect(spawned[0]).toHaveLength(2);
      await vi.advanceTimersByTimeAsync(RESTART_BACKOFF_MS);
      expect(spawned[0]).toHaveLength(3);
    });

    it("leaves a slot dead after too many restarts", async () => {
      const { spawned, current, log } = await startPool();
      for (let restart = 0; restart <= RESTART_LIMIT; restart++) {
        current().emit("exit", 1);
        await vi.advanceTimersByTimeAsync(RESTART_BACKOFF_MS * 2 ** restart);
      }
      await vi.advanceTimersByTimeAsync(RESTART_WINDOW_MS);
      expect(spawned[0]).toHaveLength(RESTART_LIMIT + 1);
      expect(log.error).toHaveBeenCalledWith({ restarts: RESTART_LIMIT }, "world worker left dead");
    });

    it("reports unhealthy once every slot is dead", async () => {
      const { pool, current } = await startPool();
      for (let restart = 0; restart <= RESTART_LIMIT; restart++) {
        expect(pool.healthy()).toBe(true);
        current().emit("exit", 1);
        await vi.advanceTimersByTimeAsync(RESTART_BACKOFF_MS * 2 ** restart);
      }
      expect(pool.healthy()).toBe(false);
    });

    it("allows restarts again after the window", async () => {
      const { spawned, current } = await startPool();
      for (let restart = 0; restart < RESTART_LIMIT; restart++) {
        current().emit("exit", 1);
        await vi.advanceTimersByTimeAsync(RESTART_BACKOFF_MS * 2 ** restart);
      }
      await vi.advanceTimersByTimeAsync(RESTART_WINDOW_MS);
      current().emit("exit", 1);
      await vi.advanceTimersByTimeAsync(RESTART_BACKOFF_MS);
      expect(spawned[0]).toHaveLength(RESTART_LIMIT + 2);
    });
  });

  describe("without a heartbeat", () => {
    it("terminates a silent worker hosting worlds", async () => {
      const { pool, current } = await startPool();
      const silent = current();
      const { lost } = await join(pool.open("w", "london", quiet));
      silent.hang();
      await vi.advanceTimersByTimeAsync(HEARTBEAT_TIMEOUT_MS + 1_000);
      expect(silent.terminate).toHaveBeenCalled();
      expect(lost).toEqual(["crashed"]);
    });

    it("keeps a worker that reports stats", async () => {
      const { pool, current } = await startPool();
      const { lost } = await join(pool.open("w", "london", quiet));
      for (let second = 0; second < 10; second++) {
        current().stats({ wid: "w", tickMeanMs: 1 });
        await vi.advanceTimersByTimeAsync(1_000);
      }
      expect(current().terminate).not.toHaveBeenCalled();
      expect(lost).toEqual([]);
    });

    it("keeps a live worker after a main-loop stall", async () => {
      const { pool, current } = await startPool();
      const { lost } = await join(pool.open("w", "london", quiet));
      current().stall();
      vi.setSystemTime(Date.now() + HEARTBEAT_TIMEOUT_MS * 2);
      await vi.advanceTimersByTimeAsync(1_000);
      current().resume();
      await vi.advanceTimersByTimeAsync(3_000);
      expect(current().terminate).not.toHaveBeenCalled();
      expect(lost).toEqual([]);
    });

    it("keeps an idle worker", async () => {
      const { current } = await startPool();
      await vi.advanceTimersByTimeAsync(HEARTBEAT_TIMEOUT_MS * 3);
      expect(current().terminate).not.toHaveBeenCalled();
    });
  });

  describe("when closing", () => {
    const outcome = { ownerId: "a" } as ShiftOutcome;

    it("dispatches banked shifts before resolving", async () => {
      const { pool, effects, current } = await startPool({
        onShutdown: (worker) => worker.reply({ t: "shift", outcome }, { t: "drained" }),
      });
      pool.open("w", "london", quiet);
      await flushed();
      await pool.close();
      expect(effects.shifts.record).toHaveBeenCalledWith(outcome);
      expect(current().items.at(-1)).toEqual({ t: "shutdown" });
      expect(current().terminate).toHaveBeenCalled();
    });

    it("gives up on a worker that does not drain", async () => {
      const { pool, current, log } = await startPool();
      current().hang();
      let closed = false;
      const closing = pool.close().then(() => (closed = true));
      await flushed();
      await vi.advanceTimersByTimeAsync(DRAIN_TIMEOUT_MS - 1);
      expect(closed).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      await closing;
      expect(current().terminate).toHaveBeenCalled();
      expect(log.error).toHaveBeenCalledWith({}, "world worker did not drain");
    });

    it("does not respawn its workers", async () => {
      const { pool, spawned } = await startPool({
        onShutdown: (worker) => worker.reply({ t: "drained" }),
      });
      await pool.close();
      await vi.advanceTimersByTimeAsync(RESTART_WINDOW_MS);
      expect(spawned[0]).toHaveLength(1);
    });
  });

  describe("when summarizing", () => {
    it("logs workers, worlds and the main loop", async () => {
      const { pool, current, poolLog } = await startPool({ size: 2 });
      current(0).hang();
      current(0).details(0.4, worldStats({ wid: "a", humans: 3, bots: 5 }));
      pool.metrics.staleFrame();
      pool.metrics.staleFrame();
      await vi.advanceTimersByTimeAsync(SUMMARY_INTERVAL_MS);
      expect(poolLog.info).toHaveBeenCalledTimes(1);
      expect(poolLog.info.mock.calls[0]).toMatchObject([
        {
          workers: [
            { worker: 0, alive: true, humans: 3, eventLoopUtilization: 0.4 },
            { worker: 1, alive: true, humans: 0 },
          ],
          worlds: [{ worker: 0, ...worldStats({ wid: "a", humans: 3, bots: 5 }) }],
          main: { eventLoopUtilization: 0.25, delayP99Ms: 3, staleDrops: 2 },
        },
        "world pool summary",
      ]);
    });

    it("counts stale drops per interval", async () => {
      const { pool, poolLog } = await startPool();
      pool.metrics.staleFrame();
      await vi.advanceTimersByTimeAsync(SUMMARY_INTERVAL_MS * 2);
      expect(poolLog.info.mock.calls[1]![0].main.staleDrops).toBe(0);
    });

    it("forgets a crashed worker's stats", async () => {
      const { current, poolLog } = await startPool({ size: 2 });
      for (let restart = 0; restart < RESTART_LIMIT; restart++) {
        current(0).emit("exit", 1);
        await vi.advanceTimersByTimeAsync(RESTART_BACKOFF_MS * 2 ** restart);
      }
      current(0).hang();
      current(0).details(0.9, worldStats({ wid: "a", humans: 3 }));
      current(0).emit("exit", 1);
      await vi.advanceTimersByTimeAsync(SUMMARY_INTERVAL_MS);
      expect(poolLog.info.mock.calls[0]![0]).toMatchObject({
        workers: [
          { worker: 0, alive: false, worlds: 0, humans: 0, eventLoopUtilization: null },
          {},
        ],
        worlds: [],
      });
    });
  });

  describe("when a world is slow", () => {
    it("warns when its p95 is over budget", async () => {
      const { current, poolLog } = await startPool();
      current().hang();
      current().details(0, worldStats({ tickP95Ms: WARN_TICK_P95_MS }));
      expect(poolLog.warn).not.toHaveBeenCalled();
      current().details(0, worldStats({ tickP95Ms: WARN_TICK_P95_MS + 1 }));
      expect(poolLog.warn).toHaveBeenCalledWith(
        { worker: 0, wid: "w", city: "london", tickP95Ms: WARN_TICK_P95_MS + 1 },
        "world tick p95 over budget",
      );
    });

    it("warns when its tick rate drops", async () => {
      const { current, poolLog } = await startPool();
      current().hang();
      current().details(0, worldStats({ ticksPerSecond: WARN_TICKS_PER_SECOND }));
      current().details(0, worldStats({ ticksPerSecond: 0 }));
      expect(poolLog.warn).not.toHaveBeenCalled();
      current().details(0, worldStats({ ticksPerSecond: WARN_TICKS_PER_SECOND - 1 }));
      expect(poolLog.warn).toHaveBeenCalledWith(
        { worker: 0, wid: "w", city: "london", ticksPerSecond: WARN_TICKS_PER_SECOND - 1 },
        "world tick rate too low",
      );
    });

    it("warns once a minute per condition", async () => {
      const { current, poolLog } = await startPool();
      current().hang();
      const slow = worldStats({ tickP95Ms: 40, ticksPerSecond: 20 });
      current().details(0, slow);
      current().details(0, slow, { ...slow, wid: "v" });
      expect(poolLog.warn).toHaveBeenCalledTimes(4);
      await vi.advanceTimersByTimeAsync(WARN_INTERVAL_MS - 1);
      current().details(0, slow);
      expect(poolLog.warn).toHaveBeenCalledTimes(4);
      await vi.advanceTimersByTimeAsync(1);
      current().details(0, slow);
      expect(poolLog.warn).toHaveBeenCalledTimes(6);
    });
  });

  describe("when the main loop is delayed", () => {
    it("warns at the summary", async () => {
      const { mainLoop, poolLog } = await startPool();
      mainLoop.current = { eventLoopUtilization: 0.9, delayP99Ms: WARN_MAIN_DELAY_P99_MS };
      await vi.advanceTimersByTimeAsync(SUMMARY_INTERVAL_MS);
      expect(poolLog.warn).not.toHaveBeenCalled();
      mainLoop.current = { eventLoopUtilization: 0.9, delayP99Ms: WARN_MAIN_DELAY_P99_MS + 1 };
      await vi.advanceTimersByTimeAsync(SUMMARY_INTERVAL_MS);
      expect(poolLog.warn).toHaveBeenCalledWith(
        { delayP99Ms: WARN_MAIN_DELAY_P99_MS + 1 },
        "main event loop delayed",
      );
    });
  });

  it("stops sampling the main loop when closed", async () => {
    const { pool, mainLoop, poolLog } = await startPool({
      onShutdown: (worker) => worker.reply({ t: "drained" }),
    });
    await pool.close();
    await vi.advanceTimersByTimeAsync(SUMMARY_INTERVAL_MS);
    expect(mainLoop.stop).toHaveBeenCalled();
    expect(poolLog.info).not.toHaveBeenCalled();
  });
});
