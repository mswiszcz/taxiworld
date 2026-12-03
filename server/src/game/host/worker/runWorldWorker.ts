import { CityStore } from "../../../cities/cityStore.ts";
import type { CityRuntime } from "../../simulation.ts";
import type { ToWorkerBatch, ToWorkerItem, WorkerInit, WorldId } from "../protocol.ts";
import { HostedWorld } from "./hostedWorld.ts";
import { Outbox, type MessagePortLike } from "./outbox.ts";
import { workerServices, type WorkerServices } from "./relays.ts";

type CreateItem = Extract<ToWorkerItem, { t: "create" }>;
type WorldItem = Exclude<ToWorkerItem, { t: "create" | "catalog" | "shutdown" }>;

class WorldWorker {
  private readonly worlds = new Map<WorldId, HostedWorld>();
  private readonly creating = new Map<WorldId, WorldItem[]>();

  constructor(
    private readonly services: WorkerServices,
    private readonly cities: CityStore,
  ) {}

  dispatch(item: ToWorkerItem): void {
    if (item.t === "catalog") this.services.catalog.update(item.catalog);
    else if (item.t === "create") this.create(item);
    else if (item.t !== "shutdown") this.route(item);
  }

  private route(item: WorldItem): void {
    const pending = this.creating.get(item.wid);
    if (pending) {
      pending.push(item);
      return;
    }
    const world = this.worlds.get(item.wid);
    if (world) this.apply(world, item);
  }

  private create(item: CreateItem): void {
    this.creating.set(item.wid, []);
    this.cities.runtime(item.city).then(
      (runtime) => this.settle(item, runtime),
      (err: unknown) => {
        this.services.log.error({ err, wid: item.wid, city: item.city }, "city runtime failed");
        this.settle(item, null);
      },
    );
  }

  private settle({ wid, options }: CreateItem, runtime: CityRuntime | null): void {
    const pending = this.creating.get(wid) ?? [];
    this.creating.delete(wid);
    if (!runtime) {
      this.services.outbox.push({ t: "lost", wid, reason: "unavailable" });
      return;
    }
    const world = new HostedWorld(wid, runtime, options, this.services);
    this.worlds.set(wid, world);
    this.services.outbox.push({ t: "ready", wid });
    for (const item of pending) this.route(item);
  }

  private startRound(world: HostedWorld, { rid, humans }: Extract<WorldItem, { t: "startRound" }>) {
    try {
      const startTick = world.simulation.startRound(humans);
      this.services.outbox.push({ t: "roundStarted", wid: world.id, rid, startTick });
    } catch (err) {
      this.services.log.error({ err, wid: world.id, rid }, "round did not start");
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
      case "stop":
        world.stop();
        break;
      case "destroy":
        world.stop();
        this.worlds.delete(world.id);
        break;
    }
  }
}

export function runWorldWorker(port: MessagePortLike, init: WorkerInit): void {
  const services = workerServices(new Outbox(port), init.catalog);
  const cities = new CityStore(init.cityDirectory, services.log);
  const worker = new WorldWorker(services, cities);
  for (const city of init.prewarm) void cities.runtime(city);
  port.on("message", (batch) => {
    for (const item of (batch as ToWorkerBatch).items) worker.dispatch(item);
  });
}
