import type { CabProfile } from "../../cab.ts";
import type { CityRuntime } from "../../simulation.ts";
import { World } from "../../world.ts";
import type { ConnectionId, WorkerWorldOptions } from "../protocol.ts";
import { routeRawGameplay } from "../rawMessages.ts";
import { PortClient } from "./outbox.ts";
import type { WorkerServices } from "./relays.ts";

export const CABS_MIRROR_TICKS = 15;

export type HostedWorldServices = WorkerServices & { random?: () => number };

export class HostedWorld extends World {
  private readonly members = new Map<string, ConnectionId>();
  private readonly party: boolean;
  private emptyReported = false;

  constructor(
    id: string,
    runtime: CityRuntime,
    options: WorkerWorldOptions,
    private readonly services: HostedWorldServices,
  ) {
    const { outbox } = services;
    super(id, runtime, services.shifts, {
      botTarget: options.botTarget,
      party: options.party,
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
    this.add(profile, new PortClient(cid, this.services.outbox));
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
    super.step();
    this.reportDepartures();
    this.reportEmpty();
    if (this.party && this.simulation.tick % CABS_MIRROR_TICKS === 0) this.mirrorCabs();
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

  private mirrorCabs(): void {
    const cabs = [];
    for (const id of this.members.keys()) {
      const cab = this.simulation.find(id);
      if (cab) cabs.push({ id, money: cab.money, onShift: cab.onShift });
    }
    this.services.outbox.push({ t: "cabs", wid: this.id, cabs });
  }
}
