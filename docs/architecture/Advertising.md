---
tags:
  - architecture
  - advertising
  - mapgen
  - server
  - client
  - portal
aliases:
  - Ads
  - In-world advertising
---

# Advertising

In-world ad surfaces: billboards, posts and wall murals in every city. Slots come from mapgen. The server fills each slot with a paid creative from an approved campaign when one is eligible, and with a **house ad**, a Taxiworld promo, when none is. Advertisers buy campaigns in the [[Portal]]; players see the result in the world only. Clients choose what they draw ([[#Billboard modes]]): every build shows parody brands at the moment, so no client draws paid creatives or house promos.

## Pieces

| Stage             | Where                                                                                                                         | What it does                                                                                                                                           |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Slot generation   | `tools/mapgen/adSlots.ts`, [[City Pipeline#Advertising slots]]                                                                | Writes `adSlots` into `shared/data/<city>.json`.                                                                                                       |
| Slot checks       | `tools/mapgen/validate.ts`                                                                                                    | Rejects slots that block roads, ramps, landmarks or spawn points, and checks ids.                                                                      |
| Contract          | `shared/src/ads.ts` (also `HOUSE_CREATIVES` and `houseCreativeFor`), `shared/src/adsApi.ts`, `AdSlot` in `shared/src/city.ts` | Slot kinds, face sizes, `AdAssignment`, rotation period, creative id pattern and URL, impression constants, money units, API schemas and error texts.  |
| Collision         | `shared/src/physics.ts` `addAdSlot`                                                                                           | Legs, poles and panels break when a cab passes through them. A cab on the ground drives under a billboard panel. Walls never break. See [[#Breaking]]. |
| Accounts          | `server/src/ads/advertisers.ts`, `advertiserSessions.ts`, `server/src/http/adAuth.ts`                                         | Advertiser sign-up and login, Redis sessions, admin check.                                                                                             |
| Creatives         | `server/src/ads/creatives.ts`, `png.ts`, `server/src/http/adCreatives.ts`, `adModeration.ts`                                  | PNG upload and size check, `bytea` storage, moderation states.                                                                                         |
| Campaigns         | `server/src/ads/campaigns.ts`, `server/src/http/adCampaigns.ts`                                                               | Budgets, CPM, markets, dates, creative sets, per-day report.                                                                                           |
| Catalog           | `server/src/ads/catalog.ts`                                                                                                   | Every 30 s, loads the servable campaigns from Postgres, applies pacing, bumps `version` on change.                                                     |
| Selection         | `server/src/ads/rotation.ts`, `server/src/game/world.ts`                                                                      | Picks a creative per slot from the clock and the catalog, and broadcasts changes. See [[Server#Worlds and the tick loop]].                             |
| Impressions       | `server/src/ads/visibility.ts`, `server/src/ads/impressions.ts`, `server/src/game/world.ts` `sampleAds`                       | Samples cabs, counts impressions in Redis, flushes them to Postgres.                                                                                   |
| Ledger and money  | `server/src/ads/ledger.ts`, `server/src/http/adBilling.ts`, `server/src/ads/stripePayments.ts`                                | Balance, top-ups through Stripe Checkout, refunds.                                                                                                     |
| Creative files    | `server/src/http/adCreatives.ts`, `server/ads/*.webp`                                                                         | Serves approved PNGs from the database and house and parody WebPs from disk. See [[Server#HTTP API]].                                                  |
| Rendering         | `client/src/render/adView.ts`                                                                                                 | Builds frames and faces, swaps textures when `ads` arrives, reports shown creatives. See [[Client#Render pipeline]].                                   |
| Advertiser portal | `portal/src/**`                                                                                                               | The web app advertisers use. See [[Portal]].                                                                                                           |
| House art         | `tools/adart/*.html`, `tools/adart/render.sh`                                                                                 | Source HTML for the house creatives, rendered to WebP.                                                                                                 |
| Parody art        | `tools/adart/extend.sh`, `tools/adart/parody/src/` (gitignored)                                                               | Fictional pun brands (`PARODY_CREATIVES`), finished posters fitted to the slots. See [[Parody Ads]].                                                   |

Messages: `welcome.ads` gives the full assignment on join, and `ads` carries changed slots during play. The client answers with `adsLoaded`. See [[Protocol]].

## Money

- Stored as integer **micros**: 1 GBP = 1,000,000 micros, 1 penny = `MICROS_PER_PENNY` = 10,000 micros (`shared/src/adsApi.ts`).
- Money on the wire to Stripe is in pence, currency `gbp` (`AD_CURRENCY`).
- One impression at CPM `c` pence costs `c × 10` micros, which is `c / 1000` pence. CPM is the price per 1,000 impressions.

| Limit                                        | Value                    | Where                                      |
| -------------------------------------------- | ------------------------ | ------------------------------------------ |
| Floor CPM                                    | £2                       | `AD_FLOOR_CPM_PENCE`                       |
| Max CPM                                      | £100                     | `AD_MAX_CPM_PENCE`                         |
| Top-up                                       | £20 to £5,000            | `AD_MIN_TOPUP_PENCE`, `AD_MAX_TOPUP_PENCE` |
| Campaign budget                              | at least £10             | `AD_MIN_BUDGET_PENCE`                      |
| Creatives per campaign                       | 30                       | `campaignFields` in `adsApi.ts`            |
| One advertiser, share of one kind on one map | 30 % (at least one slot) | `AD_MAX_ADVERTISER_SHARE`                  |

## Impression methodology

What counts as an impression, in the order the server checks it. The world samples once a second (`AD_SAMPLE_MS`).

1. **Human cabs only.** Bots, cabs off shift and parked cabs are never sampled.
2. **The creative was loaded.** The player's client reported the exact `[slot, creative]` pair through `adsLoaded`, and it matches the current assignment. A slot the client has not drawn does not count.
3. **The campaign is paid.** Only slots with a paid creative in the current selection count. House ads are never charged.
   - **The slot is standing.** A billboard or post broken by a cab ([[Game Rules#Street props]]) records nothing until it restores after `PROP_RESPAWN_SECONDS`.
4. **The slot is visible from the cab.** All of these must hold (`server/src/ads/visibility.ts`):
   - The distance from the viewer to the face is above 0 and at most 120 m for billboards, 30 m for posts and 80 m for walls.
   - The viewer sees the face front-on: the angle between the face normal and the line to the viewer is under 70°. Billboards and posts are double-sided: either side counts, measured from the face on the viewer's side, and both sides count as the same slot.
   - The cab points at the face: the angle between the cab heading and the line back to the face is under 60°.
   - No building footprint edge crosses the sight line. Billboard legs, posts and props never block.
5. **Two samples in a row.** The first positive sample starts a dwell. The second consecutive positive sample, one second later, makes one impression and resets the dwell. A negative sample resets the dwell.
6. **Once per player per slot per 5 minutes.** A Redis key `adseen:<player>:<map>:<slot>` is set with `NX` and a 300 s expiry. The key does not include the campaign, so a second campaign on the same slot in that window earns nothing from that player.

Counts go to Redis (`adimp:<campaign>:<market>:<day>`) and are flushed to Postgres every 60 s and on shutdown. Each key is charged in one transaction:

- `charged = min(count × cpm × 10, budget − spent, balance)`, never negative.
- An impression that cannot be charged is counted in `ad_impressions_daily` with cost 0 when the budget or balance is gone.
- A ledger row `impressions` is written only when `charged > 0`.
- If the flush transaction fails after Redis has released the counts, those impressions are lost and logged as `ad impressions lost`. We under-charge rather than double-charge.

`market` is the public parent city of the map (`marketOf`), so districts and parents report together.

## Billboard modes

Each client build chooses what its billboards draw with `platform.billboards`. The server is unchanged: it still sends its normal assignment, and the client substitutes what it draws.

| Mode     | Builds                                         | Drawn                                                                                    |
| -------- | ---------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `paid`   | none at the moment                             | The assigned creative as it is.                                                          |
| `parody` | web, [[Poki]], [[CrazyGames]], offline portals | A parody creative ([[Parody Ads]]) on every slot, assigned or not, ignoring assignments. |

- `drawnCreative(kind, slotId, assigned, billboards)` (`client/src/game/drawnCreative.ts`):
  - `parody` always draws `houseCreativeFor(kind, slotId, PARODY_CREATIVES)`, so the same slot always shows the same parody, and a slot is filled before any assignment arrives.
- Paid PNGs are never downloaded by `parody` clients.
- Only `paid` clients send `adsLoaded`. Parody creatives are never charged anyway ([[#Impression methodology]]), so a portal player is never an impression and costs no advertiser anything.
- The creative URL is prefixed with the build's `VITE_SERVER_URL`, and the server allows the portal origin for `/api/*` through `CORS_ORIGINS`.

## Pacing and eligibility

A campaign is served by the catalog only when all of these hold. Dates are UTC.

- Status `active`, today inside `starts_on` to `ends_on` (no end date means open-ended).
- Total spend below the total budget, and the advertiser's balance above zero.
- Every creative attached to it is `approved`.
- With a daily budget: today's spend is below `daily × min(1, (seconds since UTC midnight + 3600) / 86400)`. The one-hour head start lets a campaign spend from just after midnight instead of waiting for the pace to build up.

## Selection

`selectAds(slots, campaigns, house, map, round)` in `server/src/ads/rotation.ts`:

1. Eligible campaigns are those with no markets or with the map's market, sorted by id.
2. Per kind, slots are sorted by id. The cap per advertiser is `max(1, floor(slots × 0.3))`.
3. Each slot takes the eligible campaigns that have a creative of its kind and are under the cap. None means a house ad: `house[kind][(slot.id + round) mod n]`, or no ad when the house list is empty.
4. Otherwise a campaign is picked with weight `cpmPence`, using a hash of `map:round:slot`. The creative is `campaign.creatives[kind][(slot.id + round) mod n]`.

Every world of a city computes the same result from the same catalog, so no assignment is stored in Redis. Worlds re-select when the round changes or the catalog `version` changes, and broadcast only the slots that changed.

## Catalog changes and workers

With `WORLD_WORKERS` above 0, worlds run on worker threads that cannot read the main thread's `CampaignCatalog`. Each worker keeps a mirror of it. A new worker starts with the current catalog, and whenever the catalog's `version` bumps, the main thread sends the new state to every live worker. A world then re-selects on its next tick as usual, so a change reaches the billboards within a tick of the push. Everything that costs money stays on the main thread: a worker only reports each counted impression, and main records it in the Redis store (failures are logged as `ad impression not recorded`). The ad-bonus claim is created in the worker but saved to Redis by main. With `WORLD_WORKERS=0` worlds read the catalog directly. See [[Server#World hosts]].

## Creatives

- PNG only, sent as a raw `image/png` body (no multipart). Maximum 3 MB.
- The pixel size must match `AD_FACES[kind].pixels` exactly: billboard 2048 × 512, post 512 × 768, wall 768 × 1024.
- Stored as `bytea` in Postgres, so every node serves the same file.
- Id is `ad-` plus 24 hex characters. It never collides with `house-*`.
- Upload is rate-limited to 30 per hour per advertiser.

States: `pending → approved | rejected`, `approved → pulled`. Admins may approve from `pending`, `rejected` or `pulled`, reject from `pending`, and pull from `approved`. Approve and pull refresh the catalog on the node that handled the request. Other nodes pick the change up within their 30 s refresh. Within a node, worlds on worker threads get each catalog change as a pushed `catalog` message (see [[#Catalog changes and workers]]).

Owners and admins preview their own creatives through an authenticated route with `cache-control: private, no-store`. Anyone can fetch `approved` creatives from `/api/ads/creatives/<id>.png` and shipped house and parody creatives from `/api/ads/creatives/<id>.webp`. `adCreativeUrl(id)` picks the extension: `.png` for uploaded ids (`ad-…`), `.webp` for everything else.

## Accounts and admins

- Advertiser accounts are separate from player accounts: their own table, their own Redis sessions (`adsession:<sha256(token)>`, 7 days, Bearer token), argon2 password hashes. A player token never opens portal routes, and an advertiser token never plays.
- Sign-up requires `acceptTerms: true`, stored as `terms_accepted_at`. The portal's terms page carries the content policy.
- There is no email verification in v1. Nothing goes live without admin approval and a paid balance.
- **Admins** are advertisers whose account id is listed in `AD_ADMIN_IDS`. Ids, not emails: emails are not verified, so whoever signed up first with a listed email could otherwise claim admin. The list is read once at startup (`server/src/config.ts`), and every request checks the session's advertiser id against it (`server/src/http/adAuth.ts`).

To make someone an admin:

1. Have them sign up in the portal.
2. Look up their advertiser id (`SELECT id FROM advertisers WHERE email = '…'`, or `GET /api/ads/me` with their token).
3. Add the id to `AD_ADMIN_IDS` in the server environment, comma-separated. A value that is not a UUID stops the server at startup.
4. Restart the server, because the list is read at startup.

## Environment

| Key                     | Meaning                                                                                                                                                                                                                       |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PUBLIC_URL`            | Origin of the portal, e.g. `http://localhost:5174` in development. Stripe return URLs are `<PUBLIC_URL>/advertise/#/billing`. No default: required when both Stripe keys are set, and the server refuses to start without it. |
| `AD_ADMIN_IDS`          | Comma-separated advertiser ids (UUIDs) of admins. Default empty, so no admins.                                                                                                                                                |
| `STRIPE_SECRET_KEY`     | Stripe secret key for Checkout Sessions and refunds.                                                                                                                                                                          |
| `STRIPE_WEBHOOK_SECRET` | Signing secret for the webhook. The payment adapter starts only when both Stripe keys are set.                                                                                                                                |

Without both Stripe keys (and `PUBLIC_URL`), `POST /api/ads/billing/checkout`, the webhook and refunds answer 503 `Payments are not configured`. Everything else in advertising still works, so campaigns can be built and reviewed without payments.

## Payments

- **Top-up.** `POST /api/ads/billing/checkout` creates a Stripe Checkout Session in payment mode, stores an `ad_topups` row as `open`, and returns the session URL. `client_reference_id` and metadata carry the advertiser id.
- **Credit.** Only the webhook credits a balance. It handles `checkout.session.completed` with `payment_status = paid`, `checkout.session.async_payment_succeeded` and `checkout.session.expired`. A paid event credits the balance once, keyed by the session id, so a replay does nothing. A session whose amount or currency does not match the top-up is logged as an error and not credited.
- **Refund.** `POST /api/ads/admin/advertisers/:id/refund` is admin-only. It debits the balance and allocates the amount across the advertiser's paid top-ups, newest first. Then it refunds each allocation through Stripe with idempotency key `<requestId>:<session>`. A Stripe failure answers 502. Retrying the same `requestId` finishes the unsent parts of the original request, whatever amount the retry carries. Each Stripe refund carries `metadata.taxiworld_refund = <requestId>:<session>`, and before creating one the server lists that payment's refunds and skips it when a non-failed refund with that key exists, so a retry after Stripe's 24-hour idempotency window still never refunds twice.
- **Unfinished refunds.** `GET /api/ads/admin/refunds/unsent` lists requests that still have parts Stripe has not confirmed. The portal's Advertisers tab shows them with a Retry button, and the refund form keeps its pending `requestId` in `sessionStorage` until it succeeds, so a reload does not start a second request.

### Testing payments locally

1. Set `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` in the server environment, then run `npm run dev`.
2. Forward Stripe webhooks to the server (unverified: the command comes from the Stripe CLI docs, not this repo): `stripe listen --forward-to localhost:3000/api/ads/stripe/webhook`.
3. Use the `STRIPE_WEBHOOK_SECRET` the CLI prints. It replaces the one in your dashboard for local runs.
4. Top up from the portal's billing page and pay with a Stripe test card.

## Known limits

- A pull or approval refreshes the catalog only on the node that handled it. Other nodes pick it up within their 30 s refresh.
- Impressions lost in a failed flush are not charged (see [[#Impression methodology]]).
- No email verification. Anyone can create an advertiser account, and admin approval is the only gate on creatives.
- A crash between taking a Redis counter and committing its flush loses those impressions; they are never charged.
- Impressions are charged at the campaign's CPM at flush time, so a CPM change applies to up to one minute of earlier impressions.
- `adsLoaded` comes from the client. A scripted guest client can claim it loaded creatives; dedupe (one per player, slot and 5 minutes) and the guest-account rate limit bound the damage, nothing more.
- A refund reservation that Stripe keeps refusing (for example a disputed payment) cannot be cancelled from the portal: the balance stays debited and the request stays in Unfinished refunds until someone fixes it in the database.
- Advertiser account deletion, invoices, VAT and email are out of scope.

## API

All under `/api/ads`, JSON unless noted. Errors are `{ error: string }` with the texts in `AD_ERRORS` (`shared/src/adsApi.ts`), or the first zod issue message for 400s. `A` means an advertiser Bearer token, `Admin` means an admin token.

| Method | Path                                           | Auth               | Body / query                                      | 2xx response                                                                                                      | Errors                                                       |
| ------ | ---------------------------------------------- | ------------------ | ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| POST   | `/auth/signup`                                 | –                  | `signupSchema`                                    | 201 `AdvertiserAuthResponse`                                                                                      | 400, 409 `emailTaken`                                        |
| POST   | `/auth/login`                                  | –                  | `loginSchema`                                     | 200 `AdvertiserAuthResponse`                                                                                      | 400, 401 `invalidCredentials`                                |
| POST   | `/auth/logout`                                 | A                  | –                                                 | 204                                                                                                               | 401                                                          |
| GET    | `/me`                                          | A                  | –                                                 | `AdvertiserView`                                                                                                  | 401                                                          |
| POST   | `/creatives?kind=&name=`                       | A                  | raw `image/png` body                              | 201 `CreativeView`                                                                                                | 400 `notPng`/`wrongSize`/query, 413 `tooLarge`, 415 `notPng` |
| GET    | `/creatives`                                   | A                  | –                                                 | `CreativeView[]` newest first                                                                                     | 401                                                          |
| GET    | `/creatives/:id/preview`                       | A (owner) or Admin | –                                                 | `image/png`, `cache-control: private, no-store`                                                                   | 404 `notFound`                                               |
| GET    | `/creatives/:file` (`<id>.png` or `<id>.webp`) | –                  | –                                                 | `image/png` for approved uploads (`cache-control: public, max-age=300`), `image/webp` for shipped files (one day) | 404 `{error:"notFound"}`                                     |
| POST   | `/campaigns`                                   | A                  | `campaignInputSchema`                             | 201 `CampaignView`                                                                                                | 400, 400 `creativeNotOwned`                                  |
| GET    | `/campaigns`                                   | A                  | –                                                 | `CampaignView[]` newest first                                                                                     | 401                                                          |
| PATCH  | `/campaigns/:id`                               | A (owner)          | `campaignPatchSchema`                             | `CampaignView`                                                                                                    | 400, 404, 400 `budgetBelowSpent`                             |
| GET    | `/campaigns/:id/report`                        | A (owner)          | –                                                 | `ReportRow[]` day desc, market asc                                                                                | 404                                                          |
| POST   | `/billing/checkout`                            | A                  | `checkoutSchema`                                  | `CheckoutResponse`                                                                                                | 400, 503 `paymentsOff`, 502 `paymentFailed`                  |
| GET    | `/billing/ledger`                              | A                  | –                                                 | `LedgerEntryView[]` newest first, max 200                                                                         | 401                                                          |
| POST   | `/stripe/webhook`                              | Stripe signature   | raw JSON                                          | 200 `{received:true}`                                                                                             | 400 bad signature, 503 `paymentsOff`                         |
| GET    | `/admin/creatives?status=`                     | Admin              | `status` ∈ `CREATIVE_STATUSES`, default `pending` | `AdminCreativeView[]` oldest first                                                                                | 403 `adminOnly`                                              |
| POST   | `/admin/creatives/:id/approve`                 | Admin              | –                                                 | `CreativeView`                                                                                                    | 404, 409 `notState`                                          |
| POST   | `/admin/creatives/:id/reject`                  | Admin              | `reviewNoteSchema`                                | `CreativeView`                                                                                                    | 400, 404, 409                                                |
| POST   | `/admin/creatives/:id/pull`                    | Admin              | `reviewNoteSchema`                                | `CreativeView`                                                                                                    | 400, 404, 409                                                |
| GET    | `/admin/advertisers`                           | Admin              | –                                                 | `AdminAdvertiserView[]` newest first                                                                              | 403                                                          |
| GET    | `/admin/refunds/unsent`                        | Admin              | –                                                 | `UnsentRefundView[]` oldest first                                                                                 | 403                                                          |
| POST   | `/admin/advertisers/:id/refund`                | Admin              | `refundSchema`                                    | `RefundResponse`                                                                                                  | 400 `refundTooLarge`/`refundUnbacked`, 404, 502              |

Every creative image response sends `x-content-type-options: nosniff` and `content-security-policy: default-src 'none'; sandbox`.

Ids that are not UUIDs (campaigns, advertisers) or not `AD_CREATIVE_ID` (creatives) answer 404 `notFound`. A resource of another advertiser also answers 404, not 403.

Rate limits: signup and login 10 per minute per IP, creative upload 30 per hour, checkout 10 per minute.

## Campaign rules

- `creativeIds` must all belong to the advertiser. Otherwise the answer is 400 `creativeNotOwned` with the first bad id. Any status can be attached. Only `approved` creatives are served.
- `budgetPence` and `dailyBudgetPence` convert to micros by multiplying by `MICROS_PER_PENNY`.
- A PATCH that sets the budget below `spent_micros` answers 400 `budgetBelowSpent`. A PATCH with `creativeIds` replaces the whole set.
- `markets: []` means every market.

## Slot formats

Sizes come from `AD_FACES` in `shared/src/ads.ts`. Every slot of one kind uses the same face. Creatives must match the pixel size, or they are stretched.

| Kind      | Face (m, W × H) | Elevation (m) | Creative (px) | Aspect | Notes                                       |
| --------- | --------------- | ------------- | ------------- | ------ | ------------------------------------------- |
| billboard | 12 × 3          | 5             | 2048 × 512    | 4:1    | Panel on two legs at ±4.5 m, both sides.    |
| post      | 1.2 × 1.8       | 0.6           | 512 × 768     | 2:3    | Pole, two faces back to back.               |
| wall      | 6 × 8           | 4             | 768 × 1024    | 3:4    | Painted mural on a building wall, no frame. |

## Slot ids

A slot id stays with the same place in the street across regenerations, so bookings and impression history keep pointing at the same billboard.

- `npm run mapgen` reads the city file it is about to replace. `assignSlotIds` in `tools/mapgen/adSlots.ts` matches each new slot to an old slot of the same kind within 2 m, nearest pair first.
- A matched slot keeps its old id.
- An old slot with no match within 2 m is retired: it moved or disappeared. Its id is never used again.
- A new slot gets the next id. `nextAdSlotId` in the city file is one above the highest id ever given, so retired ids stay retired.
- Ids are unique per city file, but not dense. `validateCity` rejects repeated ids and ids at or above `nextAdSlotId`.
- To renumber a city from scratch, delete its file before `npm run mapgen`.

## Breaking

Billboards and posts break like street props: the server decides, the client shows debris, and the slot restores after `PROP_RESPAWN_SECONDS` ([[Game Rules#Street props]]).

- A billboard breaks at either leg, from the ground to the top of the panel (8 m).
- It also breaks across the 12 m panel when the cab's body overlaps the panel's height: lift from 3.5 m (5 m elevation minus a 1.5 m cab) to 8 m. A cab on the ground passes under it.
- A post breaks at the pole and across its 1.2 m panel, from the ground to 2.4 m.
- Breaking hides the slot's frame and faces in place, one instance at a time; the other slots' meshes are untouched.

## House ads

- The house list is the fallback for slots with no eligible paid creative. Each kind's list is `HOUSE_CREATIVES` in `shared/src/ads.ts`, shared by the server and the client.
- The server assigns `list[(slot.id + round) mod n]`, where `round = floor(clock / AD_ROTATION_MS)` and `AD_ROTATION_MS` is 3 minutes.
- Every world of a city computes the same assignment, so no coordination is needed.
- A change sends only the changed slots to all clients in the world.
- Creative ids must match `^[a-z0-9][a-z0-9-]{0,63}$`. The server rejects anything else with a 404.
- `PARODY_CREATIVES` (same file) is a second catalog of fictional pun brands (twelve billboards, two posts, eight murals), served from `server/ads/` exactly like house files. The server never assigns them; see [[Parody Ads]].

## Adding a house creative

1. Write `tools/adart/house-<name>-<kind>.html`, where `<kind>` is `wide` (billboard), `tall` (post) or `mural` (wall). `render.sh` picks the pixel size from that suffix and fails on any other.
2. Make the page use the Lilita One font. `render.sh` waits for it and fails with "font not loaded" if it is missing.
3. Open an `agent-browser` session named like `ADART_SESSION` (default `taxiworld-adart`) before running the script. Open it outside the Claude Code sandbox: `render.sh` does not start the session itself.
4. Run `tools/adart/render.sh`. It renders every HTML file in `tools/adart/` at the upload size and writes `server/ads/<file name>.webp` at 3/4 of it, quality 80. Pass quoted globs to render a subset, e.g. `tools/adart/render.sh 'house-shop-*'`; a glob that matches nothing fails. The script closes the session when it ends.
5. Add the id (`house-<name>-<kind>`) to `HOUSE_CREATIVES` in `shared/src/ads.ts`. A file that is not listed is served but never shown.
6. Look at it from the cab against the reference art. The spec asks for this, and the render script does not check it.
