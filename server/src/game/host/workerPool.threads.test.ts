import type { ServerMessage } from "@taxiworld/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cityDirectoryWithFixture } from "../../test/app.ts";
import { TEST_DAY, profileFor } from "../../test/fixtures.ts";
import { hostRecorder } from "../../test/host.ts";
import { WorkerPool, spawnWorldWorker, type WorkerLike } from "./workerPool.ts";

const WAIT = { timeout: 10_000, interval: 20 };

let pools: WorkerPool[] = [];

afterEach(async () => {
  await Promise.all(pools.map((pool) => pool.close()));
  pools = [];
});

async function startPool() {
  const workers: WorkerLike[] = [];
  const log = { error: vi.fn(), warn: vi.fn(), info: vi.fn() };
  const shifts = { record: vi.fn() };
  const pool = new WorkerPool({
    size: 1,
    cityDirectory: await cityDirectoryWithFixture(),
    cities: { load: async () => null, events: async (_id, day) => ({ day, events: [] }) },
    today: () => TEST_DAY,
    catalog: { state: () => ({ version: 0, campaigns: [] }), onChange: () => () => undefined },
    effects: {
      shifts,
      adBonus: { save: async () => undefined },
      impressions: { record: async () => undefined },
    },
    log: { child: () => log, info: vi.fn(), warn: vi.fn() },
    spawn: (index, init) => {
      const worker = spawnWorldWorker(index, init);
      workers.push(worker);
      return worker;
    },
  });
  pools.push(pool);
  return { pool, workers, shifts, log };
}

async function drive(pool: WorkerPool) {
  const world = pool.open("w", "london", { day: TEST_DAY, botTarget: 0, adBonus: false });
  world.start();
  const recorder = hostRecorder();
  world.add(profileFor("a"), recorder.client);
  const seen = (t: ServerMessage["t"]) => recorder.messages.some((message) => message.t === t);
  await vi.waitFor(() => expect(seen("snapshot")).toBe(true), WAIT);
  return { world, recorder, seen };
}

describe("WorkerPool on real worker threads", () => {
  it("welcomes and snapshots a client", async () => {
    const { pool } = await startPool();
    const { world, seen } = await drive(pool);
    expect(seen("welcome")).toBe(true);
    expect(await world.ready).toBe(true);
  });

  it("loses the world when its worker dies", async () => {
    const { pool, workers } = await startPool();
    const { recorder } = await drive(pool);
    await workers[0]!.terminate();
    await vi.waitFor(() => expect(recorder.lost).toEqual(["crashed"]), WAIT);
  });

  it("banks shifts before closing", async () => {
    const { pool, shifts } = await startPool();
    await drive(pool);
    await pool.close();
    expect(shifts.record).toHaveBeenCalledWith(expect.objectContaining({ ownerId: "a" }));
  });
});
