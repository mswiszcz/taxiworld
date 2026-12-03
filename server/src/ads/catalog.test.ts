import type { FastifyBaseLogger } from "fastify";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { startTestDatabase, type TestDatabase } from "../test/database.ts";
import { CampaignCatalog } from "./catalog.ts";

const NOON = Date.parse("2026-12-01T12:00:00Z");
const ONE_DAY_MS = 86_400_000;

let database: TestDatabase;
let log: { error: ReturnType<typeof vi.fn> };
let catalog: CampaignCatalog;

beforeAll(async () => {
  database = await startTestDatabase();
});
afterAll(async () => database.stop());
beforeEach(async () => {
  await database.reset();
  log = { error: vi.fn() };
  catalog = new CampaignCatalog(database.pool, log as unknown as FastifyBaseLogger, () => NOON);
});
afterEach(() => catalog.stop());

interface AdvertiserSeed {
  balanceMicros?: number;
}

async function seedAdvertiser({ balanceMicros = 5_000_000 }: AdvertiserSeed = {}): Promise<string> {
  const { rows } = await database.pool.query<{ id: string }>(
    `INSERT INTO advertisers (email, password_hash, company, balance_micros, terms_accepted_at)
     VALUES ($1, 'hash', 'Acme', $2, now()) RETURNING id`,
    [`ads-${crypto.randomUUID()}@example.test`, balanceMicros],
  );
  return rows[0]!.id;
}

async function seedCreative(
  advertiserId: string,
  status: "pending" | "approved" | "rejected" | "pulled" = "approved",
  kind = "billboard",
): Promise<string> {
  const id = `ad-${crypto.randomUUID().replaceAll("-", "").slice(0, 24)}`;
  await database.pool.query(
    `INSERT INTO ad_creatives (id, advertiser_id, kind, name, image, status)
     VALUES ($1, $2, $3, 'Creative', '\\x00', $4)`,
    [id, advertiserId, kind, status],
  );
  return id;
}

interface CampaignSeed {
  advertiserId?: string;
  status?: "active" | "paused";
  startsOn?: string;
  endsOn?: string | null;
  budgetMicros?: number;
  spentMicros?: number;
  dailyBudgetMicros?: number | null;
  cpmPence?: number;
  creativeIds?: string[];
}

async function seedCampaign(
  overrides: CampaignSeed = {},
): Promise<{ id: string; advertiserId: string; creativeIds: string[] }> {
  const advertiserId = overrides.advertiserId ?? (await seedAdvertiser());
  const creativeIds = overrides.creativeIds ?? [await seedCreative(advertiserId)];
  const { rows } = await database.pool.query<{ id: string }>(
    `INSERT INTO ad_campaigns
       (advertiser_id, name, starts_on, ends_on, budget_micros, spent_micros, daily_budget_micros, cpm_pence, status)
     VALUES ($1, 'Spring', $2, $3, $4, $5, $6, $7, $8)
     RETURNING id`,
    [
      advertiserId,
      overrides.startsOn ?? "2026-11-01",
      overrides.endsOn ?? null,
      overrides.budgetMicros ?? 1_000_000_000,
      overrides.spentMicros ?? 0,
      overrides.dailyBudgetMicros ?? null,
      overrides.cpmPence ?? 250,
      overrides.status ?? "active",
    ],
  );
  const id = rows[0]!.id;
  for (const creativeId of creativeIds) {
    await database.pool.query(
      "INSERT INTO ad_campaign_creatives (campaign_id, creative_id) VALUES ($1, $2)",
      [id, creativeId],
    );
  }
  return { id, advertiserId, creativeIds };
}

async function seedSpend(campaignId: string, day: string, costMicros: number): Promise<void> {
  await database.pool.query(
    `INSERT INTO ad_impressions_daily (campaign_id, market, day, impressions, cost_micros)
     VALUES ($1, 'london', $2, 1, $3)`,
    [campaignId, day, costMicros],
  );
}

async function servableIds(): Promise<string[]> {
  await catalog.refresh();
  return catalog.campaigns().map((campaign) => campaign.id);
}

describe("CampaignCatalog#refresh", () => {
  describe("when a campaign is active and approved", () => {
    it("serves it with its creatives and CPM", async () => {
      const { id, advertiserId, creativeIds } = await seedCampaign({ cpmPence: 300 });
      await catalog.refresh();
      expect(catalog.campaigns()).toEqual([
        {
          id,
          advertiserId,
          cpmPence: 300,
          markets: [],
          creatives: { billboard: creativeIds, post: [], wall: [] },
        },
      ]);
    });
  });

  describe("when the campaign is paused", () => {
    it("does not serve it", async () => {
      await seedCampaign({ status: "paused" });
      expect(await servableIds()).toEqual([]);
    });
  });

  describe("when the campaign starts tomorrow", () => {
    it("does not serve it", async () => {
      await seedCampaign({ startsOn: "2026-12-02" });
      expect(await servableIds()).toEqual([]);
    });
  });

  describe("when the campaign ended yesterday", () => {
    it("does not serve it", async () => {
      await seedCampaign({ endsOn: "2026-11-30" });
      expect(await servableIds()).toEqual([]);
    });
  });

  describe("when the campaign ends today", () => {
    it("still serves it", async () => {
      const { id } = await seedCampaign({ endsOn: "2026-12-01" });
      expect(await servableIds()).toEqual([id]);
    });
  });

  describe("when the campaign budget is spent", () => {
    it("does not serve it", async () => {
      await seedCampaign({ budgetMicros: 2_000_000, spentMicros: 2_000_000 });
      expect(await servableIds()).toEqual([]);
    });
  });

  describe("when the advertiser balance is empty", () => {
    it("does not serve the campaign", async () => {
      const advertiserId = await seedAdvertiser({ balanceMicros: 0 });
      await seedCampaign({ advertiserId });
      expect(await servableIds()).toEqual([]);
    });
  });

  describe("when no linked creative is approved", () => {
    it("does not serve the campaign", async () => {
      const advertiserId = await seedAdvertiser();
      const creativeIds = [
        await seedCreative(advertiserId, "pending"),
        await seedCreative(advertiserId, "rejected"),
        await seedCreative(advertiserId, "pulled"),
      ];
      await seedCampaign({ advertiserId, creativeIds });
      expect(await servableIds()).toEqual([]);
    });
  });

  describe("when the daily budget is reached early in the day", () => {
    it("does not serve it at 00:30 UTC", async () => {
      const early = Date.parse("2026-12-01T00:30:00Z");
      catalog = new CampaignCatalog(
        database.pool,
        log as unknown as FastifyBaseLogger,
        () => early,
      );
      const { id } = await seedCampaign({ dailyBudgetMicros: 24_000_000 });
      await seedSpend(id, "2026-12-01", 2_000_000);
      expect(await servableIds()).toEqual([]);
    });

    it("serves it while spend is within the pace", async () => {
      const early = Date.parse("2026-12-01T00:30:00Z");
      catalog = new CampaignCatalog(
        database.pool,
        log as unknown as FastifyBaseLogger,
        () => early,
      );
      const { id } = await seedCampaign({ dailyBudgetMicros: 24_000_000 });
      await seedSpend(id, "2026-12-01", 1_000_000);
      expect(await servableIds()).toEqual([id]);
    });
  });

  describe("when the same spend happens at 23:00 UTC", () => {
    it("still serves the campaign", async () => {
      const late = Date.parse("2026-12-01T23:00:00Z");
      catalog = new CampaignCatalog(database.pool, log as unknown as FastifyBaseLogger, () => late);
      const { id } = await seedCampaign({ dailyBudgetMicros: 24_000_000 });
      await seedSpend(id, "2026-12-01", 2_000_000);
      expect(await servableIds()).toEqual([id]);
    });
  });

  describe("when yesterday's spend is high", () => {
    it("ignores it and serves the campaign", async () => {
      const { id } = await seedCampaign({ dailyBudgetMicros: 24_000_000 });
      await seedSpend(id, "2026-11-30", 50_000_000);
      expect(await servableIds()).toEqual([id]);
    });
  });
});

describe("CampaignCatalog#version", () => {
  describe("before the first refresh", () => {
    it("is zero", () => {
      expect(catalog.version).toBe(0);
    });
  });

  describe("when nothing changes between refreshes", () => {
    it("keeps the version", async () => {
      await seedCampaign();
      await catalog.refresh();
      const first = catalog.version;
      await catalog.refresh();
      expect(catalog.version).toBe(first);
    });
  });

  describe("when a creative is pulled", () => {
    it("bumps the version and drops the creative", async () => {
      const { creativeIds } = await seedCampaign();
      await catalog.refresh();
      const before = catalog.version;
      await database.pool.query("UPDATE ad_creatives SET status = 'pulled' WHERE id = $1", [
        creativeIds[0],
      ]);
      await catalog.refresh();
      expect(catalog.version).toBe(before + 1);
      expect(catalog.campaigns()).toEqual([]);
    });
  });
});

describe("CampaignCatalog#onChange", () => {
  describe("when a refresh changes the campaigns", () => {
    it("tells the listener the new state", async () => {
      const { id } = await seedCampaign();
      const listener = vi.fn();
      catalog.onChange(listener);
      await catalog.refresh();
      expect(listener).toHaveBeenCalledExactlyOnceWith({
        version: 1,
        campaigns: [expect.objectContaining({ id })],
      });
    });
  });

  describe("when a refresh changes nothing", () => {
    it("stays quiet", async () => {
      await seedCampaign();
      await catalog.refresh();
      const listener = vi.fn();
      catalog.onChange(listener);
      await catalog.refresh();
      expect(listener).not.toHaveBeenCalled();
    });
  });

  describe("when the listener unsubscribed", () => {
    it("stays quiet", async () => {
      await seedCampaign();
      const listener = vi.fn();
      catalog.onChange(listener)();
      await catalog.refresh();
      expect(listener).not.toHaveBeenCalled();
    });
  });
});

describe("CampaignCatalog#state", () => {
  it("returns the version and campaigns", async () => {
    const { id } = await seedCampaign();
    await catalog.refresh();
    expect(catalog.state()).toEqual({
      version: 1,
      campaigns: [expect.objectContaining({ id })],
    });
  });
});

describe("CampaignCatalog#refresh when the database fails", () => {
  it("keeps the previous list and throws", async () => {
    const { id } = await seedCampaign();
    await catalog.refresh();
    await database.pool.query(
      "ALTER TABLE ad_campaign_creatives RENAME TO ad_campaign_creatives_held",
    );
    try {
      await expect(catalog.refresh()).rejects.toThrow();
      expect(catalog.campaigns().map((campaign) => campaign.id)).toEqual([id]);
    } finally {
      await database.pool.query(
        "ALTER TABLE ad_campaign_creatives_held RENAME TO ad_campaign_creatives",
      );
    }
  });
});

describe("CampaignCatalog#start", () => {
  describe("when started with a database that works", () => {
    it("refreshes at once", async () => {
      await seedCampaign();
      catalog.start(ONE_DAY_MS);
      await vi.waitFor(() => expect(catalog.version).toBe(1));
    });
  });

  describe("when a refresh fails", () => {
    it("logs the error and keeps running", async () => {
      await database.pool.query(
        "ALTER TABLE ad_campaign_creatives RENAME TO ad_campaign_creatives_held",
      );
      try {
        catalog.start(ONE_DAY_MS);
        await vi.waitFor(() =>
          expect(log.error).toHaveBeenCalledWith(expect.any(Object), "ad catalog refresh failed"),
        );
      } finally {
        await database.pool.query(
          "ALTER TABLE ad_campaign_creatives_held RENAME TO ad_campaign_creatives",
        );
      }
      expect(catalog.campaigns()).toEqual([]);
    });
  });
});
