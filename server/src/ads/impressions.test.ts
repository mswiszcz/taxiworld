import { randomUUID } from "node:crypto";
import RedisMock from "ioredis-mock";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type Mock,
} from "vitest";
import { startTestDatabase, type TestDatabase } from "../test/database.ts";
import { ImpressionStore } from "./impressions.ts";

const NOW = Date.UTC(2026, 11, 1, 23, 30);
const DAY = "2026-12-01";

type LogMock = Mock<(...args: unknown[]) => void>;
let database: TestDatabase;
let redis: InstanceType<typeof RedisMock>;
let log: { error: LogMock; info: LogMock };
let store: ImpressionStore;

beforeAll(async () => {
  database = await startTestDatabase();
  redis = new RedisMock();
});
afterAll(async () => database.stop());
afterEach(() => vi.restoreAllMocks());
beforeEach(async () => {
  await database.reset();
  await redis.flushall();
  log = { error: vi.fn(), info: vi.fn() };
  store = new ImpressionStore({ redis, pool: database.pool, log, clock: () => NOW });
});

async function createCampaign(
  options: {
    balanceMicros?: number;
    cpmPence?: number;
    budgetMicros?: number;
    spentMicros?: number;
  } = {},
): Promise<{ advertiserId: string; campaignId: string }> {
  const { rows: advertisers } = await database.pool.query<{ id: string }>(
    `INSERT INTO advertisers (email, password_hash, company, terms_accepted_at, balance_micros)
     VALUES ($1, 'hash', 'Acme', now(), $2) RETURNING id`,
    [`${randomUUID()}@example.com`, options.balanceMicros ?? 100_000_000],
  );
  const advertiserId = advertisers[0]!.id;
  const { rows: campaigns } = await database.pool.query<{ id: string }>(
    `INSERT INTO ad_campaigns (advertiser_id, name, starts_on, budget_micros, cpm_pence, spent_micros)
     VALUES ($1, 'Spring', '2026-11-01', $2, $3, $4) RETURNING id`,
    [
      advertiserId,
      options.budgetMicros ?? 100_000_000,
      options.cpmPence ?? 500,
      options.spentMicros ?? 0,
    ],
  );
  return { advertiserId, campaignId: campaigns[0]!.id };
}

async function dailyRows(): Promise<
  { market: string; day: string; impressions: number; cost: number }[]
> {
  const { rows } = await database.pool.query<{
    market: string;
    day: string;
    impressions: string;
    cost_micros: string;
  }>(
    "SELECT market, day::text AS day, impressions, cost_micros FROM ad_impressions_daily ORDER BY market",
  );
  return rows.map((row) => ({
    market: row.market,
    day: row.day,
    impressions: Number(row.impressions),
    cost: Number(row.cost_micros),
  }));
}

async function money(
  advertiserId: string,
  campaignId: string,
): Promise<{ balance: number; spent: number }> {
  const { rows } = await database.pool.query<{ balance_micros: string; spent_micros: string }>(
    `SELECT a.balance_micros, c.spent_micros FROM advertisers a, ad_campaigns c
     WHERE a.id = $1 AND c.id = $2`,
    [advertiserId, campaignId],
  );
  return { balance: Number(rows[0]!.balance_micros), spent: Number(rows[0]!.spent_micros) };
}

async function ledgerRows(): Promise<{ delta: number; reason: string; ref: string }[]> {
  const { rows } = await database.pool.query<{ delta_micros: string; reason: string; ref: string }>(
    "SELECT delta_micros, reason, ref FROM advertiser_ledger ORDER BY id",
  );
  return rows.map((row) => ({ delta: Number(row.delta_micros), reason: row.reason, ref: row.ref }));
}

describe("ImpressionStore#record", () => {
  it("counts one view per player and slot", async () => {
    const { campaignId } = await createCampaign();
    await store.record("p1", "london", 7, campaignId);
    await store.record("p1", "london", 7, campaignId);
    expect(await store.flush()).toBe(1);
  });

  it("counts different slots separately", async () => {
    const { campaignId } = await createCampaign();
    await store.record("p1", "london", 7, campaignId);
    await store.record("p1", "london", 8, campaignId);
    await store.record("p2", "london", 7, campaignId);
    expect(await store.flush()).toBe(3);
  });

  describe("with a party map", () => {
    it("counts toward its market", async () => {
      const { campaignId } = await createCampaign();
      await store.record("p1", "london-westminster", 7, campaignId);
      await store.flush();
      expect(await dailyRows()).toEqual([
        { market: "london", day: DAY, impressions: 1, cost: 5_000 },
      ]);
    });
  });
});

describe("ImpressionStore#flush", () => {
  it("charges count × cpm × 10 micros", async () => {
    const { advertiserId, campaignId } = await createCampaign({ cpmPence: 500 });
    await store.record("p1", "london", 1, campaignId);
    await store.record("p2", "london", 1, campaignId);
    expect(await store.flush()).toBe(2);
    expect(await dailyRows()).toEqual([
      { market: "london", day: DAY, impressions: 2, cost: 10_000 },
    ]);
    expect(await money(advertiserId, campaignId)).toEqual({ balance: 99_990_000, spent: 10_000 });
    expect(await ledgerRows()).toEqual([
      {
        delta: -10_000,
        reason: "impressions",
        ref: expect.stringMatching(new RegExp(`^${campaignId}:london:${DAY}:[0-9a-f-]{36}$`)),
      },
    ]);
  });

  describe("with little budget left", () => {
    it("caps the charge at the budget", async () => {
      const { advertiserId, campaignId } = await createCampaign({
        budgetMicros: 10_000_000,
        spentMicros: 9_996_000,
      });
      await store.record("p1", "london", 1, campaignId);
      await store.record("p2", "london", 1, campaignId);
      await store.flush();
      expect(await money(advertiserId, campaignId)).toEqual({
        balance: 99_996_000,
        spent: 10_000_000,
      });
      expect((await dailyRows())[0]).toMatchObject({ impressions: 2, cost: 4_000 });
    });
  });

  describe("with little balance left", () => {
    it("caps the charge at the balance", async () => {
      const { advertiserId, campaignId } = await createCampaign({ balanceMicros: 3_000 });
      await store.record("p1", "london", 1, campaignId);
      await store.flush();
      expect(await money(advertiserId, campaignId)).toEqual({ balance: 0, spent: 3_000 });
      expect(await ledgerRows()).toEqual([expect.objectContaining({ delta: -3_000 })]);
    });
  });

  describe("with a zero balance", () => {
    it("records impressions free of charge", async () => {
      const { advertiserId, campaignId } = await createCampaign({ balanceMicros: 0 });
      await store.record("p1", "london", 1, campaignId);
      expect(await store.flush()).toBe(1);
      expect(await dailyRows()).toEqual([{ market: "london", day: DAY, impressions: 1, cost: 0 }]);
      expect(await money(advertiserId, campaignId)).toEqual({ balance: 0, spent: 0 });
      expect(await ledgerRows()).toEqual([]);
    });
  });

  it("adds two flushes into one daily row", async () => {
    const { campaignId } = await createCampaign();
    await store.record("p1", "london", 1, campaignId);
    await store.flush();
    await store.record("p2", "london", 1, campaignId);
    await store.flush();
    expect(await dailyRows()).toEqual([
      { market: "london", day: DAY, impressions: 2, cost: 10_000 },
    ]);
    const refs = (await ledgerRows()).map((row) => row.ref);
    expect(refs).toHaveLength(2);
    expect(new Set(refs).size).toBe(2);
  });

  it("keeps records made after a flush", async () => {
    const { campaignId } = await createCampaign();
    await store.record("p1", "london", 1, campaignId);
    expect(await store.flush()).toBe(1);
    expect(await store.flush()).toBe(0);
    await store.record("p2", "london", 1, campaignId);
    expect(await store.flush()).toBe(1);
  });

  describe("with an unknown campaign", () => {
    it("logs it and flushes the rest", async () => {
      const { campaignId } = await createCampaign();
      const unknown = randomUUID();
      await store.record("p1", "london", 1, unknown);
      await store.record("p1", "london", 2, campaignId);
      expect(await store.flush()).toBe(1);
      expect(log.error).toHaveBeenCalledWith(
        expect.objectContaining({ key: `adimp:${unknown}:london:${DAY}`, count: 1 }),
        expect.any(String),
      );
      expect(await dailyRows()).toHaveLength(1);
      expect(await redis.smembers("adimp:keys")).toEqual([]);
    });
  });

  describe("when the database write fails", () => {
    it("logs the lost impressions", async () => {
      const { campaignId } = await createCampaign();
      await store.record("p1", "london", 1, "not-a-uuid");
      await store.record("p1", "london", 2, campaignId);
      expect(await store.flush()).toBe(1);
      expect(log.error).toHaveBeenCalledWith(
        expect.objectContaining({ key: `adimp:not-a-uuid:london:${DAY}`, count: 1 }),
        "ad impressions lost",
      );
      expect(await redis.get(`adimp:not-a-uuid:london:${DAY}`)).toBeNull();
    });
  });
});

describe("ImpressionStore#stop", () => {
  it("flushes what is pending", async () => {
    const { campaignId } = await createCampaign();
    store.start();
    await store.record("p1", "london", 1, campaignId);
    await store.stop();
    expect((await dailyRows())[0]).toMatchObject({ impressions: 1 });
  });

  describe("when the flush throws", () => {
    it("logs instead of throwing", async () => {
      vi.spyOn(redis, "smembers").mockRejectedValueOnce(new Error("down"));
      await expect(store.stop()).resolves.toBeUndefined();
      expect(log.error).toHaveBeenCalledWith(
        expect.objectContaining({ err: expect.any(Error) }),
        expect.any(String),
      );
    });
  });
});

describe("ImpressionStore#start", () => {
  it("flushes on every interval", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    try {
      const { campaignId } = await createCampaign();
      await store.record("p1", "london", 1, campaignId);
      store.start(1000);
      vi.advanceTimersByTime(1000);
      await vi.waitFor(async () => expect(await dailyRows()).toHaveLength(1));
      await store.stop();
    } finally {
      vi.useRealTimers();
    }
  });

  describe("while a flush is running", () => {
    it("skips the tick", async () => {
      vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
      try {
        const flush = vi.spyOn(store, "flush");
        store.start(1000);
        vi.advanceTimersByTime(3000);
        expect(flush).toHaveBeenCalledTimes(1);
        await store.stop();
        expect(flush).toHaveBeenCalledTimes(2);
      } finally {
        vi.useRealTimers();
      }
    });
  });
});
