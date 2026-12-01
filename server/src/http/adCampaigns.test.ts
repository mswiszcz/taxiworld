import type { CampaignView, ReportRow } from "@taxiworld/shared";
import type { FastifyInstance } from "fastify";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildTestApp } from "../test/app.ts";
import { signUpAdvertiser } from "../test/advertisers.ts";
import { startTestDatabase, type TestDatabase } from "../test/database.ts";

let database: TestDatabase;
let app: FastifyInstance;

beforeAll(async () => {
  database = await startTestDatabase();
});
afterAll(async () => database.stop());
beforeEach(async () => {
  await database.reset();
  app = (await buildTestApp(database)).app;
});
afterEach(async () => app.close());

function bearer(token: string) {
  return { authorization: `Bearer ${token}` };
}

async function seedCreative(advertiserId: string, id: string): Promise<string> {
  await database.pool.query(
    `INSERT INTO ad_creatives (id, advertiser_id, kind, name, image, status)
     VALUES ($1, $2, 'billboard', $1, $3, 'approved')`,
    [id, advertiserId, Buffer.from("png")],
  );
  return id;
}

function campaignPayload(creativeIds: string[], overrides: Record<string, unknown> = {}) {
  return {
    name: "Spring push",
    markets: ["london"],
    startsOn: "2026-12-01",
    endsOn: null,
    budgetPence: 5000,
    dailyBudgetPence: null,
    cpmPence: 300,
    creativeIds,
    status: "active",
    ...overrides,
  };
}

function createCampaign(token: string, payload: Record<string, unknown>) {
  return app.inject({
    method: "POST",
    url: "/api/ads/campaigns",
    headers: bearer(token),
    payload,
  });
}

function patchCampaign(token: string, id: string, payload: Record<string, unknown>) {
  return app.inject({
    method: "PATCH",
    url: `/api/ads/campaigns/${id}`,
    headers: bearer(token),
    payload,
  });
}

async function createdCampaign(token: string, creativeIds: string[]): Promise<CampaignView> {
  const response = await createCampaign(token, campaignPayload(creativeIds));
  return response.json<CampaignView>();
}

describe("POST /api/ads/campaigns", () => {
  describe("with a valid payload", () => {
    it("converts pence budgets to micros", async () => {
      const { token, id } = await signUpAdvertiser(app);
      const creative = await seedCreative(id, "shop-board");
      const response = await createCampaign(token, campaignPayload([creative]));
      expect(response.statusCode).toBe(201);
      expect(response.json<CampaignView>()).toMatchObject({
        budgetMicros: 50_000_000,
        dailyBudgetMicros: null,
        cpmPence: 300,
        spentMicros: 0,
        status: "active",
        markets: ["london"],
        startsOn: "2026-12-01",
        endsOn: null,
      });
    });

    it("converts a daily budget to micros", async () => {
      const { token, id } = await signUpAdvertiser(app);
      const creative = await seedCreative(id, "shop-board");
      const response = await createCampaign(
        token,
        campaignPayload([creative], { dailyBudgetPence: 1000 }),
      );
      expect(response.json<CampaignView>().dailyBudgetMicros).toBe(10_000_000);
    });

    it("sorts and deduplicates creative ids", async () => {
      const { token, id } = await signUpAdvertiser(app);
      await seedCreative(id, "b-board");
      await seedCreative(id, "a-board");
      const response = await createCampaign(
        token,
        campaignPayload(["b-board", "a-board", "b-board"]),
      );
      expect(response.statusCode).toBe(201);
      expect(response.json<CampaignView>().creativeIds).toEqual(["a-board", "b-board"]);
    });

    it("accepts empty markets as every market", async () => {
      const { token, id } = await signUpAdvertiser(app);
      const creative = await seedCreative(id, "shop-board");
      const response = await createCampaign(token, campaignPayload([creative], { markets: [] }));
      expect(response.json<CampaignView>().markets).toEqual([]);
    });
  });

  describe("with a cpm below the floor", () => {
    it("replies bad request", async () => {
      const { token, id } = await signUpAdvertiser(app);
      const creative = await seedCreative(id, "shop-board");
      const response = await createCampaign(token, campaignPayload([creative], { cpmPence: 1 }));
      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({ error: expect.any(String) });
    });
  });

  describe("with an end date before the start date", () => {
    it("replies bad request with the date message", async () => {
      const { token, id } = await signUpAdvertiser(app);
      const creative = await seedCreative(id, "shop-board");
      const response = await createCampaign(
        token,
        campaignPayload([creative], { startsOn: "2026-12-10", endsOn: "2026-12-01" }),
      );
      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({ error: "End date must not be before start date" });
    });
  });

  describe("with a creative of another advertiser", () => {
    it("replies bad request naming the creative", async () => {
      const owner = await signUpAdvertiser(app);
      const other = await signUpAdvertiser(app);
      await seedCreative(owner.id, "their-board");
      const response = await createCampaign(other.token, campaignPayload(["their-board"]));
      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({ error: "Creative their-board not found" });
    });

    it("writes no campaign", async () => {
      const owner = await signUpAdvertiser(app);
      const other = await signUpAdvertiser(app);
      const mine = await seedCreative(other.id, "my-board");
      await seedCreative(owner.id, "their-board");
      await createCampaign(other.token, campaignPayload([mine, "their-board"]));
      const { rows } = await database.pool.query("SELECT count(*)::int AS n FROM ad_campaigns");
      expect(rows[0]).toEqual({ n: 0 });
    });
  });

  describe("without a token", () => {
    it("replies unauthorized", async () => {
      const response = await app.inject({
        method: "POST",
        url: "/api/ads/campaigns",
        payload: campaignPayload(["any"]),
      });
      expect(response.statusCode).toBe(401);
    });
  });
});

describe("GET /api/ads/campaigns", () => {
  describe("with campaigns of two advertisers", () => {
    it("lists only the caller's campaigns, newest first", async () => {
      const me = await signUpAdvertiser(app);
      const other = await signUpAdvertiser(app);
      const creative = await seedCreative(me.id, "my-board");
      const otherCreative = await seedCreative(other.id, "their-board");
      const older = await createdCampaign(me.token, [creative]);
      await createdCampaign(other.token, [otherCreative]);
      const newer = await createdCampaign(me.token, [creative]);
      await database.pool.query(
        "UPDATE ad_campaigns SET created_at = now() - interval '1 day' WHERE id = $1",
        [older.id],
      );

      const response = await app.inject({
        url: "/api/ads/campaigns",
        headers: bearer(me.token),
      });
      expect(response.json<CampaignView[]>().map((campaign) => campaign.id)).toEqual([
        newer.id,
        older.id,
      ]);
    });
  });

  describe("without a token", () => {
    it("replies unauthorized", async () => {
      const response = await app.inject({ url: "/api/ads/campaigns" });
      expect(response.statusCode).toBe(401);
    });
  });
});

describe("PATCH /api/ads/campaigns/:id", () => {
  describe("with a partial payload", () => {
    it("pauses the campaign and keeps the rest", async () => {
      const { token, id } = await signUpAdvertiser(app);
      const creative = await seedCreative(id, "shop-board");
      const campaign = await createdCampaign(token, [creative]);
      const response = await patchCampaign(token, campaign.id, { status: "paused" });
      expect(response.statusCode).toBe(200);
      expect(response.json<CampaignView>()).toMatchObject({
        status: "paused",
        budgetMicros: 50_000_000,
        creativeIds: [creative],
      });
    });
  });

  describe("with creative ids", () => {
    it("replaces the whole creative set", async () => {
      const { token, id } = await signUpAdvertiser(app);
      const first = await seedCreative(id, "first-board");
      const second = await seedCreative(id, "second-board");
      const campaign = await createdCampaign(token, [first]);
      const response = await patchCampaign(token, campaign.id, { creativeIds: [second] });
      expect(response.json<CampaignView>().creativeIds).toEqual([second]);
    });
  });

  describe("with a budget below what is spent", () => {
    it("replies bad request", async () => {
      const { token, id } = await signUpAdvertiser(app);
      const creative = await seedCreative(id, "shop-board");
      const campaign = await createdCampaign(token, [creative]);
      await database.pool.query("UPDATE ad_campaigns SET spent_micros = 40000000 WHERE id = $1", [
        campaign.id,
      ]);
      const response = await patchCampaign(token, campaign.id, { budgetPence: 3000 });
      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({
        error: "Budget cannot be lower than what is already spent",
      });
    });
  });

  describe("with an end date before the stored start date", () => {
    it("replies bad request with the date message", async () => {
      const { token, id } = await signUpAdvertiser(app);
      const creative = await seedCreative(id, "shop-board");
      const campaign = await createdCampaign(token, [creative]);
      const response = await patchCampaign(token, campaign.id, { endsOn: "2026-11-30" });
      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({ error: "End date must not be before start date" });
    });
  });

  describe("with another advertiser's campaign", () => {
    it("replies not found", async () => {
      const owner = await signUpAdvertiser(app);
      const other = await signUpAdvertiser(app);
      const creative = await seedCreative(owner.id, "their-board");
      const campaign = await createdCampaign(owner.token, [creative]);
      const response = await patchCampaign(other.token, campaign.id, { status: "paused" });
      expect(response.statusCode).toBe(404);
      expect(response.json()).toEqual({ error: "Not found" });
    });
  });

  describe("with a non-uuid id", () => {
    it("replies not found", async () => {
      const { token } = await signUpAdvertiser(app);
      const response = await patchCampaign(token, "not-a-uuid", { status: "paused" });
      expect(response.statusCode).toBe(404);
    });
  });

  describe("with an empty payload", () => {
    it("replies bad request", async () => {
      const { token, id } = await signUpAdvertiser(app);
      const creative = await seedCreative(id, "shop-board");
      const campaign = await createdCampaign(token, [creative]);
      const response = await patchCampaign(token, campaign.id, {});
      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({ error: "Nothing to update" });
    });
  });
});

describe("GET /api/ads/campaigns/:id/report", () => {
  describe("with impressions on several days and markets", () => {
    it("lists rows by day descending then market ascending", async () => {
      const { token, id } = await signUpAdvertiser(app);
      const creative = await seedCreative(id, "shop-board");
      const campaign = await createdCampaign(token, [creative]);
      await database.pool.query(
        `INSERT INTO ad_impressions_daily (campaign_id, market, day, impressions, cost_micros) VALUES
           ($1, 'london', '2026-12-01', 3, 900),
           ($1, 'bristol', '2026-12-02', 1, 300),
           ($1, 'london', '2026-12-02', 2, 600)`,
        [campaign.id],
      );
      const response = await app.inject({
        url: `/api/ads/campaigns/${campaign.id}/report`,
        headers: bearer(token),
      });
      expect(response.statusCode).toBe(200);
      expect(response.json<ReportRow[]>()).toEqual([
        { day: "2026-12-02", market: "bristol", impressions: 1, costMicros: 300 },
        { day: "2026-12-02", market: "london", impressions: 2, costMicros: 600 },
        { day: "2026-12-01", market: "london", impressions: 3, costMicros: 900 },
      ]);
    });
  });

  describe("with another advertiser's campaign", () => {
    it("replies not found", async () => {
      const owner = await signUpAdvertiser(app);
      const other = await signUpAdvertiser(app);
      const creative = await seedCreative(owner.id, "their-board");
      const campaign = await createdCampaign(owner.token, [creative]);
      const response = await app.inject({
        url: `/api/ads/campaigns/${campaign.id}/report`,
        headers: bearer(other.token),
      });
      expect(response.statusCode).toBe(404);
    });
  });

  describe("without a token", () => {
    it("replies unauthorized", async () => {
      const response = await app.inject({ url: "/api/ads/campaigns/any/report" });
      expect(response.statusCode).toBe(401);
    });
  });
});
