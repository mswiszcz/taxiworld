import {
  MAX_PLAYERS_PER_WORLD,
  type CityEvent,
  type CityId,
  type GameplayMessage,
} from "@taxiworld/shared";
import type { CabProfile } from "../cab.ts";
import type {
  ConnectionId,
  FromWorkerItem,
  RoundRequestId,
  ToWorkerItem,
  WorldId,
} from "./protocol.ts";
import type {
  HostClient,
  HostedCab,
  HostedWorldOptions,
  LostReason,
  WorldHandle,
} from "./types.ts";

export type WorldEvent = Extract<FromWorkerItem, { wid: WorldId }>;

export class ConnectionRegistry {
  private readonly clients = new Map<ConnectionId, HostClient>();
  private nextId = 1;

  register(client: HostClient): ConnectionId {
    const cid = this.nextId++;
    this.clients.set(cid, client);
    return cid;
  }

  unregister(cid: ConnectionId): void {
    this.clients.delete(cid);
  }

  get(cid: ConnectionId): HostClient | undefined {
    return this.clients.get(cid);
  }
}

export interface RemoteWorldDeps {
  enqueue(item: ToWorkerItem): void;
  connections: ConnectionRegistry;
  release(world: RemoteWorld): void;
}

interface Member {
  cid: ConnectionId;
  parked: boolean;
}

interface RoundRequest {
  resolve(startTick: number): void;
  reject(error: Error): void;
}

export class RemoteWorld implements WorldHandle {
  readonly ready: Promise<boolean>;
  readonly day: string;
  private settleReady!: (ready: boolean) => void;
  private readonly members = new Map<string, Member>();
  private cabs = new Map<string, HostedCab>();
  private readonly rounds = new Map<RoundRequestId, RoundRequest>();
  private nextRoundId = 1;
  private lostReason: LostReason | null = null;
  private destroyed = false;
  private held: ToWorkerItem[] | null = [];

  constructor(
    readonly id: WorldId,
    readonly cityId: CityId,
    private readonly options: HostedWorldOptions,
    events: Promise<CityEvent[] | null>,
    private readonly deps: RemoteWorldDeps,
  ) {
    this.ready = new Promise((resolve) => (this.settleReady = resolve));
    this.day = options.day;
    void events.then(
      (resolved) => this.create(resolved),
      () => this.create(null),
    );
  }

  get humans(): number {
    return this.members.size;
  }

  get isFull(): boolean {
    return this.humans >= MAX_PLAYERS_PER_WORLD;
  }

  isParked(id: string): boolean {
    return this.members.get(id)?.parked ?? false;
  }

  add(profile: CabProfile, client: HostClient): void {
    if (this.lostReason || this.destroyed) {
      client.lost(this.lostReason ?? "unavailable");
      return;
    }
    const previous = this.members.get(profile.id);
    if (previous) this.deps.connections.unregister(previous.cid);
    const cid = this.deps.connections.register(client);
    this.members.set(profile.id, { cid, parked: false });
    this.send({ t: "add", wid: this.id, cid, profile });
  }

  disconnect(id: string): void {
    const member = this.members.get(id);
    if (!member || member.parked) return;
    member.parked = true;
    this.deps.connections.unregister(member.cid);
    this.send({ t: "disconnect", wid: this.id, cid: member.cid, id });
  }

  handle(id: string, message: GameplayMessage): void {
    this.send({ t: "msg", wid: this.id, id, message });
  }

  handleRaw(id: string, raw: string): void {
    this.send({ t: "raw", wid: this.id, id, raw });
  }

  startRound(humans: readonly string[]): Promise<number> {
    if (this.lostReason || this.destroyed) return Promise.reject(this.unavailable());
    const rid = this.nextRoundId++;
    const started = new Promise<number>((resolve, reject) => {
      this.rounds.set(rid, { resolve, reject });
    });
    this.send({ t: "startRound", wid: this.id, rid, humans });
    return started;
  }

  find(id: string): HostedCab | undefined {
    return this.cabs.get(id);
  }

  start(): void {
    this.send({ t: "start", wid: this.id });
  }

  stop(): void {
    if (this.lostReason || this.destroyed) return;
    this.send({ t: "destroy", wid: this.id });
    this.destroyed = true;
    for (const { cid } of this.members.values()) this.deps.connections.unregister(cid);
    this.members.clear();
    this.detach();
  }

  receive(event: WorldEvent): void {
    switch (event.t) {
      case "ready":
        this.settleReady(true);
        break;
      case "lost":
        this.lost(event.reason);
        break;
      case "cabLeft":
        this.cabLeft(event.id, event.cid);
        break;
      case "empty":
        if (this.members.size === 0) this.options.onEmpty?.(this);
        break;
      case "roundStarted":
        this.rounds.get(event.rid)?.resolve(event.startTick);
        this.rounds.delete(event.rid);
        break;
      case "roundFailed":
        this.rounds.get(event.rid)?.reject(new Error(event.message));
        this.rounds.delete(event.rid);
        break;
      case "roundEnd":
        this.options.onRoundEnd?.(this, event.result);
        break;
      case "cabs":
        this.cabs = new Map(event.cabs.map(({ id, money, onShift }) => [id, { money, onShift }]));
        break;
    }
  }

  lost(reason: LostReason): void {
    if (this.lostReason || this.destroyed) return;
    this.lostReason = reason;
    const members = [...this.members.values()];
    this.members.clear();
    this.cabs.clear();
    for (const { cid } of members) {
      const client = this.deps.connections.get(cid);
      this.deps.connections.unregister(cid);
      client?.lost(reason);
    }
    this.detach();
    this.options.onLost?.(this, reason);
  }

  private detach(): void {
    const rounds = [...this.rounds.values()];
    this.rounds.clear();
    for (const round of rounds) round.reject(this.unavailable());
    this.settleReady(false);
    this.deps.release(this);
  }

  private cabLeft(id: string, cid: ConnectionId): void {
    if (this.members.get(id)?.cid !== cid) return;
    this.members.delete(id);
    this.cabs.delete(id);
    this.deps.connections.unregister(cid);
  }

  private create(events: CityEvent[] | null): void {
    const held = this.held ?? [];
    this.held = null;
    if (this.lostReason || this.destroyed) return;
    if (!events) {
      this.lost("unavailable");
      return;
    }
    const { day, botTarget, party, mood, hotShift, adBonus } = this.options;
    const options = {
      day,
      botTarget,
      party,
      adBonus,
      ...(mood !== undefined && { mood }),
      ...(hotShift && { hotShift }),
    };
    this.deps.enqueue({ t: "create", wid: this.id, city: this.cityId, options, events });
    for (const item of held) this.deps.enqueue(item);
  }

  private send(item: ToWorkerItem): void {
    if (this.lostReason || this.destroyed) return;
    if (this.held) this.held.push(item);
    else this.deps.enqueue(item);
  }

  private unavailable(): Error {
    return new Error(`world ${this.id} is not available`);
  }
}
