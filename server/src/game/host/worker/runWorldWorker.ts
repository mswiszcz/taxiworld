import { performance as perfHooks, type EventLoopUtilization } from "node:perf_hooks";
import { CityStore } from "../../../cities/cityStore.ts";
import type { CityRuntime } from "../../simulation.ts";
import type { ToWorkerBatch, ToWorkerItem, WorkerInit, WorldId } from "../protocol.ts";
import { HostedWorld } from "./hostedWorld.ts";
import { Outbox, type MessagePortLike } from "./outbox.ts";
import { workerServices, type WorkerServices } from "./relays.ts";

const HEARTBEAT_MS = 1000;
const DETAILS_EVERY = 10;

type CreateItem = Extract<ToWorkerItem, { t: "create" }>;
type WorldItem = Exclude<ToWorkerItem, { t: "create" | "prewarm" | "catalog" | "shutdown" }>;

class WorldWorker {
  private readonly worlds = new Map<WorldId, HostedWorld>();
  private readonly creating = new Map<WorldId, WorldItem[]>();
  private readonly heartbeat: NodeJS.Timeout;
  private beats = 0;
  private utilization: EventLoopUtilization = perfHooks.eventLoopUtilization();
  private closed = false;

  constructor(
    private readonly services: WorkerServices,
    private readonly cities: CityStore,
  ) {
    this.heartbeat = setInterval(() => this.beat(), HEARTBEAT_MS);
  }

  dispatch(item: ToWorkerItem): void {
    if (this.closed) return;
    if (item.t === "catalog") this.services.catalog.update(item.catalog);
    else if (item.t === "create") this.create(item);
    else if (item.t === "prewarm") void this.cities.runtime(item.city, item.day, item.events);
    else if (item.t === "shutdown") this.shutdown();
    else this.route(item);
  }

  private beat(): void {
    const now = perfHooks.eventLoopUtilization();
    const eventLoopUtilization = perfHooks.eventLoopUtilization(now, this.utilization).utilization;
    this.utilization = now;
    const worlds = [...this.worlds.values()];
    this.beats = (this.beats + 1) % DETAILS_EVERY;
    this.services.outbox.push({
      t: "stats",
      eventLoopUtilization,
      worlds: worlds.map((world) => world.load()),
      ...(this.beats === 0 && { details: worlds.map((world) => world.stats()) }),
    });
  }

  private shutdown(): void {
    this.closed = true;
    clearInterval(this.heartbeat);
    for (const world of this.worlds.values()) {
      world.stop();
      this.guard(world, () => world.leaveAll());
    }
    this.worlds.clear();
    this.creating.clear();
    this.services.outbox.push({ t: "drained" });
  }

  private guard(world: HostedWorld, action: () => void): void {
    try {
      action();
    } catch (err) {
      world.crash(err);
    }
  }

  private route(item: WorldItem): void {
    const pending = this.creating.get(item.wid);
    if (pending) {
      pending.push(item);
      return;
    }
    const world = this.worlds.get(item.wid);
    if (world) this.guard(world, () => this.apply(world, item));
  }

  private create(item: CreateItem): void {
    const pending: WorldItem[] = [];
    this.creating.set(item.wid, pending);
    void this.cities
      .runtime(item.city, item.options.day, item.events)
      .then((runtime) => this.settle(item, pending, runtime));
  }

  private settle(
    { wid, options }: CreateItem,
    pending: WorldItem[],
    runtime: CityRuntime | null,
  ): void {
    if (this.creating.get(wid) !== pending) return;
    this.creating.delete(wid);
    if (!runtime) {
      this.services.outbox.push({ t: "lost", wid, reason: "unavailable" });
      return;
    }
    const world = new HostedWorld(wid, runtime, options, {
      ...this.services,
      onCrash: (crashed) => this.worlds.delete(crashed.id),
    });
    this.worlds.set(wid, world);
    this.services.outbox.push({ t: "ready", wid });
    for (const item of pending) this.route(item);
  }

  private startRound(world: HostedWorld, { rid, humans }: Extract<WorldItem, { t: "startRound" }>) {
    try {
      const startTick = world.simulation.startRound(humans);
      world.mirrorCabs();
      this.services.outbox.push({ t: "roundStarted", wid: world.id, rid, startTick });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.services.outbox.push({ t: "roundFailed", wid: world.id, rid, message });
      this.services.log.warn({ err, wid: world.id, rid }, "round did not start");
    }
  }

  private apply(world: HostedWorld, item: WorldItem): void {
    switch (item.t) {
      case "add":
        world.connect(item.profile, item.cid);
        break;
      case "disconnect":
        world.release(item.id, item.cid);
        break;
      case "raw":
        world.handleRaw(item.id, item.raw);
        break;
      case "msg":
        world.handle(item.id, item.message);
        break;
      case "startRound":
        this.startRound(world, item);
        break;
      case "start":
        world.start();
        break;
      case "destroy":
        world.stop();
        this.worlds.delete(world.id);
        break;
    }
  }
}

async function refusePick(): Promise<never> {
  throw new Error("world workers build from the events in their create message");
}

export function runWorldWorker(port: MessagePortLike, init: WorkerInit): void {
  const services = workerServices(new Outbox(port), init.catalog);
  const cities = new CityStore(init.cityDirectory, services.log, refusePick);
  const worker = new WorldWorker(services, cities);
  port.on("message", (batch) => {
    for (const item of (batch as ToWorkerBatch).items) worker.dispatch(item);
  });
}
