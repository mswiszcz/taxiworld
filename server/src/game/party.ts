import {
  CITY_MOODS,
  PARTY,
  PARTY_ERRORS,
  RANDOM_MOOD,
  RECONNECT_GRACE_SECONDS,
  isPartyMessage,
  partyBotTarget,
  realSecondsRemaining,
  resolveRoundMap,
  type CityId,
  type CityMood,
  type ClientMessage,
  type PartyClientMessage,
  type PartyErrorCode,
  type PartyMemberView,
  type PartyPhase,
  type PartyResultEntry,
  type PartyResultsMessage,
  type PartySettings,
  type RoundStartMessage,
  type ServerMessage,
} from "@taxiworld/shared";
import type { Today } from "../cities/days.ts";
import type { CabProfile } from "./cab.ts";
import type { HostClient, WorldHandle } from "./host/types.ts";
import type { PartyPersistence } from "./partyRegistry.ts";
import {
  PARTY_TTL_REFRESH_SECONDS,
  type PartyMemberRecord,
  type PartyRecord,
} from "./partyStore.ts";
import type { PartyMode, RoundResult } from "./simulation.ts";

const GRACE_MS = RECONNECT_GRACE_SECONDS * 1000;

export function partyRoundMode({ sharedClock, liveEvents }: PartySettings): PartyMode {
  const countdownSeconds = PARTY.countdownSeconds;
  const events = liveEvents !== false;
  if (sharedClock === null) {
    return {
      roundSeconds: PARTY.roundSeconds,
      hardCapSeconds: PARTY.hardCapSeconds,
      countdownSeconds,
      sharedClock: false,
      liveEvents: events,
    };
  }
  return {
    roundSeconds: sharedClock,
    hardCapSeconds: realSecondsRemaining(sharedClock),
    countdownSeconds,
    sharedClock: true,
    liveEvents: events,
  };
}

export type RoundWorld = Pick<
  WorldHandle,
  "add" | "disconnect" | "handle" | "startRound" | "find" | "start" | "stop"
>;

export interface RoundWorldOptions {
  day: string;
  botTarget: number;
  party: PartyMode;
  mood?: CityMood;
  onRoundEnd(world: RoundWorld, result: RoundResult): void;
  onLost(world: RoundWorld): void;
}

export type RoundWorldFactory = (
  id: string,
  map: CityId,
  options: RoundWorldOptions,
) => Promise<RoundWorld | null>;

export interface PartyDeps {
  store: PartyPersistence;
  createWorld: RoundWorldFactory;
  random: () => number;
  today: Today;
  log: { error(details: object, message: string): void };
  onClose(party: Party): void;
}

interface Member extends PartyMemberRecord {
  profile: CabProfile | null;
  client: HostClient | null;
  arrived: boolean;
  disconnectedAt: number;
  graceTimer: NodeJS.Timeout | null;
}

class MemberClient implements HostClient {
  constructor(private readonly current: () => HostClient | null | undefined) {}

  send(message: ServerMessage): void {
    this.current()?.send(message);
  }

  sendEncoded(json: string, droppable: boolean, sentAt?: number): void {
    this.current()?.sendEncoded(json, droppable, sentAt);
  }

  badMessage(text: string): void {
    this.current()?.badMessage(text);
  }

  lost(): void {}
}

class HeldClient implements HostClient {
  private held: ((client: HostClient) => void)[] | null = [];

  constructor(private readonly client: HostClient) {}

  send(message: ServerMessage): void {
    this.hold((client) => client.send(message));
  }

  sendEncoded(json: string, droppable: boolean, sentAt?: number): void {
    this.hold((client) => client.sendEncoded(json, droppable, sentAt));
  }

  badMessage(text: string): void {
    this.hold((client) => client.badMessage(text));
  }

  lost(): void {}

  release(): void {
    const held = this.held ?? [];
    this.held = null;
    for (const operation of held) operation(this.client);
  }

  private hold(operation: (client: HostClient) => void): void {
    if (this.held) this.held.push(operation);
    else operation(this.client);
  }
}

export class Party {
  readonly code: string;
  private hostId: string;
  private readonly node: string;
  private readonly createdAt: number;
  private phase: PartyPhase = "room";
  private settings: PartySettings;
  private round: number | null = null;
  private map: CityId | null = null;
  private nextMap: CityId | null = null;
  private phaseEndsAt: number | null = null;
  private members: Member[];
  private readonly kicked: Set<string>;
  private world: RoundWorld | null = null;
  private roundDay: string | null = null;
  private participants = new Set<string>();
  private held: Map<string, HeldClient> | null = null;
  private roundStart: RoundStartMessage | null = null;
  private roundMode: PartyMode | null = null;
  private phaseTimer: NodeJS.Timeout | null = null;
  private refreshTimer: NodeJS.Timeout | null = null;
  private readonly ttlTimer: NodeJS.Timeout;
  private readonly seen: Set<string>;
  private lastPlayed: { round: number; map: CityId } | null = null;
  private finalResults: PartyResultsMessage | null = null;
  private lastSavedAt = Date.now();
  private writing = false;
  private pendingWrite: PartyRecord | null = null;
  private closed = false;

  constructor(
    record: PartyRecord,
    private readonly deps: PartyDeps,
    { arrived }: { arrived: boolean },
  ) {
    this.code = record.code;
    this.hostId = record.hostId;
    this.node = record.node;
    this.createdAt = record.createdAt;
    this.settings = { ...record.settings, maps: [...record.settings.maps] };
    this.kicked = new Set(record.kicked);
    this.seen = new Set(record.members.map((member) => member.id));
    const now = Date.now();
    this.members = record.members.map((member) => ({
      ...member,
      rounds: [...member.rounds],
      connected: false,
      profile: null,
      client: null,
      arrived,
      disconnectedAt: now,
      graceTimer: null,
    }));
    for (const member of this.members) {
      if (arrived) this.startGrace(member);
      else this.awaitArrival(member);
    }
    this.ttlTimer = setInterval(() => this.refreshTtl(), PARTY_TTL_REFRESH_SECONDS * 1000);
  }

  join(profile: CabProfile, client: HostClient): PartyErrorCode | null {
    if (this.kicked.has(profile.id)) return "kicked";
    let member = this.member(profile.id);
    if (!member) {
      if (this.settings.locked && !this.seen.has(profile.id)) return "locked";
      if (this.members.length >= PARTY.maxHumans) return "full";
      member = this.addMember(profile);
    }
    Object.assign(member, {
      name: profile.name,
      car: profile.car,
      persona: profile.persona,
      profile,
      client,
      connected: true,
      arrived: true,
    });
    this.clearGrace(member);
    this.handOverHost();
    this.changed();
    if (this.phase === "results" && this.finalResults) client.send(this.finalResults);
    this.resumeRound(member);
    return null;
  }

  disconnect(id: string, client: HostClient): void {
    const member = this.member(id);
    if (!member || member.client !== client) return;
    member.client = null;
    member.connected = false;
    member.disconnectedAt = Date.now();
    if (this.world && this.participants.has(id)) this.world.disconnect(id);
    this.startGrace(member);
    this.changed();
  }

  handle(id: string, message: Exclude<ClientMessage, { t: "hello" }>): void {
    if (isPartyMessage(message)) this.command(id, message);
    else if (this.world && this.participants.has(id)) this.world.handle(id, message);
  }

  record(): PartyRecord {
    return {
      code: this.code,
      hostId: this.hostId,
      node: this.node,
      phase: this.phase,
      settings: { ...this.settings, maps: [...this.settings.maps] },
      round: this.round,
      members: this.members.map(({ id, name, car, persona, connected, rounds, total }) => ({
        id,
        name,
        car,
        persona,
        connected,
        rounds: [...rounds],
        total,
      })),
      kicked: [...this.kicked],
      createdAt: this.createdAt,
    };
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.stopRound();
    this.clearPhaseTimer();
    clearInterval(this.ttlTimer);
    for (const member of this.members) this.clearGrace(member);
    this.deps.onClose(this);
  }

  private command(id: string, message: PartyClientMessage): void {
    if (message.t === "backToRoom") {
      if (this.mayLeaveResults(id)) this.toRoom({ unlock: true });
      return;
    }
    if (message.t === "playAgain") {
      if (id !== this.hostId) return this.sendError(id, "onlyHost");
      if (this.phase !== "results" && this.phase !== "room") {
        return this.sendError(id, "alreadyStarted");
      }
      if (this.connectedMembers().length < PARTY.minHumans) {
        return this.sendError(id, "needPlayers");
      }
      this.stopRound();
      this.clearPhaseTimer();
      this.finalResults = null;
      for (const member of this.members) {
        if (!member.connected && member.id !== this.hostId) this.remove(member);
      }
      this.startGame();
      return;
    }
    const error = this.commandError(id, message);
    if (error) {
      this.sendError(id, error);
      return;
    }
    if (message.t === "partySettings") {
      if (JSON.stringify(message.settings) === JSON.stringify(this.settings)) return;
      this.settings = { ...message.settings, maps: [...message.settings.maps] };
      this.changed();
    } else if (message.t === "startParty") {
      this.startGame();
    } else {
      this.kick(message.id);
    }
  }

  private mayLeaveResults(id: string): boolean {
    if (!this.finalResults) return false;
    const listed = new Set(this.finalResults.standings.map((entry) => entry.id));
    if (listed.has(id)) return true;
    return !this.members.some((member) => member.connected && listed.has(member.id));
  }

  private commandError(id: string, message: PartyClientMessage): PartyErrorCode | null {
    if (id !== this.hostId) return "onlyHost";
    if (this.phase !== "room") return "alreadyStarted";
    if (message.t === "startParty" && this.connectedMembers().length < PARTY.minHumans) {
      return "needPlayers";
    }
    return null;
  }

  private kick(id: string): void {
    const member = this.member(id);
    if (!member || id === this.hostId) return;
    this.kicked.add(id);
    this.remove(member);
    member.client?.send(partyError("kicked"));
    this.changed();
  }

  private startGame(): void {
    this.resetTotals();
    this.lastPlayed = null;
    this.round = 0;
    this.map = resolveRoundMap(this.settings.maps[0]!, this.deps.random);
    this.startCountdown();
  }

  private startCountdown(): void {
    if (this.connectedMembers().length < PARTY.minHumans) {
      this.endEarly();
      return;
    }
    this.phase = "countdown";
    this.nextMap = null;
    this.phaseEndsAt = null;
    this.changed();
    this.openRound().catch((error: unknown) => {
      this.deps.log.error({ err: error, party: this.code }, "party round failed to start");
      this.toRoom({ unlock: false });
    });
  }

  private async openRound(): Promise<void> {
    const round = this.round!;
    const map = this.map!;
    const mode = partyRoundMode(this.settings);
    const day = this.deps.today();
    const choice = this.settings.mood ?? RANDOM_MOOD;
    const mood: CityMood =
      choice === RANDOM_MOOD
        ? CITY_MOODS[Math.floor(this.deps.random() * CITY_MOODS.length)]!
        : choice;
    const world = await this.deps.createWorld(`party-${this.code}-${round + 1}`, map, {
      day,
      botTarget: partyBotTarget(this.settings.bots, map),
      party: mode,
      mood,
      onRoundEnd: (ended, result) => this.roundEnded(ended, result),
      onLost: (lost) => this.worldLost(lost),
    });
    if (this.closed) {
      world?.stop();
      return;
    }
    if (!world) throw new Error(`city ${map} is not available`);
    const players = this.connectedMembers();
    if (players.length < PARTY.minHumans) {
      world.stop();
      this.endEarly();
      return;
    }
    const ids = players.map((member) => member.id);
    this.world = world;
    this.roundDay = day;
    this.roundMode = mode;
    this.participants = new Set(ids);
    this.held = new Map();
    for (const member of players) this.holdCab(world, member);
    const startTick = await world.startRound(ids).catch((error: unknown) => {
      if (this.world === world) throw error;
      return null;
    });
    if (startTick === null || this.closed || this.world !== world) {
      world.stop();
      return;
    }
    const held = this.held;
    this.held = null;
    const roundStart: RoundStartMessage = {
      t: "roundStart",
      round,
      map,
      day,
      startTick,
      roundSeconds: mode.roundSeconds,
    };
    this.roundStart = roundStart;
    world.start();
    for (const member of players) {
      member.client?.send(roundStart);
      held.get(member.id)!.release();
    }
    this.phaseEndsAt = Date.now() + PARTY.countdownSeconds * 1000;
    this.phaseTimer = setTimeout(() => this.beginRound(), PARTY.countdownSeconds * 1000);
    this.changed();
  }

  private beginRound(): void {
    this.phaseTimer = null;
    this.phase = "round";
    this.phaseEndsAt = Date.now() + this.roundMode!.hardCapSeconds * 1000;
    this.refreshTimer = setInterval(() => this.broadcast(), PARTY.standingsRefreshSeconds * 1000);
    this.changed();
  }

  private holdCab(world: RoundWorld, member: Member): void {
    const client = new HeldClient(this.memberClient(member.id));
    this.held!.set(member.id, client);
    world.add(member.profile!, client);
  }

  private worldLost(world: RoundWorld): void {
    if (world === this.world) this.endEarly();
  }

  private roundEnded(world: RoundWorld, result: RoundResult): void {
    if (world !== this.world) return;
    const round = this.round!;
    const map = this.map!;
    const money = new Map(result.standings.map((standing) => [standing.id, standing.money]));
    for (const member of this.members) {
      member.rounds = Array.from({ length: round + 1 }, (_, index) =>
        index === round ? (money.get(member.id) ?? null) : (member.rounds[index] ?? null),
      );
      member.total = member.rounds.reduce<number>((sum, value) => sum + (value ?? 0), 0);
    }
    this.lastPlayed = { round, map };
    this.stopRound();
    this.clearPhaseTimer();
    const standings = result.standings.flatMap((standing) => {
      const member = this.member(standing.id);
      return member ? [{ ...standing, name: member.name, total: member.total }] : [];
    });
    this.sendAll({ t: "roundEnd", round, map, reason: result.reason, standings });
    if (result.reason !== "abandoned" && round + 1 < this.settings.rounds) {
      this.interlude(round + 1);
    } else {
      this.results();
    }
  }

  private interlude(next: number): void {
    this.phase = "interlude";
    this.nextMap = resolveRoundMap(this.settings.maps[next]!, this.deps.random);
    this.phaseEndsAt = Date.now() + PARTY.interludeSeconds * 1000;
    this.phaseTimer = setTimeout(() => {
      this.phaseTimer = null;
      this.round = next;
      this.map = this.nextMap;
      this.startCountdown();
    }, PARTY.interludeSeconds * 1000);
    this.changed();
  }

  private endEarly(): void {
    this.stopRound();
    this.clearPhaseTimer();
    if (!this.lastPlayed) {
      this.toRoom({ unlock: false });
      return;
    }
    this.round = this.lastPlayed.round;
    this.map = this.lastPlayed.map;
    this.results();
  }

  private results(): void {
    this.phase = "results";
    this.nextMap = null;
    this.phaseEndsAt = null;
    this.finalResults = { t: "partyResults", standings: this.podium() };
    this.sendAll(this.finalResults);
    this.changed();
  }

  private podium(): PartyResultEntry[] {
    const ranked = this.members
      .filter((member) => member.rounds.some((money) => money !== null))
      .sort((a, b) => b.total - a.total);
    return ranked.map((member) => ({
      id: member.id,
      name: member.name,
      car: member.car,
      place: 1 + ranked.filter((other) => other.total > member.total).length,
      total: member.total,
      rounds: [...member.rounds],
    }));
  }

  private toRoom({ unlock }: { unlock: boolean }): void {
    this.stopRound();
    this.clearPhaseTimer();
    this.phase = "room";
    this.finalResults = null;
    this.round = null;
    this.map = null;
    this.nextMap = null;
    this.phaseEndsAt = null;
    if (unlock) this.settings.locked = false;
    this.handOverHost();
    for (const member of this.members) {
      if (!member.connected && member.id !== this.hostId) this.remove(member);
    }
    this.changed();
  }

  private resumeRound(member: Member): void {
    if (!this.world) return;
    if (this.held) {
      if (this.participants.has(member.id)) this.holdCab(this.world, member);
      return;
    }
    if (!this.roundStart || !this.world.find(member.id)) return;
    member.client?.send(this.roundStart);
    this.world.add(member.profile!, this.memberClient(member.id));
  }

  private stopRound(): void {
    this.world?.stop();
    this.world = null;
    this.roundDay = null;
    this.roundMode = null;
    this.participants = new Set();
    this.held = null;
    this.roundStart = null;
    if (this.refreshTimer) clearInterval(this.refreshTimer);
    this.refreshTimer = null;
  }

  private clearPhaseTimer(): void {
    if (this.phaseTimer) clearTimeout(this.phaseTimer);
    this.phaseTimer = null;
  }

  private resetTotals(): void {
    for (const member of this.members) {
      member.rounds = [];
      member.total = 0;
    }
  }

  private handOverHost(graceOver = false): void {
    const host = this.member(this.hostId)!;
    if (!host.arrived || host.connected) return;
    if (!graceOver && Date.now() - host.disconnectedAt < GRACE_MS) return;
    const next = this.members.find((member) => member.connected);
    if (!next) return;
    this.hostId = next.id;
    if (this.phase === "room") this.remove(host);
  }

  private startGrace(member: Member): void {
    this.clearGrace(member);
    member.graceTimer = setTimeout(() => {
      member.graceTimer = null;
      this.handOverHost(member.id === this.hostId);
      if (this.phase === "room" && member.id !== this.hostId) this.remove(member);
      this.changed();
    }, GRACE_MS);
  }

  private awaitArrival(member: Member): void {
    member.graceTimer = setTimeout(() => {
      member.graceTimer = null;
      const next = this.members.find((other) => other !== member && other.connected);
      if (!next) {
        this.close();
        return;
      }
      if (member.id === this.hostId) this.hostId = next.id;
      this.remove(member);
      this.changed();
    }, PARTY.expirySeconds * 1000);
  }

  private clearGrace(member: Member): void {
    if (member.graceTimer) clearTimeout(member.graceTimer);
    member.graceTimer = null;
  }

  private addMember(profile: CabProfile): Member {
    const member: Member = {
      id: profile.id,
      name: profile.name,
      car: profile.car,
      persona: profile.persona,
      connected: false,
      rounds: [],
      total: 0,
      profile,
      client: null,
      arrived: false,
      disconnectedAt: Date.now(),
      graceTimer: null,
    };
    this.members.push(member);
    this.seen.add(member.id);
    return member;
  }

  private remove(member: Member): void {
    this.clearGrace(member);
    this.members = this.members.filter((other) => other !== member);
  }

  private member(id: string): Member | undefined {
    return this.members.find((member) => member.id === id);
  }

  private connectedMembers(): Member[] {
    return this.members.filter((member) => member.connected);
  }

  private changed(): void {
    this.persist();
    this.broadcast();
  }

  private persist(): void {
    this.pendingWrite = this.record();
    this.lastSavedAt = Date.now();
    if (!this.writing) void this.writeLatest();
  }

  private async writeLatest(): Promise<void> {
    this.writing = true;
    for (let record = this.pendingWrite; record; record = this.pendingWrite) {
      this.pendingWrite = null;
      try {
        await this.deps.store.save(record);
      } catch (error) {
        this.deps.log.error({ err: error, party: this.code }, "party record write failed");
      }
    }
    this.writing = false;
  }

  private refreshTtl(): void {
    if (this.connectedMembers().length === 0) {
      if (Date.now() - this.lastSavedAt >= PARTY.expirySeconds * 1000) this.close();
      return;
    }
    this.lastSavedAt = Date.now();
    this.deps.store
      .touch(this.code)
      .catch((error: unknown) =>
        this.deps.log.error({ err: error, party: this.code }, "party ttl refresh failed"),
      );
  }

  private broadcast(): void {
    const members = this.memberViews();
    const endsInMs = this.phaseEndsAt === null ? null : Math.max(0, this.phaseEndsAt - Date.now());
    this.sendAll({
      t: "partyState",
      code: this.code,
      hostId: this.hostId,
      phase: this.phase,
      settings: { ...this.settings, maps: [...this.settings.maps] },
      members,
      round: this.round,
      map: this.map,
      day: this.roundDay,
      nextMap: this.nextMap,
      endsInMs,
    });
  }

  private memberViews(): PartyMemberView[] {
    return this.members.map((member) => {
      const cab = this.participants.has(member.id) ? this.world?.find(member.id) : undefined;
      return {
        id: member.id,
        name: member.name,
        car: member.car,
        persona: member.persona,
        connected: member.connected,
        isHost: member.id === this.hostId,
        inRound: cab !== undefined,
        driving: this.phase === "round" && cab?.onShift === true,
        roundMoney: cab ? cab.money : null,
        rounds: [...member.rounds],
        total: member.total,
      };
    });
  }

  private sendAll(message: ServerMessage): void {
    for (const member of this.members) member.client?.send(message);
  }

  private deliver(id: string, message: ServerMessage): void {
    this.member(id)?.client?.send(message);
  }

  private memberClient(id: string): MemberClient {
    return new MemberClient(() => this.member(id)?.client);
  }

  private sendError(id: string, code: PartyErrorCode): void {
    this.deliver(id, partyError(code));
  }
}

export function partyError(code: PartyErrorCode): ServerMessage {
  return { t: "partyError", code, message: PARTY_ERRORS[code].message };
}
