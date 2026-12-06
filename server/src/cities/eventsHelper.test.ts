import { EventEmitter } from "node:events";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { TEST_DAY } from "../test/fixtures.ts";
import { pickInHelper, type EventsHelper, type PickRequest } from "./eventsHelper.ts";

const request: PickRequest = { directory: "/nowhere", id: "london", day: TEST_DAY };

function fakeHelper() {
  const helper = Object.assign(new EventEmitter(), {
    terminate: vi.fn(async () => 1),
  });
  return { helper, spawn: vi.fn((): EventsHelper => helper) };
}

describe("pickInHelper", () => {
  it("resolves with the helper's events", async () => {
    const { helper, spawn } = fakeHelper();
    const picking = pickInHelper(request, { spawn });
    helper.emit("message", []);
    helper.emit("exit", 0);
    expect(await picking).toEqual([]);
    expect(spawn).toHaveBeenCalledWith(request);
  });

  describe("when the helper errors", () => {
    it("rejects", async () => {
      const { helper, spawn } = fakeHelper();
      const picking = pickInHelper(request, { spawn });
      helper.emit("error", new Error("no roads"));
      await expect(picking).rejects.toThrow("no roads");
    });
  });

  describe("when the helper exits without a result", () => {
    it("rejects", async () => {
      const { helper, spawn } = fakeHelper();
      const picking = pickInHelper(request, { spawn });
      helper.emit("exit", 0);
      await expect(picking).rejects.toThrow("before a result");
    });
  });

  describe("when the helper runs too long", () => {
    it("terminates it and rejects", async () => {
      const { helper, spawn } = fakeHelper();
      await expect(pickInHelper(request, { spawn, timeoutMs: 5 })).rejects.toThrow("timed out");
      expect(helper.terminate).toHaveBeenCalledOnce();
    });
  });

  describe("when aborted", () => {
    it("terminates the helper and rejects", async () => {
      const { helper, spawn } = fakeHelper();
      const closing = new AbortController();
      const picking = pickInHelper(request, { spawn, signal: closing.signal });
      closing.abort();
      await expect(picking).rejects.toThrow("aborted");
      expect(helper.terminate).toHaveBeenCalledOnce();
    });

    it("spawns no helper once aborted", async () => {
      const { spawn } = fakeHelper();
      await expect(pickInHelper(request, { spawn, signal: AbortSignal.abort() })).rejects.toThrow(
        "aborted",
      );
      expect(spawn).not.toHaveBeenCalled();
    });
  });

  describe("on a real helper thread", () => {
    it("rejects for a missing city", { timeout: 30_000 }, async () => {
      const directory = await mkdtemp(join(tmpdir(), "taxiworld-no-cities-"));
      await expect(pickInHelper({ ...request, directory })).rejects.toThrow("ENOENT");
    });
  });
});
