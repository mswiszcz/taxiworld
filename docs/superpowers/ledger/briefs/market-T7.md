# T7 — campaigns + report routes (haiku)

Workspace `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/ads-t7`, branch `ads-t7`, base `b44fee60fbd348644e062e2adf80883eafbf3777`. Read `market-common.md` first, then spec "API" (campaign rows) and "Creative and campaign rules".

Read: `server/src/http/adAuth.ts` (`adGuards`, `advertiserOf`), `server/src/app.ts`, `server/src/test/advertisers.ts`, `server/migrations/005_advertising.sql` (`ad_campaigns`, `ad_campaign_creatives`, `ad_impressions_daily`).

## 1. `server/src/ads/campaigns.ts`

```ts
export type CampaignSave = CampaignView | "missing" | { error: string };
export class AdCampaignRepository {
  constructor(pool: Pool);
  create(advertiserId: string, input: z.output<typeof campaignInputSchema>): Promise<CampaignSave>;
  list(advertiserId: string): Promise<CampaignView[]>; // created_at desc, id desc
  update(
    advertiserId: string,
    id: string,
    patch: z.output<typeof campaignPatchSchema>,
  ): Promise<CampaignSave>;
  report(advertiserId: string, id: string): Promise<ReportRow[] | "missing">; // day desc, market asc
}
```

- Create and update each run in one `inTransaction`. `creativeIds` are deduplicated, then every id must be a creative of this advertiser (any status), else `{ error: AD_ERRORS.creativeNotOwned.replace("{id}", firstBadId) }` with no writes. Update with `creativeIds` replaces all links.
- Pence → micros with `MICROS_PER_PENNY` (`budgetPence` → `budget_micros`, `dailyBudgetPence` → `daily_budget_micros`, null stays null).
- Update: lock the row (`FOR UPDATE`); new budget micros < `spent_micros` → `{ error: AD_ERRORS.budgetBelowSpent }`; when `startsOn`/`endsOn` change, the merged pair must satisfy endsOn ≥ startsOn else `{ error: "End date must not be before start date" }`.
- Another advertiser's campaign or a non-UUID id → `"missing"` (P4, P5).
- Dates as `YYYY-MM-DD` strings (cast `::text` in SQL, never via JS `Date`), `createdAt` ISO. `creativeIds` sorted ascending.

## 2. `server/src/http/adCampaigns.ts`

`registerAdCampaignRoutes(app, { campaigns, guards })`: the four campaign rows of the API table, all behind `guards.advertiser`. 400 with first zod issue message or the repository error; `"missing"` → 404 `{ error: AD_ERRORS.notFound }`. Add the one register call (and repository construction) in `server/src/app.ts`.

## Tests (`server/src/http/adCampaigns.test.ts`; creatives seeded with SQL inserts into `ad_creatives`)

Create happy path (micros conversion, markets, null daily); CPM below floor → 400; end before start → 400; creative of another advertiser → 400 exact text, nothing written; duplicate creative ids ok; list only own, newest first; PATCH partial (status paused), PATCH creativeIds replaces, PATCH budget below spent (set spent via SQL) → 400, PATCH another's campaign → 404, PATCH non-UUID → 404, empty PATCH → 400 "Nothing to update"; report rows ordered and numeric, another's → 404; 401 without token.

## Fence

`server/src/ads/campaigns.ts`, `server/src/http/adCampaigns.ts`, their tests, the lines in `server/src/app.ts`.

## Done check

`timeout 600 npx vitest run --project server server/src/http/adCampaigns.test.ts server/src/ads`, `timeout 600 npx tsc -p server --noEmit`, `timeout 600 npx eslint server` — exit 0.
