---
title: Advertising projects 2–4 — build design
tags:
  - spec
  - advertising
created: 2026-12-01
status: approved
---

# Advertising projects 2–4 — build design

Builds on [[2026-12-01-advertising-design]] (shared decisions for projects 2–4). The user asked for all three projects end to end without a separate brainstorm, so every item below is a _call_ by Claude and can be overturned.

Contracts: `server/migrations/005_advertising.sql`, `shared/src/adsApi.ts`, `shared/src/ads.ts` (impression constants, `marketOf`), `server/src/ads/types.ts`, `adsLoaded` in `shared/src/protocol.ts`, new keys in `server/src/config.ts`.

## Calls

- **Money** is stored as integer **micros** (1 GBP = 1,000,000 micros, 1p = `MICROS_PER_PENNY` = 10,000). Prices on the wire to Stripe are pence. Currency GBP. One impression at CPM `c` pence costs `c × 10` micros.
- Limits: floor CPM £2, max CPM £100, top-up £20–£5,000, campaign budget ≥ £10, one advertiser at most 30 % of the slots of each kind on one map.
- **Advertiser accounts** are separate from player accounts: own table, own Redis sessions (`adsession:<sha256(token)>`, 7 days, Bearer token), argon2 like players. A player token never authorises portal routes and vice versa. No email verification in v1: nothing goes live without admin approval and a paid balance.
- **Admins** are advertiser accounts whose id is listed in `AD_ADMIN_IDS` (comma-separated UUIDs). Changed from emails after review: emails are unverified, so an email list let the first sign-up claim admin.
- Sign-up requires accepting the advertiser terms (`acceptTerms: true`, stored as `terms_accepted_at`). The portal has a terms page with the content policy.
- **Creatives** are PNG only, uploaded as a raw `image/png` body (no multipart dependency), max 3 MB, exactly `AD_FACES[kind].pixels`. Stored as `bytea` in Postgres so every node can serve them. Id `ad-` + 24 hex chars (matches `AD_CREATIVE_ID`, never collides with `house-*`).
- The public creative route serves house files from `server/ads/` and **approved** DB creatives only. Owners and admins preview any of theirs through an authenticated route.
- Creative states: `pending → approved | rejected`; `approved → pulled`; admin may approve again from `rejected` or `pulled`. Pull takes effect within seconds: it refreshes the catalog, and worlds re-select when the catalog version changes.
- **Selection is deterministic per (map, round)**: every world of a map computes the same assignment from the same catalog without coordination. No stored assignment in Redis.
- **Pacing**: a campaign with a daily budget is servable only while today's spend is below `daily × min(1, (secondsSinceUtcMidnight + 3600) / 86400)`. All dates are UTC.
- **Impressions** follow the shared rules in the parent spec. Budget overshoot within a flush is not charged: the charge is capped at remaining budget and balance; balance never goes negative.
- If the Postgres flush fails after the Redis counters were taken, those impressions are lost (logged). We under-charge, never double-charge.
- **Stripe**: Checkout Sessions in payment mode. The webhook (`checkout.session.completed` with `payment_status = paid`, `checkout.session.async_payment_succeeded`, `checkout.session.expired`) is the only thing that credits a balance. Without `STRIPE_SECRET_KEY`/`STRIPE_WEBHOOK_SECRET` the billing routes answer 503 `Payments are not configured`.
- **Refunds** are admin-only, against the newest paid top-ups first, through Stripe, with a client-supplied `requestId` so a retry never refunds twice.
- **Portal** is a vanilla TypeScript Vite app in `portal/` (like the client, no framework), hash-routed, served at `/advertise/` (dev: Vite on :5174 with `/api` proxied to :3000; production: the Fastify server serves `portal/dist` under `/advertise/`). `PUBLIC_URL` is the portal origin used for Stripe return URLs.
- Advertiser account deletion, invoices/VAT and email are out of scope for this build.

## API

All under `/api/ads`, JSON unless noted, errors `{ error: string }` with the texts in `AD_ERRORS` (`shared/src/adsApi.ts`) or the first zod issue message for 400s. `A` = advertiser Bearer token, `Admin` = admin token.

| Method | Path                            | Auth               | Body / query                                      | 2xx response                                                                | Errors                                                       |
| ------ | ------------------------------- | ------------------ | ------------------------------------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------ |
| POST   | `/auth/signup`                  | –                  | `signupSchema`                                    | 201 `AdvertiserAuthResponse`                                                | 400, 409 `emailTaken`                                        |
| POST   | `/auth/login`                   | –                  | `loginSchema`                                     | 200 `AdvertiserAuthResponse`                                                | 400, 401 `invalidCredentials`                                |
| POST   | `/auth/logout`                  | A                  | –                                                 | 204                                                                         | 401                                                          |
| GET    | `/me`                           | A                  | –                                                 | `AdvertiserView`                                                            | 401                                                          |
| POST   | `/creatives?kind=&name=`        | A                  | raw `image/png` body                              | 201 `CreativeView`                                                          | 400 `notPng`/`wrongSize`/query, 413 `tooLarge`, 415 `notPng` |
| GET    | `/creatives`                    | A                  | –                                                 | `CreativeView[]` newest first                                               | 401                                                          |
| GET    | `/creatives/:id/preview`        | A (owner) or Admin | –                                                 | `image/png`, `cache-control: private, no-store`                             | 404 `notFound`                                               |
| GET    | `/creatives/:file` (`<id>.png`) | –                  | –                                                 | `image/png`, approved or house only, `cache-control: public, max-age=86400` | 404 `{error:"notFound"}` (unchanged)                         |
| POST   | `/campaigns`                    | A                  | `campaignInputSchema`                             | 201 `CampaignView`                                                          | 400, 400 `creativeNotOwned`/`creativeKindMismatch`           |
| GET    | `/campaigns`                    | A                  | –                                                 | `CampaignView[]` newest first                                               | 401                                                          |
| PATCH  | `/campaigns/:id`                | A (owner)          | `campaignPatchSchema`                             | `CampaignView`                                                              | 400, 404, 400 `budgetBelowSpent`                             |
| GET    | `/campaigns/:id/report`         | A (owner)          | –                                                 | `ReportRow[]` day desc, market asc                                          | 404                                                          |
| POST   | `/billing/checkout`             | A                  | `checkoutSchema`                                  | `CheckoutResponse`                                                          | 400, 503 `paymentsOff`, 502 `paymentFailed`                  |
| GET    | `/billing/ledger`               | A                  | –                                                 | `LedgerEntryView[]` newest first, max 200                                   | 401                                                          |
| POST   | `/stripe/webhook`               | Stripe signature   | raw JSON                                          | 200 `{received:true}`                                                       | 400 bad signature, 503 `paymentsOff`                         |
| GET    | `/admin/creatives?status=`      | Admin              | `status` ∈ `CREATIVE_STATUSES`, default `pending` | `AdminCreativeView[]` oldest first                                          | 403 `adminOnly`                                              |
| POST   | `/admin/creatives/:id/approve`  | Admin              | –                                                 | `CreativeView`                                                              | 404, 409 `notState`                                          |
| POST   | `/admin/creatives/:id/reject`   | Admin              | `reviewNoteSchema`                                | `CreativeView`                                                              | 400, 404, 409                                                |
| POST   | `/admin/creatives/:id/pull`     | Admin              | `reviewNoteSchema`                                | `CreativeView`                                                              | 400, 404, 409                                                |
| GET    | `/admin/advertisers`            | Admin              | –                                                 | `AdminAdvertiserView[]` newest first                                        | 403                                                          |
| POST   | `/admin/advertisers/:id/refund` | Admin              | `refundSchema`                                    | `RefundResponse`                                                            | 400 `refundTooLarge`/`refundUnbacked`, 404, 502              |

`:id` params that are not UUIDs (campaigns, advertisers) or not `AD_CREATIVE_ID` (creatives) are 404 `notFound`, never a database error. A resource of another advertiser is 404, not 403.

Rate limits: signup and login 10/min per IP; creative upload 30/hour; checkout 10/min.

## Creative and campaign rules

- A campaign's `creativeIds` must all belong to the advertiser (else 400 `creativeNotOwned` with the first bad id). Any status is allowed when attaching; only approved ones are served. `creativeKindMismatch` is reserved and unused.
- `budgetPence`/`dailyBudgetPence` convert to micros (`× MICROS_PER_PENNY`). A PATCH that sets the budget below `spent_micros` is 400 `budgetBelowSpent`. A PATCH with `creativeIds` replaces the whole set.
- `markets: []` means every market.

## Selection (per world, per rotation round)

`selectAds(slots, campaigns, house, map, round)` in `server/src/ads/rotation.ts`:

1. `market = marketOf(map)`. Eligible campaigns: `markets` empty or containing `market`, sorted by `id` ascending.
2. Per kind: slots of that kind sorted by `id`; `cap = max(1, floor(count × AD_MAX_ADVERTISER_SHARE))`; per-advertiser usage counter.
3. Per slot: candidates = eligible campaigns with creatives of this kind whose advertiser is under the cap. None → house ad `house[kind][(slot.id + round) mod n]` (skip the slot if the house list is empty). Otherwise pick weighted by `cpmPence`: `r = unit(map, round, slot.id) × total`, walk candidates subtracting each `cpmPence` until `r < cpmPence`. Creative = `picked.creatives[kind][(slot.id + round) mod len]`. Record `campaignBySlot`.
4. `unit` = FNV-1a 32-bit over the UTF-16 code units of `` `${map}:${round}:${slotId}` ``, `>>> 0`, divided by 2³².
5. Output keeps the input slot order. With no campaigns the output equals the project-1 house rotation.

Worlds re-select when the round changes **or** the catalog `version` changes, and broadcast only changed slots.

## Impression pipeline

- World samples every `AD_SAMPLE_MS` (by tick count): for every human cab (`!profile.bot`) on a shift, for every slot with a campaign in `campaignBySlot` whose creative the player reported loaded (`adsLoaded` pair equals the current assignment), check `adVisible`. Two consecutive positive samples (≥ `AD_DWELL_MS`) make one impression; the dwell then resets. A negative sample resets the dwell.
- `adVisible(slot, viewer, sightBlocked)` in `server/src/ads/visibility.ts`: billboards and posts are double-sided, so the normal `n = (cos h, sin h)` flips to `−n` when the viewer is behind the slot (walls never flip); face point `F = position + 0.5 × n` (posts: `F = position`); `d = viewer − F`; visible iff `0 < |d| ≤ AD_VIEW_DISTANCE[kind]`, the angle between `n` and `d` is `< AD_FACE_ANGLE`, the angle between the cab heading and `−d` is `< AD_HEADING_ANGLE`, and `!sightBlocked(viewer, F)`.
- `CollisionWorld.sightBlocked(ax, ay, bx, by)` in `shared/src/physics.ts`: true iff the segment properly crosses any building footprint edge (touching or collinear is not blocked). Billboard legs and props never block.
- `ImpressionStore.record(player, map, slot, campaign)`: `SET adseen:{player}:{map}:{slot} 1 EX 300 NX`; on success `INCR adimp:{campaign}:{market}:{day}` and `SADD adimp:keys <key>`.
- `ImpressionStore.flush()` every 60 s and on shutdown: for each key in `adimp:keys`: `SREM` then `GETDEL`; per key one Postgres transaction: lock the advertiser row, `charged = min(count × cpm × 10, budget − spent, balance)`, upsert `ad_impressions_daily` (+count, +charged), `spent += charged`, `balance −= charged`, ledger row `impressions` (ref `{campaign}:{market}:{day}:{flushId}`) when `charged > 0`.

## Payments

- `POST /billing/checkout` inserts an `ad_topups` row (`open`) with the Checkout Session id, and returns its URL. `success_url = {PUBLIC_URL}/advertise/#/billing?paid=1`, `cancel_url = {PUBLIC_URL}/advertise/#/billing`. `client_reference_id` = advertiser id; metadata `advertiser_id`.
- Webhook `paid`: look up `ad_topups` by session id (unknown → 200, logged, ignored); require `currency = gbp` and `amount_total = amount_pence` (else log error, 200, no credit); in one transaction mark `paid`, store `payment_intent`, `creditTopup` (ledger ref = session id, idempotent). `expired`: mark `expired` if still `open`.
- Refund: (1) one transaction: `reserveRefund` debits the balance with ledger `refund` ref = `requestId` (insufficient balance → roll back, 400 `refundTooLarge`). On first reservation, allocate the amount across `paid` top-ups newest first by `amount_pence − refunded_pence` (not enough → roll back, 400 `refundUnbacked`), bump `refunded_pence`, and insert one `ad_refund_parts` row per allocation. On a replayed `requestId` (ledger row exists for the same advertiser) skip the debit and allocation. (2) After commit, for every `ad_refund_parts` row of the request with `sent_at IS NULL`, call Stripe refund (idempotency key `{requestId}:{session}`) and set `sent_at`. Any Stripe failure answers 502; retrying the same `requestId` finishes the unsent parts and never refunds twice. A replayed `requestId` only finishes the original request, whatever amount it carries; the response reports the original amount.

## Portal pages

Hash routes: `#/login`, `#/signup`, `#/terms`, `#/creatives`, `#/campaigns`, `#/campaigns/new`, `#/campaigns/:id` (edit + report), `#/billing`, `#/admin` (review queue + advertisers, admins only). Logged-out users only see login, signup and terms.
