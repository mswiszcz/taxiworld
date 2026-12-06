import { MAX_PLAYERS_PER_WORLD } from "@taxiworld/shared";
import { describe, expect, it, vi } from "vitest";
import { TEST_DAY, profileFor } from "../../test/fixtures.ts";
import { hostRecorder } from "../../test/host.ts";
import type { RoundResult } from "../simulation.ts";
import type { ToWorkerItem } from "./protocol.ts";
import { ConnectionRegistry, RemoteWorld } from "./remoteWorld.ts";
import type { HostedWorldOptions } from "./types.ts";

const quiet: HostedWorldOptions = { day: TEST_DAY, botTarget: 0, adBonus: true };

async function remoteWorld(options: Partial<HostedWorldOptions> = {}) {
  const items: ToWorkerItem[] = [];
  const connections = new ConnectionRegistry();
  const release = vi.fn();
  const world = new RemoteWorld(
    "w",
    "london",
    { day: TEST_DAY, botTarget: 0, adBonus: true, ...options },
    Promise.resolve([]),
    { enqueue: (item) => items.push(item), connections, release },
  );
  await new Promise(setImmediate);
  return { world, items, connections, release };
}

function cidOf(items: ToWorkerItem[], id: string): number {
  const add = items.findLast((item) => item.t === "add" && item.profile.id === id);
  if (add?.t !== "add") throw new Error(`no add for ${id}`);
  return add.cid;
}

describe("RemoteWorld", () => {
  it("creates its world on the worker", async () => {
    const { world, items } = await remoteWorld({ botTarget: 3 });
    expect(items).toEqual([
      {
        t: "create",
        wid: "w",
        city: "london",
        options: { day: TEST_DAY, botTarget: 3, adBonus: true },
        events: [],
      },
    ]);
    expect(world.day).toBe(TEST_DAY);
  });

  describe("before the day's events arrive", () => {
    function pendingWorld() {
      const items: ToWorkerItem[] = [];
      let resolve!: (events: [] | null) => void;
      const events = new Promise<[] | null>((settle) => (resolve = settle));
      const onLost = vi.fn();
      const world = new RemoteWorld("w", "london", { ...quiet, onLost }, events, {
        enqueue: (item) => items.push(item),
        connections: new ConnectionRegistry(),
        release: vi.fn(),
      });
      return { world, items, resolve, onLost };
    }

    it("holds its items until the create", async () => {
      const { world, items, resolve } = pendingWorld();
      world.add(profileFor("a"), hostRecorder().client);
      world.start();
      expect(items).toEqual([]);
      resolve([]);
      await new Promise(setImmediate);
      expect(items.map((item) => item.t)).toEqual(["create", "add", "start"]);
    });

    it("sends nothing once stopped", async () => {
      const { world, items, resolve } = pendingWorld();
      world.stop();
      resolve([]);
      await new Promise(setImmediate);
      expect(items).toEqual([]);
    });

    describe("without events", () => {
      it("is lost as unavailable", async () => {
        const { world, items, resolve, onLost } = pendingWorld();
        const { client, lost } = hostRecorder();
        world.add(profileFor("a"), client);
        resolve(null);
        expect(await world.ready).toBe(false);
        expect(lost).toEqual(["unavailable"]);
        expect(onLost).toHaveBeenCalledWith(world, "unavailable");
        expect(items).toEqual([]);
      });
    });
  });

  it("registers a connection per add", async () => {
    const { world, items, connections } = await remoteWorld();
    const { client } = hostRecorder();
    world.add(profileFor("a"), client);
    expect(connections.get(cidOf(items, "a"))).toBe(client);
    expect(world.humans).toBe(1);
  });

  it("parks a disconnected member", async () => {
    const { world, items, connections } = await remoteWorld();
    world.add(profileFor("a"), hostRecorder().client);
    const cid = cidOf(items, "a");
    world.disconnect("a");
    expect(items.at(-1)).toEqual({ t: "disconnect", wid: "w", cid, id: "a" });
    expect(world.isParked("a")).toBe(true);
    expect(world.humans).toBe(1);
    expect(connections.get(cid)).toBeUndefined();
  });

  it("replaces a live connection", async () => {
    const { world, items, connections } = await remoteWorld();
    world.add(profileFor("a"), hostRecorder().client);
    const old = cidOf(items, "a");
    world.add(profileFor("a"), hostRecorder().client);
    expect(connections.get(old)).toBeUndefined();
    expect(world.humans).toBe(1);
  });

  it("ignores a disconnect of a stranger", async () => {
    const { world, items } = await remoteWorld();
    world.disconnect("nobody");
    expect(items.map((item) => item.t)).toEqual(["create"]);
  });

  it("is full at the player cap", async () => {
    const { world } = await remoteWorld();
    for (let i = 0; i < MAX_PLAYERS_PER_WORLD - 1; i++) {
      world.add(profileFor(`p${i}`), hostRecorder().client);
    }
    expect(world.isFull).toBe(false);
    world.add(profileFor("last"), hostRecorder().client);
    expect(world.isFull).toBe(true);
  });

  it("forwards gameplay to the worker", async () => {
    const { world, items } = await remoteWorld();
    const message = { t: "startShift" } as const;
    world.handleRaw("a", "{}");
    world.handle("a", message);
    expect(items.slice(1)).toEqual([
      { t: "raw", wid: "w", id: "a", raw: "{}" },
      { t: "msg", wid: "w", id: "a", message },
    ]);
  });

  it("forwards start", async () => {
    const { world, items } = await remoteWorld();
    world.start();
    expect(items.slice(1)).toEqual([{ t: "start", wid: "w" }]);
  });

  describe("when stopped", () => {
    it("destroys the world on the worker", async () => {
      const { world, items } = await remoteWorld();
      world.stop();
      world.stop();
      world.handle("a", { t: "startShift" });
      expect(items.slice(1)).toEqual([{ t: "destroy", wid: "w" }]);
    });

    it("releases itself from the host", async () => {
      const { world, release } = await remoteWorld();
      world.stop();
      expect(release).toHaveBeenCalledExactlyOnceWith(world);
    });

    it("forgets its connections", async () => {
      const { world, items, connections } = await remoteWorld();
      world.add(profileFor("a"), hostRecorder().client);
      world.stop();
      expect(connections.get(cidOf(items, "a"))).toBeUndefined();
    });

    it("turns away a later add", async () => {
      const { world } = await remoteWorld();
      const { client, lost } = hostRecorder();
      world.stop();
      world.add(profileFor("a"), client);
      expect(lost).toEqual(["unavailable"]);
    });

    it("rejects a pending round", async () => {
      const { world } = await remoteWorld();
      const started = world.startRound(["a"]);
      world.stop();
      await expect(started).rejects.toThrow("world w is not available");
    });

    it("settles ready as unavailable", async () => {
      const { world } = await remoteWorld();
      world.stop();
      expect(await world.ready).toBe(false);
    });
  });

  describe("when a cab leaves", () => {
    it("drops the member with that cid", async () => {
      const { world, items } = await remoteWorld();
      world.add(profileFor("a"), hostRecorder().client);
      world.disconnect("a");
      world.receive({ t: "cabLeft", wid: "w", cid: cidOf(items, "a"), id: "a" });
      expect(world.humans).toBe(0);
      expect(world.isParked("a")).toBe(false);
    });

    it("keeps a member that resumed since", async () => {
      const { world, items } = await remoteWorld();
      world.add(profileFor("a"), hostRecorder().client);
      const stale = cidOf(items, "a");
      world.disconnect("a");
      world.add(profileFor("a"), hostRecorder().client);
      world.receive({ t: "cabLeft", wid: "w", cid: stale, id: "a" });
      expect(world.humans).toBe(1);
      expect(world.isParked("a")).toBe(false);
    });

    it("gives a resumed member a fresh cid", async () => {
      const { world, items, connections } = await remoteWorld();
      const first = hostRecorder().client;
      const second = hostRecorder().client;
      world.add(profileFor("a"), first);
      const old = cidOf(items, "a");
      world.disconnect("a");
      world.add(profileFor("a"), second);
      const fresh = cidOf(items, "a");
      expect(fresh).not.toBe(old);
      expect(connections.get(old)).toBeUndefined();
      expect(connections.get(fresh)).toBe(second);
      expect(items.slice(1).map((item) => item.t)).toEqual(["add", "disconnect", "add"]);
    });
  });

  describe("when the worker reports empty", () => {
    it("closes an empty world", async () => {
      const onEmpty = vi.fn();
      const { world } = await remoteWorld({ onEmpty });
      world.receive({ t: "empty", wid: "w" });
      expect(onEmpty).toHaveBeenCalledWith(world);
    });

    it("keeps a world someone just joined", async () => {
      const onEmpty = vi.fn();
      const { world } = await remoteWorld({ onEmpty });
      world.add(profileFor("a"), hostRecorder().client);
      world.receive({ t: "empty", wid: "w" });
      expect(onEmpty).not.toHaveBeenCalled();
    });
  });

  describe("with party standings", () => {
    it("finds a mirrored cab", async () => {
      const { world } = await remoteWorld();
      world.receive({ t: "cabs", wid: "w", cabs: [{ id: "a", money: 12, onShift: true }] });
      expect(world.find("a")).toEqual({ money: 12, onShift: true });
      expect(world.find("b")).toBeUndefined();
    });

    it("replaces the mirror on each update", async () => {
      const { world } = await remoteWorld();
      world.receive({ t: "cabs", wid: "w", cabs: [{ id: "a", money: 12, onShift: true }] });
      world.receive({ t: "cabs", wid: "w", cabs: [{ id: "b", money: 3, onShift: false }] });
      expect(world.find("a")).toBeUndefined();
      expect(world.find("b")).toEqual({ money: 3, onShift: false });
    });

    it("forgets a cab that left", async () => {
      const { world, items } = await remoteWorld();
      world.add(profileFor("a"), hostRecorder().client);
      world.receive({ t: "cabs", wid: "w", cabs: [{ id: "a", money: 12, onShift: true }] });
      world.receive({ t: "cabLeft", wid: "w", cid: cidOf(items, "a"), id: "a" });
      expect(world.find("a")).toBeUndefined();
    });
  });

  it("forwards a round end", async () => {
    const onRoundEnd = vi.fn();
    const { world } = await remoteWorld({ onRoundEnd });
    const result: RoundResult = { reason: "clock", standings: [] };
    world.receive({ t: "roundEnd", wid: "w", result });
    expect(onRoundEnd).toHaveBeenCalledWith(world, result);
  });

  describe("when starting a round", () => {
    it("resolves with the start tick", async () => {
      const { world, items } = await remoteWorld();
      const started = world.startRound(["a", "b"]);
      const request = items.at(-1);
      expect(request).toMatchObject({ t: "startRound", wid: "w", humans: ["a", "b"] });
      if (request?.t !== "startRound") throw new Error("no startRound");
      world.receive({ t: "roundStarted", wid: "w", rid: request.rid, startTick: 42 });
      expect(await started).toBe(42);
    });

    it("matches replies by request id", async () => {
      const { world, items } = await remoteWorld();
      const first = world.startRound(["a"]);
      const second = world.startRound(["b"]);
      const [one, two] = items.filter((item) => item.t === "startRound");
      if (one?.t !== "startRound" || two?.t !== "startRound") throw new Error("no startRound");
      world.receive({ t: "roundStarted", wid: "w", rid: two.rid, startTick: 9 });
      world.receive({ t: "roundStarted", wid: "w", rid: one.rid, startTick: 5 });
      expect(await Promise.all([first, second])).toEqual([5, 9]);
    });

    it("rejects when the round fails", async () => {
      const { world, items } = await remoteWorld();
      const started = world.startRound(["a"]);
      const request = items.at(-1);
      if (request?.t !== "startRound") throw new Error("no startRound");
      world.receive({ t: "roundFailed", wid: "w", rid: request.rid, message: "no cabs" });
      await expect(started).rejects.toThrow("no cabs");
    });

    it("rejects when the world is lost", async () => {
      const { world } = await remoteWorld();
      const started = world.startRound(["a"]);
      world.lost("crashed");
      await expect(started).rejects.toThrow("world w is not available");
    });

    it("rejects on a lost world", async () => {
      const { world, items } = await remoteWorld();
      world.lost("crashed");
      await expect(world.startRound(["a"])).rejects.toThrow("world w is not available");
      expect(items.map((item) => item.t)).toEqual(["create"]);
    });
  });

  describe("when the worker is ready", () => {
    it("settles ready", async () => {
      const { world } = await remoteWorld();
      world.receive({ t: "ready", wid: "w" });
      expect(await world.ready).toBe(true);
    });
  });

  describe("when the world is lost", () => {
    it("tells every attached client", async () => {
      const { world } = await remoteWorld();
      const a = hostRecorder();
      const b = hostRecorder();
      world.add(profileFor("a"), a.client);
      world.add(profileFor("b"), b.client);
      world.disconnect("b");
      world.receive({ t: "lost", wid: "w", reason: "unavailable" });
      expect(a.lost).toEqual(["unavailable"]);
      expect(b.lost).toEqual([]);
    });

    it("forgets its members and connections", async () => {
      const { world, items, connections } = await remoteWorld();
      world.add(profileFor("a"), hostRecorder().client);
      world.lost("crashed");
      expect(world.humans).toBe(0);
      expect(connections.get(cidOf(items, "a"))).toBeUndefined();
    });

    it("settles ready as unavailable", async () => {
      const { world } = await remoteWorld();
      world.lost("unavailable");
      expect(await world.ready).toBe(false);
    });

    it("releases itself from the host", async () => {
      const { world, release } = await remoteWorld();
      world.lost("crashed");
      world.lost("crashed");
      expect(release).toHaveBeenCalledExactlyOnceWith(world);
    });

    it("notifies the owner once", async () => {
      const onLost = vi.fn();
      const { world } = await remoteWorld({ onLost });
      world.lost("crashed");
      world.lost("crashed");
      expect(onLost).toHaveBeenCalledTimes(1);
      expect(onLost).toHaveBeenCalledWith(world, "crashed");
    });

    it("turns away a later add", async () => {
      const { world, items } = await remoteWorld();
      const { client, lost } = hostRecorder();
      world.lost("crashed");
      world.add(profileFor("a"), client);
      expect(lost).toEqual(["crashed"]);
      expect(world.humans).toBe(0);
      expect(items.map((item) => item.t)).toEqual(["create"]);
    });
  });
});
