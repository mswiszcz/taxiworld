import {
  CARS,
  PARTY,
  PARTY_ERRORS,
  RECONNECT_GRACE_SECONDS,
  TICK_RATE,
  defaultPersona,
  encodePersona,
  partyBotTarget,
  realSecondsRemaining,
  type CityId,
  type GameplayMessage,
  type PartySettings,
  type ServerMessage,
} from "@taxiworld/shared";
import RedisMock from "ioredis-mock";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TEST_DAY, TEST_YESTERDAY, profileFor } from "../test/fixtures.ts";
import type { CabProfile } from "./cab.ts";
import type { HostClient, HostedCab, LostReason } from "./host/types.ts";
import type { Party, RoundWorld, RoundWorldOptions } from "./party.ts";
import { PARTY_CODE_ATTEMPTS, PartyRegistry } from "./partyRegistry.ts";
import { PARTY_TTL_REFRESH_SECONDS, PartyStore, type PartyRecord } from "./partyStore.ts";
import type { RoundResult, RoundStanding } from "./simulation.ts";

type Message<T extends ServerMessage["t"]> = Extract<ServerMessage, { t: T }>;

class Inbox implements HostClient {
  messages: ServerMessage[] = [];
  sentAts: (number | undefined)[] = [];
  lostWith: LostReason | null = null;

  send(message: ServerMessage): void {
    this.messages.push(message);
  }

  sendEncoded(json: string, _droppable: boolean, sentAt?: number): void {
    this.messages.push(JSON.parse(json) as ServerMessage);
    this.sentAts.push(sentAt);
  }

  badMessage(): void {}

  lost(reason: LostReason): void {
    this.lostWith = reason;
  }

  all<T extends ServerMessage["t"]>(t: T): Message<T>[] {
    return this.messages.filter((message): message is Message<T> => message.t === t);
  }

  last<T extends ServerMessage["t"]>(t: T): Message<T> | undefined {
    return this.all(t).at(-1);
  }

  kinds(): ServerMessage["t"][] {
    return this.messages.map((message) => message.t);
  }

  clear(): void {
    this.messages = [];
  }
}

class FakeWorld implements RoundWorld {
  readonly cabs = new Map<string, HostedCab>();
  readonly clients = new Map<string, HostClient>();
  readonly handled: [string, GameplayMessage][] = [];
  readonly disconnected: string[] = [];
  startedWith: string[] | null = null;
  running = false;

  constructor(
    readonly id: string,
    readonly map: CityId,
    readonly options: RoundWorldOptions,
  ) {}

  async startRound(humans: readonly string[]): Promise<number> {
    this.startedWith = [...humans];
    await roundStartGate;
    return PARTY.countdownSeconds * TICK_RATE;
  }

  find(id: string): HostedCab | undefined {
    return this.cabs.get(id);
  }

  add(profile: CabProfile, client: HostClient): void {
    const resumed = this.cabs.has(profile.id);
    if (!resumed) this.cabs.set(profile.id, { money: 0, onShift: false });
    this.clients.set(profile.id, client);
    client.send({
      t: "welcome",
      selfId: profile.id,
      net: this.cabs.size,
      city: this.map,
      day: this.options.day,
      tickRate: TICK_RATE,
      resumed,
      roster: [],
      plate: undefined,
      brokenProps: [],
      spec: CARS[profile.car],
      ads: [],
    });
  }

  disconnect(id: string): void {
    this.disconnected.push(id);
    this.clients.delete(id);
  }

  handle(id: string, message: GameplayMessage): void {
    this.handled.push([id, message]);
  }

  start(): void {
    this.running = true;
  }

  stop(): void {
    this.running = false;
  }

  end(reason: RoundResult["reason"], money: Record<string, number>): void {
    const standings: RoundStanding[] = Object.entries(money)
      .map(([id, amount]) => ({ id, money: amount, fares: 1, grade: "C" as const }))
      .sort((a, b) => b.money - a.money);
    this.options.onRoundEnd(this, { reason, standings });
  }
}

let redis: InstanceType<typeof RedisMock>;
let store: PartyStore;
let worlds: FakeWorld[];
let roundStartGate: Promise<void>;
let rolls: number[];
let today: string;
let registry: PartyRegistry;
const log = { error: vi.fn() };

function buildRegistry(beforeWorld: () => Promise<void> = async () => {}): PartyRegistry {
  return new PartyRegistry(store, {
    node: "node-a",
    random: () => rolls.shift() ?? 0.5,
    today: () => today,
    log,
    createWorld: async (id, map, options) => {
      await beforeWorld();
      const world = new FakeWorld(id, map, options);
      worlds.push(world);
      return world;
    },
  });
}

beforeEach(async () => {
  vi.useFakeTimers();
  redis = new RedisMock();
  await redis.flushall();
  store = new PartyStore(redis);
  worlds = [];
  roundStartGate = Promise.resolve();
  rolls = [];
  today = TEST_DAY;
  registry = buildRegistry();
});

afterEach(() => {
  registry.close();
  redis.disconnect();
  vi.useRealTimers();
});

async function settle(ms = 0): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms);
}

interface Seat {
  id: string;
  inbox: Inbox;
}

async function hostParty(): Promise<{ party: Party; host: Seat }> {
  const code = (await registry.create({ id: "host", name: "HOST" }))!;
  const party = (await registry.open(code))!;
  const host = { id: "host", inbox: new Inbox() };
  expect(party.join(profileFor("host"), host.inbox)).toBeNull();
  return { party, host };
}

function seat(party: Party, id: string, profile: Partial<CabProfile> = {}): Seat {
  const inbox = new Inbox();
  expect(party.join(profileFor(id, profile), inbox)).toBeNull();
  return { id, inbox };
}

function settings(overrides: Partial<PartySettings> = {}): PartySettings {
  return {
    rounds: 2,
    maps: ["london-soho", "london"],
    bots: "off",
    sharedClock: null,
    locked: false,
    gps: true,
    ...overrides,
  };
}

async function startedParty(rounds = 2, overrides: Partial<PartySettings> = {}) {
  const { party, host } = await hostParty();
  const guest = seat(party, "guest");
  const maps = (["london-soho", "london", "london-westminster"] as const).slice(0, rounds);
  party.handle("host", {
    t: "partySettings",
    settings: settings({ rounds, maps: [...maps], ...overrides }),
  });
  party.handle("host", { t: "startParty" });
  await settle();
  return { party, host, guest, world: worlds.at(-1)! };
}

async function startingParty() {
  let release = () => {};
  roundStartGate = new Promise((resolve) => (release = resolve));
  const { party, host } = await hostParty();
  const guest = seat(party, "guest");
  party.handle("host", { t: "startParty" });
  await settle();
  return { party, host, guest, release };
}

function errorsOf(inbox: Inbox) {
  return inbox.all("partyError").map((error) => error.code);
}

async function stored(code: string): Promise<PartyRecord | null> {
  await settle();
  return store.load(code);
}

describe("PartyRegistry.create", () => {
  it("stores a record that expires", async () => {
    const code = (await registry.create({ id: "host", name: "HOST" }))!;
    expect(await stored(code)).toMatchObject({
      code,
      hostId: "host",
      node: "node-a",
      phase: "room",
      members: [
        {
          id: "host",
          name: "HOST",
          persona: encodePersona(defaultPersona("male")),
          connected: false,
        },
      ],
    });
    expect(await redis.ttl(`party:${code}`)).toBe(PARTY.expirySeconds);
  });

  describe("when the code is taken", () => {
    it("retries with a fresh code", async () => {
      await redis.set("party:2222", "theirs");
      rolls = [0, 0, 0, 0, 0.99, 0.99, 0.99, 0.99];
      expect(await registry.create({ id: "host", name: "HOST" })).toBe("ZZZZ");
      expect(await redis.get("party:2222")).toBe("theirs");
    });

    it("skips a code live in memory", async () => {
      rolls = [0, 0, 0, 0];
      const live = (await registry.open((await registry.create({ id: "a", name: "A" }))!))!;
      await redis.del(`party:${live.code}`);
      rolls = [0, 0, 0, 0, 0.99, 0.99, 0.99, 0.99];
      expect(await registry.create({ id: "b", name: "B" })).toBe("ZZZZ");
      expect(await registry.open(live.code)).toBe(live);
    });

    it("gives up after the attempt limit", async () => {
      await redis.set("party:2222", "theirs");
      rolls = Array.from({ length: PARTY_CODE_ATTEMPTS * PARTY.codeLength }, () => 0);
      expect(await registry.create({ id: "host", name: "HOST" })).toBeNull();
    });
  });
});

describe("PartyRegistry.open", () => {
  describe("with a record owned by another node", () => {
    it("does not adopt it", async () => {
      const code = (await registry.create({ id: "host", name: "HOST" }))!;
      const other = new PartyRegistry(store, {
        node: "node-b",
        random: () => 0.5,
        today: () => today,
        log,
        createWorld: async () => null,
      });
      expect(await other.open(code)).toBeNull();
      expect(await other.lookup(code)).toBeNull();
      other.close();
    });
  });
});

describe("PartyRegistry.lookup", () => {
  it("summarises a live party", async () => {
    const { party } = await hostParty();
    seat(party, "guest");
    expect(await registry.lookup(party.code)).toEqual({
      code: party.code,
      phase: "room",
      humans: 2,
      locked: false,
      hostName: "HOST",
    });
  });

  it("returns null for an unknown code", async () => {
    expect(await registry.lookup("ZZZZ")).toBeNull();
  });
});

describe("Party.join", () => {
  it("sends the room state to everyone", async () => {
    const { party, host } = await hostParty();
    const persona = encodePersona(defaultPersona("female"));
    const guest = seat(party, "guest", { car: "hatch", name: "Gus", persona });
    const state = host.inbox.last("partyState")!;
    expect(state).toMatchObject({
      phase: "room",
      hostId: "host",
      round: null,
      day: null,
      endsInMs: null,
    });
    expect(state.members.map((member) => [member.id, member.isHost, member.connected])).toEqual([
      ["host", true, true],
      ["guest", false, true],
    ]);
    expect(guest.inbox.last("partyState")!.members[1]).toMatchObject({
      name: "Gus",
      car: "hatch",
      persona,
    });
  });

  describe("when the player was kicked", () => {
    it("rejects them before the lock", async () => {
      const { party } = await hostParty();
      seat(party, "guest");
      party.handle("host", { t: "kick", id: "guest" });
      party.handle("host", { t: "partySettings", settings: settings({ locked: true }) });
      expect(party.join(profileFor("guest"), new Inbox())).toBe("kicked");
    });
  });

  describe("when the party is locked", () => {
    it("rejects newcomers", async () => {
      const { party } = await hostParty();
      party.handle("host", { t: "partySettings", settings: settings({ locked: true }) });
      expect(party.join(profileFor("stranger"), new Inbox())).toBe("locked");
    });

    it("lets a member back in", async () => {
      const { party } = await hostParty();
      const guest = seat(party, "guest");
      party.handle("host", { t: "partySettings", settings: settings({ locked: true }) });
      party.disconnect("guest", guest.inbox);
      expect(party.join(profileFor("guest"), new Inbox())).toBeNull();
    });
  });

  describe("with a locked former member", () => {
    it("lets a dropped guest rejoin", async () => {
      const { party } = await hostParty();
      const guest = seat(party, "guest");
      party.handle("host", { t: "partySettings", settings: settings({ locked: true }) });
      party.disconnect("guest", guest.inbox);
      await settle(RECONNECT_GRACE_SECONDS * 1000);
      expect(party.join(profileFor("guest"), new Inbox())).toBeNull();
    });

    it("lets a dropped host rejoin", async () => {
      const { party, host } = await hostParty();
      seat(party, "guest");
      party.handle("host", { t: "partySettings", settings: settings({ locked: true }) });
      party.disconnect("host", host.inbox);
      await settle(RECONNECT_GRACE_SECONDS * 1000);
      expect(party.join(profileFor("host"), new Inbox())).toBeNull();
    });
  });

  describe("when the party is full", () => {
    it("rejects newcomers after the lock check", async () => {
      const { party } = await hostParty();
      for (let i = 1; i < PARTY.maxHumans; i++) seat(party, `guest${i}`);
      expect(party.join(profileFor("stranger"), new Inbox())).toBe("full");
      party.handle("host", { t: "partySettings", settings: settings({ locked: true }) });
      expect(party.join(profileFor("stranger"), new Inbox())).toBe("locked");
    });

    it("lets a member back in", async () => {
      const { party } = await hostParty();
      const seats = Array.from({ length: PARTY.maxHumans - 1 }, (_, i) => seat(party, `guest${i}`));
      party.disconnect(seats[0]!.id, seats[0]!.inbox);
      expect(party.join(profileFor(seats[0]!.id), new Inbox())).toBeNull();
    });
  });
});

describe("Party host commands", () => {
  it("broadcasts new settings to everyone", async () => {
    const { party, host } = await hostParty();
    const guest = seat(party, "guest");
    const next = settings({ rounds: 1, maps: ["london-soho"], bots: "busy" });
    party.handle("host", { t: "partySettings", settings: next });
    expect(host.inbox.last("partyState")!.settings).toEqual(next);
    expect(guest.inbox.last("partyState")!.settings).toEqual(next);
    expect((await stored(party.code))!.settings).toEqual(next);
  });

  it("turns GPS off for every member", async () => {
    const { party, host } = await hostParty();
    const guest = seat(party, "guest");
    party.handle("host", { t: "partySettings", settings: settings({ gps: false }) });
    expect(host.inbox.last("partyState")!.settings.gps).toBe(false);
    expect(guest.inbox.last("partyState")!.settings.gps).toBe(false);
    expect((await stored(party.code))!.settings.gps).toBe(false);
  });

  describe("with unchanged settings", () => {
    it("sends and writes nothing", async () => {
      const { party, host } = await hostParty();
      const current = host.inbox.last("partyState")!.settings;
      await settle();
      const set = vi.spyOn(redis, "set");
      host.inbox.clear();
      party.handle("host", { t: "partySettings", settings: { ...current } });
      await settle();
      expect(host.inbox.messages).toEqual([]);
      expect(set).not.toHaveBeenCalled();
    });
  });

  describe("with a burst of settings", () => {
    it("coalesces the Redis writes", async () => {
      const { party } = await hostParty();
      await settle();
      const set = vi.spyOn(redis, "set");
      const burst = Array.from({ length: 50 }, (_, i) =>
        settings({ bots: i % 2 === 0 ? "busy" : "few" }),
      );
      for (const next of burst) party.handle("host", { t: "partySettings", settings: next });
      const final = await stored(party.code);
      expect(set.mock.calls.length).toBeLessThanOrEqual(2);
      expect(final!.settings).toEqual(burst.at(-1));
    });
  });

  describe("from a guest", () => {
    it("answers onlyHost", async () => {
      const { party, host } = await hostParty();
      const guest = seat(party, "guest");
      party.handle("guest", { t: "partySettings", settings: settings({ gps: false }) });
      party.handle("guest", { t: "startParty" });
      party.handle("guest", { t: "kick", id: "host" });
      expect(errorsOf(guest.inbox)).toEqual(["onlyHost", "onlyHost", "onlyHost"]);
      expect(guest.inbox.last("partyError")!.message).toBe(PARTY_ERRORS.onlyHost.message);
      expect(host.inbox.last("partyState")!.settings.gps).toBe(true);
      expect(worlds).toHaveLength(0);
    });
  });

  describe("outside the room", () => {
    it("answers alreadyStarted", async () => {
      const { party, host } = await startedParty();
      party.handle("host", { t: "partySettings", settings: settings() });
      party.handle("host", { t: "startParty" });
      party.handle("host", { t: "kick", id: "guest" });
      expect(errorsOf(host.inbox)).toEqual(["alreadyStarted", "alreadyStarted", "alreadyStarted"]);
      expect(worlds).toHaveLength(1);
    });
  });

  describe("with one connected player", () => {
    it("refuses to start", async () => {
      const { party, host } = await hostParty();
      const guest = seat(party, "guest");
      party.disconnect("guest", guest.inbox);
      party.handle("host", { t: "startParty" });
      expect(errorsOf(host.inbox)).toEqual(["needPlayers"]);
      expect(worlds).toHaveLength(0);
    });
  });
});

describe("Party kick", () => {
  it("removes the player and blocks them", async () => {
    const { party, host } = await hostParty();
    const guest = seat(party, "guest");
    party.handle("host", { t: "kick", id: "guest" });
    expect(guest.inbox.last("partyError")).toEqual({
      t: "partyError",
      code: "kicked",
      message: PARTY_ERRORS.kicked.message,
    });
    expect(host.inbox.last("partyState")!.members.map((member) => member.id)).toEqual(["host"]);
    expect((await stored(party.code))!.kicked).toEqual(["guest"]);
    expect(party.join(profileFor("guest"), new Inbox())).toBe("kicked");
  });
});

describe("Party countdown", () => {
  it("opens the round world", async () => {
    const { world } = await startedParty();
    expect(world.map).toBe("london-soho");
    expect(world.options).toMatchObject({
      botTarget: partyBotTarget("off", "london-soho"),
      party: {
        roundSeconds: PARTY.roundSeconds,
        hardCapSeconds: PARTY.hardCapSeconds,
        countdownSeconds: PARTY.countdownSeconds,
        sharedClock: false,
        liveEvents: true,
      },
    });
    expect(world.startedWith).toEqual(["host", "guest"]);
    expect(world.running).toBe(true);
  });

  it("sends roundStart before welcome", async () => {
    const { host, guest } = await startedParty();
    for (const { inbox } of [host, guest]) {
      const kinds = inbox.kinds();
      expect(kinds.indexOf("roundStart")).toBeLessThan(kinds.indexOf("welcome"));
      expect(inbox.last("roundStart")).toEqual({
        t: "roundStart",
        round: 0,
        map: "london-soho",
        day: TEST_DAY,
        startTick: PARTY.countdownSeconds * TICK_RATE,
        roundSeconds: PARTY.roundSeconds,
      });
    }
    expect(host.inbox.last("partyState")).toMatchObject({
      phase: "countdown",
      round: 0,
      map: "london-soho",
      day: TEST_DAY,
      nextMap: null,
      endsInMs: PARTY.countdownSeconds * 1000,
    });
  });

  it("resolves a random map on start", async () => {
    const { party } = await hostParty();
    seat(party, "guest");
    party.handle("host", {
      t: "partySettings",
      settings: settings({ maps: ["random", "london"] }),
    });
    rolls = [0];
    party.handle("host", { t: "startParty" });
    await settle();
    expect(worlds[0]!.map).toBe("london");
  });

  it("goes to round at GO", async () => {
    const { host } = await startedParty();
    await settle(PARTY.countdownSeconds * 1000);
    expect(host.inbox.last("partyState")).toMatchObject({
      phase: "round",
      endsInMs: PARTY.hardCapSeconds * 1000,
    });
  });

  describe("with a shared clock", () => {
    it("runs the round on the shared clock", async () => {
      const { world, host } = await startedParty(2, { sharedClock: 90 });
      expect(world.options.party).toEqual({
        roundSeconds: 90,
        hardCapSeconds: realSecondsRemaining(90),
        countdownSeconds: PARTY.countdownSeconds,
        sharedClock: true,
        liveEvents: true,
      });
      expect(host.inbox.last("roundStart")).toMatchObject({ roundSeconds: 90 });
      await settle(PARTY.countdownSeconds * 1000);
      expect(host.inbox.last("partyState")).toMatchObject({
        endsInMs: realSecondsRemaining(90) * 1000,
      });
    });

    it("forwards liveEvents false when the host disables live events", async () => {
      const { world } = await startedParty(2, { sharedClock: 180, liveEvents: false });
      expect(world.options.party?.liveEvents).toBe(false);
    });
  });

  it("refreshes standings every second", async () => {
    const { host, world } = await startedParty();
    await settle(PARTY.countdownSeconds * 1000);
    world.cabs.set("host", { money: 42, onShift: true });
    host.inbox.clear();
    await settle(PARTY.standingsRefreshSeconds * 1000);
    expect(host.inbox.all("partyState")).toHaveLength(1);
    expect(host.inbox.last("partyState")!.members[0]).toMatchObject({
      inRound: true,
      driving: true,
      roundMoney: 42,
    });
  });

  describe("with a disconnected member", () => {
    it("leaves them out of the round", async () => {
      const { party, host } = await hostParty();
      seat(party, "guest");
      const away = seat(party, "away");
      party.disconnect("away", away.inbox);
      party.handle("host", { t: "startParty" });
      await settle();
      expect(worlds[0]!.startedWith).toEqual(["host", "guest"]);
      const view = host.inbox.last("partyState")!.members.find((member) => member.id === "away");
      expect(view).toMatchObject({ connected: false, inRound: false, roundMoney: null });
    });
  });

  describe("with a late joiner", () => {
    it("lets them sit the round out", async () => {
      const { party, world } = await startedParty();
      await settle(PARTY.countdownSeconds * 1000);
      const late = seat(party, "late");
      expect(late.inbox.all("roundStart")).toHaveLength(0);
      expect(late.inbox.all("welcome")).toHaveLength(0);
      expect(late.inbox.last("partyState")!.members[2]).toMatchObject({ inRound: false });
      party.handle("late", { t: "useItem" });
      expect(world.handled).toEqual([]);
    });
  });

  describe("when a player reconnects", () => {
    it("resumes their cab", async () => {
      const { party, guest, world } = await startedParty();
      party.disconnect("guest", guest.inbox);
      expect(world.disconnected).toEqual(["guest"]);
      const back = seat(party, "guest");
      expect(back.inbox.kinds().slice(-2)).toEqual(["roundStart", "welcome"]);
      expect(back.inbox.last("welcome")).toMatchObject({ resumed: true });
      party.handle("guest", { t: "useItem" });
      expect(world.handled).toEqual([["guest", { t: "useItem" }]]);
    });
  });
});

describe("Party round end", () => {
  it("banks money and starts the interlude", async () => {
    const { host, world } = await startedParty();
    world.end("clock", { host: 30, guest: 50 });
    expect(world.running).toBe(false);
    expect(host.inbox.last("roundEnd")).toEqual({
      t: "roundEnd",
      round: 0,
      map: "london-soho",
      reason: "clock",
      standings: [
        { id: "guest", name: "GUEST", money: 50, fares: 1, grade: "C", total: 50 },
        { id: "host", name: "HOST", money: 30, fares: 1, grade: "C", total: 30 },
      ],
    });
    expect(host.inbox.kinds().slice(-2)).toEqual(["roundEnd", "partyState"]);
    expect(host.inbox.last("partyState")).toMatchObject({
      phase: "interlude",
      round: 0,
      map: "london-soho",
      day: null,
      nextMap: "london",
      endsInMs: PARTY.interludeSeconds * 1000,
    });
    expect((await stored(host.inbox.last("partyState")!.code))!.members).toMatchObject([
      { id: "host", rounds: [30], total: 30 },
      { id: "guest", rounds: [50], total: 50 },
    ]);
  });

  it("counts down the next round", async () => {
    const { host, world } = await startedParty();
    world.end("clock", { host: 30, guest: 50 });
    await settle(PARTY.interludeSeconds * 1000);
    expect(worlds).toHaveLength(2);
    expect(worlds[1]!.map).toBe("london");
    expect(host.inbox.last("roundStart")).toMatchObject({ round: 1, map: "london" });
    expect(host.inbox.last("partyState")).toMatchObject({ phase: "countdown", round: 1 });
  });

  describe("when a round opens after midnight", () => {
    it("plays it on the new day", async () => {
      today = TEST_YESTERDAY;
      const { host, world } = await startedParty();
      expect(world.options.day).toBe(TEST_YESTERDAY);
      today = TEST_DAY;
      await settle(PARTY.countdownSeconds * 1000);
      expect(host.inbox.last("partyState")).toMatchObject({ phase: "round", day: TEST_YESTERDAY });
      world.end("clock", { host: 30, guest: 50 });
      await settle(PARTY.interludeSeconds * 1000);
      expect(worlds[1]!.options.day).toBe(TEST_DAY);
      expect(host.inbox.last("roundStart")).toMatchObject({ round: 1, day: TEST_DAY });
      expect(host.inbox.last("partyState")).toMatchObject({ round: 1, day: TEST_DAY });
    });
  });

  it("ignores an end from a stale world", async () => {
    const { host, world } = await startedParty();
    world.end("clock", { host: 30, guest: 50 });
    world.end("clock", { host: 99, guest: 99 });
    expect(host.inbox.all("roundEnd")).toHaveLength(1);
  });

  describe("after the last round", () => {
    it("ranks the party with shared places", async () => {
      const { party, host } = await startedParty(2);
      const third = seat(party, "third");
      worlds[0]!.end("clock", { host: 30, guest: 50 });
      await settle(PARTY.interludeSeconds * 1000);
      worlds[1]!.end("hardCap", { host: 40, guest: 20, third: 10 });
      expect(host.inbox.last("partyState")).toMatchObject({
        phase: "results",
        round: 1,
        map: "london",
        nextMap: null,
        endsInMs: null,
      });
      expect(third.inbox.last("partyResults")!.standings).toEqual([
        {
          id: "host",
          name: "HOST",
          car: "cabbie",
          place: 1,
          total: 70,
          rounds: [30, 40],
        },
        {
          id: "guest",
          name: "GUEST",
          car: "cabbie",
          place: 1,
          total: 70,
          rounds: [50, 20],
        },
        {
          id: "third",
          name: "THIRD",
          car: "cabbie",
          place: 3,
          total: 10,
          rounds: [null, 10],
        },
      ]);
    });
  });

  describe("when the round is abandoned", () => {
    it("ends the game with results", async () => {
      const { host, world } = await startedParty();
      world.end("abandoned", { host: 30, guest: 50 });
      expect(host.inbox.all("roundEnd")).toHaveLength(1);
      expect(host.inbox.last("partyState")).toMatchObject({
        phase: "results",
        round: 0,
        map: "london-soho",
      });
      expect(host.inbox.last("partyResults")!.standings).toMatchObject([
        { id: "guest", place: 1, total: 50, rounds: [50] },
        { id: "host", place: 2, total: 30, rounds: [30] },
      ]);
    });
  });

  describe("with too few players for the next round", () => {
    it("ends the game with results", async () => {
      const { party, host, guest, world } = await startedParty();
      world.end("clock", { host: 30, guest: 50 });
      party.disconnect("guest", guest.inbox);
      await settle(PARTY.interludeSeconds * 1000);
      expect(worlds).toHaveLength(1);
      expect(host.inbox.last("partyState")).toMatchObject({
        phase: "results",
        round: 0,
        map: "london-soho",
        nextMap: null,
      });
      expect(host.inbox.last("partyResults")!.standings.map((entry) => entry.total)).toEqual([
        50, 30,
      ]);
    });
  });

  describe("when a player leaves during world load", () => {
    it("does not start the round", async () => {
      let release = () => {};
      registry.close();
      registry = buildRegistry(() => new Promise((resolve) => (release = resolve)));
      const { party, host } = await hostParty();
      const guest = seat(party, "guest");
      party.handle("host", { t: "startParty" });
      await settle();
      party.disconnect("guest", guest.inbox);
      release();
      await settle();
      expect(worlds[0]!.startedWith).toBeNull();
      expect(worlds[0]!.running).toBe(false);
      expect(host.inbox.all("roundStart")).toHaveLength(0);
      expect(host.inbox.last("partyState")).toMatchObject({ phase: "room" });
    });
  });

  describe("when the round world is lost", () => {
    it("ends the round early", async () => {
      const { host, world } = await startedParty();
      world.options.onLost(world);
      expect(world.running).toBe(false);
      expect(host.inbox.last("partyState")).toMatchObject({ phase: "room", round: null });
    });

    it("keeps member connections open", async () => {
      const { host, guest, world } = await startedParty();
      await settle(PARTY.countdownSeconds * 1000);
      for (const client of world.clients.values()) client.lost("crashed");
      world.options.onLost(world);
      for (const { inbox } of [host, guest]) {
        expect(inbox.lostWith).toBeNull();
        expect(inbox.last("partyState")).toMatchObject({ phase: "room" });
      }
    });
  });

  describe("when the party closes during round start", () => {
    it("stops the world", async () => {
      const { party, host, release } = await startingParty();
      party.close();
      release();
      await settle();
      expect(worlds[0]!.running).toBe(false);
      expect(host.inbox.all("roundStart")).toHaveLength(0);
    });
  });

  describe("when a player drops during round start", () => {
    it("parks their cab", async () => {
      const { party, guest, release } = await startingParty();
      party.disconnect("guest", guest.inbox);
      expect(worlds[0]!.disconnected).toEqual(["guest"]);
      release();
      await settle();
      expect(worlds[0]!.running).toBe(true);
    });

    it("resumes them when they rejoin", async () => {
      const { party, guest, release } = await startingParty();
      party.disconnect("guest", guest.inbox);
      const back = seat(party, "guest");
      release();
      await settle();
      expect(back.inbox.kinds().filter((t) => t !== "partyState")).toEqual([
        "roundStart",
        "welcome",
      ]);
      expect(back.inbox.last("welcome")).toMatchObject({ resumed: true });
    });
  });

  describe("when frames arrive during round start", () => {
    it("keeps their send times", async () => {
      const { guest, release } = await startingParty();
      const client = worlds[0]!.clients.get("guest")!;
      client.sendEncoded('{"t":"snapshot"}', true, 100);
      release();
      await settle();
      client.sendEncoded('{"t":"snapshot"}', true, 200);
      expect(guest.inbox.sentAts).toEqual([100, 200]);
    });
  });

  describe("when everyone reloads in results", () => {
    it("still lets them go back to room", async () => {
      const { party, host, guest, world } = await startedParty(1);
      world.end("clock", { host: 30, guest: 50 });
      party.disconnect("host", host.inbox);
      party.disconnect("guest", guest.inbox);
      const back = [seat(party, "host"), seat(party, "guest")];
      for (const { inbox } of back) {
        expect(inbox.kinds().slice(0, 2)).toEqual(["partyState", "partyResults"]);
        expect(inbox.last("partyState")).toMatchObject({ phase: "results" });
      }
      party.handle("guest", { t: "backToRoom" });
      expect(back[0]!.inbox.last("partyState")).toMatchObject({ phase: "room" });
    });
  });
});

describe("Party backToRoom", () => {
  it("unlocks the room after results", async () => {
    const { party, host } = await hostParty();
    const guest = seat(party, "guest");
    party.handle("host", {
      t: "partySettings",
      settings: settings({ rounds: 1, maps: ["london"], locked: true }),
    });
    party.handle("host", { t: "startParty" });
    await settle();
    worlds[0]!.end("clock", { host: 1, guest: 2 });
    party.handle("guest", { t: "backToRoom" });
    expect(host.inbox.last("partyState")).toMatchObject({
      phase: "room",
      settings: { locked: false },
    });
    expect(guest.inbox.all("partyError")).toHaveLength(0);
  });

  describe("from a member not in the results", () => {
    it("is ignored", async () => {
      const { party, host, world } = await startedParty(1);
      const late = seat(party, "late");
      world.end("clock", { host: 30, guest: 50 });
      expect(late.inbox.last("partyResults")!.standings.map((entry) => entry.id)).toEqual([
        "guest",
        "host",
      ]);
      party.handle("late", { t: "backToRoom" });
      expect(host.inbox.last("partyState")).toMatchObject({ phase: "results" });
    });
  });

  describe("when every listed player has left", () => {
    it("lets a late joiner go back", async () => {
      const { party, host, guest, world } = await startedParty(1);
      const late = seat(party, "late");
      world.end("clock", { host: 30, guest: 50 });
      party.disconnect("host", host.inbox);
      party.disconnect("guest", guest.inbox);
      party.handle("late", { t: "backToRoom" });
      expect(late.inbox.last("partyState")).toMatchObject({ phase: "room" });
    });
  });

  it("is ignored outside results", async () => {
    const { party, host } = await startedParty();
    host.inbox.clear();
    party.handle("guest", { t: "backToRoom" });
    expect(host.inbox.messages).toEqual([]);
  });
});

describe("Party playAgain", () => {
  it("starts a fresh rematch directly from results and prunes disconnected guests", async () => {
    const { party, host, guest, world } = await startedParty(1);
    const left = seat(party, "left");
    party.disconnect("left", left.inbox);
    await settle(RECONNECT_GRACE_SECONDS * 1000);
    world.end("clock", { host: 40, guest: 25, left: 10 });

    host.inbox.clear();
    guest.inbox.clear();
    party.handle("host", { t: "playAgain" });
    await settle();

    expect(errorsOf(host.inbox)).toEqual([]);
    expect(worlds).toHaveLength(2);
    const state = host.inbox.last("partyState")!;
    expect(state.phase).toBe("countdown");
    expect(state.members.map((m) => m.id)).toEqual(["host", "guest"]);
    expect(state.members.every((m) => m.total === 0)).toBe(true);
    expect(guest.inbox.last("roundStart")).toMatchObject({ round: 0 });
  });

  it("allows host rematch from the room phase too", async () => {
    const { party, host } = await hostParty();
    seat(party, "guest");
    party.handle("host", { t: "playAgain" });
    await settle();

    expect(errorsOf(host.inbox)).toEqual([]);
    expect(worlds).toHaveLength(1);
    expect(host.inbox.last("partyState")!.phase).toBe("countdown");
  });

  it("rejects non-host rematch requests", async () => {
    const { party, guest, world } = await startedParty(1);
    world.end("clock", { host: 10, guest: 20 });
    party.handle("guest", { t: "playAgain" });
    expect(errorsOf(guest.inbox)).toEqual(["onlyHost"]);
    expect(worlds).toHaveLength(1);
  });

  it("requires at least two connected players", async () => {
    const { party, host, guest, world } = await startedParty(1);
    world.end("clock", { host: 10, guest: 20 });
    party.disconnect("guest", guest.inbox);
    party.handle("host", { t: "playAgain" });
    expect(errorsOf(host.inbox)).toEqual(["needPlayers"]);
    expect(worlds).toHaveLength(1);
  });

  it("rejects rematch while a round is already running", async () => {
    const { party, host } = await startedParty(1);
    party.handle("host", { t: "playAgain" });
    expect(errorsOf(host.inbox)).toEqual(["alreadyStarted"]);
    expect(worlds).toHaveLength(1);
  });
});

describe("Default party settings", () => {
  it("defaults to 1 round with a 3-minute shared clock", async () => {
    const { party, host } = await hostParty();
    seat(party, "guest");
    party.handle("host", { t: "startParty" });
    await settle();
    expect(worlds[0]!.options.party).toMatchObject({
      roundSeconds: 180,
      hardCapSeconds: realSecondsRemaining(180),
      sharedClock: true,
    });
    expect(host.inbox.last("roundStart")).toMatchObject({ roundSeconds: 180 });
  });
});

describe("Party host handover", () => {
  const graceMs = RECONNECT_GRACE_SECONDS * 1000;

  it("waits for the reconnect grace", async () => {
    const { party, host } = await hostParty();
    const guest = seat(party, "guest");
    party.disconnect("host", host.inbox);
    await settle(graceMs - 1);
    seat(party, "newcomer");
    expect(guest.inbox.last("partyState")!.hostId).toBe("host");
    party.join(profileFor("host"), host.inbox);
    await settle(graceMs);
    expect(guest.inbox.last("partyState")!.hostId).toBe("host");
  });

  describe("when the timer fires before the clock", () => {
    it("still hands over", async () => {
      const { party, host } = await hostParty();
      const guest = seat(party, "guest");
      party.disconnect("host", host.inbox);
      vi.setSystemTime(Date.now() - 1);
      await settle(graceMs);
      expect(guest.inbox.last("partyState")!.hostId).toBe("guest");
    });
  });

  it("passes host to the earliest joiner", async () => {
    const { party, host } = await hostParty();
    const early = seat(party, "early");
    const late = seat(party, "late");
    party.disconnect("early", early.inbox);
    party.join(profileFor("early"), early.inbox);
    party.disconnect("host", host.inbox);
    await settle(graceMs);
    const state = late.inbox.last("partyState")!;
    expect(state.hostId).toBe("early");
    expect(state.members.map((member) => member.id)).toEqual(["early", "late"]);
  });

  describe("during a game", () => {
    it("keeps the old host as a member", async () => {
      const { party, host, guest } = await startedParty();
      party.disconnect("host", host.inbox);
      await settle(graceMs);
      const state = guest.inbox.last("partyState")!;
      expect(state.hostId).toBe("guest");
      expect(state.members[0]).toMatchObject({ id: "host", connected: false, isHost: false });
    });
  });
});

describe("Party host before arrival", () => {
  async function waitingParty(): Promise<{ party: Party; friend: Seat }> {
    const code = (await registry.create({ id: "host", name: "HOST" }))!;
    const party = (await registry.open(code))!;
    return { party, friend: seat(party, "friend") };
  }

  it("keeps host while not yet arrived", async () => {
    const { party, friend } = await waitingParty();
    await settle(30_000);
    seat(party, "later");
    const state = friend.inbox.last("partyState")!;
    expect(state.hostId).toBe("host");
    expect(state.members.map((member) => member.id)).toEqual(["host", "friend", "later"]);
  });

  it("is still host after a late arrival", async () => {
    const { party, friend } = await waitingParty();
    await settle(30_000);
    const host = seat(party, "host");
    expect(friend.inbox.last("partyState")).toMatchObject({ hostId: "host" });
    party.handle("host", { t: "startParty" });
    await settle();
    expect(errorsOf(host.inbox)).toEqual([]);
    expect(worlds).toHaveLength(1);
  });

  describe("when the host never arrives", () => {
    it("drops them after the expiry", async () => {
      const { friend } = await waitingParty();
      await settle(PARTY.expirySeconds * 1000 - 1);
      expect(friend.inbox.last("partyState")!.hostId).toBe("host");
      await settle(1);
      const state = friend.inbox.last("partyState")!;
      expect(state.hostId).toBe("friend");
      expect(state.members.map((member) => member.id)).toEqual(["friend"]);
    });
  });
});

describe("Party members", () => {
  const graceMs = RECONNECT_GRACE_SECONDS * 1000;

  it("drops a room member after the grace", async () => {
    const { party, host } = await hostParty();
    const guest = seat(party, "guest");
    party.disconnect("guest", guest.inbox);
    expect(host.inbox.last("partyState")!.members[1]).toMatchObject({ connected: false });
    await settle(graceMs);
    expect(host.inbox.last("partyState")!.members.map((member) => member.id)).toEqual(["host"]);
  });

  it("ignores a stale connection closing", async () => {
    const { party, host } = await hostParty();
    seat(party, "guest");
    party.disconnect("guest", new Inbox());
    expect(host.inbox.last("partyState")!.members[1]).toMatchObject({ connected: true });
  });

  describe("during a game", () => {
    it("keeps them until the room", async () => {
      const { party, host, guest, world } = await startedParty(1);
      const third = seat(party, "third");
      party.disconnect("guest", guest.inbox);
      await settle(graceMs);
      expect(host.inbox.last("partyState")!.members[1]).toMatchObject({
        id: "guest",
        connected: false,
      });
      world.end("clock", { host: 5, guest: 9 });
      party.handle("host", { t: "backToRoom" });
      const ids = third.inbox.last("partyState")!.members.map((member) => member.id);
      expect(ids).toEqual(["host", "third"]);
    });
  });
});

describe("Party record", () => {
  it("refreshes the TTL while someone is connected", async () => {
    const { party } = await hostParty();
    await settle(59_000);
    expect(await redis.ttl(`party:${party.code}`)).toBe(PARTY.expirySeconds - 59);
    await settle(1_000);
    expect(await redis.ttl(`party:${party.code}`)).toBe(PARTY.expirySeconds);
  });

  it("is gone after the expiry", async () => {
    const { party, host } = await hostParty();
    party.disconnect("host", host.inbox);
    await settle((PARTY.expirySeconds + PARTY_TTL_REFRESH_SECONDS) * 1000);
    expect(await redis.get(`party:${party.code}`)).toBeNull();
    expect(await registry.open(party.code)).toBeNull();
  });

  describe("after a restart", () => {
    it("restores the party in the room", async () => {
      const { party } = await startedParty();
      worlds[0]!.end("clock", { host: 30, guest: 50 });
      await settle();
      const restarted = buildRegistry();
      const restored = (await restarted.open(party.code))!;
      const host = new Inbox();
      expect(restored.join(profileFor("host"), host)).toBeNull();
      expect(host.last("partyState")).toMatchObject({ phase: "room", round: null });
      expect(host.last("partyState")!.members).toMatchObject([
        { id: "host", connected: true, total: 30 },
        { id: "guest", connected: false, total: 50 },
      ]);
      restarted.close();
    });
  });

  describe("round mood selection", () => {
    it("passes an explicit host mood to the created round world", async () => {
      const { world } = await startedParty(1, { mood: "sunset" });
      expect(world.options.mood).toBe("sunset");
    });

    it("resolves random mood using random() to a concrete city mood", async () => {
      const { party, host } = await hostParty();
      seat(party, "guest");
      party.handle("host", {
        t: "partySettings",
        settings: settings({ rounds: 1, maps: ["london-soho"], mood: "random" }),
      });
      rolls = [0.76];
      party.handle("host", { t: "startParty" });
      await settle();
      expect(worlds.at(-1)!.options.mood).toBe("wet");
      expect(host.inbox.last("partyState")?.phase).toBe("countdown");
    });
  });
});
