# T10 — world serving, impression sampling, app wiring (opus)

Workspace `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/ads-t10`, branch `ads-t10`, base `3acfdb6b44ec531ecb42f29c1ccb0ccc167973d0`. Read `market-common.md` first, then spec "Calls" (selection, impressions), "Selection" (last paragraph) and "Impression pipeline".

Read: `server/src/game/world.ts`, `world.test.ts` (ads tests near line 250), `server/src/game/simulation.ts` (`cabs()`, `find()`, `world`, `tick`, `remove`/leave paths), `server/src/game/cab.ts` (`profile.bot`, `onShift`, `car.x/y/heading`), `server/src/game/lobby.ts`, `server/src/app.ts`, `server/src/main.ts`, `server/src/ads/rotation.ts` (`selectAds`), `server/src/ads/catalog.ts`, `server/src/ads/impressions.ts`, `server/src/ads/visibility.ts` (`adVisible`), `server/src/ads/types.ts` (`AdServing`), `shared/src/physics.ts` (`sightBlocked`).

## 1. World (`server/src/game/world.ts`)

- `WorldOptions.ads?: AdServing`. Without it: house ads only, no sampling (all existing tests keep passing unchanged).
- Selection: `selectAds(slots, ads?.catalog.campaigns() ?? [], HOUSE_CREATIVES, this.city.id, round)`; keep `campaignBySlot`. Re-select when the round changes **or** `catalog.version` differs from the version used last time; broadcast only changed slots (`changedAds`) as today.
- `handle(id, { t: "adsLoaded", ads })`: merge pairs into `loaded: Map<playerId, Map<slotId, creativeId>>`. `add()` (welcome) clears that player's entry (client re-reports after welcome). Delete the entry and the player's dwell state when the cab leaves the simulation for good (find where parked cabs are dropped).
- Sampling every `SAMPLE_TICKS = max(1, round(TICK_RATE × AD_SAMPLE_MS / 1000))` ticks, from `step()` after `rotateAds()`, only when `ads` is set: for each cab with `!profile.bot`, `onShift`, not parked; for each `[slotId, campaignId]` in `campaignBySlot` where `loaded.get(player)?.get(slotId)` equals the slot's current creative: if `adVisible(slot, cab.car, (ax, ay, bx, by) => this.simulation.world.sightBlocked(ax, ay, bx, by))`: when the same `player:slot` was visible in the previous sample → `void ads.impressions.record(player, this.city.id, slotId, campaignId).catch(…)` (log through an optional `WorldOptions.log?: Pick<FastifyBaseLogger, "error">`, else swallow) and drop it from the dwell set; otherwise add it to the next dwell set. Anything not visible this sample drops out. Keep a slot lookup `Map<id, AdSlot>` built once.

## 2. Wiring

- `server/src/app.ts`: `AppOptions.redis` gains the `ImpressionRedis` commands; build `CampaignCatalog(pool, app.log)` and `ImpressionStore({ redis, pool, log: app.log })`; `const adServing = { catalog, impressions }`; pass `ads: adServing, log: app.log` into the `Lobby` world options and the party `createWorld` options. `app.addHook("onReady", …)` → `catalog.start()`, `impressions.start()`; `onClose` → `catalog.stop()`, `await impressions.stop()`. Make `catalog` available to later route registration (keep it a local in `buildApp`).
- Production portal: `AppOptions.portalDirectory?: string`; when set, serve it with `@fastify/static` (`prefix: "/advertise/"`, `decorateReply: false`) and redirect `GET /advertise` → `/advertise/`. `main.ts`: `PORTAL_DIRECTORY = ../../portal/dist`, passed only in production when it exists (mirror `clientDirectoryFor`). The client not-found fallback must not swallow `/advertise/*`.

## Tests

`world.test.ts` (fake `AdServing` with a mutable catalog and a recording `impressions`): paid slot assignment appears in welcome; catalog version bump re-broadcasts only changed slots; same version + same round → no broadcast; impression recorded after two consecutive visible samples, not after one; not recorded without `adsLoaded`, or when the loaded creative differs from the current one; bot cab never; cab not on shift never; cab behind a building never (use a fixture building); house-ad slots never; dwell resets after a non-visible sample; welcome clears loaded state. One app-level test: `buildTestApp` starts and closes cleanly with the catalog and store running (no leaked timers: `app.close()` resolves), and `/advertise/` serves `index.html` from a temp `portalDirectory`.

## Fence

`server/src/game/world.ts`, `world.test.ts`, `server/src/game/lobby.ts` (only if options typing needs it), `server/src/app.ts`, `server/src/main.ts`, `server/src/test/app.ts`, `server/src/test/fixtures.ts` (fixture building only), new `server/src/http/portal.test.ts` if you put the portal test there.

## Done check

`timeout 600 npx vitest run --project server`, `npm_config_cache=$TMPDIR/npm-cache timeout 600 npm run typecheck`, `timeout 600 npx eslint server` — exit 0.
