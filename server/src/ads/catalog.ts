import type { AdSlotKind, PublicCityId } from "@taxiworld/shared";
import { AD_SLOT_KINDS } from "@taxiworld/shared";
import type { FastifyBaseLogger } from "fastify";
import type { Pool } from "pg";
import type { AdCatalog, ServableCampaign } from "./types.ts";

const DEFAULT_REFRESH_MS = 30_000;
const SECONDS_PER_DAY = 86_400;
const PACE_HEAD_START_SECONDS = 3_600;

const SERVABLE_CAMPAIGNS_SQL = `
  SELECT c.id, c.advertiser_id, c.cpm_pence, c.markets, cr.id AS creative_id, cr.kind AS creative_kind
  FROM ad_campaigns c
  JOIN advertisers a ON a.id = c.advertiser_id
  JOIN ad_campaign_creatives cc ON cc.campaign_id = c.id
  JOIN ad_creatives cr ON cr.id = cc.creative_id AND cr.status = 'approved'
  LEFT JOIN (
    SELECT campaign_id, SUM(cost_micros) AS spend
    FROM ad_impressions_daily
    WHERE day = $1::date
    GROUP BY campaign_id
  ) today ON today.campaign_id = c.id
  WHERE c.status = 'active'
    AND c.starts_on <= $1::date
    AND (c.ends_on IS NULL OR c.ends_on >= $1::date)
    AND c.spent_micros < c.budget_micros
    AND a.balance_micros > 0
    AND (c.daily_budget_micros IS NULL
         OR COALESCE(today.spend, 0) < c.daily_budget_micros * $2::float8)
`;

export interface CatalogState {
  version: number;
  campaigns: readonly ServableCampaign[];
}

interface ServableRow {
  id: string;
  advertiser_id: string;
  cpm_pence: number;
  markets: PublicCityId[];
  creative_id: string;
  creative_kind: AdSlotKind;
}

export class CampaignCatalog implements AdCatalog {
  private campaignList: readonly ServableCampaign[] = [];
  private serialized = JSON.stringify(this.campaignList);
  private versionNumber = 0;
  private timer: NodeJS.Timeout | null = null;
  private readonly listeners = new Set<(state: CatalogState) => void>();

  constructor(
    private readonly pool: Pool,
    private readonly log: Pick<FastifyBaseLogger, "error">,
    private readonly clock: () => number = Date.now,
  ) {}

  get version(): number {
    return this.versionNumber;
  }

  campaigns(): readonly ServableCampaign[] {
    return this.campaignList;
  }

  state(): CatalogState {
    return { version: this.versionNumber, campaigns: this.campaignList };
  }

  onChange(listener: (state: CatalogState) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  async refresh(): Promise<void> {
    const next = await this.load();
    const serialized = JSON.stringify(next);
    if (serialized === this.serialized) return;
    this.serialized = serialized;
    this.campaignList = next;
    this.versionNumber += 1;
    const state = this.state();
    for (const listener of this.listeners) listener(state);
  }

  start(intervalMs = DEFAULT_REFRESH_MS): void {
    this.tick();
    this.timer = setInterval(() => this.tick(), intervalMs);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private tick(): void {
    this.refresh().catch((err: unknown) => this.log.error({ err }, "ad catalog refresh failed"));
  }

  private async load(): Promise<ServableCampaign[]> {
    const now = new Date(this.clock());
    const today = now.toISOString().slice(0, 10);
    const secondsToday = now.getUTCHours() * 3600 + now.getUTCMinutes() * 60 + now.getUTCSeconds();
    const pace = Math.min(1, (secondsToday + PACE_HEAD_START_SECONDS) / SECONDS_PER_DAY);
    const { rows } = await this.pool.query<ServableRow>(SERVABLE_CAMPAIGNS_SQL, [today, pace]);
    return groupCampaigns(rows);
  }
}

type CampaignDraft = Omit<ServableCampaign, "creatives"> & {
  creatives: Record<AdSlotKind, string[]>;
};

function groupCampaigns(rows: readonly ServableRow[]): ServableCampaign[] {
  const byId = new Map<string, CampaignDraft>();
  for (const row of rows) {
    let campaign = byId.get(row.id);
    if (!campaign) {
      campaign = {
        id: row.id,
        advertiserId: row.advertiser_id,
        cpmPence: row.cpm_pence,
        markets: row.markets,
        creatives: { billboard: [], post: [], wall: [] },
      };
      byId.set(row.id, campaign);
    }
    campaign.creatives[row.creative_kind].push(row.creative_id);
  }
  for (const campaign of byId.values()) {
    for (const kind of AD_SLOT_KINDS) campaign.creatives[kind].sort();
  }
  return [...byId.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}
