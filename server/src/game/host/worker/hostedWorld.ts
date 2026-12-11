import type { CabProfile } from "../../cab.ts";
import type { CityRuntime } from "../../simulation.ts";
import { World } from "../../world.ts";
import type { ConnectionId, WorkerWorldOptions, WorldLoad, WorldStats } from "../protocol.ts";
import { routeRawGameplay } from "../rawMessages.ts";
import { PortClient } from "./outbox.ts";
import { serializeError, type WorkerServices } from "./relays.ts";
import { TickStats } from "./tickStats.ts";

export const CABS_MIRROR_TICKS = 15;

export type HostedWorldServices = WorkerServices & {
  random?: () => number;
  onCrash?: (world: HostedWorld) => void;
};

export class HostedWorld extends World {
  private readonly members = new Map<string, ConnectionId>();
  private readonly party: boolean;
  private emptyReported = false;
  private readonly ticks = new TickStats();

  constructor(
    id: string,
    runtime: CityRuntime,
    options: WorkerWorldOptions,
    private readonly services: HostedWorldServices,
  ) {
    const { outbox } = services;
    super(id, runtime, options.day, services.shifts, {
      botTarget: options.botTarget,
      party: options.party,
      mood: options.mood,
      hotShift: options.hotShift,
      adBonus: options.adBonus ? services.adBonus : undefined,
      ads: services.ads,
      log: services.log,
      random: services.random,
      onRoundEnd: (world, result) => {
        outbox.push({ t: "roundEnd", wid: world.id, result });
        world.stop();
      },
    });
    this.party = options.party !== undefined;
  }

  connect(profile: CabProfile, cid: ConnectionId): void {
    this.members.set(profile.id, cid);
    this.add(profile, new PortClient(cid, this.services.outbox, Boolean(profile.binary)));
  }

  release(id: string, cid: ConnectionId): void {
    if (this.members.get(id) === cid) this.disconnect(id);
  }

  handleRaw(id: string, raw: string): void {
    const route = routeRawGameplay(raw);
    if (!("bad" in route)) {
      this.handle(id, route.message);
      return;
    }
    const cid = this.members.get(id);
    if (cid !== undefined) this.services.outbox.push({ t: "bad", cid, text: route.bad });
  }

  override step(): void {
    const startedAt = performance.now();
    try {
      super.step();
      this.reportDepartures();
      this.reportEmpty();
      if (this.party && this.simulation.tick % CABS_MIRROR_TICKS === 0) this.mirrorCabs();
    } catch (err) {
      this.crash(err);
      return;
    }
    this.ticks.record(startedAt, performance.now() - startedAt);
  }

  crash(err: unknown): void {
    this.stop();
    this.services.log.error({ err, wid: this.id, city: this.city.id }, "world crashed");
    this.services.outbox.push({
      t: "lost",
      wid: this.id,
      reason: "crashed",
      error: serializeError(err),
    });
    this.services.onCrash?.(this);
  }

  leaveAll(): void {
    for (const cab of [...this.simulation.cabs()]) {
      if (!cab.profile.bot) this.simulation.leave(cab.profile.id);
    }
  }

  load(): WorldLoad {
    return { wid: this.id, tickMeanMs: this.ticks.meanMs };
  }

  stats(): WorldStats {
    const humans = this.humans;
    let bots = 0;
    for (const cab of this.simulation.cabs()) if (cab.profile.bot) bots++;
    return { wid: this.id, city: this.city.id, humans, bots, ...this.ticks.summary() };
  }

  private reportDepartures(): void {
    for (const [id, cid] of this.members) {
      if (this.simulation.find(id)) continue;
      this.members.delete(id);
      this.services.outbox.push({ t: "cabLeft", wid: this.id, cid, id });
    }
  }

  private reportEmpty(): void {
    if (this.humans > 0) {
      this.emptyReported = false;
      return;
    }
    if (this.emptyReported) return;
    this.emptyReported = true;
    this.services.outbox.push({ t: "empty", wid: this.id });
  }

  mirrorCabs(): void {
    const cabs = [];
    for (const id of this.members.keys()) {
      const cab = this.simulation.find(id);
      if (cab) cabs.push({ id, money: cab.money, onShift: cab.onShift });
    }
    this.services.outbox.push({ t: "cabs", wid: this.id, cabs });
  }
}
