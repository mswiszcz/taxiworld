import { once } from "node:events";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MessageChannel, type MessagePort } from "node:worker_threads";
import {
  RECONNECT_GRACE_SECONDS,
  TICK_RATE,
  type AdSlot,
  type ServerMessage,
  type SnapshotMessage,
} from "@taxiworld/shared";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import type { ServableCampaign } from "../../../ads/types.ts";
import { cityDirectoryWithFixture } from "../../../test/app.ts";
import {
  SOUTH_ROAD_Y,
  TEST_DAY,
  TEST_PERSONA,
  TEST_YESTERDAY,
  buildTestCity,
  profileFor,
  stretchEvent,
} from "../../../test/fixtures.ts";
import { Simulation, createCityRuntime } from "../../simulation.ts";
import type {
  ConnectionId,
  FromWorkerBatch,
  FromWorkerItem,
  ToWorkerItem,
  WorkerWorldOptions,
} from "../protocol.ts";
import { runWorldWorker } from "./runWorldWorker.ts";

const quiet: WorkerWorldOptions = { day: TEST_DAY, botTarget: 0, adBonus: false };
const yesterday: WorkerWorldOptions = { ...quiet, day: TEST_YESTERDAY };
const party = { roundSeconds: 1, hardCapSeconds: 2, countdownSeconds: 0, sharedClock: false };
const input = { t: "input", throttle: 1, steer: 0, handbrake: false, nitro: false };
const BARRIER = -1;

let ports: MessagePort[] = [];

vi.mock(import("../../simulation.ts"), async (original) => {
  const module = await original();
  return { ...module, createCityRuntime: vi.fn(module.createCityRuntime) };
});

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.mocked(createCityRuntime).mockClear();
  for (const port of ports) port.close();
  ports = [];
  vi.useRealTimers();
});

async function startWorker(cityDirectory?: string) {
  const { port1, port2 } = new MessageChannel();
  ports = [port1, port2];
  runWorldWorker(port1, {
    cityDirectory: cityDirectory ?? (await cityDirectoryWithFixture()),
    catalog: { version: 0, campaigns: [] },
  });
  const received: FromWorkerItem[] = [];
  let barriers = 0;
  port2.on("message", (batch: FromWorkerBatch) => {
    if (batch.sentAt === BARRIER) barriers++;
    else received.push(...batch.items);
  });
  port2.postMessage({
    t: "batch",
    items: [{ t: "prewarm", city: "london", day: TEST_DAY, events: [] }],
  });

  async function send(...items: ToWorkerItem[]) {
    const handled = once(port1, "message");
    port2.postMessage({ t: "batch", items });
    await handled;
  }

  async function until(predicate: (items: FromWorkerItem[]) => boolean) {
    while (!predicate(received)) await once(port2, "message");
  }

  async function settle() {
    const target = barriers + 1;
    port1.postMessage({ t: "batch", sentAt: BARRIER, items: [] });
    while (barriers < target) await once(port2, "message");
  }

  async function run(ms: number) {
    await vi.advanceTimersByTimeAsync(ms);
    await settle();
  }

  async function open(wid = "w", options: WorkerWorldOptions = quiet) {
    await send({ t: "create", wid, city: "london", options, events: [] });
    await until((items) => items.some((item) => item.t === "ready" && item.wid === wid));
  }

  async function join(id: string, cid: ConnectionId, wid = "w") {
    await send({ t: "add", wid, cid, profile: profileFor(id) });
    await until((items) => framesFor(items, cid).some((message) => message.t === "welcome"));
  }

  return { received, send, until, settle, run, open, join };
}

function framesFor(items: FromWorkerItem[], cid: ConnectionId): ServerMessage[] {
  return items.flatMap((item) =>
    item.t === "frame" && item.cid === cid ? [JSON.parse(item.json) as ServerMessage] : [],
  );
}

function lastSnapshot(items: FromWorkerItem[], cid: ConnectionId): SnapshotMessage | undefined {
  return framesFor(items, cid)
    .filter((message): message is SnapshotMessage => message.t === "snapshot")
    .at(-1);
}

function ofKind<T extends FromWorkerItem["t"]>(items: FromWorkerItem[], t: T) {
  return items.filter((item): item is Extract<FromWorkerItem, { t: T }> => item.t === t);
}

describe("runWorldWorker", () => {
  describe("when creating a world", () => {
    it("reports it ready", async () => {
      const worker = await startWorker();
      await worker.open();
      expect(worker.received).toContainEqual({ t: "ready", wid: "w" });
    });

    it("welcomes a cab added before ready", async () => {
      const worker = await startWorker();
      await worker.send(
        { t: "create", wid: "w", city: "london", options: quiet, events: [] },
        { t: "add", wid: "w", cid: 4, profile: profileFor("a") },
      );
      await worker.until((items) => framesFor(items, 4).length > 0);
      const ready = worker.received.findIndex((item) => item.t === "ready");
      const welcome = worker.received.findIndex((item) => item.t === "frame");
      expect(ready).toBeLessThan(welcome);
      expect(framesFor(worker.received, 4)[0]).toMatchObject({ t: "welcome", selfId: "a" });
    });

    it("welcomes with the world's day", async () => {
      const worker = await startWorker();
      await worker.open("w", { ...quiet, day: TEST_YESTERDAY });
      await worker.join("a", 2);
      expect(framesFor(worker.received, 2)[0]).toMatchObject({
        t: "welcome",
        day: TEST_YESTERDAY,
      });
    });

    it("builds from the events it is given", async () => {
      const shut = stretchEvent("protest", [-14, SOUTH_ROAD_Y], [14, SOUTH_ROAD_Y]);
      const worker = await startWorker();
      await worker.send(
        { t: "create", wid: "a", city: "london", options: yesterday, events: [shut] },
        { t: "create", wid: "b", city: "london", options: yesterday, events: [shut] },
      );
      await worker.until((items) => ofKind(items, "ready").length === 2);
      const builds = vi.mocked(createCityRuntime).mock.calls;
      expect(builds.filter(([, , events]) => events?.length === 1)).toHaveLength(1);
      expect(createCityRuntime).toHaveBeenCalledWith("london", expect.anything(), [shut]);
      expect(ofKind(worker.received, "lost")).toEqual([]);
    });

    it("builds the prewarmed day once", async () => {
      const worker = await startWorker();
      await worker.open();
      expect(vi.mocked(createCityRuntime)).toHaveBeenCalledOnce();
      expect(vi.mocked(createCityRuntime)).toHaveBeenCalledWith("london", expect.anything(), []);
    });

    describe("without city data", () => {
      it("loses the world", async () => {
        const directory = await mkdtemp(join(tmpdir(), "taxiworld-worker-empty-"));
        const worker = await startWorker(directory);
        await worker.send(
          { t: "create", wid: "w", city: "london-westminster", options: quiet, events: [] },
          { t: "add", wid: "w", cid: 1, profile: profileFor("a") },
        );
        await worker.until((items) => items.some((item) => item.t === "lost"));
        await worker.settle();
        expect(ofKind(worker.received, "lost")).toEqual([
          { t: "lost", wid: "w", reason: "unavailable" },
        ]);
        expect(ofKind(worker.received, "frame")).toEqual([]);
      });

      it("logs the serialised error", async () => {
        const directory = await mkdtemp(join(tmpdir(), "taxiworld-worker-empty-"));
        const worker = await startWorker(directory);
        await worker.send({
          t: "create",
          wid: "w",
          city: "london-westminster",
          options: quiet,
          events: [],
        });
        await worker.until((items) => items.some((item) => item.t === "lost"));
        expect(ofKind(worker.received, "log")).toContainEqual({
          t: "log",
          level: "warn",
          message: "city data unavailable",
          details: { path: expect.stringContaining("london.json") },
          err: expect.objectContaining({
            name: "Error",
            message: expect.stringContaining("ENOENT"),
          }),
        });
      });
    });
    describe("with a city that cannot be built", () => {
      it("loses the world after the prewarm", async () => {
        const directory = await mkdtemp(join(tmpdir(), "taxiworld-worker-broken-"));
        await writeFile(join(directory, "london.json"), JSON.stringify({ adSlots: [] }));
        const worker = await startWorker(directory);
        await worker.send({ t: "create", wid: "w", city: "london", options: quiet, events: [] });
        await worker.until((items) => items.some((item) => item.t === "lost"));
        expect(ofKind(worker.received, "lost")).toEqual([
          { t: "lost", wid: "w", reason: "unavailable" },
        ]);
      });
    });
  });

  describe("with gameplay messages", () => {
    it("applies a raw input", async () => {
      const worker = await startWorker();
      await worker.open();
      await worker.join("a", 1);
      await worker.send(
        { t: "raw", wid: "w", id: "a", raw: JSON.stringify({ ...input, seq: 7 }) },
        { t: "start", wid: "w" },
      );
      await worker.run(200);
      expect(lastSnapshot(worker.received, 1)?.s.lastInputSeq).toBe(7);
      expect(ofKind(worker.received, "frame").filter((item) => item.drop)).not.toEqual([]);
      expect(
        ofKind(worker.received, "frame").every(
          (item) => item.drop === item.json.includes('"t":"snapshot"'),
        ),
      ).toBe(true);
    });

    it("applies a parsed message", async () => {
      const worker = await startWorker();
      await worker.open();
      await worker.join("a", 1);
      await worker.send(
        { t: "msg", wid: "w", id: "a", message: { ...input, t: "input", seq: 9 } },
        { t: "start", wid: "w" },
      );
      await worker.run(200);
      expect(lastSnapshot(worker.received, 1)?.s.lastInputSeq).toBe(9);
    });

    it.each([
      ["broken JSON", "{", "Message does not match the protocol"],
      [
        "a second hello",
        JSON.stringify({
          t: "hello",
          token: "t",
          city: "london",
          day: TEST_DAY,
          car: "hatch",
          persona: TEST_PERSONA,
        }),
        "Already joined",
      ],
      ["a party message", JSON.stringify({ t: "startParty" }), "Not in a party"],
    ])("reports %s as bad", async (_label, raw, text) => {
      const worker = await startWorker();
      await worker.open();
      await worker.join("a", 2);
      await worker.send({ t: "raw", wid: "w", id: "a", raw });
      await worker.until((items) => items.some((item) => item.t === "bad"));
      expect(ofKind(worker.received, "bad")).toEqual([{ t: "bad", cid: 2, text }]);
    });
  });

  describe("when a cab leaves after the grace", () => {
    const grace = RECONNECT_GRACE_SECONDS * 1000 + 200;

    it("reports it left, then empty", async () => {
      const worker = await startWorker();
      await worker.open();
      await worker.join("a", 1);
      await worker.send({ t: "start", wid: "w" }, { t: "disconnect", wid: "w", cid: 1, id: "a" });
      await worker.run(grace);
      const kinds = worker.received.map((item) => item.t);
      expect(ofKind(worker.received, "cabLeft")).toEqual([
        { t: "cabLeft", wid: "w", cid: 1, id: "a" },
      ]);
      expect(kinds.indexOf("cabLeft")).toBeLessThan(kinds.indexOf("empty"));
    });

    it("reports empty once until humans return", async () => {
      const worker = await startWorker();
      await worker.open();
      await worker.send({ t: "start", wid: "w" });
      await worker.run(1000);
      expect(ofKind(worker.received, "empty")).toHaveLength(1);
      await worker.join("b", 2);
      await worker.run(100);
      await worker.send({ t: "disconnect", wid: "w", cid: 2, id: "b" });
      await worker.run(grace);
      expect(ofKind(worker.received, "empty")).toHaveLength(2);
    });

    it("ignores a stale connection's disconnect", async () => {
      const worker = await startWorker();
      await worker.open();
      await worker.join("a", 1);
      await worker.send({ t: "disconnect", wid: "w", cid: 1, id: "a" });
      await worker.join("a", 2);
      await worker.send({ t: "disconnect", wid: "w", cid: 1, id: "a" }, { t: "start", wid: "w" });
      await worker.run(grace);
      expect(ofKind(worker.received, "cabLeft")).toEqual([]);
      expect(lastSnapshot(worker.received, 2)?.k).toBeGreaterThan(
        RECONNECT_GRACE_SECONDS * TICK_RATE,
      );
    });
  });

  describe("with a party round", () => {
    const partyWorld = { ...quiet, party };

    it("replies with the start tick", async () => {
      const worker = await startWorker();
      await worker.open("p", partyWorld);
      await worker.join("a", 1, "p");
      await worker.send({ t: "startRound", wid: "p", rid: 5, humans: ["a"] });
      await worker.until((items) => items.some((item) => item.t === "roundStarted"));
      expect(ofKind(worker.received, "roundStarted")).toEqual([
        { t: "roundStarted", wid: "p", rid: 5, startTick: 0 },
      ]);
    });

    it("mirrors the cabs before the start tick", async () => {
      const worker = await startWorker();
      await worker.open("p", partyWorld);
      await worker.join("a", 1, "p");
      await worker.send({ t: "startRound", wid: "p", rid: 5, humans: ["a"] });
      await worker.until((items) => items.some((item) => item.t === "roundStarted"));
      const kinds = worker.received.map((item) => item.t);
      expect(kinds.indexOf("cabs")).toBeLessThan(kinds.indexOf("roundStarted"));
      expect(ofKind(worker.received, "cabs")).toEqual([
        { t: "cabs", wid: "p", cabs: [{ id: "a", money: 0, onShift: false }] },
      ]);
    });

    it("mirrors the cabs while running", async () => {
      const worker = await startWorker();
      await worker.open("p", partyWorld);
      await worker.join("a", 1, "p");
      await worker.send(
        { t: "startRound", wid: "p", rid: 1, humans: ["a"] },
        { t: "start", wid: "p" },
      );
      await worker.run(1100);
      const mirrors = ofKind(worker.received, "cabs").slice(1);
      expect(mirrors).toHaveLength(2);
      expect(mirrors[0]).toEqual({
        t: "cabs",
        wid: "p",
        cabs: [{ id: "a", money: 0, onShift: true }],
      });
    });

    it("reports the round end and stops", async () => {
      const worker = await startWorker();
      await worker.open("p", partyWorld);
      await worker.join("a", 1, "p");
      await worker.send(
        { t: "startRound", wid: "p", rid: 1, humans: ["a"] },
        { t: "start", wid: "p" },
      );
      await worker.run((party.hardCapSeconds + 1) * 1000);
      expect(ofKind(worker.received, "roundEnd")).toEqual([
        {
          t: "roundEnd",
          wid: "p",
          result: expect.objectContaining({ standings: [expect.objectContaining({ id: "a" })] }),
        },
      ]);
      const frames = framesFor(worker.received, 1).length;
      await worker.run(1000);
      expect(framesFor(worker.received, 1)).toHaveLength(frames);
    });
  });

  describe("when a world id is created again", () => {
    it("builds only the latest world", async () => {
      const worker = await startWorker();
      await worker.send(
        { t: "create", wid: "p", city: "london", options: quiet, events: [] },
        { t: "destroy", wid: "p" },
        { t: "create", wid: "p", city: "london", options: { ...quiet, party }, events: [] },
        { t: "add", wid: "p", cid: 1, profile: profileFor("a") },
        { t: "startRound", wid: "p", rid: 1, humans: ["a"] },
      );
      await worker.until((items) => items.some((item) => item.t.startsWith("round")));
      await worker.settle();
      expect(ofKind(worker.received, "ready")).toEqual([{ t: "ready", wid: "p" }]);
      expect(ofKind(worker.received, "roundStarted")).toHaveLength(1);
    });
  });

  describe("when destroyed", () => {
    it("stops the world", async () => {
      const worker = await startWorker();
      await worker.open();
      await worker.join("a", 1);
      await worker.send({ t: "start", wid: "w" });
      await worker.run(200);
      await worker.send({ t: "destroy", wid: "w" });
      const frames = framesFor(worker.received, 1).length;
      await worker.send({ t: "add", wid: "w", cid: 2, profile: profileFor("b") });
      await worker.run(1000);
      expect(framesFor(worker.received, 1)).toHaveLength(frames);
      expect(framesFor(worker.received, 2)).toEqual([]);
    });
  });

  describe("when the ad catalog changes", () => {
    const billboard: AdSlot = { id: 0, kind: "billboard", position: [0, 0], heading: 0 };
    const campaign: ServableCampaign = {
      id: "campaign-1",
      advertiserId: "advertiser-1",
      cpmPence: 500,
      markets: [],
      creatives: { billboard: ["ad-first"], post: [], wall: [] },
    };

    it("sends the new creatives", async () => {
      const directory = await mkdtemp(join(tmpdir(), "taxiworld-worker-ads-"));
      await writeFile(
        join(directory, "london.json"),
        JSON.stringify(buildTestCity([], [billboard])),
      );
      const worker = await startWorker(directory);
      await worker.open();
      await worker.join("a", 1);
      await worker.send(
        { t: "start", wid: "w" },
        { t: "catalog", catalog: { version: 1, campaigns: [campaign] } },
      );
      await worker.run(100);
      expect(framesFor(worker.received, 1)).toContainEqual({ t: "ads", ads: [[0, "ad-first"]] });
    });
  });

  describe("when a world throws", () => {
    function failFor(id: string) {
      return function (this: Simulation) {
        if (this.find(id)) throw new Error("boom");
      };
    }

    async function twoWorlds() {
      const worker = await startWorker();
      await worker.open("w1");
      await worker.open("w2");
      await worker.join("a", 1, "w1");
      await worker.join("b", 2, "w2");
      return worker;
    }

    it.each([
      [
        "a step",
        () => {
          const step = Simulation.prototype.step;
          return vi.spyOn(Simulation.prototype, "step").mockImplementation(function (
            this: Simulation,
          ) {
            failFor("a").call(this);
            return step.call(this);
          });
        },
        [],
      ],
      [
        "a message",
        () => vi.spyOn(Simulation.prototype, "applyInput").mockImplementation(failFor("a")),
        [{ t: "msg", wid: "w1", id: "a", message: { ...input, t: "input", seq: 1 } }],
      ],
    ] as const)("loses only that world on %s", async (_label, inject, items) => {
      const worker = await twoWorlds();
      const spy = inject();
      onTestFinished(() => spy.mockRestore());
      await worker.send(...items, { t: "start", wid: "w1" }, { t: "start", wid: "w2" });
      await worker.run(200);
      expect(ofKind(worker.received, "lost")).toEqual([
        {
          t: "lost",
          wid: "w1",
          reason: "crashed",
          error: expect.objectContaining({ name: "Error", message: "boom" }),
        },
      ]);
      expect(ofKind(worker.received, "log")).toContainEqual(
        expect.objectContaining({ level: "error", details: { wid: "w1", city: "london" } }),
      );
      const frames = [framesFor(worker.received, 1).length, framesFor(worker.received, 2).length];
      await worker.send({ t: "add", wid: "w1", cid: 3, profile: profileFor("c") });
      await worker.run(1000);
      expect(framesFor(worker.received, 1)).toHaveLength(frames[0]!);
      expect(framesFor(worker.received, 2).length).toBeGreaterThan(frames[1]!);
      expect(framesFor(worker.received, 3)).toEqual([]);
    });
  });

  describe("when a round cannot start", () => {
    it("replies that it failed", async () => {
      const worker = await startWorker();
      await worker.open();
      await worker.join("a", 1);
      await worker.send({ t: "startRound", wid: "w", rid: 3, humans: ["a"] });
      await worker.until((items) => items.some((item) => item.t === "roundFailed"));
      expect(ofKind(worker.received, "roundFailed")).toEqual([
        { t: "roundFailed", wid: "w", rid: 3, message: "party mode: off" },
      ]);
      expect(ofKind(worker.received, "lost")).toEqual([]);
    });
  });

  describe("with worlds running", () => {
    it("sends a heartbeat every second", async () => {
      const worker = await startWorker();
      await worker.run(3000);
      expect(ofKind(worker.received, "stats")).toEqual([
        { t: "stats", eventLoopUtilization: expect.any(Number), worlds: [] },
        { t: "stats", eventLoopUtilization: expect.any(Number), worlds: [] },
        { t: "stats", eventLoopUtilization: expect.any(Number), worlds: [] },
      ]);
    });

    it("details every world each ten seconds", async () => {
      const worker = await startWorker();
      await worker.open();
      await worker.join("a", 1);
      await worker.send({ t: "start", wid: "w" });
      await worker.run(10_000);
      const stats = ofKind(worker.received, "stats");
      expect(stats).toHaveLength(10);
      expect(stats.slice(0, 9).every((item) => item.details === undefined)).toBe(true);
      expect(stats[0]?.worlds).toEqual([{ wid: "w", tickMeanMs: expect.any(Number) }]);
      expect(stats[9]?.details).toEqual([
        {
          wid: "w",
          city: "london",
          humans: 1,
          bots: 0,
          tickMeanMs: expect.any(Number),
          tickP50Ms: expect.any(Number),
          tickP95Ms: expect.any(Number),
          tickMaxMs: expect.any(Number),
          overruns: 0,
          ticksPerSecond: expect.closeTo(TICK_RATE, 0),
        },
      ]);
    });
  });

  describe("when shut down", () => {
    async function shutDown() {
      const worker = await startWorker();
      await worker.open("w1");
      await worker.open("w2");
      await worker.join("a", 1, "w1");
      await worker.join("b", 2, "w2");
      await worker.join("c", 3, "w2");
      await worker.send({ t: "start", wid: "w1" }, { t: "start", wid: "w2" });
      await worker.run(2000);
      await worker.send({ t: "disconnect", wid: "w2", cid: 2, id: "b" });
      await worker.run(100);
      await worker.send({ t: "shutdown" });
      await worker.until((items) => items.some((item) => item.t === "drained"));
      return worker;
    }

    it("banks every shift in progress", async () => {
      const worker = await shutDown();
      const outcomes = ofKind(worker.received, "shift").map((item) => item.outcome);
      expect(outcomes.map((outcome) => outcome.ownerId).sort()).toEqual(["a", "b", "c"]);
      expect(outcomes.every((outcome) => outcome.durationSeconds >= 2)).toBe(true);
    });

    it("reports drained last and goes quiet", async () => {
      const worker = await shutDown();
      expect(worker.received.at(-1)).toEqual({ t: "drained" });
      const count = worker.received.length;
      await worker.send({ t: "add", wid: "w1", cid: 4, profile: profileFor("d") });
      await worker.run(15_000);
      expect(worker.received).toHaveLength(count);
    });
  });
});
