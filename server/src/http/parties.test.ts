import { PARTY, PARTY_ERRORS } from "@taxiworld/shared";
import type { FastifyInstance } from "fastify";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { buildTestApp, registerUser, type TestApp } from "../test/app.ts";
import { startTestDatabase, type TestDatabase } from "../test/database.ts";
import { TEST_PERSONA } from "../test/fixtures.ts";
import { connectSocket, type SocketClient } from "../test/socket.ts";
import { CLOSE_CODES } from "./gameSocket.ts";
import { PARTY_LOOKUP_RATE_LIMIT, PARTY_RATE_LIMIT } from "./parties.ts";

let database: TestDatabase;
let testApp: TestApp;
let app: FastifyInstance;
let url: string;

beforeAll(async () => {
  database = await startTestDatabase();
});
afterAll(async () => database.stop());
beforeEach(async () => {
  await database.reset();
  testApp = await buildTestApp(database);
  app = testApp.app;
  const address = await app.listen({ port: 0, host: "127.0.0.1" });
  url = `${address.replace("http", "ws")}/ws`;
});
afterEach(async () => app.close());

function bearer(token: string) {
  return { authorization: `Bearer ${token}` };
}

async function guest(name: string): Promise<{ token: string; id: string }> {
  const response = await app.inject({ method: "POST", url: "/api/auth/guest", payload: { name } });
  const body = response.json();
  return { token: body.token, id: body.user.id };
}

function createParty(token?: string) {
  return app.inject({
    method: "POST",
    url: "/api/parties",
    headers: token ? bearer(token) : {},
  });
}

async function newParty(token: string): Promise<string> {
  const response = await createParty(token);
  expect(response.statusCode).toBe(201);
  return response.json().code;
}

async function joinParty(token: string, party: string, car = "hatch"): Promise<SocketClient> {
  const client = await connectSocket(url);
  client.send({ t: "hello", token, party, car, persona: TEST_PERSONA });
  return client;
}

describe("POST /api/parties", () => {
  it("makes the caller host", async () => {
    const { token, id } = await guest("Hosty");
    const response = await createParty(token);
    expect(response.statusCode).toBe(201);
    const { code, ws } = response.json();
    expect(ws).toBe("/ws");
    expect(JSON.parse((await testApp.redis.get(`party:${code}`))!)).toMatchObject({
      hostId: id,
      members: [{ id, name: "Hosty" }],
    });
  });

  it("accepts an account session", async () => {
    const { token } = await registerUser(app, "night_owl");
    const code = await newParty(token);
    const lookup = await app.inject(`/api/parties/${code}`);
    expect(lookup.json()).toMatchObject({ hostName: "night_owl" });
  });

  describe("without a session", () => {
    it("is unauthorized", async () => {
      expect((await createParty()).statusCode).toBe(401);
      expect((await createParty("forged")).statusCode).toBe(401);
    });
  });

  it("rate limits creation", async () => {
    const { token } = await guest("Hosty");
    const statuses: number[] = [];
    for (let i = 0; i <= PARTY_RATE_LIMIT.max; i++)
      statuses.push((await createParty(token)).statusCode);
    expect(statuses.at(-1)).toBe(429);
    expect(statuses.slice(0, -1).every((status) => status === 201)).toBe(true);
  });
});

describe("GET /api/parties/:code", () => {
  it("summarises the party without auth", async () => {
    const { token } = await guest("Hosty");
    const code = await newParty(token);
    const response = await app.inject(`/api/parties/${code.toLowerCase()}`);
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      code,
      phase: "room",
      humans: 1,
      locked: false,
      hostName: "Hosty",
      ws: "/ws",
    });
  });

  it("rate limits lookups", async () => {
    const statuses: number[] = [];
    for (let i = 0; i <= PARTY_LOOKUP_RATE_LIMIT.max; i++) {
      statuses.push((await app.inject("/api/parties/ZZZZ")).statusCode);
    }
    expect(statuses.at(-1)).toBe(429);
    expect(statuses.slice(0, -1).every((status) => status === 404)).toBe(true);
  });

  describe("with an unknown or malformed code", () => {
    it("is not found", async () => {
      for (const code of ["ZZZZ", "0O1I", "toolongcode"]) {
        const response = await app.inject(`/api/parties/${code}`);
        expect(response.statusCode).toBe(404);
        expect(response.json()).toEqual({ error: PARTY_ERRORS.notFound.message });
      }
    });
  });
});

describe("party hello", () => {
  it("joins the room", async () => {
    const host = await guest("Hosty");
    const code = await newParty(host.token);
    const hostClient = await joinParty(host.token, code);
    const state = await hostClient.next("partyState");
    expect(state).toMatchObject({ code, hostId: host.id, phase: "room" });
    expect(state.members).toMatchObject([{ id: host.id, car: "hatch", connected: true }]);
    const friend = await guest("Friend");
    const friendClient = await joinParty(friend.token, ` ${code.toLowerCase()}`);
    await friendClient.next("partyState");
    const both = await hostClient.next("partyState", (message) => message.members.length === 2);
    expect(both.members.map((member) => member.id)).toEqual([host.id, friend.id]);
    hostClient.socket.close();
    friendClient.socket.close();
  });

  describe("with a cab the player does not own", () => {
    it("refuses to join", async () => {
      const host = await guest("Hosty");
      const code = await newParty(host.token);
      const client = await joinParty(host.token, code, "pickup");
      expect(await client.next("error")).toEqual({
        t: "error",
        code: "carLocked",
        message: "You don't own that cab",
      });
      expect(await client.closed).toBe(CLOSE_CODES.carLocked);
    });
  });

  describe("with an unknown code", () => {
    it("closes with the party code", async () => {
      const { token } = await guest("Lost");
      const client = await joinParty(token, "ZZZZ");
      expect(await client.next("partyError")).toEqual({
        t: "partyError",
        code: "notFound",
        message: PARTY_ERRORS.notFound.message,
      });
      expect(await client.closed).toBe(CLOSE_CODES.partyRejected);
    });
  });

  describe("when the party is locked", () => {
    it("closes for a stranger", async () => {
      const host = await guest("Hosty");
      const code = await newParty(host.token);
      const hostClient = await joinParty(host.token, code);
      await hostClient.next("partyState");
      hostClient.send({
        t: "partySettings",
        settings: {
          rounds: 1,
          maps: ["london"],
          bots: "off",
          sharedClock: null,
          locked: true,
          gps: true,
        },
      });
      await hostClient.next("partyState", (message) => message.settings.locked);
      const stranger = await joinParty((await guest("Stranger")).token, code);
      expect(await stranger.next("partyError")).toMatchObject({ code: "locked" });
      expect(await stranger.closed).toBe(CLOSE_CODES.partyRejected);
      hostClient.socket.close();
    });
  });

  describe("with a host-only message from a guest", () => {
    it("answers without closing", async () => {
      const host = await guest("Hosty");
      const code = await newParty(host.token);
      const friend = await guest("Friend");
      const friendClient = await joinParty(friend.token, code);
      await friendClient.next("partyState");
      friendClient.send({ t: "startParty" });
      expect(await friendClient.next("partyError")).toMatchObject({ code: "onlyHost" });
      expect(friendClient.socket.readyState).toBe(friendClient.socket.OPEN);
      friendClient.socket.close();
    });
  });

  describe("when kicked", () => {
    it("closes and blocks a rejoin", async () => {
      const host = await guest("Hosty");
      const code = await newParty(host.token);
      const hostClient = await joinParty(host.token, code);
      const friend = await guest("Friend");
      const friendClient = await joinParty(friend.token, code);
      await hostClient.next("partyState", (message) => message.members.length === 2);
      hostClient.send({ t: "kick", id: friend.id });
      expect(await friendClient.next("partyError")).toMatchObject({ code: "kicked" });
      expect(await friendClient.closed).toBe(CLOSE_CODES.partyRejected);
      const again = await joinParty(friend.token, code);
      expect(await again.next("partyError")).toMatchObject({ code: "kicked" });
      expect(await again.closed).toBe(CLOSE_CODES.partyRejected);
      hostClient.socket.close();
    });
  });
});

describe("full party game", () => {
  const REAL_IO_GRACE_NS = 10_000_000_000n;

  afterEach(() => {
    vi.useRealTimers();
  });

  async function driveUntil<T>(pending: Promise<T>, maxSeconds: number): Promise<T> {
    let settled = false;
    const result = pending.finally(() => {
      settled = true;
    });
    const realTurn = () => new Promise((resolve) => setImmediate(resolve));
    for (let elapsed = 0; !settled && elapsed < maxSeconds * 2; elapsed++) {
      await vi.advanceTimersByTimeAsync(500);
      await realTurn();
    }
    const realDeadline = process.hrtime.bigint() + REAL_IO_GRACE_NS;
    while (!settled && process.hrtime.bigint() < realDeadline) await realTurn();
    if (!settled) throw new Error(`nothing arrived within ${maxSeconds}s of game time`);
    return result;
  }

  it("plays through results and back to room", { timeout: 120_000 }, async () => {
    const host = await guest("Hosty");
    const code = await newParty(host.token);
    const hostClient = await joinParty(host.token, code);
    const friend = await guest("Friend");
    const friendClient = await joinParty(friend.token, code);
    await hostClient.next("partyState", (message) => message.members.length === 2);
    hostClient.send({
      t: "partySettings",
      settings: {
        rounds: 2,
        maps: ["london", "london"],
        bots: "off",
        sharedClock: null,
        locked: true,
        gps: true,
      },
    });
    await hostClient.next("partyState", (message) => message.settings.rounds === 2);
    await app.inject("/api/cities/london/events");
    vi.useFakeTimers({
      toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date", "performance"],
    });
    hostClient.send({ t: "startParty" });

    for (const round of [0, 1]) {
      for (const client of [hostClient, friendClient]) {
        const start = await driveUntil(client.next("roundStart"), PARTY.interludeSeconds + 1);
        expect(start).toMatchObject({ round, map: "london", roundSeconds: PARTY.roundSeconds });
        expect(await client.next("welcome")).toMatchObject({ city: "london" });
      }
      const end = await driveUntil(
        hostClient.next("roundEnd"),
        PARTY.countdownSeconds + PARTY.roundSeconds + 1,
      );
      expect(end).toMatchObject({ round, reason: "clock" });
      expect(end.standings.map((standing) => standing.id).sort()).toEqual(
        [host.id, friend.id].sort(),
      );
      const after = round === 0 ? "interlude" : "results";
      await driveUntil(
        hostClient.next("partyState", (message) => message.phase === after),
        1,
      );
    }

    const results = await driveUntil(friendClient.next("partyResults"), 1);
    expect(results.standings).toHaveLength(2);
    expect(results.standings.every((entry) => entry.rounds.length === 2)).toBe(true);
    friendClient.send({ t: "backToRoom" });
    const room = await driveUntil(
      hostClient.next("partyState", (message) => message.phase === "room"),
      1,
    );
    expect(room).toMatchObject({ round: null, settings: { locked: false } });
    expect(room.members.every((member) => member.connected)).toBe(true);
    hostClient.socket.close();
    friendClient.socket.close();
  });
});
