# T3 — campaign selection + campaign catalog (haiku)

Workspace `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/ads-t3`, branch `ads-t3`, base `16ca3a069d42f71b689cd08285e87d33cb73bc3e`. Read `market-common.md` first, then spec sections "Selection" and "Calls" (pacing).

Also read: `server/src/ads/rotation.ts`, `server/src/ads/rotation.test.ts`, `server/src/ads/houseAds.ts`, `server/src/game/world.ts` (constructor and `rotateAds`), `server/src/db/wallet.ts` (style).

## 1. Selection — replace `assignAds` in `server/src/ads/rotation.ts`

```ts
export interface AdSelection {
  ads: AdAssignment[];
  campaignBySlot: Map<number, string>;
}
export function selectAds(
  slots: readonly AdSlot[],
  campaigns: readonly ServableCampaign[],
  house: CreativeCatalog,
  map: CityId,
  round: number,
): AdSelection;
```

Algorithm exactly as spec "Selection" steps 1–5 (`marketOf`, `AD_SLOT_KINDS`, `AD_MAX_ADVERTISER_SHARE` from `@taxiworld/shared`). Weighted pick: `r = unit × total`; for each candidate in id order: `if (r < c.cpmPence) pick c; else r -= c.cpmPence`; if float error leaves none picked, pick the last candidate. FNV-1a: `h = 0x811c9dc5`; for each `charCodeAt(i)`: `h ^= code; h = Math.imul(h, 0x01000193)`; `unit = (h >>> 0) / 2 ** 32`.
Delete `assignAds` (keep `changedAds` and `CreativeCatalog`). Update the two calls in `server/src/game/world.ts` to `selectAds(this.city.data.adSlots, [], HOUSE_CREATIVES, this.city.id, round).ads` — change nothing else in world.ts. Move the existing `assignAds` tests to `selectAds` with `[]` campaigns.

Tests (`rotation.test.ts`): no campaigns → identical to the old house rotation (keep old expectations); a campaign targeting another market is ignored; `markets: []` serves every market; party map `london-soho` resolves to market `london`; cap: 10 billboards, one advertiser with two campaigns → at most 3 slots of that kind go to it, rest house; cap floor is 1 when a kind has 2 slots; kind without creatives in a campaign → that campaign not used for that kind; `campaignBySlot` has entries exactly for paid slots; same inputs → same output, input campaign order shuffled → same output; weights: over 2,000 slots across rounds with CPMs 100 vs 300 (no cap pressure: use 2 advertisers, many rounds of 3 slots each? — simplest: call per round with 10 slots and both advertisers under cap, count picks over 500 rounds) the 300 campaign gets 65–85 %; output order equals input slot order.

## 2. Catalog — `server/src/ads/catalog.ts`

```ts
export class CampaignCatalog implements AdCatalog {
  constructor(pool: Pool, log: Pick<FastifyBaseLogger, "error">, clock?: () => number); // default Date.now
  get version(): number; // 0 before the first change
  campaigns(): readonly ServableCampaign[];
  refresh(): Promise<void>; // throws on DB error; keeps the previous list
  start(intervalMs?: number): void; // default 30_000; setInterval(...).unref(); errors → log.error({ err }, "ad catalog refresh failed"); calls refresh once immediately
  stop(): void;
}
```

One SQL query; compute `today` (UTC `YYYY-MM-DD` of `clock()`) and `paceFraction = min(1, (secondsSinceUtcMidnight + 3600) / 86400)` in JS and pass as parameters (never `now()` in SQL). A campaign is servable iff: `status = 'active'`; `starts_on <= today`; `ends_on IS NULL OR ends_on >= today`; `spent_micros < budget_micros`; its advertiser has `balance_micros > 0`; at least one linked creative has `status = 'approved'`; and `daily_budget_micros IS NULL OR todaySpend < daily_budget_micros * paceFraction` where `todaySpend = COALESCE(SUM(cost_micros), 0)` over `ad_impressions_daily` rows of that campaign with `day = today` (all markets). `creatives` = approved linked creative ids grouped by kind, each list sorted ascending, every kind key present (empty array when none). `markets` from the column. Result sorted by id. `cpmPence` number. `version` increments by one only when the new list differs (compare `JSON.stringify`).

Tests (`catalog.test.ts`, seed rows with plain SQL inserts into `advertisers`, `ad_creatives` (any bytes for `image`), `ad_campaigns`, `ad_campaign_creatives`, `ad_impressions_daily`): servable happy path shape; each exclusion rule alone (paused, not started, ended yesterday, ends today still servable, budget spent, zero balance, only pending/rejected/pulled creatives, daily pace reached at 00:30 UTC with spend above 1.5/24 of daily, same spend at 23:00 servable); version stays when nothing changes and bumps when a creative is pulled; refresh error keeps previous list (close a separate pool or point it at a dropped table — any honest way).

## Fence

`server/src/ads/rotation.ts`, `rotation.test.ts`, `catalog.ts`, `catalog.test.ts`, and the two call lines in `server/src/game/world.ts`.

## Done check

`timeout 600 npx vitest run --project server server/src/ads server/src/game/world.test.ts`, `timeout 600 npx tsc -p server --noEmit`, `timeout 600 npx eslint server` — exit 0.
