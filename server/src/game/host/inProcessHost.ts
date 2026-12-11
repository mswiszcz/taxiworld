import { MAX_PLAYERS_PER_WORLD, type CityId, type GameplayMessage } from "@taxiworld/shared";
import type { FastifyBaseLogger } from "fastify";
import type { AdServing } from "../../ads/types.ts";
import type { CabProfile } from "../cab.ts";
import type { AdBonusIssuer, ShiftSink } from "../progress.ts";
import type { CityRuntime } from "../simulation.ts";
import { World } from "../world.ts";
import { routeRawGameplay } from "./rawMessages.ts";
import type { HostClient, HostedCab, HostedWorldOptions, WorldHandle, WorldHost } from "./types.ts";

export interface InProcessWorldHostDeps {
  loadCity(id: CityId, day: string): Promise<CityRuntime | null>;
  shifts: ShiftSink;
  adBonus?: AdBonusIssuer;
  ads?: AdServing;
  log?: Pick<FastifyBaseLogger, "error">;
  random?: () => number;
  chaosOrbBots?: boolean;
}

export class InProcessWorldHost implements WorldHost {
  private readonly hosted = new Set<InProcessWorld>();

  constructor(private readonly deps: InProcessWorldHostDeps) {}

  async hasCity(id: CityId, day: string): Promise<boolean> {
    return (await this.deps.loadCity(id, day)) !== null;
  }

  healthy(): boolean {
    return true;
  }

  open(id: string, city: CityId, options: HostedWorldOptions): WorldHandle {
    return new InProcessWorld(
      id,
      city,
      this.deps.loadCity(city, options.day),
      options,
      this.hosted,
      (runtime, handle) => this.build(id, runtime, options, handle),
    );
  }

  async close(): Promise<void> {
    for (const world of [...this.hosted]) world.shutdown();
  }

  private build(
    id: string,
    runtime: CityRuntime,
    options: HostedWorldOptions,
    handle: WorldHandle,
  ): World {
    const { shifts, adBonus, ads, log, random, chaosOrbBots } = this.deps;
    return new World(id, runtime, options.day, shifts, {
      botTarget: options.botTarget,
      party: options.party,
      mood: options.mood,
      hotShift: options.hotShift,
      chaosOrbBots,
      adBonus: options.adBonus ? adBonus : undefined,
      ads,
      log,
      random,
      onEmpty: () => options.onEmpty?.(handle),
      onRoundEnd: (_world, result) => options.onRoundEnd?.(handle, result),
    });
  }
}

class InProcessWorld implements WorldHandle {
  readonly ready: Promise<boolean>;
  readonly day: string;
  private world: World | null = null;
  private pending: ((world: World) => void)[] | null = [];
  private readonly clients = new Map<string, HostClient>();

  constructor(
    readonly id: string,
    readonly cityId: CityId,
    runtime: Promise<CityRuntime | null>,
    private readonly options: HostedWorldOptions,
    private readonly hosted: Set<InProcessWorld>,
    private readonly build: (runtime: CityRuntime, handle: WorldHandle) => World,
  ) {
    this.day = options.day;
    hosted.add(this);
    this.ready = runtime.then(
      (loaded) => this.settle(loaded),
      () => this.settle(null),
    );
  }

  get humans(): number {
    return this.world?.humans ?? this.clients.size;
  }

  get isFull(): boolean {
    return this.humans >= MAX_PLAYERS_PER_WORLD;
  }

  isParked(id: string): boolean {
    return this.world?.isParked(id) ?? false;
  }

  add(profile: CabProfile, client: HostClient): void {
    this.clients.set(profile.id, client);
    this.run((world) => world.add(profile, client));
  }

  disconnect(id: string): void {
    this.clients.delete(id);
    this.run((world) => world.disconnect(id));
  }

  handle(id: string, message: GameplayMessage): void {
    this.run((world) => world.handle(id, message));
  }

  handleRaw(id: string, raw: string): void {
    const route = routeRawGameplay(raw);
    if ("bad" in route) this.clients.get(id)?.badMessage(route.bad);
    else this.handle(id, route.message);
  }

  async startRound(humans: readonly string[]): Promise<number> {
    await this.ready;
    if (!this.world) throw new Error(`world ${this.id} is not available`);
    return this.world.simulation.startRound(humans);
  }

  find(id: string): HostedCab | undefined {
    const cab = this.world?.simulation.find(id);
    return cab && { money: cab.money, onShift: cab.onShift };
  }

  start(): void {
    this.run((world) => world.start());
  }

  stop(): void {
    this.hosted.delete(this);
    this.run((world) => world.stop());
  }

  shutdown(): void {
    this.stop();
    const simulation = this.world?.simulation;
    if (!simulation) return;
    for (const cab of [...simulation.cabs()]) {
      if (!cab.profile.bot) simulation.leave(cab.profile.id);
    }
  }

  private run(operation: (world: World) => void): void {
    if (this.world) operation(this.world);
    else this.pending?.push(operation);
  }

  private settle(runtime: CityRuntime | null): boolean {
    const pending = this.pending ?? [];
    this.pending = null;
    if (!runtime) {
      this.hosted.delete(this);
      const clients = [...this.clients.values()];
      this.clients.clear();
      for (const client of clients) client.lost("unavailable");
      this.options.onLost?.(this, "unavailable");
      return false;
    }
    this.world = this.build(runtime, this);
    for (const operation of pending) operation(this.world);
    return true;
  }
}
