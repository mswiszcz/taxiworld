import {
  cabBuildSchema,
  encodeBuild,
  AD_ROTATION_MS,
  CARS,
  FIRST_SHIFT_SECONDS,
  INTEREST_RADIUS,
  MAX_PLAYERS_PER_WORLD,
  PARODY_CREATIVES,
  PUBLIC_ROUND,
  RECONNECT_GRACE_SECONDS,
  TICK_RATE,
  adSlotProp,
  decodeSnapshot,
  type AdSlot,
  type ServerMessage,
  type SnapshotMessage,
} from "@taxiworld/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AdServing, ServableCampaign } from "../ads/types.ts";
import {
  TEST_DAY,
  TEST_PERSONA,
  TEST_YESTERDAY,
  buildTestCity,
  buildTestRuntime,
  profileFor,
  regularCustomers,
  seededRandom,
} from "../test/fixtures.ts";
import { hostRecorder } from "../test/host.ts";
import { carrying, deliver, ofKind, park } from "../test/simulation.ts";
import { InProcessWorldHost } from "./host/inProcessHost.ts";
import { Lobby } from "./lobby.ts";
import type { ShiftOutcome } from "./progress.ts";
import { createCityRuntime, type CityRuntime } from "./simulation.ts";
import { AD_SAMPLE_TICKS, TICKS_PER_SNAPSHOT, World } from "./world.ts";

const runtime = buildTestRuntime();
const noShifts = { record: () => undefined };

function recorder() {
  const messages: ServerMessage[] = [];
  return { messages, client: { send: (message: ServerMessage) => messages.push(message) } };
}

function snapshots(messages: ServerMessage[]): SnapshotMessage[] {
  return messages.filter((message): message is SnapshotMessage => message.t === "snapshot");
}

function steps(world: World, seconds: number): void {
  for (let i = 0; i < Math.round(seconds * TICK_RATE); i++) world.step();
}

function quietWorld(recorded: ShiftOutcome[] = []) {
  return new World(
    "w",
    runtime,
    TEST_DAY,
    { record: (shift) => recorded.push(shift) },
    {
      botTarget: 0,
      random: seededRandom(),
    },
  );
}

describe("Lobby", () => {
  let host: InProcessWorldHost;
  let lobby: Lobby;
  beforeEach(() => vi.useFakeTimers());
  afterEach(async () => {
    await host.close();
    vi.useRealTimers();
  });

  function quietLobby(loadCity: () => Promise<CityRuntime | null> = async () => runtime) {
    host = new InProcessWorldHost({ loadCity, shifts: noShifts, random: seededRandom() });
    lobby = new Lobby(host, { botTarget: 0 });
    return lobby;
  }

  async function fill(count: number, prefix = "p", day = TEST_DAY) {
    for (let i = 0; i < count; i++) {
      await lobby.join("london", day, profileFor(`${prefix}${i}`), hostRecorder().client);
    }
  }

  async function expireGrace() {
    await vi.advanceTimersByTimeAsync(RECONNECT_GRACE_SECONDS * 1000);
  }

  it("opens a new world when one is full", async () => {
    quietLobby();
    await fill(MAX_PLAYERS_PER_WORLD + 1);
    expect(lobby.worldsFor("london").map((world) => world.humans)).toEqual([
      MAX_PLAYERS_PER_WORLD,
      1,
    ]);
  });

  it("joins the fullest world with space", async () => {
    quietLobby();
    await fill(MAX_PLAYERS_PER_WORLD + 1);
    const [first, second] = lobby.worldsFor("london");
    const drop = Math.floor(MAX_PLAYERS_PER_WORLD / 2);
    for (let i = 0; i < drop; i++) first!.disconnect(`p${i}`);
    await expireGrace();
    await fill(1, "late");
    expect([first!.humans, second!.humans]).toEqual([MAX_PLAYERS_PER_WORLD - drop + 1, 1]);
  });

  it("closes a world when its last driver expires", async () => {
    quietLobby();
    await fill(1);
    const [world] = lobby.worldsFor("london");
    world!.disconnect("p0");
    await expireGrace();
    expect(lobby.worldsFor("london")).toEqual([]);
  });

  it("opens a new world once existing worlds pass the join window", async () => {
    quietLobby();
    await fill(1, "early");
    await vi.advanceTimersByTimeAsync((PUBLIC_ROUND.joinWindowSeconds + 1) * 1000);
    await fill(1, "fresh");
    expect(lobby.worldsFor("london").map((world) => world.humans)).toEqual([1, 1]);
  });

  it("exposes hotDrop on welcome for late joiners inside the join window", async () => {
    quietLobby();
    await fill(1, "starter");
    await vi.advanceTimersByTimeAsync(4_000);
    const { messages, client } = hostRecorder();
    await lobby.join("london", TEST_DAY, profileFor("late"), client);
    expect(messages[0]).toMatchObject({ t: "welcome", hotDrop: true });
  });

  it("rotates public wave moods across sunny, dusk, sunset, and wet", async () => {
    quietLobby();
    const moods: unknown[] = [];
    for (let i = 0; i < 4; i++) {
      const { messages, client } = hostRecorder();
      await lobby.join("london", TEST_DAY, profileFor(`w${i}`), client);
      moods.push((messages[0] as Extract<ServerMessage, { t: "welcome" }>).mood);
      await vi.advanceTimersByTimeAsync((PUBLIC_ROUND.joinWindowSeconds + 1) * 1000);
    }
    expect(moods).toEqual(["sunny", "dusk", "sunset", "wet"]);
  });

  describe("when reconnecting within the grace period", () => {
    it("resumes the parked cab", async () => {
      quietLobby();
      await fill(MAX_PLAYERS_PER_WORLD + 1);
      const [, second] = lobby.worldsFor("london");
      second!.disconnect(`p${MAX_PLAYERS_PER_WORLD}`);
      const { messages, client } = hostRecorder();
      const world = await lobby.join(
        "london",
        TEST_DAY,
        profileFor(`p${MAX_PLAYERS_PER_WORLD}`),
        client,
      );
      expect(world).toBe(second);
      expect(messages[0]).toMatchObject({ t: "welcome", resumed: true, day: TEST_DAY });
    });
  });

  describe("with days", () => {
    it("welcomes with the world's day", async () => {
      quietLobby();
      const { messages, client } = hostRecorder();
      const world = await lobby.join("london", TEST_YESTERDAY, profileFor("a"), client);
      expect(world?.day).toBe(TEST_YESTERDAY);
      expect(messages[0]).toMatchObject({ t: "welcome", day: TEST_YESTERDAY });
    });

    it("opens a world for another day", async () => {
      quietLobby();
      await fill(1, "old", TEST_YESTERDAY);
      await fill(1, "new", TEST_DAY);
      expect(lobby.worldsFor("london").map((world) => [world.day, world.humans])).toEqual([
        [TEST_YESTERDAY, 1],
        [TEST_DAY, 1],
      ]);
    });

    it("never resumes a cab from another day", async () => {
      quietLobby();
      await fill(1, "p", TEST_YESTERDAY);
      const [old] = lobby.worldsFor("london");
      old!.disconnect("p0");
      const world = await lobby.join("london", TEST_DAY, profileFor("p0"), hostRecorder().client);
      expect(world).not.toBe(old);
      expect(world?.day).toBe(TEST_DAY);
    });

    it("closes an old day's world when empty", async () => {
      quietLobby();
      await fill(1, "p", TEST_YESTERDAY);
      await fill(1, "q", TEST_DAY);
      const [old] = lobby.worldsFor("london");
      old!.disconnect("p0");
      await expireGrace();
      expect(lobby.worldsFor("london").map((world) => world.day)).toEqual([TEST_DAY]);
    });
  });

  describe("without city data", () => {
    it("refuses to join", async () => {
      quietLobby(async () => null);
      expect(
        await lobby.join("london", TEST_DAY, profileFor("a"), hostRecorder().client),
      ).toBeNull();
    });
  });
});

describe("World", () => {
  it("welcomes with the roster before snapshots", () => {
    const world = quietWorld();
    const { messages, client } = recorder();
    world.add(profileFor("a"), client);
    for (let i = 0; i < TICKS_PER_SNAPSHOT; i++) world.step();
    expect(messages.map((message) => message.t)).toEqual(["welcome", "events", "snapshot"]);
    expect(messages[0]).toEqual({
      t: "welcome",
      selfId: "a",
      net: 1,
      city: "london",
      day: TEST_DAY,
      tickRate: TICK_RATE,
      resumed: false,
      mood: "sunny",
      roster: [
        {
          net: 1,
          name: "A",
          car: "cabbie",
          persona: TEST_PERSONA,
          bot: false,
          build: encodeBuild({ body: "hackney", cosmetics: {}, plate: undefined }),
        },
      ],
      brokenProps: [],
      spec: CARS.cabbie,
      ads: [],
      passport: null,
    });
  });

  it("welcomes the driver with their own plate", () => {
    const world = quietWorld();
    const { messages, client } = recorder();
    world.add(profileFor("a", { loadout: { tuning: {}, cosmetics: {}, plate: "CAB 9" } }), client);
    const welcome = messages[0] as Extract<ServerMessage, { t: "welcome" }>;
    expect(welcome.plate).toBe("CAB 9");
    expect(cabBuildSchema.parse(welcome.roster[0]!.build).plate).toBeUndefined();
  });

  it("welcomes with the tuned spec", () => {
    const world = quietWorld();
    const { messages, client } = recorder();
    const loadout = { tuning: { engine: "longGears" as const }, cosmetics: {} };
    world.add(profileFor("a", { loadout }), client);
    const welcome = messages[0] as Extract<ServerMessage, { t: "welcome" }>;
    expect(welcome.spec).toBe(world.simulation.find("a")!.spec);
    expect(welcome.spec.maxSpeed).toBeGreaterThan(CARS.cabbie.maxSpeed);
  });

  describe("when a driver disconnects", () => {
    it("keeps the cab parked", () => {
      const world = quietWorld();
      const watcher = recorder();
      world.add(profileFor("a"), recorder().client);
      world.add(profileFor("b"), watcher.client);
      park(world.simulation.find("b")!, [-300, 300]);
      park(world.simulation.find("a")!, [-280, 300]);
      world.disconnect("a");
      steps(world, RECONNECT_GRACE_SECONDS - 1);
      const last = decodeSnapshot(snapshots(watcher.messages).at(-1)!);
      expect(last.cars.find((car) => car.net === 1)).toMatchObject({ parked: true });
    });

    it("resumes the same shift on return", () => {
      const world = quietWorld();
      world.add(profileFor("a"), recorder().client);
      world.handle("a", {
        t: "input",
        seq: 50,
        throttle: 0,
        steer: 0,
        handbrake: false,
        nitro: false,
      });
      steps(world, 3);
      world.disconnect("a");
      steps(world, 5);
      const { messages, client } = recorder();
      world.add(profileFor("a"), client);
      expect(messages[0]).toMatchObject({ t: "welcome", net: 1, resumed: true });
      expect(world.simulation.find("a")).toMatchObject({
        timeLeft: expect.closeTo(FIRST_SHIFT_SECONDS - 8),
        lastInputSeq: 0,
      });
    });

    it("banks the shift after the grace period", () => {
      const recorded: ShiftOutcome[] = [];
      const world = quietWorld(recorded);
      const watcher = recorder();
      world.add(profileFor("a"), recorder().client);
      world.add(profileFor("b"), watcher.client);
      world.simulation.find("a")!.money = 42;
      world.disconnect("a");
      steps(world, RECONNECT_GRACE_SECONDS);
      expect(recorded).toEqual([expect.objectContaining({ ownerId: "a", money: 42, grade: "E" })]);
      expect(world.simulation.find("a")).toBeUndefined();
      const events = watcher.messages.flatMap((m) => (m.t === "events" ? m.events : []));
      expect(events).toContainEqual({ kind: "left", net: 1 });
    });
  });

  describe("interest management", () => {
    function apart() {
      const world = quietWorld();
      const near = recorder();
      world.add(profileFor("a"), near.client);
      world.add(profileFor("b"), recorder().client);
      world.add(profileFor("c"), recorder().client);
      const [a, b, c] = ["a", "b", "c"].map((id) => world.simulation.find(id)!);
      park(a!, [-390, -390]);
      park(b!, [-390 + INTEREST_RADIUS - 20, -390]);
      park(c!, [390, 390]);
      return { world, near, a: a!, b: b!, c: c! };
    }

    it("sends only cars within range", () => {
      const { world, near, a, b } = apart();
      steps(world, TICKS_PER_SNAPSHOT / TICK_RATE);
      const snapshot = decodeSnapshot(snapshots(near.messages).at(-1)!);
      expect(snapshot.cars.map((car) => car.net).sort()).toEqual([a.net, b.net].sort());
    });

    it("always sends the board and crown", () => {
      const { world, near, c } = apart();
      c.money = 99;
      steps(world, TICKS_PER_SNAPSHOT / TICK_RATE);
      const snapshot = decodeSnapshot(snapshots(near.messages).at(-1)!);
      expect(snapshot.board[0]).toEqual({ net: c.net, money: 99 });
      expect(snapshot.crown).toMatchObject({ net: c.net });
      expect(snapshot.self).toMatchObject({ rank: 2, ranked: 3 });
    });

    it("filters out far events", () => {
      const { world, near, a, c } = apart();
      world.simulation.emit({ kind: "splash", net: c.net });
      world.simulation.emit({ kind: "splash", net: a.net });
      world.step();
      const events = near.messages.flatMap((m) => (m.t === "events" ? m.events : []));
      expect(events.filter((event) => event.kind === "splash")).toEqual([
        { kind: "splash", net: a.net },
      ]);
    });

    it("keeps a neighbour's shift results private", () => {
      const { world, near, a, b } = apart();
      b.timeLeft = 1 / TICK_RATE / 2;
      a.timeLeft = 1 / TICK_RATE / 2;
      world.step();
      const events = near.messages.flatMap((m) => (m.t === "events" ? m.events : []));
      expect(events.filter((event) => event.kind === "shiftOver")).toEqual([
        expect.objectContaining({ net: a.net }),
      ]);
    });

    it("keeps far customers out", () => {
      const { world, near } = apart();
      steps(world, TICKS_PER_SNAPSHOT / TICK_RATE);
      const snapshot = decodeSnapshot(snapshots(near.messages).at(-1)!);
      for (const customer of snapshot.customers) {
        expect(Math.hypot(customer.x + 390, customer.y + 390)).toBeLessThanOrEqual(INTEREST_RADIUS);
      }
    });
  });
});

describe("World passport", () => {
  function welcomeOf(messages: ServerMessage[]) {
    return messages[0] as Extract<ServerMessage, { t: "welcome" }>;
  }

  it("welcomes with the profile's stamps", () => {
    const world = quietWorld();
    const { messages, client } = recorder();
    world.add(profileFor("a", { passport: [{ landmark: "tower", gold: true }] }), client);
    expect(welcomeOf(messages).passport).toEqual([{ landmark: "tower", gold: true }]);
  });

  describe("when resumed", () => {
    it("welcomes with the cab's stamps", () => {
      const world = quietWorld();
      world.add(profileFor("a", { passport: [] }), recorder().client);
      const cab = world.simulation.find("a")!;
      cab.mission = null;
      regularCustomers(world.simulation);
      carrying(world.simulation, cab);
      const [dropoff] = ofKind(deliver(world.simulation, cab), "dropoff");
      world.disconnect("a");
      steps(world, 1);
      const { messages, client } = recorder();
      world.add(profileFor("a", { passport: [] }), client);
      const landmark = runtime.data.landmarks[dropoff!.landmark]!.id;
      expect(welcomeOf(messages)).toMatchObject({
        resumed: true,
        passport: [{ landmark, gold: dropoff!.stamp === "gold" }],
      });
    });
  });

  describe("in a party world", () => {
    it("welcomes without a passport", () => {
      const world = new World("w", runtime, TEST_DAY, noShifts, {
        botTarget: 0,
        random: seededRandom(),
        party: { roundSeconds: 60, hardCapSeconds: 120, countdownSeconds: 1, sharedClock: false },
      });
      const { messages, client } = recorder();
      world.add(profileFor("a", { passport: [] }), client);
      expect(welcomeOf(messages).passport).toBeNull();
    });
  });
});

describe("World parody ads", () => {
  const billboard: AdSlot = { id: 0, kind: "billboard", position: [0, 0], heading: 0 };
  const post: AdSlot = { id: 1, kind: "post", position: [40, 0], heading: 0 };

  function adWorld(clock: { ms: number }, adSlots: AdSlot[]) {
    return new World("w", buildTestRuntime([], [], adSlots), TEST_DAY, noShifts, {
      botTarget: 0,
      random: seededRandom(),
      clock: () => clock.ms,
    });
  }

  function adMessages(messages: ServerMessage[]): ServerMessage[] {
    return messages.filter((message) => message.t === "ads");
  }

  it("welcomes with the current round's creatives", () => {
    const world = adWorld({ ms: 0 }, [billboard, post]);
    const { messages, client } = recorder();
    world.add(profileFor("a"), client);
    const welcome = messages[0] as Extract<ServerMessage, { t: "welcome" }>;
    expect(welcome.ads).toEqual([
      [0, PARODY_CREATIVES.billboard[0]],
      [1, PARODY_CREATIVES.post[1 % PARODY_CREATIVES.post.length]],
    ]);
  });

  it("sends the new creatives to every client on a new round", () => {
    const clock = { ms: 0 };
    const world = adWorld(clock, [billboard, post]);
    const first = recorder();
    const second = recorder();
    world.add(profileFor("a"), first.client);
    world.add(profileFor("b"), second.client);
    clock.ms = AD_ROTATION_MS;
    steps(world, 1);
    const expected = {
      t: "ads",
      ads: [
        [0, PARODY_CREATIVES.billboard[1 % PARODY_CREATIVES.billboard.length]],
        [1, PARODY_CREATIVES.post[2 % PARODY_CREATIVES.post.length]],
      ],
    };
    expect(adMessages(first.messages)).toEqual([expected]);
    expect(adMessages(second.messages)).toEqual([expected]);
  });

  it("sends no ads while the round is unchanged", () => {
    const clock = { ms: 0 };
    const world = adWorld(clock, [billboard, post]);
    const { messages, client } = recorder();
    world.add(profileFor("a"), client);
    clock.ms = AD_ROTATION_MS - 1;
    steps(world, 1);
    expect(adMessages(messages)).toEqual([]);
  });

  it("sends no ads without slots", () => {
    const clock = { ms: 0 };
    const world = adWorld(clock, []);
    const { messages, client } = recorder();
    world.add(profileFor("a"), client);
    clock.ms = AD_ROTATION_MS;
    steps(world, 1);
    expect(adMessages(messages)).toEqual([]);
  });
});

describe("World paid ads", () => {
  const billboard: AdSlot = { id: 0, kind: "billboard", position: [0, 0], heading: 0 };
  const post: AdSlot = { id: 1, kind: "post", position: [25, 2], heading: 0 };
  const inView: [number, number] = [30, 0];
  const outOfView: [number, number] = [-300, 0];

  function campaign(creative: string): ServableCampaign {
    return {
      id: "campaign-1",
      advertiserId: "advertiser-1",
      cpmPence: 500,
      markets: [],
      creatives: { billboard: [creative], post: [], wall: [] },
    };
  }

  function serving() {
    const recorded: [string, string, number, string][] = [];
    const catalog = { version: 1, list: [campaign("ad-first")], campaigns: () => catalog.list };
    const ads: AdServing = {
      catalog,
      impressions: {
        record: async (player, map, slot, campaignId) => {
          recorded.push([player, map, slot, campaignId]);
        },
      },
    };
    return { ads, catalog, recorded };
  }

  function paidWorld(
    ads: AdServing,
    options: { buildings?: boolean; log?: { error: () => void } } = {},
  ) {
    const city = buildTestCity([], [billboard, post]);
    if (options.buildings) {
      city.buildings = [
        {
          height: 10,
          base: 0,
          footprint: [
            [10, -5],
            [20, -5],
            [20, 5],
            [10, 5],
          ],
        },
      ];
    }
    return new World(
      "w",
      { ...createCityRuntime("london", city), hotspots: [] },
      TEST_DAY,
      noShifts,
      {
        botTarget: 0,
        random: seededRandom(),
        clock: () => 0,
        ads,
        log: options.log,
      },
    );
  }

  function join(world: World, id = "a", bot = false) {
    const { messages, client } = recorder();
    world.add(profileFor(id, { bot }), client);
    return { messages, cab: world.simulation.find(id)! };
  }

  function reportLoaded(world: World, id = "a", creative = "ad-first") {
    world.handle(id, { t: "adsLoaded", ads: [[0, creative]] });
  }

  function sampleAt(world: World, id: string, [x, y]: [number, number]) {
    while ((world.simulation.tick + 1) % AD_SAMPLE_TICKS !== 0) world.step();
    const cab = world.simulation.find(id)!;
    Object.assign(cab.car, { x, y, heading: Math.PI, vx: 0, vy: 0 });
    world.step();
  }

  function adMessages(messages: ServerMessage[]): ServerMessage[] {
    return messages.filter((message) => message.t === "ads");
  }

  it("welcomes with the paid creative", () => {
    const { ads } = serving();
    const world = paidWorld(ads);
    const { messages } = join(world);
    const welcome = messages[0] as Extract<ServerMessage, { t: "welcome" }>;
    expect(welcome.ads).toContainEqual([0, "ad-first"]);
  });

  it("re-sends only slots a new catalog changed", () => {
    const { ads, catalog } = serving();
    const world = paidWorld(ads);
    const { messages } = join(world);
    catalog.list = [campaign("ad-second")];
    catalog.version = 2;
    world.step();
    expect(adMessages(messages)).toEqual([{ t: "ads", ads: [[0, "ad-second"]] }]);
  });

  it("sends nothing on an unchanged version", () => {
    const { ads, catalog } = serving();
    const world = paidWorld(ads);
    const { messages } = join(world);
    catalog.list = [campaign("ad-second")];
    steps(world, 1);
    expect(adMessages(messages)).toEqual([]);
  });

  it("records after two visible samples", () => {
    const { ads, recorded } = serving();
    const world = paidWorld(ads);
    join(world);
    reportLoaded(world);
    sampleAt(world, "a", inView);
    expect(recorded).toEqual([]);
    sampleAt(world, "a", inView);
    expect(recorded).toEqual([["a", "london", 0, "campaign-1"]]);
  });

  it("records again once restored", () => {
    const { ads, recorded } = serving();
    const world = paidWorld(ads);
    join(world);
    reportLoaded(world);
    world.simulation.world.breakProp(adSlotProp(0));
    sampleAt(world, "a", inView);
    world.simulation.world.restoreProp(adSlotProp(0));
    sampleAt(world, "a", inView);
    sampleAt(world, "a", inView);
    expect(recorded).toEqual([["a", "london", 0, "campaign-1"]]);
  });

  it("welcomes a late joiner with it broken", () => {
    const { ads } = serving();
    const world = paidWorld(ads);
    world.simulation.world.breakProp(adSlotProp(0));
    const { messages } = join(world);
    const welcome = messages[0] as Extract<ServerMessage, { t: "welcome" }>;
    expect(welcome.brokenProps).toEqual([adSlotProp(0)]);
  });

  it("restarts the dwell after an impression", () => {
    const { ads, recorded } = serving();
    const world = paidWorld(ads);
    join(world);
    reportLoaded(world);
    for (let i = 0; i < 3; i++) sampleAt(world, "a", inView);
    expect(recorded).toHaveLength(1);
    sampleAt(world, "a", inView);
    expect(recorded).toHaveLength(2);
  });

  it("resets the dwell on a hidden sample", () => {
    const { ads, recorded } = serving();
    const world = paidWorld(ads);
    join(world);
    reportLoaded(world);
    sampleAt(world, "a", inView);
    sampleAt(world, "a", outOfView);
    sampleAt(world, "a", inView);
    expect(recorded).toEqual([]);
  });

  it("logs a failed record", async () => {
    const { ads } = serving();
    const failure = new Error("redis down");
    ads.impressions.record = () => Promise.reject(failure);
    const log = { error: vi.fn() };
    const world = paidWorld(ads, { log });
    join(world);
    reportLoaded(world);
    sampleAt(world, "a", inView);
    sampleAt(world, "a", inView);
    await vi.waitFor(() => expect(log.error).toHaveBeenCalled());
    expect(log.error.mock.calls[0]![0]).toMatchObject({ err: failure, slotId: 0 });
  });

  describe("when nothing is recorded", () => {
    function twoSamples(world: World, id = "a") {
      sampleAt(world, id, inView);
      sampleAt(world, id, inView);
    }

    it("with the billboard broken", () => {
      const { ads, recorded } = serving();
      const world = paidWorld(ads);
      join(world);
      reportLoaded(world);
      world.simulation.world.breakProp(adSlotProp(0));
      twoSamples(world);
      expect(recorded).toEqual([]);
    });

    it("without adsLoaded", () => {
      const { ads, recorded } = serving();
      const world = paidWorld(ads);
      join(world);
      twoSamples(world);
      expect(recorded).toEqual([]);
    });

    it("with a stale loaded creative", () => {
      const { ads, recorded } = serving();
      const world = paidWorld(ads);
      join(world);
      reportLoaded(world, "a", "ad-other");
      twoSamples(world);
      expect(recorded).toEqual([]);
    });

    it("with a bot cab", () => {
      const { ads, recorded } = serving();
      const world = paidWorld(ads);
      join(world, "bot", true);
      reportLoaded(world, "bot");
      twoSamples(world, "bot");
      expect(recorded).toEqual([]);
    });

    it("with a cab off shift", () => {
      const { ads, recorded } = serving();
      const world = paidWorld(ads);
      const { cab } = join(world);
      reportLoaded(world);
      cab.onShift = false;
      twoSamples(world);
      expect(recorded).toEqual([]);
    });

    it("with a building in the way", () => {
      const { ads, recorded } = serving();
      const world = paidWorld(ads, { buildings: true });
      join(world);
      reportLoaded(world);
      twoSamples(world);
      expect(recorded).toEqual([]);
    });

    it("with a parody on the slot", () => {
      const { ads, recorded } = serving();
      const world = paidWorld(ads);
      const { messages } = join(world);
      const welcome = messages[0] as Extract<ServerMessage, { t: "welcome" }>;
      const parodyPost = welcome.ads.filter(([slotId]) => slotId === post.id);
      world.handle("a", { t: "adsLoaded", ads: parodyPost });
      twoSamples(world);
      expect(recorded).toEqual([]);
    });

    it("with a fresh welcome", () => {
      const { ads, recorded } = serving();
      const world = paidWorld(ads);
      join(world);
      reportLoaded(world);
      world.disconnect("a");
      world.add(profileFor("a"), recorder().client);
      twoSamples(world);
      expect(recorded).toEqual([]);
    });
  });

  describe("devPower message", () => {
    it("grants, triggers, fills nitro, and clears superpowers when not in production", () => {
      const world = quietWorld();
      const { client } = recorder();
      world.add(profileFor("a"), client);
      const cab = world.simulation.find("a")!;
      world.simulation.parcels.parcels.length = 0;
      cab.item = null;
      world.handle("a", { t: "startShift" });

      world.handle("a", { t: "devPower", action: "grant", item: "tubeExpress" });
      expect(cab.item).toBe("tubeExpress");

      world.handle("a", { t: "devPower", action: "trigger", item: "midas" });
      world.step();
      expect(cab.item).toBeNull();
      expect(cab.effects.some((e) => e.kind === "midas")).toBe(true);

      cab.car.nitro = 0.1;
      world.handle("a", { t: "devPower", action: "fillNitro" });
      expect(cab.car.nitro).toBe(1);

      world.handle("a", { t: "devPower", action: "clear" });
      expect(cab.effects).toEqual([]);
      expect(cab.item).toBeNull();

      world.handle("a", { t: "devPower", action: "spawnOrb", orb: "hyperLondon" });
      expect(world.simulation.activeChaosOrb()).toMatchObject({
        kind: "hyperLondon",
        phase: "active",
      });

      world.handle("a", { t: "devPower", action: "triggerOrb", orb: "pinballBomb" });
      expect(world.simulation.activeChaosOrb()).toMatchObject({
        kind: "pinballBomb",
        phase: "windup",
        claimerNet: cab.net,
      });

      world.handle("a", { t: "devPower", action: "clear" });
      expect(world.simulation.activeChaosOrb()).toBeNull();
    });

    it("ignores devPower when NODE_ENV is production", () => {
      const prevEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = "production";
      try {
        const world = quietWorld();
        const { client } = recorder();
        world.add(profileFor("a"), client);
        const cab = world.simulation.find("a")!;
        world.simulation.parcels.parcels.length = 0;
        world.handle("a", { t: "startShift" });
        cab.item = null;

        world.handle("a", { t: "devPower", action: "grant", item: "juggernaut" });
        world.handle("a", { t: "devPower", action: "trigger", item: "midas" });
        world.handle("a", { t: "devPower", action: "spawnOrb", orb: "hyperLondon" });
        world.step();

        expect(cab.item).toBeNull();
        expect(cab.effects).toEqual([]);
        expect(world.simulation.activeChaosOrb()).toBeNull();
      } finally {
        process.env.NODE_ENV = prevEnv;
      }
    });
  });
});
