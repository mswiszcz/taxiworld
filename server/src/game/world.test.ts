import {
  AD_ROTATION_MS,
  CARS,
  FIRST_SHIFT_SECONDS,
  INTEREST_RADIUS,
  MAX_PLAYERS_PER_WORLD,
  RECONNECT_GRACE_SECONDS,
  TICK_RATE,
  decodeSnapshot,
  type AdSlot,
  type ServerMessage,
  type SnapshotMessage,
} from "@taxiworld/shared";
import { afterEach, describe, expect, it } from "vitest";
import { buildTestRuntime, profileFor, seededRandom } from "../test/fixtures.ts";
import { park } from "../test/simulation.ts";
import { Lobby } from "./lobby.ts";
import type { ShiftOutcome } from "./progress.ts";
import { TICKS_PER_SNAPSHOT, World } from "./world.ts";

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
    { record: (shift) => recorded.push(shift) },
    {
      botTarget: 0,
      random: seededRandom(),
    },
  );
}

describe("Lobby", () => {
  let lobby: Lobby;
  afterEach(() => lobby.close());

  function quietLobby() {
    lobby = new Lobby(async () => runtime, noShifts, { botTarget: 0, random: seededRandom() });
    return lobby;
  }

  async function fill(count: number, prefix = "p") {
    for (let i = 0; i < count; i++) {
      await lobby.join("london", profileFor(`${prefix}${i}`), recorder().client);
    }
    for (const world of lobby.worldsFor("london")) world.stop();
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
    for (let i = 0; i < 60; i++) first!.disconnect(`p${i}`);
    steps(first!, RECONNECT_GRACE_SECONDS);
    await fill(1, "late");
    expect([first!.humans, second!.humans]).toEqual([41, 1]);
  });

  it("closes a world when its last driver expires", async () => {
    quietLobby();
    await fill(1);
    const [world] = lobby.worldsFor("london");
    world!.disconnect("p0");
    steps(world!, RECONNECT_GRACE_SECONDS);
    expect(lobby.worldsFor("london")).toEqual([]);
  });

  describe("when reconnecting within the grace period", () => {
    it("resumes the parked cab", async () => {
      quietLobby();
      await fill(MAX_PLAYERS_PER_WORLD + 1);
      const [, second] = lobby.worldsFor("london");
      second!.disconnect(`p${MAX_PLAYERS_PER_WORLD}`);
      const { messages, client } = recorder();
      const world = await lobby.join("london", profileFor(`p${MAX_PLAYERS_PER_WORLD}`), client);
      expect(world).toBe(second);
      expect(messages[0]).toMatchObject({ t: "welcome", resumed: true });
    });
  });

  describe("without city data", () => {
    it("refuses to join", async () => {
      lobby = new Lobby(async () => null, noShifts);
      expect(await lobby.join("london", profileFor("a"), recorder().client)).toBeNull();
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
      tickRate: TICK_RATE,
      resumed: false,
      roster: [{ net: 1, name: "A", car: "cabbie", driver: "ruby", bot: false, cosmetics: {} }],
      brokenProps: [],
      spec: CARS.cabbie,
      ads: [],
    });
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
        hop: false,
        dash: false,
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

describe("World house ads", () => {
  const billboard: AdSlot = { id: 0, kind: "billboard", position: [0, 0], heading: 0 };
  const post: AdSlot = { id: 1, kind: "post", position: [40, 0], heading: 0 };

  function adWorld(clock: { ms: number }, adSlots: AdSlot[]) {
    return new World("w", buildTestRuntime([], [], adSlots), noShifts, {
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
      [0, "house-parties-wide"],
      [1, "house-drivers-tall"],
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
        [0, "house-shop-wide"],
        [1, "house-advertise-tall"],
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
