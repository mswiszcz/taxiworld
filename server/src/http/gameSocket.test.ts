import fastifyWebsocket from "@fastify/websocket";
import {
  CARS,
  MAX_MESSAGE_BYTES,
  TICK_RATE,
  cabBuildSchema,
  decodeBinarySnapshot,
  decodeSnapshot,
  defaultPersona,
  encodeBuild,
  encodePersona,
  personaSchema,
  type Persona,
} from "@taxiworld/shared";
import Fastify, { type FastifyInstance } from "fastify";
import RedisMock from "ioredis-mock";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import WebSocket from "ws";
import { buildApp } from "../app.ts";
import {
  adDirectoryForTests,
  buildTestApp,
  cityDirectoryWithFixture,
  registerUser,
  type TestApp,
} from "../test/app.ts";
import { TEST_DAY, TEST_YESTERDAY } from "../test/fixtures.ts";
import { startTestDatabase, type TestDatabase } from "../test/database.ts";
import { SessionStore } from "../auth/sessions.ts";
import { ProgressionRepository } from "../db/progression.ts";
import { UserRepository } from "../db/users.ts";
import { WalletRepository } from "../db/wallet.ts";
import { AdPerksStore } from "../game/adPerksStore.ts";
import { InProcessWorldHost } from "../game/host/inProcessHost.ts";
import { Lobby } from "../game/lobby.ts";
import { Party } from "../game/party.ts";
import { PartyRegistry } from "../game/partyRegistry.ts";
import { PartyStore } from "../game/partyStore.ts";
import type { PassportSource } from "../game/progress.ts";
import { TEST_PERSONA, buildTestRuntime } from "../test/fixtures.ts";
import { connectSocket } from "../test/socket.ts";
import type { WorldHandle } from "../game/host/types.ts";
import { CLOSE_CODES, MAX_BAD_MESSAGES, STALE_FRAME_MS, registerGameSocket } from "./gameSocket.ts";

let database: TestDatabase;
let app: FastifyInstance;
let redis: TestApp["redis"];
let url: string;

beforeAll(async () => {
  database = await startTestDatabase();
});
afterAll(async () => database.stop());
afterEach(async () => app.close());

async function serve(worldWorkers = 0): Promise<void> {
  await database.reset();
  ({ app, redis } = await buildTestApp(database, { worldWorkers }));
  const address = await app.listen({ port: 0, host: "127.0.0.1" });
  url = `${address.replace("http", "ws")}/ws`;
}

async function guestToken(name = "Visitor"): Promise<string> {
  const response = await app.inject({ method: "POST", url: "/api/auth/guest", payload: { name } });
  return response.json().token;
}

const WELCOMED = { t: "welcome", city: "london", resumed: false };

function hello(token: string) {
  return { t: "hello", token, city: "london", day: TEST_DAY, car: "hatch", persona: TEST_PERSONA };
}

async function joinLobby() {
  const join = vi.spyOn(Lobby.prototype, "join");
  const client = await connectSocket(url);
  client.send(hello(await guestToken()));
  const welcome = await client.next("welcome");
  const world = (await join.mock.results[0]!.value) as WorldHandle;
  const connection = join.mock.calls[0]![3];
  join.mockRestore();
  const handleRaw = vi.spyOn(world, "handleRaw");
  return { client, welcome, connection, handleRaw };
}

describe.each([0, 1])("WebSocket /ws on %i world workers", (worldWorkers) => {
  beforeEach(() => serve(worldWorkers));

  describe("without a hello", () => {
    it("rejects gameplay messages", async () => {
      const client = await connectSocket(url);
      client.send({ t: "startShift" });
      expect(await client.next("error")).toMatchObject({ code: "unauthorized" });
      expect(await client.closed).toBe(CLOSE_CODES.unauthorized);
    });
  });

  describe("with an invalid token", () => {
    it("closes as unauthorized", async () => {
      const client = await connectSocket(url);
      client.send(hello("forged-token"));
      expect(await client.next("error")).toMatchObject({ code: "unauthorized" });
      expect(await client.closed).toBe(CLOSE_CODES.unauthorized);
    });
  });

  describe("with a day", () => {
    it.each([TEST_DAY, TEST_YESTERDAY])("welcomes on %s", async (day) => {
      const client = await connectSocket(url);
      client.send({ ...hello(await guestToken()), day });
      expect(await client.next("welcome")).toMatchObject({ t: "welcome", day });
      client.socket.close();
    });

    it.each(["2026-12-04", "2026-12-07"])("refuses %s", async (day) => {
      const client = await connectSocket(url);
      client.send({ ...hello(await guestToken()), day });
      expect(await client.next("error")).toMatchObject({ message: "City is not available" });
      expect(await client.closed).toBe(CLOSE_CODES.unavailable);
    });
  });

  describe("with a valid hello", () => {
    it("welcomes and streams snapshots", async () => {
      const { token, user } = await registerUser(app);
      const client = await connectSocket(url);
      client.send(hello(token));
      const welcome = await client.next("welcome");
      expect(welcome).toMatchObject({
        t: "welcome",
        selfId: user.id,
        city: "london",
        tickRate: TICK_RATE,
        resumed: false,
      });
      const net = welcome.t === "welcome" ? welcome.net : -1;
      expect(welcome.t === "welcome" && welcome.roster).toContainEqual({
        net,
        name: user.username,
        car: "hatch",
        persona: TEST_PERSONA,
        bot: false,
        build: encodeBuild({ body: "hackney", cosmetics: {}, plate: undefined }),
      });
      const message = await client.next("snapshot");
      const snapshot = decodeSnapshot(message);
      expect(snapshot.self).toMatchObject({ net, onShift: true, lastInputSeq: 0 });
      expect(snapshot.cars.map((car) => car.net)).toContain(net);
      client.socket.close();
    });

    it("shows the chosen London body to others", async () => {
      const { token } = await registerUser(app);
      const client = await connectSocket(url);
      client.send({ ...hello(token), car: "cabbie", body: "london" });
      const welcome = await client.next("welcome");
      const self =
        welcome.t === "welcome" ? welcome.roster.find((e) => e.net === welcome.net) : null;
      expect(cabBuildSchema.parse(self?.build).body).toBe("london");
      client.socket.close();
    });

    it("accepts a guest token", async () => {
      const client = await connectSocket(url);
      client.send(hello(await guestToken()));
      const welcome = await client.next("welcome");
      expect(welcome.t === "welcome" && welcome.selfId).toMatch(/^guest-/);
      expect(welcome).toMatchObject({ spec: CARS.hatch });
      client.send({ t: "useItem" });
      await client.next("snapshot");
      client.socket.close();
    });

    it("answers bad messages with an error", async () => {
      const { token } = await registerUser(app);
      const client = await connectSocket(url);
      client.send(hello(token));
      await client.next("welcome");
      client.send("{not json");
      client.send({ t: "input", seq: -1 });
      expect(await client.next("error")).toMatchObject({ code: "badMessage" });
      expect(await client.next("error")).toMatchObject({ code: "badMessage" });
      expect(client.socket.readyState).toBe(WebSocket.OPEN);
      client.socket.close();
    });

    it("replaces an older connection", async () => {
      const { token } = await registerUser(app);
      const first = await connectSocket(url);
      first.send(hello(token));
      await first.next("welcome");
      const second = await connectSocket(url);
      second.send(hello(token));
      await second.next("welcome");
      expect(await first.closed).toBe(CLOSE_CODES.replaced);
      second.socket.close();
    });

    it("resumes the cab after a reconnect", async () => {
      const token = await guestToken();
      const first = await connectSocket(url);
      first.send(hello(token));
      const before = await first.next("welcome");
      first.socket.close();
      await first.closed;
      const second = await connectSocket(url);
      second.send(hello(token));
      const after = await second.next("welcome");
      expect(after).toMatchObject({ resumed: true, net: before.t === "welcome" && before.net });
      second.socket.close();
    });
  });

  describe("when the server closes", () => {
    it("banks the shift in progress", async () => {
      const { token, user } = await registerUser(app);
      const client = await connectSocket(url);
      client.send(hello(token));
      await client.next("welcome");
      await client.next("snapshot");
      await app.close();
      const { rows } = await database.pool.query("SELECT owner_id FROM shift_metrics");
      expect(rows).toEqual([{ owner_id: user.id }]);
    });
  });

  describe("with an oversized message", () => {
    it("closes the connection", async () => {
      const client = await connectSocket(url);
      client.send("x".repeat(MAX_MESSAGE_BYTES + 1));
      expect(await client.closed).toBe(1009);
    });
  });
});

describe("WebSocket /ws", () => {
  beforeEach(() => serve());

  describe("with a lobby world", () => {
    it("forwards raw input to the world", async () => {
      const { client, welcome, handleRaw } = await joinLobby();
      const input = JSON.stringify({
        t: "input",
        seq: 1,
        throttle: 1,
        steer: 0,
        handbrake: false,
        nitro: false,
      });
      client.send(input);
      await client.next("snapshot", (message) => decodeSnapshot(message).self.lastInputSeq === 1);
      expect(handleRaw).toHaveBeenCalledWith(welcome.t === "welcome" && welcome.selfId, input);
      client.socket.close();
    });

    it("closes after too many bad raw messages", async () => {
      const { client, handleRaw } = await joinLobby();
      for (let i = 0; i <= MAX_BAD_MESSAGES; i++) client.send("{not json");
      expect(await client.closed).toBe(CLOSE_CODES.policy);
      expect(handleRaw).toHaveBeenCalledTimes(MAX_BAD_MESSAGES + 1);
    });

    it("rejects binary frames on main", async () => {
      const { client, handleRaw } = await joinLobby();
      client.socket.send(Buffer.from("{}"), { binary: true });
      expect(await client.next("error")).toMatchObject({ code: "badMessage" });
      expect(handleRaw).not.toHaveBeenCalled();
      client.socket.close();
    });
  });

  describe("with a paid cab", () => {
    async function helloIn(token: string, car: string) {
      const client = await connectSocket(url);
      client.send({ ...hello(token), car });
      return client;
    }

    async function guestOwning(car: string): Promise<string> {
      const response = await app.inject({
        method: "POST",
        url: "/api/auth/guest",
        payload: { name: "Visitor" },
      });
      const { token, user } = response.json();
      await new WalletRepository(database.pool).credit(database.pool, user.id, 2000, "test", "s");
      await new ProgressionRepository(database.pool).addRep(database.pool, user.id, 4500);
      const bought = await app.inject({
        method: "POST",
        url: "/api/shop/buy",
        payload: { item: car },
        headers: { authorization: `Bearer ${token}` },
      });
      expect(bought.statusCode).toBe(200);
      return token;
    }

    it("refuses it when not owned", async () => {
      const client = await helloIn(await guestToken(), "pickup");
      expect(await client.next("error")).toEqual({
        t: "error",
        code: "carLocked",
        message: "You don't own that cab",
      });
      expect(await client.closed).toBe(CLOSE_CODES.carLocked);
    });

    it("accepts a free cab with no inventory", async () => {
      const client = await helloIn(await guestToken(), "cabbie");
      expect(await client.next("welcome")).toMatchObject(WELCOMED);
      client.socket.close();
    });

    it("accepts it after purchase", async () => {
      const client = await helloIn(await guestOwning("pickup"), "pickup");
      expect(await client.next("welcome")).toMatchObject(WELCOMED);
      client.socket.close();
    });

    it("keeps the live connection when refused", async () => {
      const token = await guestToken();
      const live = await helloIn(token, "hatch");
      await live.next("welcome");
      const refused = await helloIn(token, "pickup");
      expect(await refused.closed).toBe(CLOSE_CODES.carLocked);
      await live.next("snapshot");
      expect(live.socket.readyState).toBe(WebSocket.OPEN);
      live.socket.close();
    });
  });

  describe("with a persona in the hello", () => {
    const boss: Persona = { ...defaultPersona("male"), wear: { top: "top_boss" } };

    async function rosterPersona(token: string, persona: Persona | string): Promise<Persona> {
      const client = await connectSocket(url);
      const sent = typeof persona === "string" ? persona : encodePersona(persona);
      client.send({ ...hello(token), persona: sent });
      const welcome = await client.next("welcome");
      client.socket.close();
      if (welcome.t !== "welcome") throw new Error("no welcome");
      const self = welcome.roster.find((entry) => entry.net === welcome.net)!;
      return personaSchema.parse(self.persona);
    }

    async function account(...items: string[]): Promise<string> {
      const { token, user } = await registerUser(app);
      for (const item of items) {
        await database.pool.query("INSERT INTO inventory (owner_id, item) VALUES ($1, $2)", [
          user.id,
          item,
        ]);
      }
      return token;
    }

    it("wears an owned paid top", async () => {
      const persona = await rosterPersona(await account("top_boss"), boss);
      expect(persona.wear.top).toBe("top_boss");
    });

    it("swaps an unowned top for the default", async () => {
      const persona = await rosterPersona(await account(), boss);
      expect(persona.wear.top).toBe(defaultPersona("male").wear.top);
    });

    it("swaps a top when a different paid top is owned", async () => {
      const persona = await rosterPersona(await account("top_doctor"), boss);
      expect(persona.wear.top).toBe(defaultPersona("male").wear.top);
    });

    it("gives a guest the default top", async () => {
      const persona = await rosterPersona(await guestToken(), boss);
      expect(persona.wear.top).toBe(defaultPersona("male").wear.top);
    });

    it("empties an unowned optional slot", async () => {
      const pilot: Persona = { ...defaultPersona("female"), wear: { hat: "hat_pilot" } };
      const persona = await rosterPersona(await account(), pilot);
      expect(persona.wear.hat).toBeUndefined();
      expect(persona.body).toBe("female");
    });

    it("keeps a guest's beard on a male body", async () => {
      const bearded: Persona = { ...defaultPersona("male"), wear: { beard: "beard_05" } };
      const persona = await rosterPersona(await guestToken(), bearded);
      expect(persona.wear.beard).toBe("beard_05");
    });

    it("drops a beard on a female body", async () => {
      const bearded: Persona = { ...defaultPersona("female"), wear: { beard: "beard_05" } };
      const persona = await rosterPersona(await guestToken(), bearded);
      expect(persona.wear.beard).toBeUndefined();
      expect(persona.body).toBe("female");
    });

    it("joins a version-3 persona as default", async () => {
      const persona = await rosterPersona(await account(), "3m21100000100000002010100");
      expect(persona).toEqual(defaultPersona("male"));
    });
  });

  describe("with frames from a worker batch", () => {
    const frame = (message: string) => JSON.stringify({ t: "error", code: "badMessage", message });

    it("drops stale droppable frames", async () => {
      const { client, connection } = await joinLobby();
      connection.sendEncoded(frame("stale"), true, Date.now() - STALE_FRAME_MS - 50);
      connection.sendEncoded(frame("fresh"), true, Date.now());
      expect(await client.next("error")).toMatchObject({ message: "fresh" });
      client.socket.close();
    });

    it("never drops non-droppable frames", async () => {
      const { client, connection } = await joinLobby();
      connection.sendEncoded(frame("old"), false, Date.now() - STALE_FRAME_MS - 50);
      expect(await client.next("error")).toMatchObject({ message: "old" });
      client.socket.close();
    });
  });
});

describe("WebSocket /ws origin", () => {
  let guarded: FastifyInstance;
  let guardedUrl: string;
  let host: string;

  beforeEach(() => serve());
  beforeEach(async () => {
    guarded = (
      await buildTestApp(database, {
        corsOrigins: ["https://*.poki-gdn.com"],
      })
    ).app;
    const address = await guarded.listen({ port: 0, host: "127.0.0.1" });
    guardedUrl = `${address.replace("http", "ws")}/ws`;
    host = new URL(address).host;
  });
  afterEach(async () => guarded.close());

  async function join(target: string, origin?: string, platform = "web") {
    const join = vi.spyOn(Lobby.prototype, "join");
    const client = await connectSocket(target, origin ? { origin } : {});
    client.send({ ...hello(await guestToken()), platform });
    const welcome = await client.next("welcome");
    client.socket.close();
    const profile = join.mock.calls[0]?.[2];
    join.mockRestore();
    return { welcome, platform: profile?.platform };
  }

  describe("with allowed origins", () => {
    it("accepts a listed origin", async () => {
      expect((await join(guardedUrl, "https://game.poki-gdn.com")).welcome).toMatchObject(WELCOMED);
    });

    it("accepts its own host", async () => {
      expect((await join(guardedUrl, `http://${host}`)).welcome).toMatchObject(WELCOMED);
    });

    it("accepts a request without an Origin", async () => {
      expect((await join(guardedUrl)).welcome).toMatchObject(WELCOMED);
    });

    it("refuses a foreign origin", async () => {
      await expect(
        connectSocket(guardedUrl, { origin: "https://evil.example.com" }),
      ).rejects.toThrow("403");
    });
  });

  describe("with a Poki hello", () => {
    it("plays as Poki from a portal", async () => {
      const joined = await join(guardedUrl, "https://game.poki-gdn.com", "poki");
      expect(joined.platform).toBe("poki");
    });

    it("plays as web from its own host", async () => {
      expect((await join(guardedUrl, `http://${host}`, "poki")).platform).toBe("web");
    });

    it("plays as web without an Origin", async () => {
      expect((await join(guardedUrl, undefined, "poki")).platform).toBe("web");
    });

    it("plays as web without allowed origins", async () => {
      expect((await join(url, "https://game.poki-gdn.com", "poki")).platform).toBe("web");
    });
  });

  describe("without allowed origins", () => {
    it("accepts any origin", async () => {
      expect((await join(url, "https://evil.example.com")).welcome).toMatchObject(WELCOMED);
    });
  });
});

describe("WebSocket /ws passport", () => {
  const load = vi.fn<PassportSource["load"]>();
  let sessions: SessionStore;
  let parties: PartyRegistry;

  beforeEach(async () => {
    await database.reset();
    load.mockReset();
    const redis = new RedisMock();
    await redis.flushall();
    sessions = new SessionStore(redis);
    const host = new InProcessWorldHost({
      loadCity: async () => buildTestRuntime(),
      shifts: { record: () => undefined },
    });
    app = Fastify();
    parties = new PartyRegistry(new PartyStore(redis), {
      node: "test",
      random: Math.random,
      log: app.log,
      createWorld: async () => null,
      today: () => TEST_DAY,
    });
    await app.register(fastifyWebsocket);
    registerGameSocket(app, {
      sessions,
      users: new UserRepository(database.pool),
      lobby: new Lobby(host, { botTarget: 0 }),
      loadouts: {
        load: async () => ({ loadout: { tuning: {}, cosmetics: {} }, owned: new Set() }),
      },
      passport: { load },
      parties,
      origins: { allows: null },
      today: () => TEST_DAY,
    });
    app.addHook("onClose", async () => {
      await host.close();
      parties.close();
      redis.disconnect();
    });
    const address = await app.listen({ port: 0, host: "127.0.0.1" });
    url = `${address.replace("http", "ws")}/ws`;
  });

  async function welcomeFor(token: string) {
    const client = await connectSocket(url);
    client.send(hello(token));
    const welcome = await client.next("welcome");
    client.socket.close();
    return welcome;
  }

  describe("with a public city", () => {
    it("welcomes with the loaded stamps", async () => {
      load.mockResolvedValue([{ landmark: "tower", gold: true }]);
      const { token, id } = await sessions.createGuest("Visitor");
      const welcome = await welcomeFor(token);
      expect(welcome).toMatchObject({ passport: [{ landmark: "tower", gold: true }] });
      expect(load).toHaveBeenCalledWith(id, "london");
    });
  });

  describe("when the load fails", () => {
    it("joins with an empty passport", async () => {
      load.mockRejectedValue(new Error("database down"));
      const { token } = await sessions.createGuest("Visitor");
      expect(await welcomeFor(token)).toMatchObject({ passport: [] });
    });
  });

  describe("with a party", () => {
    it("does not load the passport", async () => {
      const join = vi.spyOn(Party.prototype, "join");
      const { token, id } = await sessions.createGuest("Visitor");
      const code = (await parties.create({ id, name: "Visitor" }))!;
      const client = await connectSocket(url);
      client.send({ ...hello(token), city: undefined, day: undefined, party: code });
      await client.next("partyState");
      client.socket.close();
      expect(join.mock.calls[0]?.[0]).toMatchObject({ id, passport: null });
      expect(load).not.toHaveBeenCalled();
      join.mockRestore();
    });
  });
});

describe("WebSocket /ws test drive", () => {
  beforeEach(() => serve(0));

  it("allows one public join with a granted test drive and locks on the second", async () => {
    const { token } = await registerUser(app);
    const granted = await app.inject({
      method: "POST",
      url: "/api/wallet/ad-test-drive",
      headers: { authorization: `Bearer ${token}` },
      payload: { car: "pickup" },
    });
    expect(granted.statusCode).toBe(200);

    const first = await connectSocket(url);
    first.send({ ...hello(token), car: "pickup" });
    expect(await first.next("welcome")).toMatchObject({ t: "welcome", spec: CARS.pickup });
    first.socket.close();

    const second = await connectSocket(url);
    second.send({ ...hello(token), car: "pickup" });
    expect(await second.next("error")).toMatchObject({ code: "carLocked" });
    expect(await second.closed).toBe(CLOSE_CODES.carLocked);
  });
});

describe("WebSocket /ws next public round", () => {
  beforeEach(() => serve(0));

  it("re-queues an off-shift player into a fresh public wave on startShift", async () => {
    const joinSpy = vi.spyOn(Lobby.prototype, "join");
    const client = await connectSocket(url);
    client.send(hello(await guestToken()));
    const first = await client.next("welcome");
    const firstWorld = (await joinSpy.mock.results[0]!.value) as WorldHandle;
    const cabSpy = vi.spyOn(firstWorld, "find").mockReturnValue({ money: 25, onShift: false });

    client.send({ t: "startShift" });
    const second = await client.next("welcome");
    expect(second).toMatchObject({ t: "welcome", city: "london", resumed: false });
    expect(joinSpy).toHaveBeenCalledTimes(2);
    expect(joinSpy.mock.calls[1]?.[4]).toBe(firstWorld.id);
    expect(first.t).toBe("welcome");
    cabSpy.mockRestore();
    joinSpy.mockRestore();
    client.socket.close();
  });

  it("consumes a granted charged-start item once across requeued waves", async () => {
    const { token, user } = await registerUser(app);
    const joinSpy = vi.spyOn(Lobby.prototype, "join");
    const perks = new AdPerksStore(redis);
    await perks.grantStartItem(user.id, "freezeClock");

    const client = await connectSocket(url);
    client.send(hello(token));
    const first = await client.next("welcome");
    expect(first).toMatchObject({ t: "welcome", chargedStart: "freezeClock" });
    expect(await perks.peekStartItem(user.id)).toBeNull();

    const firstWorld = (await joinSpy.mock.results[0]!.value) as WorldHandle;
    const cabSpy = vi.spyOn(firstWorld, "find").mockReturnValue({ money: 40, onShift: false });
    await perks.grantStartItem(user.id, "juggernaut");

    client.send({ t: "startShift" });
    const second = await client.next("welcome");
    expect(second).toMatchObject({ t: "welcome", chargedStart: "juggernaut" });
    expect(await perks.peekStartItem(user.id)).toBeNull();

    const secondWorld = (await joinSpy.mock.results[1]!.value) as WorldHandle;
    const secondSpy = vi.spyOn(secondWorld, "find").mockReturnValue({ money: 10, onShift: false });
    client.send({ t: "startShift" });
    const third = await client.next("welcome");
    expect(third).toMatchObject({ t: "welcome" });
    expect(third).not.toHaveProperty("chargedStart");

    cabSpy.mockRestore();
    secondSpy.mockRestore();
    joinSpy.mockRestore();
    client.socket.close();
  });
});

describe("Poki lean mode (storageMode: lean, redis: null)", () => {
  async function serveLean(worldWorkers = 0): Promise<void> {
    await database.reset();
    app = await buildApp({
      pool: database.pool,
      redis: null,
      storageMode: "lean",
      cityDirectory: await cityDirectoryWithFixture(),
      adDirectory: await adDirectoryForTests(),
      today: () => TEST_DAY,
      worldWorkers,
    });
    const address = await app.listen({ port: 0, host: "127.0.0.1" });
    url = `${address.replace("http", "ws")}/ws`;
  }

  beforeEach(() => serveLean(0));

  it("joins statelessly via hello.profile, requeues with Podium Boost profile, and flushes telemetry", async () => {
    const health = await app.inject({ method: "GET", url: "/health" });
    expect(health.statusCode).toBe(200);
    expect(health.json()).toEqual({ ok: true });

    const joinSpy = vi.spyOn(Lobby.prototype, "join");
    const client = await connectSocket(url);
    client.send({
      t: "hello",
      token: "poki-local",
      city: "london",
      day: TEST_DAY,
      car: "cabbie",
      persona: TEST_PERSONA,
      platform: "poki",
      profile: {
        id: "poki-12345678",
        name: "LeanCab_1",
        rep: 300,
        loadout: { tuning: { engine: "torqueCam" }, cosmetics: {}, plate: "POKI1" },
        passport: [{ landmark: "big-ben", gold: false }],
        firstShiftEligible: true,
        coinBoostShifts: 0,
      },
    });
    const welcome = await client.next("welcome");
    expect(welcome).toMatchObject({
      t: "welcome",
      selfId: "poki-12345678",
      plate: "POKI1",
      passport: [{ landmark: "big-ben", gold: false }],
    });

    const firstWorld = (await joinSpy.mock.results[0]!.value) as WorldHandle;
    const cabSpy = vi.spyOn(firstWorld, "find").mockReturnValue({ money: 120, onShift: false });
    client.send({
      t: "startShift",
      profile: {
        rep: 420,
        loadout: { tuning: { engine: "torqueCam" }, cosmetics: {}, plate: "POKI2" },
        passport: [{ landmark: "big-ben", gold: true }],
        firstShiftEligible: false,
        coinBoostShifts: 1,
        startItem: "juggernaut",
      },
    });
    const second = await client.next("welcome");
    expect(second).toMatchObject({
      t: "welcome",
      selfId: "poki-12345678",
      plate: "POKI2",
      chargedStart: "juggernaut",
      passport: [{ landmark: "big-ben", gold: true }],
    });

    const metric = await app.inject({
      method: "POST",
      url: "/api/metrics/event",
      payload: { ownerId: "poki-12345678", kind: "firstDrive", valueMs: 1850, meta: "desktop" },
    });
    expect(metric.statusCode).toBe(204);

    const party = await app.inject({
      method: "POST",
      url: "/api/parties",
      headers: { authorization: "Bearer poki-12345678" },
      payload: { name: "LeanCab_1" },
    });
    expect(party.statusCode).toBe(201);
    expect(party.json()).toMatchObject({ code: expect.any(String), ws: "/ws" });

    cabSpy.mockRestore();
    joinSpy.mockRestore();
    client.socket.close();
    await app.close();

    const rows = await database.pool.query<{ kind: string; value_ms: number }>(
      "SELECT kind, value_ms FROM client_metrics WHERE owner_id = 'poki-12345678'",
    );
    expect(rows.rows).toEqual([{ kind: "firstDrive", value_ms: 1850 }]);
  });

  it("rejects offensive Poki profile names", async () => {
    const client = await connectSocket(url);
    client.send({
      t: "hello",
      token: "poki-local",
      city: "london",
      day: TEST_DAY,
      car: "cabbie",
      persona: TEST_PERSONA,
      platform: "poki",
      profile: {
        id: "poki-12345678",
        name: "fuckyou",
      },
    });
    expect(await client.next("error")).toMatchObject({ code: "unauthorized" });
    expect(await client.closed).toBe(CLOSE_CODES.unauthorized);
  });
});

describe.each([0, 1])("WebSocket /ws binary snapshots on %i world workers", (worldWorkers) => {
  beforeEach(() => serve(worldWorkers));

  it("streams snapshots as binary frames when hello sets binary: true", async () => {
    const token = await guestToken("BinDriver");
    const ws = new WebSocket(url);
    await new Promise<void>((resolve, reject) => {
      ws.once("open", () => resolve());
      ws.once("error", reject);
    });

    const received = await new Promise<{
      welcomeNet: number;
      binarySnapshots: number;
      decodedNet: number;
    }>((resolve, reject) => {
      let welcomeNet = -1;
      let binarySnapshots = 0;
      const timer = setTimeout(
        () => reject(new Error("timed out waiting for binary snapshot")),
        5000,
      );
      ws.on("message", (data, isBinary) => {
        if (!isBinary) {
          const msg = JSON.parse(data.toString()) as { t: string; net?: number };
          if (msg.t === "welcome") welcomeNet = msg.net ?? -1;
          return;
        }
        binarySnapshots++;
        const snapshot = decodeSnapshot(decodeBinarySnapshot(data as Buffer));
        if (welcomeNet >= 0 && snapshot.self.net === welcomeNet && snapshot.cars.length >= 1) {
          clearTimeout(timer);
          resolve({ welcomeNet, binarySnapshots, decodedNet: snapshot.self.net });
        }
      });
      ws.send(JSON.stringify({ ...hello(token), binary: true }));
    });

    expect(received.binarySnapshots).toBeGreaterThanOrEqual(1);
    expect(received.decodedNet).toBe(received.welcomeNet);
    ws.close();
  });
});

describe("WebSocket /ws MAX_CCU guardrail", () => {
  it("admits up to maxCcu distinct players, rejects extras with unavailable, and allows reconnects", async () => {
    await database.reset();
    ({ app, redis } = await buildTestApp(database, {
      storageMode: "lean",
      redis: null,
      maxCcu: 1,
      metricsToken: "metrics-secret",
    }));
    const address = await app.listen({ port: 0, host: "127.0.0.1" });
    url = `${address.replace("http", "ws")}/ws`;

    const first = await connectSocket(url);
    first.send({
      t: "hello",
      token: "poki-1",
      city: "london",
      day: TEST_DAY,
      car: "cabbie",
      persona: TEST_PERSONA,
      platform: "poki",
      profile: { id: "poki-firstplayer1", name: "FirstCab" },
    });
    expect(await first.next("welcome")).toMatchObject({
      t: "welcome",
      selfId: "poki-firstplayer1",
    });

    const second = await connectSocket(url);
    second.send({
      t: "hello",
      token: "poki-2",
      city: "london",
      day: TEST_DAY,
      car: "cabbie",
      persona: TEST_PERSONA,
      platform: "poki",
      profile: { id: "poki-secondplayer2", name: "SecondCab" },
    });
    expect(await second.next("error")).toMatchObject({
      code: "badMessage",
      message: "City is not available",
    });
    expect(await second.closed).toBe(CLOSE_CODES.unavailable);

    // Same playerId replacing its existing connection succeeds even at maxCcu.
    const reconnect = await connectSocket(url);
    reconnect.send({
      t: "hello",
      token: "poki-1b",
      city: "london",
      day: TEST_DAY,
      car: "cabbie",
      persona: TEST_PERSONA,
      platform: "poki",
      profile: { id: "poki-firstplayer1", name: "FirstCab" },
    });
    expect(await reconnect.next("welcome")).toMatchObject({
      t: "welcome",
      selfId: "poki-firstplayer1",
    });
    expect(await first.closed).toBe(CLOSE_CODES.replaced);

    const metricsRes = await app.inject({
      url: "/metrics",
      headers: { authorization: "Bearer metrics-secret" },
    });
    expect(metricsRes.statusCode).toBe(200);
    expect(metricsRes.json()).toMatchObject({
      ccu: 1,
      maxCcu: 1,
      ws: { activePlayers: 1, overloadRejects: 1 },
    });

    reconnect.socket.close();
  });
});
