import {
  AD_ERRORS,
  MICROS_PER_PENNY,
  campaignInputSchema,
  campaignPatchSchema,
  type CampaignStatus,
  type CampaignView,
  type PublicCityId,
  type ReportRow,
} from "@taxiworld/shared";
import type { Pool } from "pg";
import { z } from "zod";
import { inTransaction, type Queryable } from "../db/transaction.ts";

export type CampaignSave = CampaignView | "missing" | { error: string };

const END_BEFORE_START = "End date must not be before start date";
const uuidSchema = z.uuid();

interface CampaignRow {
  id: string;
  name: string;
  markets: PublicCityId[];
  starts_on: string;
  ends_on: string | null;
  budget_micros: string;
  daily_budget_micros: string | null;
  cpm_pence: number;
  spent_micros: string;
  status: CampaignStatus;
  creative_ids: string[];
  created_at: Date;
}

const CAMPAIGN_COLUMNS = `id, name, markets, starts_on::text AS starts_on, ends_on::text AS ends_on,
  budget_micros, daily_budget_micros, cpm_pence, spent_micros, status, created_at,
  ARRAY(SELECT creative_id FROM ad_campaign_creatives WHERE campaign_id = ad_campaigns.id) AS creative_ids`;

function nullableNumber(value: string | null): number | null {
  return value === null ? null : Number(value);
}

function toMicros(pence: number | null): number | null {
  return pence === null ? null : pence * MICROS_PER_PENNY;
}

function toView(row: CampaignRow): CampaignView {
  return {
    id: row.id,
    name: row.name,
    markets: row.markets,
    startsOn: row.starts_on,
    endsOn: row.ends_on,
    budgetMicros: Number(row.budget_micros),
    dailyBudgetMicros: nullableNumber(row.daily_budget_micros),
    cpmPence: row.cpm_pence,
    spentMicros: Number(row.spent_micros),
    status: row.status,
    creativeIds: [...row.creative_ids].sort(),
    createdAt: row.created_at.toISOString(),
  };
}

async function findOne(
  client: Queryable,
  advertiserId: string,
  id: string,
): Promise<CampaignView | null> {
  const { rows } = await client.query<CampaignRow>(
    `SELECT ${CAMPAIGN_COLUMNS} FROM ad_campaigns WHERE id = $1 AND advertiser_id = $2`,
    [id, advertiserId],
  );
  return rows[0] ? toView(rows[0]) : null;
}

async function firstUnownedCreative(
  client: Queryable,
  advertiserId: string,
  creativeIds: readonly string[],
): Promise<string | undefined> {
  const { rows } = await client.query<{ id: string }>(
    "SELECT id FROM ad_creatives WHERE advertiser_id = $1 AND id = ANY($2::text[])",
    [advertiserId, creativeIds],
  );
  const owned = new Set(rows.map((row) => row.id));
  return creativeIds.find((id) => !owned.has(id));
}

async function linkCreatives(
  client: Queryable,
  campaignId: string,
  creativeIds: readonly string[],
): Promise<void> {
  await client.query(
    `INSERT INTO ad_campaign_creatives (campaign_id, creative_id)
     SELECT $1::uuid, creative_id FROM unnest($2::text[]) AS creative_id`,
    [campaignId, creativeIds],
  );
}

export class AdCampaignRepository {
  constructor(private readonly pool: Pool) {}

  async create(
    advertiserId: string,
    input: z.output<typeof campaignInputSchema>,
  ): Promise<CampaignSave> {
    const creativeIds = [...new Set(input.creativeIds)];
    return inTransaction<CampaignSave>(this.pool, async (client) => {
      const unowned = await firstUnownedCreative(client, advertiserId, creativeIds);
      if (unowned) return { error: AD_ERRORS.creativeNotOwned.replace("{id}", unowned) };
      const { rows } = await client.query<{ id: string }>(
        `INSERT INTO ad_campaigns
           (advertiser_id, name, markets, starts_on, ends_on, budget_micros, daily_budget_micros, cpm_pence, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING id`,
        [
          advertiserId,
          input.name,
          input.markets,
          input.startsOn,
          input.endsOn,
          input.budgetPence * MICROS_PER_PENNY,
          toMicros(input.dailyBudgetPence),
          input.cpmPence,
          input.status,
        ],
      );
      const id = rows[0]!.id;
      await linkCreatives(client, id, creativeIds);
      return (await findOne(client, advertiserId, id))!;
    });
  }

  async list(advertiserId: string): Promise<CampaignView[]> {
    const { rows } = await this.pool.query<CampaignRow>(
      `SELECT ${CAMPAIGN_COLUMNS} FROM ad_campaigns
       WHERE advertiser_id = $1 ORDER BY created_at DESC, id DESC`,
      [advertiserId],
    );
    return rows.map(toView);
  }

  async update(
    advertiserId: string,
    id: string,
    patch: z.output<typeof campaignPatchSchema>,
  ): Promise<CampaignSave> {
    if (!uuidSchema.safeParse(id).success) return "missing";
    return inTransaction<CampaignSave>(this.pool, async (client) => {
      const { rows } = await client.query<CampaignRow>(
        `SELECT ${CAMPAIGN_COLUMNS} FROM ad_campaigns
         WHERE id = $1 AND advertiser_id = $2 FOR UPDATE`,
        [id, advertiserId],
      );
      const current = rows[0];
      if (!current) return "missing";

      const creativeIds = patch.creativeIds && [...new Set(patch.creativeIds)];
      if (creativeIds) {
        const unowned = await firstUnownedCreative(client, advertiserId, creativeIds);
        if (unowned) return { error: AD_ERRORS.creativeNotOwned.replace("{id}", unowned) };
      }

      const budgetMicros =
        patch.budgetPence === undefined
          ? Number(current.budget_micros)
          : patch.budgetPence * MICROS_PER_PENNY;
      if (budgetMicros < Number(current.spent_micros)) {
        return { error: AD_ERRORS.budgetBelowSpent };
      }

      const startsOn = patch.startsOn ?? current.starts_on;
      const endsOn = patch.endsOn === undefined ? current.ends_on : patch.endsOn;
      const datesChanged = patch.startsOn !== undefined || patch.endsOn !== undefined;
      if (datesChanged && endsOn !== null && endsOn < startsOn) {
        return { error: END_BEFORE_START };
      }

      await client.query(
        `UPDATE ad_campaigns SET name = $2, markets = $3, starts_on = $4, ends_on = $5,
           budget_micros = $6, daily_budget_micros = $7, cpm_pence = $8, status = $9
         WHERE id = $1`,
        [
          id,
          patch.name ?? current.name,
          patch.markets ?? current.markets,
          startsOn,
          endsOn,
          budgetMicros,
          patch.dailyBudgetPence === undefined
            ? nullableNumber(current.daily_budget_micros)
            : toMicros(patch.dailyBudgetPence),
          patch.cpmPence ?? current.cpm_pence,
          patch.status ?? current.status,
        ],
      );

      if (creativeIds) {
        await client.query("DELETE FROM ad_campaign_creatives WHERE campaign_id = $1", [id]);
        await linkCreatives(client, id, creativeIds);
      }
      return (await findOne(client, advertiserId, id))!;
    });
  }

  async report(advertiserId: string, id: string): Promise<ReportRow[] | "missing"> {
    if (!uuidSchema.safeParse(id).success) return "missing";
    const owned = await this.pool.query(
      "SELECT 1 FROM ad_campaigns WHERE id = $1 AND advertiser_id = $2",
      [id, advertiserId],
    );
    if (owned.rowCount === 0) return "missing";
    const { rows } = await this.pool.query<{
      day: string;
      market: string;
      impressions: string;
      cost_micros: string;
    }>(
      `SELECT day::text AS day, market, impressions, cost_micros
       FROM ad_impressions_daily WHERE campaign_id = $1
       ORDER BY day DESC, market ASC`,
      [id],
    );
    return rows.map((row) => ({
      day: row.day,
      market: row.market,
      impressions: Number(row.impressions),
      costMicros: Number(row.cost_micros),
    }));
  }
}
