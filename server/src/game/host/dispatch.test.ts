import { describe, expect, it, vi } from "vitest";
import { TEST_DAY, profileFor } from "../../test/fixtures.ts";
import { hostRecorder } from "../../test/host.ts";
import type { ShiftOutcome } from "../progress.ts";
import { dispatchWorkerBatch, type WorkerEffects } from "./dispatch.ts";
import type { FromWorkerItem, ToWorkerItem } from "./protocol.ts";
import { ConnectionRegistry, RemoteWorld } from "./remoteWorld.ts";
import type { HostClient } from "./types.ts";

const SENT_AT = 1_000;

async function setup() {
  const calls: string[] = [];
  const items: ToWorkerItem[] = [];
  const connections = new ConnectionRegistry();
  const onEmpty = vi.fn();
  const world = new RemoteWorld(
    "w",
    "london",
    { day: TEST_DAY, adBonus: true, onEmpty },
    Promise.resolve([]),
    { enqueue: (item) => items.push(item), connections, release: vi.fn() },
  );
  await new Promise(setImmediate);
  const worlds = new Map([[world.id, world]]);
  const effects = {
    shifts: { record: vi.fn(() => void calls.push("shift")) },
    adBonus: { save: vi.fn(async () => void calls.push("adBonus")) },
    impressions: { record: vi.fn(async () => void calls.push("impression")) },
    log: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
  } satisfies WorkerEffects;
  const frames: { data: string | Uint8Array; droppable: boolean; sentAt?: number }[] = [];
  const recorder = hostRecorder();
  const client: HostClient = {
    ...recorder.client,
    sendEncoded: (data, droppable, sentAt) => {
      calls.push("frame");
      frames.push({ data, droppable, sentAt });
    },
  };
  world.add(profileFor("a"), client);
  const add = items.at(-1);
  if (add?.t !== "add") throw new Error("no add");
  const dispatch = (...batch: FromWorkerItem[]) =>
    dispatchWorkerBatch(
      { t: "batch", sentAt: SENT_AT, items: batch },
      connections,
      worlds,
      effects,
    );
  return { calls, world, effects, frames, bad: recorder.bad, cid: add.cid, onEmpty, dispatch };
}

describe("dispatchWorkerBatch", () => {
  it("delivers a frame with its batch time", async () => {
    const { frames, cid, dispatch } = await setup();
    dispatch({ t: "frame", cid, json: "{}", drop: true });
    expect(frames).toEqual([{ data: "{}", droppable: true, sentAt: SENT_AT }]);
  });

  it("delivers a binFrame with its batch time", async () => {
    const { frames, cid, dispatch } = await setup();
    const bytes = new Uint8Array([0x53, 1, 2, 3]);
    dispatch({ t: "binFrame", cid, bytes, drop: true });
    expect(frames).toEqual([{ data: bytes, droppable: true, sentAt: SENT_AT }]);
  });

  it("drops frames after a disconnect", async () => {
    const { world, frames, cid, dispatch } = await setup();
    world.disconnect("a");
    dispatch({ t: "frame", cid, json: "{}", drop: false });
    expect(frames).toEqual([]);
  });

  it("reports a bad message to its client", async () => {
    const { bad, cid, dispatch } = await setup();
    dispatch({ t: "bad", cid, text: "nope" }, { t: "bad", cid: cid + 1, text: "stranger" });
    expect(bad).toEqual(["nope"]);
  });

  it("starts the bonus save before the frame", async () => {
    const { calls, effects, cid, dispatch } = await setup();
    const claim = { owner: "a", amount: 10, ref: "r" };
    dispatch(
      { t: "adBonus", token: "tok", claim },
      { t: "frame", cid, json: '{"t":"shiftOver"}', drop: false },
    );
    expect(calls).toEqual(["adBonus", "frame"]);
    expect(effects.adBonus.save).toHaveBeenCalledWith("tok", claim);
  });

  it("records a shift", async () => {
    const { effects, dispatch } = await setup();
    const outcome = { ownerId: "a" } as ShiftOutcome;
    dispatch({ t: "shift", outcome });
    expect(effects.shifts.record).toHaveBeenCalledWith(outcome);
  });

  it("records an impression", async () => {
    const { effects, dispatch } = await setup();
    dispatch({ t: "impression", playerId: "a", city: "london", slotId: 7, campaignId: "c" });
    expect(effects.impressions.record).toHaveBeenCalledWith("a", "london", 7, "c");
  });

  it("logs an impression that failed", async () => {
    const { effects, dispatch } = await setup();
    const failure = new Error("redis down");
    effects.impressions.record.mockRejectedValueOnce(failure);
    dispatch({ t: "impression", playerId: "a", city: "london", slotId: 7, campaignId: "c" });
    await vi.waitFor(() =>
      expect(effects.log.error).toHaveBeenCalledWith(
        { err: failure, slotId: 7, campaignId: "c" },
        "ad impression not recorded",
      ),
    );
  });

  it("writes a worker log line", async () => {
    const { effects, dispatch } = await setup();
    dispatch({
      t: "log",
      level: "error",
      message: "world step failed",
      details: { wid: "w" },
      err: { name: "TypeError", message: "boom", stack: "TypeError: boom\n at x" },
    });
    const [details, message] = effects.log.error.mock.calls[0] as [
      { wid: string; err: Error },
      string,
    ];
    expect(message).toBe("world step failed");
    expect(details.wid).toBe("w");
    expect(details.err).toBeInstanceOf(Error);
    expect(details.err).toMatchObject({ name: "TypeError", message: "boom" });
    expect(details.err.stack).toBe("TypeError: boom\n at x");
  });

  it("writes a log line without an error", async () => {
    const { effects, dispatch } = await setup();
    dispatch({ t: "log", level: "warn", message: "slow", details: { wid: "w" } });
    expect(effects.log.warn).toHaveBeenCalledWith({ wid: "w" }, "slow");
  });

  it("lets a cab leave before the world empties", async () => {
    const { world, cid, onEmpty, dispatch } = await setup();
    world.disconnect("a");
    dispatch({ t: "cabLeft", wid: "w", cid, id: "a" }, { t: "empty", wid: "w" });
    expect(onEmpty).toHaveBeenCalledWith(world);
  });

  it("routes world events to their world", async () => {
    const { world, dispatch } = await setup();
    dispatch({ t: "ready", wid: "w" }, { t: "ready", wid: "gone" });
    expect(await world.ready).toBe(true);
  });

  it("routes a failed round to its world", async () => {
    const { world, dispatch } = await setup();
    const started = world.startRound(["a"]);
    dispatch({ t: "roundFailed", wid: "w", rid: 1, message: "no cabs" });
    await expect(started).rejects.toThrow("no cabs");
  });
});
