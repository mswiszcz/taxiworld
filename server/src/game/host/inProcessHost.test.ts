import { RECONNECT_GRACE_SECONDS } from "@taxiworld/shared";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import {
  TEST_DAY,
  TEST_YESTERDAY,
  buildTestRuntime,
  profileFor,
  seededRandom,
} from "../../test/fixtures.ts";
import { hostRecorder } from "../../test/host.ts";
import type { ShiftSink } from "../progress.ts";
import type { CityRuntime } from "../simulation.ts";
import { InProcessWorldHost } from "./inProcessHost.ts";
import type { HostedWorldOptions } from "./types.ts";

const runtime = buildTestRuntime();
const party = { roundSeconds: 1, hardCapSeconds: 2, countdownSeconds: 0, sharedClock: false };

const input = { t: "input", throttle: 1, steer: 0, handbrake: false, nitro: false };

let host: InProcessWorldHost;
let shifts: { record: Mock<ShiftSink["record"]> };

function hostFor(loadCity: () => Promise<CityRuntime | null> = async () => runtime) {
  host = new InProcessWorldHost({
    loadCity,
    shifts,
    random: seededRandom(),
  });
  return host;
}

function openWorld(options: Partial<HostedWorldOptions> = {}) {
  return hostFor().open("w", "london", { day: TEST_DAY, botTarget: 0, adBonus: false, ...options });
}

beforeEach(() => {
  vi.useFakeTimers();
  shifts = { record: vi.fn() };
});
afterEach(async () => {
  await host.close();
  vi.useRealTimers();
});

describe("InProcessWorldHost", () => {
  it("knows a loadable city", async () => {
    expect(await hostFor().hasCity("london", TEST_DAY)).toBe(true);
  });

  it("welcomes a client added before ready", async () => {
    const world = openWorld();
    const { messages, client } = hostRecorder();
    world.add(profileFor("a"), client);
    expect(await world.ready).toBe(true);
    expect(messages[0]).toMatchObject({ t: "welcome", resumed: false, day: TEST_DAY });
    expect(world.humans).toBe(1);
  });

  it("builds the world from its day's city", async () => {
    const loadCity = vi.fn(async () => runtime);
    const world = hostFor(loadCity).open("w", "london", {
      day: TEST_YESTERDAY,
      botTarget: 0,
      adBonus: false,
    });
    await world.ready;
    expect(world.day).toBe(TEST_YESTERDAY);
    expect(loadCity).toHaveBeenCalledWith("london", TEST_YESTERDAY);
  });

  it("reports a cab's money and shift", async () => {
    const world = openWorld();
    world.add(profileFor("a"), hostRecorder().client);
    await world.ready;
    expect(world.find("a")).toEqual({ money: 0, onShift: true });
    expect(world.find("nobody")).toBeUndefined();
  });

  it("parks a disconnected cab", async () => {
    const world = openWorld();
    world.add(profileFor("a"), hostRecorder().client);
    world.disconnect("a");
    await world.ready;
    expect(world.isParked("a")).toBe(true);
  });

  describe("with raw messages", () => {
    it("applies a gameplay message", async () => {
      const world = openWorld();
      const { messages, client } = hostRecorder();
      world.add(profileFor("a"), client);
      await world.ready;
      world.handleRaw("a", JSON.stringify({ ...input, seq: 7 }));
      world.start();
      await vi.advanceTimersByTimeAsync(200);
      const snapshot = messages.filter((message) => message.t === "snapshot").at(-1);
      expect(snapshot?.s.lastInputSeq).toBe(7);
    });

    it.each([
      ["{", "Message does not match the protocol"],
      [JSON.stringify({ t: "startParty" }), "Not in a party"],
    ])("reports %s as bad", async (raw, text) => {
      const world = openWorld();
      const { bad, client } = hostRecorder();
      world.add(profileFor("a"), client);
      await world.ready;
      world.handleRaw("a", raw);
      expect(bad).toEqual([text]);
    });
  });

  describe("without city data", () => {
    it("has no such city", async () => {
      expect(await hostFor(async () => null).hasCity("london", TEST_DAY)).toBe(false);
    });

    it("loses the world and its clients", async () => {
      const onLost = vi.fn();
      const world = hostFor(async () => null).open("w", "london", {
        day: TEST_DAY,
        adBonus: false,
        onLost,
      });
      const { lost, client } = hostRecorder();
      world.add(profileFor("a"), client);
      expect(await world.ready).toBe(false);
      expect(lost).toEqual(["unavailable"]);
      expect(onLost).toHaveBeenCalledWith(world, "unavailable");
      expect(world.humans).toBe(0);
    });

    it("refuses to start a round", async () => {
      const world = hostFor(async () => null).open("w", "london", {
        day: TEST_DAY,
        adBonus: false,
        party,
      });
      await expect(world.startRound(["a"])).rejects.toThrow("not available");
    });
  });

  describe("when the last driver expires", () => {
    it("reports the world empty", async () => {
      const onEmpty = vi.fn();
      const world = openWorld({ onEmpty });
      world.add(profileFor("a"), hostRecorder().client);
      world.start();
      world.disconnect("a");
      await vi.advanceTimersByTimeAsync(RECONNECT_GRACE_SECONDS * 1000 + 100);
      expect(onEmpty).toHaveBeenCalledWith(world);
    });
  });

  describe("with a party round", () => {
    it("reports the round end", async () => {
      const onRoundEnd = vi.fn();
      const world = openWorld({ party, onRoundEnd });
      world.add(profileFor("a"), hostRecorder().client);
      const startTick = await world.startRound(["a"]);
      world.start();
      await vi.advanceTimersByTimeAsync((party.hardCapSeconds + 1) * 1000);
      expect(startTick).toBe(0);
      expect(onRoundEnd).toHaveBeenCalledOnce();
      expect(onRoundEnd).toHaveBeenCalledWith(
        world,
        expect.objectContaining({ standings: [expect.objectContaining({ id: "a" })] }),
      );
    });
  });

  describe("when closed", () => {
    it("stops the running worlds", async () => {
      const world = openWorld();
      const { messages, client } = hostRecorder();
      world.add(profileFor("a"), client);
      world.start();
      await vi.advanceTimersByTimeAsync(1000);
      await host.close();
      const sent = messages.length;
      await vi.advanceTimersByTimeAsync(1000);
      expect(sent).toBeGreaterThan(1);
      expect(messages).toHaveLength(sent);
    });

    it("banks a parked driver's shift", async () => {
      const world = openWorld();
      world.add(profileFor("a"), hostRecorder().client);
      world.start();
      await vi.advanceTimersByTimeAsync(1000);
      world.disconnect("a");
      await host.close();
      expect(shifts.record).toHaveBeenCalledWith(expect.objectContaining({ ownerId: "a" }));
      expect(world.find("a")).toBeUndefined();
    });

    it("banks a shift in a world never started", async () => {
      const world = openWorld();
      world.add(profileFor("a"), hostRecorder().client);
      await world.ready;
      await host.close();
      expect(shifts.record).toHaveBeenCalledWith(expect.objectContaining({ ownerId: "a" }));
    });

    it("does not bank a finished round again", async () => {
      const world = openWorld({ party });
      world.add(profileFor("a"), hostRecorder().client);
      await world.startRound(["a"]);
      world.start();
      await vi.advanceTimersByTimeAsync((party.hardCapSeconds + 1) * 1000);
      const banked = shifts.record.mock.calls.length;
      await host.close();
      expect(banked).toBe(1);
      expect(shifts.record).toHaveBeenCalledTimes(banked);
    });
  });
});
