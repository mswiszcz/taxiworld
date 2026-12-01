import {
  AD_ROTATION_MS,
  MAX_PLAYERS_PER_WORLD,
  SNAPSHOT_RATE,
  TICK_RATE,
  type AdAssignment,
  type GameplayMessage,
  type ServerMessage,
} from "@taxiworld/shared";
import { HOUSE_CREATIVES } from "../ads/houseAds.ts";
import { changedAds, selectAds } from "../ads/rotation.ts";
import type { CabProfile } from "./cab.ts";
import type { ShiftSink } from "./progress.ts";
import {
  Simulation,
  type CityRuntime,
  type RoundResult,
  type SimulationOptions,
} from "./simulation.ts";
import { SnapshotFrame, eventVisible } from "./snapshots.ts";

export const TICKS_PER_SNAPSHOT = Math.max(1, Math.round(TICK_RATE / SNAPSHOT_RATE));
const MAX_CATCH_UP_TICKS = 5;

export interface WorldClient {
  send(message: ServerMessage): void;
}

// contract — onRoundEnd
// Fires once per party round, from inside step(), after that tick's events (and its snapshot,
// on a snapshot tick) are sent. The listener may stop the world there; step() does nothing
// after the call. onEmpty is skipped on that tick and fires on any later tick with no humans.
export type WorldOptions = Pick<SimulationOptions, "random" | "botTarget" | "party"> & {
  onEmpty?: (world: World) => void;
  onRoundEnd?: (world: World, result: RoundResult) => void;
  clock?: () => number;
};

export class World {
  readonly simulation: Simulation;
  private readonly clients = new Map<string, WorldClient>();
  private readonly clock: () => number;
  private adRound: number;
  private ads: AdAssignment[];
  private timer: NodeJS.Timeout | null = null;

  constructor(
    readonly id: string,
    readonly city: CityRuntime,
    shifts: ShiftSink,
    private readonly options: WorldOptions = {},
  ) {
    const { clock = Date.now, ...simulationOptions } = options;
    this.clock = clock;
    this.simulation = new Simulation({ city, shifts, ...simulationOptions });
    this.adRound = this.currentAdRound();
    this.ads = selectAds(
      this.city.data.adSlots,
      [],
      HOUSE_CREATIVES,
      this.city.id,
      this.adRound,
    ).ads;
  }

  get humans(): number {
    return this.simulation.humans;
  }

  get isFull(): boolean {
    return this.humans >= MAX_PLAYERS_PER_WORLD;
  }

  isParked(id: string): boolean {
    return this.simulation.find(id)?.parked ?? false;
  }

  add(profile: CabProfile, client: WorldClient): void {
    const resumed = this.simulation.resume(profile.id);
    const cab = resumed ?? this.simulation.join(profile);
    this.clients.set(profile.id, client);
    client.send({
      t: "welcome",
      selfId: profile.id,
      net: cab.net,
      city: this.city.id,
      tickRate: TICK_RATE,
      resumed: resumed !== null,
      roster: this.simulation.roster(),
      brokenProps: [...this.simulation.world.brokenProps],
      spec: cab.spec,
      ads: this.ads,
    });
  }

  disconnect(id: string): void {
    this.clients.delete(id);
    this.simulation.park(id);
  }

  handle(id: string, message: GameplayMessage): void {
    if (message.t === "startShift") this.simulation.startShift(id);
    else if (message.t === "useItem") this.simulation.requestItem(id);
    else if (message.t === "adsLoaded") return;
    else this.simulation.applyInput(id, message);
  }

  step(): void {
    const events = this.simulation.step();
    if (events.length > 0) {
      for (const [id, client] of this.clients) {
        const viewer = this.simulation.find(id);
        if (!viewer) continue;
        const visible = events.filter((event) => eventVisible(event, viewer, this.simulation));
        if (visible.length > 0) client.send({ t: "events", events: visible });
      }
    }
    this.rotateAds();
    if (this.simulation.tick % TICKS_PER_SNAPSHOT === 0) this.sendSnapshots();
    const ended = this.simulation.takeRoundEnd();
    if (ended) this.options.onRoundEnd?.(this, ended);
    else if (this.humans === 0) this.options.onEmpty?.(this);
  }

  start(): void {
    if (this.timer) return;
    const tickMs = 1000 / TICK_RATE;
    let due = performance.now();
    this.timer = setInterval(() => {
      const now = performance.now();
      for (let ticks = 0; this.timer && due <= now && ticks < MAX_CATCH_UP_TICKS; ticks++) {
        this.step();
        due += tickMs;
      }
      if (due <= now) due = now + tickMs;
    }, tickMs);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private currentAdRound(): number {
    return Math.floor(this.clock() / AD_ROTATION_MS);
  }

  private rotateAds(): void {
    const round = this.currentAdRound();
    if (round === this.adRound) return;
    const next = selectAds(this.city.data.adSlots, [], HOUSE_CREATIVES, this.city.id, round).ads;
    const changed = changedAds(this.ads, next);
    this.adRound = round;
    this.ads = next;
    if (changed.length === 0) return;
    for (const client of this.clients.values()) client.send({ t: "ads", ads: changed });
  }

  private sendSnapshots(): void {
    if (this.clients.size === 0) return;
    const frame = new SnapshotFrame(this.simulation);
    for (const [id, client] of this.clients) {
      const cab = this.simulation.find(id);
      if (cab) client.send(frame.messageFor(cab));
    }
  }
}
