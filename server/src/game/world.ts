import {
  AD_ROTATION_MS,
  AD_SAMPLE_MS,
  DEFAULT_CITY_MOOD,
  MAX_PLAYERS_PER_WORLD,
  PARODY_CREATIVES,
  PUBLIC_ROUND,
  SNAPSHOT_RATE,
  TICK_RATE,
  adSlotProp,
  type AdAssignment,
  type AdSlot,
  type CityMood,
  type GameplayMessage,
  type ServerMessage,
} from "@taxiworld/shared";
import type { FastifyBaseLogger } from "fastify";
import { changedAds, selectAds, type AdSelection } from "../ads/rotation.ts";
import type { AdServing } from "../ads/types.ts";
import { adVisible, type SightCheck } from "../ads/visibility.ts";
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
export const AD_SAMPLE_TICKS = Math.max(1, Math.round((TICK_RATE * AD_SAMPLE_MS) / 1000));

export interface WorldClient {
  send(message: ServerMessage): void;
}

// contract — onRoundEnd
// Fires once per party round, from inside step(), after that tick's events (and its snapshot,
// on a snapshot tick) are sent. The listener may stop the world there; step() does nothing
// after the call. onEmpty is skipped on that tick and fires on any later tick with no humans.
export type WorldOptions = Pick<
  SimulationOptions,
  "random" | "botTarget" | "party" | "hotShift" | "adBonus" | "chaosOrbBots"
> & {
  mood?: CityMood;
  onEmpty?: (world: World) => void;
  onRoundEnd?: (world: World, result: RoundResult) => void;
  clock?: () => number;
  ads?: AdServing;
  log?: Pick<FastifyBaseLogger, "error">;
};

export class World {
  readonly simulation: Simulation;
  readonly mood: CityMood;
  private readonly clients = new Map<string, WorldClient>();
  private readonly clock: () => number;
  private readonly slots: Map<number, AdSlot>;
  private readonly loaded = new Map<string, Map<number, string>>();
  private readonly sightBlocked: SightCheck = (ax, ay, bx, by) =>
    this.simulation.world.sightBlocked(ax, ay, bx, by);
  private adRound: number;
  private adVersion: number;
  private ads: AdAssignment[] = [];
  private creativeBySlot = new Map<number, string>();
  private campaignBySlot = new Map<number, string>();
  private dwell = new Set<string>();
  private timer: NodeJS.Timeout | null = null;

  constructor(
    readonly id: string,
    readonly city: CityRuntime,
    readonly day: string,
    shifts: ShiftSink,
    private readonly options: WorldOptions = {},
  ) {
    const { clock = Date.now, mood = DEFAULT_CITY_MOOD, ...simulationOptions } = options;
    this.clock = clock;
    this.mood = mood;
    this.simulation = new Simulation({ city, shifts, mood, ...simulationOptions });
    this.slots = new Map(city.data.adSlots.map((slot) => [slot.id, slot]));
    this.adRound = this.currentAdRound();
    this.adVersion = this.catalogVersion();
    this.applySelection(this.selectAds());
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
    const hotDrop =
      !this.options.party &&
      !this.options.hotShift &&
      !resumed &&
      this.simulation.roundElapsed >= PUBLIC_ROUND.hotDropThresholdSeconds;
    const chargedStart =
      !this.options.party && !resumed && profile.startItem ? profile.startItem : undefined;
    this.clients.set(profile.id, client);
    this.loaded.delete(profile.id);
    client.send({
      t: "welcome",
      selfId: profile.id,
      net: cab.net,
      city: this.city.id,
      day: this.day,
      tickRate: TICK_RATE,
      resumed: resumed !== null,
      roster: this.simulation.roster(),
      plate: cab.profile.loadout.plate,
      brokenProps: [...this.simulation.world.brokenProps],
      spec: cab.spec,
      ads: this.ads,
      ...(hotDrop && { hotDrop: true }),
      ...(this.options.hotShift && { hotShift: true }),
      ...(chargedStart && { chargedStart }),
      mood: this.mood,
    });
  }

  disconnect(id: string): void {
    this.clients.delete(id);
    this.simulation.park(id);
  }

  handle(id: string, message: GameplayMessage): void {
    if (message.t === "startShift") this.simulation.startShift(id);
    else if (message.t === "useItem") this.simulation.requestItem(id);
    else if (message.t === "bash") this.simulation.requestBash(id, message.viewTick);
    else if (message.t === "emote") this.simulation.requestEmote(id, message.emote);
    else if (message.t === "devPower") {
      if (process.env.NODE_ENV !== "production") {
        this.simulation.devPower(id, message.action, message.item, message.orb);
      }
    } else if (message.t === "adsLoaded") this.markLoaded(id, message.ads);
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
    this.sampleAds();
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

  private catalogVersion(): number {
    return this.options.ads?.catalog.version ?? 0;
  }

  private selectAds(): AdSelection {
    return selectAds(
      this.city.data.adSlots,
      this.options.ads?.catalog.campaigns() ?? [],
      PARODY_CREATIVES,
      this.city.id,
      this.adRound,
    );
  }

  private applySelection(selection: AdSelection): void {
    this.ads = selection.ads;
    this.creativeBySlot = new Map(selection.ads);
    this.campaignBySlot = selection.campaignBySlot;
  }

  private rotateAds(): void {
    const round = this.currentAdRound();
    const version = this.catalogVersion();
    if (round === this.adRound && version === this.adVersion) return;
    this.adRound = round;
    this.adVersion = version;
    const previous = this.ads;
    this.applySelection(this.selectAds());
    const changed = changedAds(previous, this.ads);
    if (changed.length === 0) return;
    for (const client of this.clients.values()) client.send({ t: "ads", ads: changed });
  }

  private markLoaded(id: string, ads: readonly AdAssignment[]): void {
    if (!this.options.ads) return;
    let reported = this.loaded.get(id);
    if (!reported) {
      reported = new Map();
      this.loaded.set(id, reported);
    }
    for (const [slotId, creativeId] of ads) {
      if (this.slots.has(slotId)) reported.set(slotId, creativeId);
    }
  }

  private sampleAds(): void {
    const ads = this.options.ads;
    if (!ads || this.simulation.tick % AD_SAMPLE_TICKS !== 0) return;
    const next = new Set<string>();
    for (const [player, reported] of this.loaded) {
      const cab = this.simulation.find(player);
      if (!cab) {
        this.loaded.delete(player);
        continue;
      }
      if (cab.profile.bot || !cab.onShift || cab.parked) continue;
      for (const [slotId, campaignId] of this.campaignBySlot) {
        const slot = this.slots.get(slotId);
        if (!slot || reported.get(slotId) !== this.creativeBySlot.get(slotId)) continue;
        if (this.simulation.world.brokenProps.has(adSlotProp(slotId))) continue;
        if (!adVisible(slot, cab.car, this.sightBlocked)) continue;
        const key = `${player}:${slotId}`;
        if (!this.dwell.has(key)) {
          next.add(key);
          continue;
        }
        void ads.impressions
          .record(player, this.city.id, slotId, campaignId)
          .catch((err: unknown) =>
            this.options.log?.error({ err, slotId, campaignId }, "ad impression not recorded"),
          );
      }
    }
    this.dwell = next;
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
