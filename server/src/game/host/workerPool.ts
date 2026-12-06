import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { Worker } from "node:worker_threads";
import { CITIES, type CityId } from "@taxiworld/shared";
import type { FastifyBaseLogger } from "fastify";
import type { CampaignCatalog } from "../../ads/catalog.ts";
import type { CityStore } from "../../cities/cityStore.ts";
import type { Today } from "../../cities/days.ts";
import { dispatchWorkerBatch, type WorkerEffects } from "./dispatch.ts";
import { PoolMetrics, type MainLoopProbe, type WorkerSnapshot } from "./poolMetrics.ts";
import type {
  FromWorkerBatch,
  FromWorkerItem,
  ToWorkerBatch,
  ToWorkerItem,
  WorkerInit,
  WorldId,
  WorldStats,
} from "./protocol.ts";
import { ConnectionRegistry, RemoteWorld } from "./remoteWorld.ts";
import type { HostedWorldOptions, WorldHandle, WorldHost } from "./types.ts";

export const HEARTBEAT_TIMEOUT_MS = 5_000;
export const DRAIN_TIMEOUT_MS = 3_000;
export const RESTART_BACKOFF_MS = 500;
export const RESTART_LIMIT = 3;
export const RESTART_WINDOW_MS = 60_000;
const HEARTBEAT_CHECK_MS = 1_000;
const OPEN_COST_MS = 2;

export interface WorkerLike {
  postMessage(value: unknown): void;
  on(event: "message", listener: (value: unknown) => void): unknown;
  on(event: "error", listener: (error: Error) => void): unknown;
  on(event: "exit", listener: (code: number) => void): unknown;
  terminate(): Promise<number>;
}

export type SpawnWorker = (index: number, init: WorkerInit) => WorkerLike;

export interface WorkerPoolLogger extends Pick<FastifyBaseLogger, "info" | "warn"> {
  child(bindings: { worker: number }): WorkerEffects["log"];
}

export interface WorkerPoolDeps {
  size: number;
  cityDirectory: string;
  cities: Pick<CityStore, "load" | "events">;
  today: Today;
  catalog: Pick<CampaignCatalog, "state" | "onChange">;
  effects: Omit<WorkerEffects, "log">;
  log: WorkerPoolLogger;
  spawn?: SpawnWorker;
  mainLoop?: MainLoopProbe;
}

type StatsItem = Extract<FromWorkerItem, { t: "stats" }>;

export function spawnWorldWorker(index: number, init: WorkerInit): WorkerLike {
  const tsx = pathToFileURL(createRequire(import.meta.url).resolve("tsx")).href;
  return new Worker(new URL("./worker/worldWorker.ts", import.meta.url), {
    execArgv: ["--import", tsx],
    workerData: init,
    resourceLimits: { maxOldGenerationSizeMb: 512 },
    name: `world-${index}`,
  });
}

class WorkerSlot {
  worker: WorkerLike | null = null;
  queue: ToWorkerItem[] = [];
  readonly worlds = new Map<WorldId, RemoteWorld>();
  tickMeans = new Map<WorldId, number>();
  eventLoopUtilization: number | null = null;
  details: readonly WorldStats[] = [];
  openedSinceStats = 0;
  lastBeat = 0;
  restarts: number[] = [];
  respawn: NodeJS.Timeout | null = null;
  drained: (() => void) | null = null;

  constructor(
    readonly index: number,
    readonly effects: WorkerEffects,
  ) {}

  get load(): number {
    let tickMs = 0;
    for (const wid of this.worlds.keys()) tickMs += this.tickMeans.get(wid) ?? 0;
    return tickMs + OPEN_COST_MS * this.openedSinceStats;
  }

  track(stats: StatsItem): void {
    this.lastBeat = Date.now();
    this.openedSinceStats = 0;
    this.tickMeans = new Map(stats.worlds.map((world) => [world.wid, world.tickMeanMs]));
    this.eventLoopUtilization = stats.eventLoopUtilization;
    if (stats.details) this.details = stats.details;
  }

  reset(): void {
    this.tickMeans = new Map();
    this.openedSinceStats = 0;
    this.eventLoopUtilization = null;
    this.details = [];
  }

  snapshot(): WorkerSnapshot {
    return {
      worker: this.index,
      alive: this.worker !== null,
      worlds: this.worlds.size,
      eventLoopUtilization: this.eventLoopUtilization,
      details: this.details,
    };
  }
}

export class WorkerPool implements WorldHost {
  readonly metrics: PoolMetrics;
  private readonly slots: WorkerSlot[];
  private readonly connections = new ConnectionRegistry();
  private readonly heartbeat: NodeJS.Timeout;
  private readonly unsubscribe: () => void;
  private closing = false;
  private lastCheck = Date.now();

  constructor(private readonly deps: WorkerPoolDeps) {
    this.slots = Array.from(
      { length: deps.size },
      (_, index) =>
        new WorkerSlot(index, { ...deps.effects, log: deps.log.child({ worker: index }) }),
    );
    this.metrics = new PoolMetrics({
      log: deps.log,
      workers: () => this.slots.map((slot) => slot.snapshot()),
      ...(deps.mainLoop && { mainLoop: deps.mainLoop }),
    });
    for (const slot of this.slots) this.start(slot);
    this.unsubscribe = deps.catalog.onChange((catalog) => {
      for (const slot of this.slots) if (slot.worker) this.enqueue(slot, { t: "catalog", catalog });
    });
    this.heartbeat = setInterval(() => this.checkHeartbeats(), HEARTBEAT_CHECK_MS);
    this.heartbeat.unref();
  }

  async hasCity(id: CityId): Promise<boolean> {
    return (await this.deps.cities.load(id)) !== null;
  }

  healthy(): boolean {
    return this.slots.some((slot) => slot.worker !== null);
  }

  open(id: string, city: CityId, options: HostedWorldOptions): WorldHandle {
    const slot = this.place();
    if (!slot) {
      return new RemoteWorld(id, city, options, Promise.resolve(null), {
        enqueue: () => undefined,
        connections: this.connections,
        release: () => undefined,
      });
    }
    if (slot.worlds.size === 0) slot.lastBeat = Date.now();
    slot.openedSinceStats++;
    const events = this.deps.cities.events(city, options.day).then((day) => day?.events ?? null);
    const world = new RemoteWorld(id, city, options, events, {
      enqueue: (item) => this.enqueue(slot, item),
      connections: this.connections,
      release: (released) => {
        if (slot.worlds.get(released.id) === released) slot.worlds.delete(released.id);
      },
    });
    slot.worlds.set(id, world);
    return world;
  }

  async close(): Promise<void> {
    if (this.closing) return;
    this.closing = true;
    clearInterval(this.heartbeat);
    this.metrics.stop();
    this.unsubscribe();
    for (const slot of this.slots) if (slot.respawn) clearTimeout(slot.respawn);
    await Promise.all(this.slots.map((slot) => this.drain(slot)));
  }

  private place(): WorkerSlot | null {
    let best: WorkerSlot | null = null;
    for (const slot of this.slots) {
      if (!slot.worker) continue;
      if (
        !best ||
        slot.load < best.load ||
        (slot.load === best.load && slot.worlds.size < best.worlds.size)
      ) {
        best = slot;
      }
    }
    return best;
  }

  private start(slot: WorkerSlot): void {
    const init: WorkerInit = {
      cityDirectory: this.deps.cityDirectory,
      catalog: this.deps.catalog.state(),
    };
    let worker: WorkerLike;
    try {
      worker = (this.deps.spawn ?? spawnWorldWorker)(slot.index, init);
    } catch (err) {
      slot.effects.log.error({ err }, "world worker did not spawn");
      this.scheduleRespawn(slot);
      return;
    }
    slot.worker = worker;
    slot.reset();
    worker.on("message", (batch) => this.receive(slot, worker, batch as FromWorkerBatch));
    worker.on("error", (err) => this.crashed(slot, worker, { err }));
    worker.on("exit", (code) => this.crashed(slot, worker, { code }));
    this.prewarm(slot, worker);
  }

  private prewarm(slot: WorkerSlot, worker: WorkerLike): void {
    const day = this.deps.today();
    for (const city of CITIES) {
      void this.deps.cities.events(city, day).then((resolved) => {
        if (resolved && slot.worker === worker) {
          this.enqueue(slot, { t: "prewarm", city, day, events: resolved.events });
        }
      });
    }
  }

  private receive(slot: WorkerSlot, worker: WorkerLike, batch: FromWorkerBatch): void {
    if (slot.worker !== worker) return;
    dispatchWorkerBatch(batch, this.connections, slot.worlds, slot.effects);
    for (const item of batch.items) {
      if (item.t === "stats") {
        slot.track(item);
        if (item.details) this.metrics.inspect(slot.index, item.details);
      } else if (item.t === "drained") slot.drained?.();
    }
  }

  private enqueue(slot: WorkerSlot, item: ToWorkerItem): void {
    if (slot.queue.length === 0) setImmediate(() => this.flush(slot));
    slot.queue.push(item);
  }

  private flush(slot: WorkerSlot): void {
    const items = slot.queue;
    slot.queue = [];
    if (items.length > 0) slot.worker?.postMessage({ t: "batch", items } satisfies ToWorkerBatch);
  }

  private checkHeartbeats(): void {
    const now = Date.now();
    const late = now - this.lastCheck > 2 * HEARTBEAT_CHECK_MS;
    this.lastCheck = now;
    if (late) {
      for (const slot of this.slots) slot.lastBeat = now;
      return;
    }
    for (const slot of this.slots) {
      const { worker } = slot;
      if (!worker || slot.worlds.size === 0) continue;
      if (now - slot.lastBeat <= HEARTBEAT_TIMEOUT_MS) continue;
      this.crashed(slot, worker, { silentMs: now - slot.lastBeat });
    }
  }

  private crashed(slot: WorkerSlot, worker: WorkerLike, details: Record<string, unknown>): void {
    if (slot.worker !== worker) return;
    slot.worker = null;
    slot.reset();
    void worker.terminate();
    if (this.closing) {
      slot.drained?.();
      return;
    }
    slot.effects.log.error({ ...details, worlds: slot.worlds.size }, "world worker crashed");
    for (const world of [...slot.worlds.values()]) world.lost("crashed");
    this.scheduleRespawn(slot);
  }

  private scheduleRespawn(slot: WorkerSlot): void {
    const now = Date.now();
    slot.restarts = slot.restarts.filter((at) => now - at < RESTART_WINDOW_MS);
    if (slot.restarts.length >= RESTART_LIMIT) {
      slot.effects.log.error({ restarts: slot.restarts.length }, "world worker left dead");
      return;
    }
    const delay = RESTART_BACKOFF_MS * 2 ** slot.restarts.length;
    slot.restarts.push(now);
    slot.respawn = setTimeout(() => {
      slot.respawn = null;
      this.start(slot);
    }, delay);
  }

  private async drain(slot: WorkerSlot): Promise<void> {
    const { worker } = slot;
    if (!worker) return;
    const drained = await new Promise<boolean>((resolve) => {
      const timeout = setTimeout(() => resolve(false), DRAIN_TIMEOUT_MS);
      slot.drained = () => {
        clearTimeout(timeout);
        resolve(true);
      };
      this.enqueue(slot, { t: "shutdown" });
    });
    slot.drained = null;
    if (!drained) slot.effects.log.error({}, "world worker did not drain");
    slot.worker = null;
    await worker.terminate();
  }
}
