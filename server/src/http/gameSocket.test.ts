import { CARS, TICK_RATE, decodeSnapshot, type ServerMessage } from "@taxiworld/shared";
import type { FastifyInstance } from "fastify";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import WebSocket from "ws";
import { buildTestApp, registerUser } from "../test/app.ts";
import { startTestDatabase, type TestDatabase } from "../test/database.ts";
import { CLOSE_CODES, MAX_MESSAGE_BYTES } from "./gameSocket.ts";

let database: TestDatabase;
let app: FastifyInstance;
let url: string;

beforeAll(async () => {
  database = await startTestDatabase();
});
afterAll(async () => database.stop());
beforeEach(async () => {
  await database.reset();
  app = (await buildTestApp(database)).app;
  const address = await app.listen({ port: 0, host: "127.0.0.1" });
  url = `${address.replace("http", "ws")}/ws`;
});
afterEach(async () => app.close());

interface Client {
  socket: WebSocket;
  next(t: ServerMessage["t"]): Promise<ServerMessage>;
  closed: Promise<number>;
  send(message: unknown): void;
}

async function connect(): Promise<Client> {
  const socket = new WebSocket(url);
  const inbox: ServerMessage[] = [];
  const waiters: (() => void)[] = [];
  socket.on("message", (data) => {
    inbox.push(JSON.parse(data.toString()) as ServerMessage);
    waiters.splice(0).forEach((wake) => wake());
  });
  const closed = new Promise<number>((resolve) => socket.on("close", (code) => resolve(code)));
  await new Promise((resolve, reject) => {
    socket.once("open", resolve);
    socket.once("error", reject);
  });
  return {
    socket,
    closed,
    send: (message) => socket.send(typeof message === "string" ? message : JSON.stringify(message)),
    next: async (t) => {
      for (;;) {
        const index = inbox.findIndex((message) => message.t === t);
        if (index >= 0) return inbox.splice(index, 1)[0]!;
        await new Promise<void>((wake) => waiters.push(wake));
      }
    },
  };
}

async function guestToken(name = "Visitor"): Promise<string> {
  const response = await app.inject({ method: "POST", url: "/api/auth/guest", payload: { name } });
  return response.json().token;
}

function hello(token: string) {
  return { t: "hello", token, city: "london", car: "hatch", driver: "pearl" };
}

describe("WebSocket /ws", () => {
  describe("without a hello", () => {
    it("rejects gameplay messages", async () => {
      const client = await connect();
      client.send({ t: "startShift" });
      expect(await client.next("error")).toMatchObject({ code: "unauthorized" });
      expect(await client.closed).toBe(CLOSE_CODES.unauthorized);
    });
  });

  describe("with an invalid token", () => {
    it("closes as unauthorized", async () => {
      const client = await connect();
      client.send(hello("forged-token"));
      expect(await client.next("error")).toMatchObject({ code: "unauthorized" });
      expect(await client.closed).toBe(CLOSE_CODES.unauthorized);
    });
  });

  describe("with a valid hello", () => {
    it("welcomes and streams snapshots", async () => {
      const { token, user } = await registerUser(app);
      const client = await connect();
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
        driver: "pearl",
        bot: false,
        cosmetics: {},
      });
      const message = await client.next("snapshot");
      const snapshot = decodeSnapshot(message as Extract<ServerMessage, { t: "snapshot" }>);
      expect(snapshot.self).toMatchObject({ net, onShift: true, lastInputSeq: 0 });
      expect(snapshot.cars.map((car) => car.net)).toContain(net);
      client.socket.close();
    });

    it("accepts a guest token", async () => {
      const client = await connect();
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
      const client = await connect();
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
      const first = await connect();
      first.send(hello(token));
      await first.next("welcome");
      const second = await connect();
      second.send(hello(token));
      await second.next("welcome");
      expect(await first.closed).toBe(CLOSE_CODES.replaced);
      second.socket.close();
    });

    it("resumes the cab after a reconnect", async () => {
      const token = await guestToken();
      const first = await connect();
      first.send(hello(token));
      const before = await first.next("welcome");
      first.socket.close();
      await first.closed;
      const second = await connect();
      second.send(hello(token));
      const after = await second.next("welcome");
      expect(after).toMatchObject({ resumed: true, net: before.t === "welcome" && before.net });
      second.socket.close();
    });
  });

  describe("with an oversized message", () => {
    it("closes the connection", async () => {
      const client = await connect();
      client.send("x".repeat(MAX_MESSAGE_BYTES + 1));
      expect(await client.closed).toBe(1009);
    });
  });
});
