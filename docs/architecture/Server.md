---
tags:
  - architecture
  - server
aliases:
  - Game Server
---

# Server

Authoritative .io-style game server for Taxiworld. Node + TypeScript, [Fastify](https://fastify.dev) for HTTP, `ws` through `@fastify/websocket` for gameplay. Lives in `server/`. Gameplay numbers are in [[Game Rules]]; message shapes and the snapshot format are in [[Protocol]].

> [!info] Start it
>
> ```sh
> npm install
> DATABASE_URL=postgres://… REDIS_URL=redis://… npm run dev -w server   # tsx watch
> DATABASE_URL=postgres://… REDIS_URL=redis://… npm start -w server     # tsx, no watch
> ```
>
> `PORT` defaults to `3000`, `NODE_ENV` to `development`. Migrations run automatically at startup.

## Modules

| Path                                                                | Responsibility                                                                                                                                                                                                                                                                                                                  |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/main.ts`                                                       | Reads env, connects Postgres (+ optional Redis when configured / not in `lean` mode), runs migrations, listens, graceful shutdown on SIGINT/SIGTERM. Picks the worker count: `WORLD_WORKERS`, else `clamp(availableParallelism() - 1, 1, 8)`.                                                                                   |
| `src/config.ts`                                                     | Zod-validated env: `DATABASE_URL`, `REDIS_URL` (optional in `STORAGE_MODE=lean`), `STORAGE_MODE`, `PG_POOL_MAX`, `METRICS_SAMPLE_RATE`, `PORT`, `NODE_ENV`, `PUBLIC_URL`, `AD_ADMIN_IDS`, `CORS_ORIGINS`, `TRUST_PROXY`, `WORLD_WORKERS`, the Stripe keys. Fails fast listing invalid keys, never values. See [[#Environment]]. |
| `src/app.ts`                                                        | `buildApp()` wires repositories, sessions, city store, world host, lobby and routes. `AppOptions.worldWorkers` (default `0`) picks the host: a `WorkerPool` above 0, else the in-process host. Transport-free deps are injected so tests build the same app.                                                                    |
| `src/db/migrate.ts`                                                 | Applies `server/migrations/*.sql` in name order, each in a transaction, tracked in `schema_migrations`.                                                                                                                                                                                                                         |
| `src/db/users.ts`, `src/db/shifts.ts`                               | Repositories: users and guest aliases, shift rows, leaderboard and personal bests.                                                                                                                                                                                                                                              |
| `src/db/wallet.ts`                                                  | `WalletRepository`: balance, idempotent credit, spend, guest → account transfer. See [[Game Rules#Wallet]].                                                                                                                                                                                                                     |
| `src/db/loadouts.ts`                                                | `LoadoutRepository`: inventory, purchases, equipped body-kit parts per car, style, plate, `ShopState`. Also the `LoadoutSource` for joins.                                                                                                                                                                                      |
| `src/db/challenges.ts`                                              | `ChallengeRepository`: progress per owner, period and goal; completion; guest → account transfer.                                                                                                                                                                                                                               |
| `src/db/school.ts`                                                  | `SchoolRepository`: best stars per owner and lesson, the result write and the guest transfer. See [[#Driving School]].                                                                                                                                                                                                          |
| `src/db/metrics.ts`                                                 | `MetricsRepository`: `shift_metrics` and `client_metrics` rows.                                                                                                                                                                                                                                                                 |
| `src/db/batchedMetrics.ts`                                          | `BatchedMetricsSink`, `CachedLeaderboard`, `ownerSampleHit`: batched 5 s / 500-row Postgres telemetry flush (`shift_metrics`, `client_metrics`, `leaderboard_scores`) and 30 s TTL Top-100 leaderboard cache for `STORAGE_MODE=lean`.                                                                                           |
| `src/game/pokiProfile.ts`                                           | `sanitizePokiProfile`, `applyPokiShiftUpdate`, `InMemoryPartyStore`: stateless Poki loadout validation and in-memory party/ad-bonus state for `STORAGE_MODE=lean`.                                                                                                                                                              |
| `src/db/shiftSink.ts`                                               | `DatabaseShiftSink`: one transaction per banked shift, see [[#Shift sink]]. With workers it is called on main, from the worker's `shift` items.                                                                                                                                                                                 |
| `src/http/shop.ts`, `src/http/challenges.ts`, `src/http/metrics.ts` | Shop, challenge and first-drive metric routes.                                                                                                                                                                                                                                                                                  |
| `src/metrics/report.ts`                                             | Turns the metrics rows into the signals in [[Improvement Loop#What "better" means]].                                                                                                                                                                                                                                            |
| `scripts/metrics.ts`                                                | `npm run metrics -- --days N` (run from the repo root; `N` 1–365, default 7), needs `DATABASE_URL`.                                                                                                                                                                                                                             |
| `src/game/party.ts`                                                 | `Party`: one live party's state machine, members, kicks, lock and host handover. See [[#Parties]].                                                                                                                                                                                                                              |
| `src/game/partyRegistry.ts`                                         | `PartyRegistry`: the live parties on this node, code allocation, lookup and adoption from Redis.                                                                                                                                                                                                                                |
| `src/game/partyStore.ts`                                            | `PartyStore`: the `party:{code}` record in Redis, with TTL.                                                                                                                                                                                                                                                                     |
| `src/game/host/types.ts`, `protocol.ts`, `rawMessages.ts`           | `WorldHost` and `WorldHandle` (what `Lobby` and `Party` see), `HostClient` (`WorldClient` plus `sendEncoded`, `badMessage`, `lost`), the main ↔ worker message types, and `routeRawGameplay`, the playing-phase rules for raw text. See [[#World hosts]].                                                                       |
| `src/game/host/inProcessHost.ts`                                    | `InProcessWorldHost`: runs `World` on the main thread. Tests and `WORLD_WORKERS=0`.                                                                                                                                                                                                                                             |
| `src/game/host/workerPool.ts`, `remoteWorld.ts`, `dispatch.ts`      | `WorkerPool`: spawns, places, watches and respawns the worker threads. `RemoteWorld`: main-side `WorldHandle` with membership mirrors. `dispatchWorkerBatch`: applies a worker's batch on main.                                                                                                                                 |
| `src/game/host/poolMetrics.ts`                                      | `PoolMetrics`: the 60 s pool summary, the warnings and the stale-frame counter. See [[#Observability]].                                                                                                                                                                                                                         |
| `src/game/host/worker/*`                                            | Code that runs inside a worker thread: `worldWorker.ts` (entry), `runWorldWorker.ts`, `HostedWorld`, `Outbox`, the relays (shift sink, ad bonus, impressions, catalog mirror, logger) and `TickStats`.                                                                                                                          |
| `scripts/benchmarkWorkers.ts`                                       | `npm run bench:workers -w server`: how many worlds a machine carries. See [[#Benchmark on the server]].                                                                                                                                                                                                                         |
| `src/game/rounds.ts`                                                | `PartyRound`: one party round's standings and end reason.                                                                                                                                                                                                                                                                       |
| `src/http/school.ts`                                                | `GET /api/school` and `POST /api/school/results`. See [[Protocol#Driving School]].                                                                                                                                                                                                                                              |
| `src/http/parties.ts`                                               | `POST /api/parties` and `GET /api/parties/:code`.                                                                                                                                                                                                                                                                               |
| `src/db/passport.ts`                                                | `PassportRepository`: loads, saves (upsert, gold never goes back), reads a page's progress and moves a guest's stamps to an account. See [[#Passport]].                                                                                                                                                                         |
| `src/http/passport.ts`                                              | `GET /api/passport`. See [[#Passport]].                                                                                                                                                                                                                                                                                         |
| `src/auth/sessions.ts`                                              | Opaque session tokens in Redis for accounts and guests.                                                                                                                                                                                                                                                                         |
| `src/auth/guestHandover.ts`                                         | `handOverGuest`, the guest → account move shared by register and login.                                                                                                                                                                                                                                                         |
| `src/http/wallet.ts`, `src/game/adBonusStore.ts`                    | `POST /api/wallet/ad-bonus` and the Redis store of one-time ad-bonus claims. See [[#Ad bonus]].                                                                                                                                                                                                                                 |
| `src/http/origins.ts`                                               | Origin patterns for `CORS_ORIGINS`, `originMatcher` and `classifySocketOrigin`. See [[#WebSocket origins]].                                                                                                                                                                                                                     |
| `src/cities/cityStore.ts`                                           | Loads `shared/data/<id>.json` once and caches the raw JSON (for HTTP) and, built on first `runtime(id)`, the [[#City runtime]] (for worlds).                                                                                                                                                                                    |
| `src/ads/catalog.ts`                                                | `CampaignCatalog`: servable campaigns from Postgres with pacing, refreshed every 30 s, `version` bumps on change. `onChange` listeners get the new state; the pool uses it to push the catalog to workers.                                                                                                                      |
| `src/ads/impressions.ts`                                            | `ImpressionStore`: Redis counters per campaign, market and day, flushed to Postgres every 60 s and on shutdown.                                                                                                                                                                                                                 |
| `src/ads/visibility.ts`                                             | `adVisible`: whether a cab can see a slot face (distance, face and heading angles, building sight lines).                                                                                                                                                                                                                       |
| `src/ads/ledger.ts`                                                 | `AdLedger`: balance reads, top-up credits, refund reservations and parts.                                                                                                                                                                                                                                                       |
| `src/ads/stripePayments.ts`                                         | `createStripePayments`: Checkout Sessions, webhook parsing and refunds through Stripe.                                                                                                                                                                                                                                          |
| `src/ads/advertisers.ts`, `campaigns.ts`, `creatives.ts`            | Postgres repositories for advertisers, campaigns and creatives.                                                                                                                                                                                                                                                                 |
| `src/ads/advertiserSessions.ts`                                     | Redis sessions for advertiser Bearer tokens.                                                                                                                                                                                                                                                                                    |
| `src/http/adAuth.ts`                                                | Advertiser sign-up, login, the `advertiser` and `admin` preHandler guards.                                                                                                                                                                                                                                                      |
| `src/http/adCampaigns.ts`, `adBilling.ts`, `adModeration.ts`        | Campaign, billing and Stripe webhook routes, and admin review and refund routes. Table: [[Advertising#API]].                                                                                                                                                                                                                    |
| `src/ads/rotation.ts`                                               | `selectAds` (paid campaigns weighted by CPM, parodies from `PARODY_CREATIVES` in `shared/src/ads.ts` as the fallback) and `changedAds` (only slots whose creative changed).                                                                                                                                                     |
| `src/http/adCreatives.ts`                                           | `GET /api/ads/creatives/:file`, serving approved uploads (PNG) and shipped WebPs from `server/ads/`.                                                                                                                                                                                                                            |
| `src/http/*`                                                        | HTTP routes and the `/ws` connection handler.                                                                                                                                                                                                                                                                                   |
| `src/game/*`                                                        | Simulation with no sockets or database: see [[#Game modules]]. The party modules are the exception, see [[#Parties]].                                                                                                                                                                                                           |
| `scripts/benchmark.ts`                                              | London load benchmark (`npm run bench -w server`), see [[#Worlds and the tick loop]].                                                                                                                                                                                                                                           |
| `scripts/benchmarkWorkers.ts`                                       | Full worlds on worker threads (`npm run bench:workers -w server`), see [[#Benchmark on the server]].                                                                                                                                                                                                                            |

> [!note] Migration runner
> Plain ordered `.sql` files plus a ~30 line runner instead of `node-pg-migrate`: one table, no down-migrations needed yet, and no extra dependency.

## HTTP API

| Method | Path                                               | Auth                                          | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ------ | -------------------------------------------------- | --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET`  | `/health`                                          | –                                             | `200 { ok: true }` when Postgres and (when configured) Redis answer, else `503 { ok: false }`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `GET`  | `/metrics`                                         | Bearer `METRICS_TOKEN`                        | Registered only when `METRICS_TOKEN` is set; returns `200` JSON with `ccu`, `maxCcu`, `lobby` (`worlds`, `humans`), `ws` (`connected`, `activePlayers`, `slowConsumerCloses`, `overloadRejects`), `batchedMetrics`, and `pool` stats (`401` on invalid/missing token).                                                                                                                                                                                                                                                                                                       |
| `POST` | `/api/auth/register`                               | Bearer (optional)                             | `{ username, password }` → `201 AuthResponse`. `400` invalid input or an offensive name (`"Pick a different name."`, see [[Game Rules#Player names]]), `409` name taken (case-insensitive). Rate-limited. A guest bearer token is handed over to the new account ([[#Guest handover]]).                                                                                                                                                                                                                                                                                      |
| `POST` | `/api/auth/login`                                  | Bearer (optional guest)                       | `{ username, password }` → `200 AuthResponse`. Any failure → `401 "Invalid username or password"`. Rate-limited. A guest bearer token is handed over to the account on success ([[#Guest handover]]).                                                                                                                                                                                                                                                                                                                                                                        |
| `POST` | `/api/auth/guest`                                  | –                                             | `{ name }` → `201 AuthResponse` with `user.guest = true`. Name 3–16 letters, digits or underscores; need not be unique. An offensive name answers `400 "Pick a different name."`. 5 per minute per IP.                                                                                                                                                                                                                                                                                                                                                                       |
| `POST` | `/api/auth/logout`                                 | Bearer                                        | Deletes the session (account or guest) → `204`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `GET`  | `/api/me`                                          | Bearer                                        | `{ user: { id, username, guest }, best: [{ city, money, fares, grade, car, playedAt }], wallet }` — best shift per city; guests get `best: []`. `wallet` is the Cab Coin balance (guests included).                                                                                                                                                                                                                                                                                                                                                                          |
| `GET`  | `/api/shop`                                        | Bearer                                        | `ShopState { balance, owned, cosmetics, parts, plate, persona }`. Guests get their own inventory, like accounts.                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `POST` | `/api/shop/buy`                                    | Bearer (guest or account)                     | `{ item }` → `200 ShopState`. `400` unknown item, a free persona piece or a free cab, `402` not enough Cab Coins, `409` already owned.                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `POST` | `/api/shop/equip`                                  | Bearer (guest or account)                     | `{ item, car? }` → `200 ShopState`. Style and body-kit items need `car`; `400` if the part doesn't fit it or the item is a cab. `403` not owned. Rules: [[Game Rules#Shop]].                                                                                                                                                                                                                                                                                                                                                                                                 |
| `POST` | `/api/shop/unequip`                                | Bearer (guest or account)                     | `{ part, car }` or `{ kind, car }` → `200 ShopState`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `POST` | `/api/shop/plate`                                  | Bearer (guest or account)                     | `{ plate }` → `200 ShopState`; `400` with the reason when `plateError` refuses it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `PUT`  | `/api/persona`                                     | Bearer (guest or account)                     | `{ persona }` (wire string) → `200 ShopState`. Stores the persona after `sanitisePersona` against the owned items. `400 "Send a persona"` for a malformed body. See [[Persona]].                                                                                                                                                                                                                                                                                                                                                                                             |
| `PUT`  | `/api/emotes/wheel`                                | Bearer (guest or account)                     | `{ slots }` (8 `QuickChatId`s) → `200 ShopState`. Stores the player's customized 8-slot quick-chat wheel after `sanitiseQuickChatWheel` against owned items (`emote_wheels` table). `400 "Send 8 emotes"` for a malformed body.                                                                                                                                                                                                                                                                                                                                              |
| `GET`  | `/api/challenges`                                  | Bearer                                        | `{ daily, weekly }` boards: `period`, `key`, `endsAt`, and `goals` with `progress` and `done`. See [[Game Rules#Challenges]].                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `GET`  | `/api/passport?city=`                              | Bearer                                        | `{ city, total, stamps }`. `stamps` is the city's page in page order, `{ landmark, name, gold }` with `gold: null` when not stamped; `total` is the page length. `400` for a city that is not public, `404` when the city cannot be loaded, `401` without a session. See [[#Passport]].                                                                                                                                                                                                                                                                                      |
| `POST` | `/api/wallet/ad-bonus`                             | Bearer (guest or account)                     | `{ bonus }` → `200 { wallet }`. `400` bad body, `401`, `404` for a missing, used, expired or foreign claim. 30 per minute per IP. See [[#Ad bonus]].                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `POST` | `/api/metrics/first-drive`                         | Bearer                                        | `{ ms }` (0–600000) from the client, time from page load to first drive. `204`. Rate-limited.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `POST` | `/api/metrics/event`                               | –                                             | Active in `STORAGE_MODE=lean` for Poki funnel/ad telemetry (`firstDrive`, `rookieToLive`, `adBonus`, `podiumBoost`, `testDrive`, `coinBoost`, `wheel`, etc.), sampled per `METRICS_SAMPLE_RATE`. `204`. 30 per minute per IP.                                                                                                                                                                                                                                                                                                                                                |
| `GET`  | `/api/school`                                      | Bearer (guest or account)                     | `200 SchoolState { stars }`. See [[Protocol#Driving School]].                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `POST` | `/api/school/results`                              | Bearer (guest or account)                     | `200 { stars, paid, coins }`. `400 { error: "Invalid result" }` for a malformed body, `400 { error: "Unknown lesson" }` for a well-shaped body with an unknown lesson id, `400 { error: "Impossible score" }` for a score outside the lesson's range. Rate-limited. See [[Protocol#Driving School]].                                                                                                                                                                                                                                                                         |
| `GET`  | `/api/cities/:id`                                  | –                                             | City JSON (async `brotliDecompress` / `gunzip` when compressed) for any id in `LEVEL_IDS`: parent cities, districts and the `school` level. Sent with `cache-control: no-cache` and an `etag` (hash of the file), so a browser revalidates and gets `304` until the data is regenerated. `/api/cities/:id/events` sends `cache-control: public, max-age=300`. `404` unknown id, `503` when the data file has not been generated yet or has no `adSlots` array.                                                                                                               |
| `GET`  | `/api/leaderboard?city=london&period=day&limit=20` | –                                             | `city` takes public cities only (`PUBLIC_CITIES`, today `london`). `LeaderboardEntry[]` (`username, money, fares, grade, car, playedAt`), one best shift per account, highest money first (ties: earliest). `period` = `day` (since 00:00 UTC), `week` (since Monday 00:00 UTC) or `all` (default). `limit` 1–100. In `STORAGE_MODE=lean`, reads from `leaderboard_scores` via `CachedLeaderboard` (30 s TTL).                                                                                                                                                               |
| `POST` | `/api/parties`                                     | Bearer (or `poki-*` in `lean`)                | `201 { code, ws }`. The caller becomes host. In `STORAGE_MODE=lean`, accepts `Bearer poki-*` plus optional `{ name }` without Redis. Rate-limited to 5 per minute per IP. Messages: [[Protocol#Parties]].                                                                                                                                                                                                                                                                                                                                                                    |
| `GET`  | `/api/parties/:code`                               | –                                             | `200 { code, phase, humans, locked, hostName, ws }`, or `404` for a malformed code, an unknown code or a party owned by another node. Rate-limited to 30 per minute per IP.                                                                                                                                                                                                                                                                                                                                                                                                  |
| `GET`  | `/api/ads/creatives/:file`                         | –                                             | `:file` is `<creativeId>.webp` for a shipped parody file in `server/ads/`, or `<creativeId>.png` for an approved advertiser upload, with a creative id matching `AD_CREATIVE_ID`. `200` (`nosniff`, sandbox CSP) with `cache-control: public, max-age=86400` for shipped files and `max-age=300` for approved advertiser creatives, `ETag` and `Last-Modified`, `304` on a matching revalidation. `404 { error: "notFound" }` for any other extension, a name that fails the id pattern, or a missing file or creative. Made by [[Parody Ads#Adding or replacing a parody]]. |
| –      | `/api/ads/*` (other routes)                        | Advertiser Bearer, Admin, or Stripe signature | Advertiser sign-up and login, creatives, campaigns, billing, the Stripe webhook and admin review and refunds. Rate limits and every status code: [[Advertising#API]].                                                                                                                                                                                                                                                                                                                                                                                                        |
| `GET`  | `/ws`                                              | hello                                         | Gameplay WebSocket, see [[#WebSocket flow]].                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |

Errors are `{ error: string }`. Request bodies are capped at 16 KiB.

> [!warning] Security notes
>
> - Passwords: argon2id (library defaults), 8–128 characters. Login runs a decoy verification for unknown usernames so timing does not reveal which names exist.
> - Register and login: 10 requests per minute per IP; guest creation: 5 per minute per IP (`@fastify/rate-limit`, in-memory store, keyed on `request.ip`, which follows `TRUST_PROXY` (see [[#Environment]]) — move it to Redis if the server ever runs as more than one instance).
> - Tokens never reach Postgres or logs; Redis only stores their SHA-256.

In production (`NODE_ENV=production`) the server also serves `client/dist` when it exists, with an SPA fallback to `index.html` for any non-`/api/` GET.

## Sessions

- Token: 32 random bytes, base64url, returned once in `AuthResponse`.
- Redis key `session:<sha256(token) hex>` → JSON identity:
  - account: `{ "guest": false, "id": <user id> }`, TTL 7 days;
  - guest: `{ "guest": true, "id": "guest-<uuid>", "name": <display name> }`, TTL 400 days and sliding: every successful `SessionStore.resolve` of a guest session resets its TTL (`expire`). Guests have no Postgres row.

> [!warning] Production Redis must persist session keys
> A guest's coins, cabs and purchases hang on the guest id in this key. The server reads the key, so an evicted or unsaved key looks like a new guest while the browser still holds its token. Production Redis must persist to disk and must not evict `session:*` keys.

- HTTP uses `Authorization: Bearer <token>`; the WebSocket sends it in `hello`. A logged-in player's display name is their username; a guest's is the name they chose. Bots get a random `First Surname` from `randomName()` (`shared/src/names.ts`), redrawn up to 10 times to avoid a name already used by another bot in the match.

## Postgres schema

```sql
users(id uuid PK default gen_random_uuid(), username text, username_lower text UNIQUE,
      password_hash text NOT NULL, created_at timestamptz)
shifts(id bigint identity PK, user_id uuid FK → users ON DELETE CASCADE, city text, car text,
       money numeric(10,2), fares int, poaches int, grade text,
       duration_seconds int, played_at timestamptz)
INDEX shifts_best_per_user_idx ON shifts (city, user_id, money DESC, played_at)
INDEX shifts_city_played_at_idx ON shifts (city, played_at)
```

`poaches`, `grade` and the `played_at` index come from `002_v2_shifts.sql`. The leaderboard filters by period start, then uses `DISTINCT ON (user_id)` to keep one best row per user and sorts by money. Only accounts' shifts with money > 0 are stored (see [[Game Rules#Persistence]]).

Every account has a password hash. Migration `006_identities.sql` once added a `user_identities` table for portal sign-in and made `password_hash` nullable; `015_drop_identities.sql` drops that table, deletes the users without a password hash (portal sign-in accounts) and sets `password_hash` back to NOT NULL.

Migration `003_economy.sql` adds:

- `wallets (owner_id PK, coins ≥ 0)`: balance per owner (account id or guest id).
- `wallet_ledger (owner_id, delta, reason, ref)`: every credit and spend; unique `(owner_id, reason, ref)` makes credits idempotent.
- `inventory (user_id, item)`: owned shop items per account. Migration `012` renames the column (below).
- `equipped_tuning (user_id, car, slot)`: one part per slot per car (later dropped by `022_drop_tuning.sql` when tuning sidegrades were removed).
- `equipped_cosmetics (user_id, kind)`: one item per style kind.
- `equipped_parts (user_id, car, slot)`: one body-kit part per slot per car ([[Cab Customisation]]).
- `cab_plates (user_id)`: the account's number plate text.
- `challenge_progress (owner_id, period_key, goal_id)`: progress and `completed_at`.

Migration `009_passport.sql` adds `passport_stamps (owner_id, city, landmark_id, gold, stamped_at, gold_at, PRIMARY KEY (owner_id, city, landmark_id))`. `owner_id` is text with no foreign key, like `wallets`, because guests own rows. `gold_at` is set when the stamp becomes gold.

- `shift_metrics`: one row per human shift (guests included): city, duration, money, fares, poaches, tips, carrying seconds, contested pickups, average crowd. Unique `(owner_id, played_at, session_shift)` guards the [[#Shift sink]] against recording a shift twice.
- `owner_aliases (guest_id PK, user_id)`: a guest id that was handed over to an account ([[#Guest handover]]). Cascades on account delete.
- `client_metrics`: client-posted values, currently `firstDrive` in milliseconds.
- `school_stars (owner_id, lesson_id, stars)`: best stars per owner and lesson, `stars` 1 to 3, primary key `(owner_id, lesson_id)`. Migration `008_school.sql`. See [[#Driving School]].

`wallets`, `wallet_ledger` and `challenge_progress` key on `owner_id` (text) so guests can hold them.

Migration `012_owner_loadouts.sql` does the same for the shop: in `inventory`, `equipped_tuning`, `equipped_cosmetics`, `equipped_parts`, `cab_plates` and `personas`, the column `user_id uuid REFERENCES users` becomes `owner_id text` with no foreign key. Existing rows keep their id as text and primary keys keep their shape. No code path deletes a user, so the lost cascade needs no replacement. A dev database that applied the owner migration under the name `011_owner_loadouts.sql` must have that `schema_migrations` row renamed to `012_owner_loadouts.sql`, or the migrator runs the rename a second time and fails.

Migration `020_leaderboard_scores.sql` adds `leaderboard_scores (city, period, bucket, owner_id, display_name, money, fares, grade, car, played_at, PRIMARY KEY (city, period, bucket, owner_id))` for `STORAGE_MODE=lean`, queried through `CachedLeaderboard` (30 s TTL) and pruned to top 100 per bucket.

### Shift sink

`DatabaseShiftSink` (`db/shiftSink.ts`) is the `ShiftSink` the app wires in. `record(outcome)` runs one transaction per banked shift and never blocks the tick; failures are logged. Inside it, in order:

1. Resolve the owner: take a per-owner advisory lock (`pg_advisory_xact_lock(hashtext(owner))`), then, for a guest id with a row in `owner_aliases`, switch to the account id (locked too) and treat the shift as an account shift. The lock serializes challenge progress and handover for one owner.
2. Insert the `shift_metrics` row with `ON CONFLICT DO NOTHING` on the unique `(owner_id, played_at, session_shift)`. If nothing was inserted the shift was already recorded and the sink stops: no `shifts` row, no credit, no progress.
3. Upsert the shift's passport stamps and pay their coins, for non-party shifts. See [[#Passport]].
4. Insert a `shifts` row only for accounts with money > 0.
5. Credit the wallet `walletEarned + payout` under reason `shift`, ref `<owner>:<played at>`, if above 0.
6. For the `day` and `week` periods, advance each active goal with the shift's stats and credit each newly completed goal's reward under reason `challenge`.

`flush()` waits for pending transactions. Rules behind the numbers: [[Game Rules#Wallet]], [[Game Rules#Challenges]].

Migration `004_party_shifts.sql` adds `party boolean NOT NULL DEFAULT false` to `shifts` and `shift_metrics`. Party shifts are written like any other shift with `party = true`. `leaderboard` and `bestByUser` filter `party = false`, and `npm run metrics` counts party shifts apart. Rules: [[Game Rules#Parties]].

### Guest handover

On `POST /api/auth/register` and `POST /api/auth/login` with a guest bearer token, one transaction (`handOverGuest`, `auth/guestHandover.ts`) takes the guest's and the account's owner locks, moves the guest's wallet, challenge progress, school stars, passport stamps, shop items and persona to the account, and records an `owner_aliases` row. Register creates the account in the same transaction. Any failure rolls all of it back. After commit the guest session token is revoked, so it answers `401`. A failed revoke is logged and does not fail the sign-in.

- Wallet: guest ledger rows move to the account, except a row the account already has under the same reason and ref, which is dropped. `buy` rows are the exception: they always move, and one that collides is renamed `<ref>#<row id>` so both survive. The account is credited the sum of the moved deltas. A negative sum (purchases) is taken off the account's `wallets` row and floored at 0; with no `wallets` row for the account nothing is taken off. The guest's wallet and leftover rows are deleted.
- Shop: the inventory is the union of both sets. For equipped cosmetics, parts, plate and persona the account's row wins and the guest's fills the gaps. The guest's rows are then deleted. Coins the guest spent are not refunded when both owned an item.
- Challenges: progress keeps the higher value and any completion.
- Driving School: stars keep the higher value per lesson (`SchoolRepository.transferOwner`). The guest's rows are deleted.
- Passport: per landmark, gold if either side is gold, and the earliest `stamped_at` and `gold_at` kept. The guest's rows are then deleted.
- Later shifts: a guest cab still in a match (parked or mid-shift) banks under the guest id. The [[#Shift sink]] resolves it through `owner_aliases`, so the coins, progress and leaderboard row go to the account.

### Driving School

`SchoolRepository` (`db/school.ts`) reads `school_stars` and records stars. `POST /api/school/results` (`http/school.ts`) then does the following:

1. Check the score with `isPossibleScore`. A rejected score writes nothing.
2. Count the stars the score earns (`starsFor`). A result that earns no star writes nothing.
3. In one transaction, take the owner lock (`lockOwner`, the lock the shift sink and the guest handover also take), upsert the lesson's row with `GREATEST` so stars never go down, then credit 10 Cab Coins for each star from 1 up to the count. Each credit uses reason `school` and ref `<lesson>:<star>`.
4. The wallet credit is idempotent per owner, reason and ref ([[Game Rules#Wallet]]). A star already paid returns no coins, so each star pays once and a replay with more stars pays only the new ones.
5. After the transaction, read the stars and the balance for the response.

Migration `008_school.sql` creates `school_stars` with `stars smallint` checked to 1 to 3.

Migration `010_persona.sql` drops `shifts.driver`, clears legacy outfits, and creates `personas (user_id PK, persona, updated_at)`. Migration `013_persona_beards.sql` moved to version 3 (beards added, bags removed), and migration `016_pack_persona.sql` deletes legacy Tripo persona item prefixes (`hair_%`, `beard_%`, `hat_%`, `glasses_%`, `top_%`, `bottom_%`, `shoes_%`, `gloves_%`) from `inventory` and clears `personas` for persona version 4 (pack persona kit, 21-char wire format). See [[Persona#Storage]].

### Metrics

- `POST /api/metrics/first-drive` stores the client's time to first drive.
- `npm run metrics -- --days 7` (from the repo root) reads the last N days and prints the [[Improvement Loop#What "better" means]] signals: first-drive median and p90, contested per shift, tips per carrying minute, next-shift rate, crowd density. Target for first drive is 5 s.

## WebSocket flow

```mermaid
sequenceDiagram
  participant C as Client
  participant S as Server
  C->>S: connect /ws
  C->>S: hello { token, city or party, car, persona, platform? }  (within 20 s)
  S-->>C: welcome { selfId, net, city, tickRate, resumed, roster }
  loop every tick (30 Hz)
    S-->>C: events { events[] }  (only visible ones, only when non-empty)
  end
  loop every 2nd tick (15 Hz)
    S-->>C: snapshot (compact, within 250 m, see Protocol)
  end
  C->>S: input { seq, throttle, steer, handbrake, nitro }
  C->>S: useItem
  C->>S: startShift
```

| Situation                                                       | Server reply                                              | Close code                                         |
| --------------------------------------------------------------- | --------------------------------------------------------- | -------------------------------------------------- |
| `Origin` not allowed by `CORS_ORIGINS` ([[#WebSocket origins]]) | HTTP `403 { error: "Origin not allowed" }` on the upgrade | – (no socket)                                      |
| No `hello` within 20 s                                          | `error unauthorized`                                      | `4408`                                             |
| First message is not `hello`                                    | `error unauthorized`                                      | `4401`                                             |
| Unknown or expired token                                        | `error unauthorized`                                      | `4401`                                             |
| Car the owner does not own (`hello.car`)                        | `error carLocked` (`You don't own that cab`), sent first  | `4403` (terminal, the client does not reconnect)   |
| Same identity connects again                                    | old socket closed, cab resumed by the new one             | `4409` (old socket)                                |
| Message fails `clientMessageSchema` / bad JSON / second `hello` | `error badMessage`                                        | stays open; closes `1008` after 10 bad messages    |
| More than 90 messages in one second                             | –                                                         | `1008`                                             |
| Message larger than 1 KiB                                       | –                                                         | `1009` (ws)                                        |
| Fatal party error (`full`, `locked`, `notFound`, `kicked`)      | `partyError`, then close                                  | `4404` (reason is the error code)                  |
| City data missing                                               | `error badMessage` (`City is not available`)              | `1013`                                             |
| World's worker crashed or stopped answering                     | `error badMessage` (`World stopped`)                      | `1011`; the client reconnects and gets a fresh cab |
| Server shutting down                                            | –                                                         | `1013` (`server shutting down`)                    |

While a socket is `playing` and in a city world (not a party), main does not parse its text frames. `GameConnection` forwards the raw string to `WorldHandle.handleRaw`, and the world parses and validates it with `routeRawGameplay` (bad JSON or schema → `error badMessage`, a second `hello` → `Already joined`, a party message → `Not in a party`). Rate limiting, the binary check and the 1 KiB cap stay on main, and the in-process host applies the same rules. Party messages are parsed on main.

Frames from a worker arrive as ready JSON strings and main writes them with `socket.send`, without encoding them again. Snapshots are droppable: `GameConnection.sendEncoded` skips one when more than 256 KiB is unsent, and also when its worker batch is older than `STALE_FRAME_MS` (100 ms) at the moment main handles it, which `PoolMetrics` counts; if non-droppable output exceeds `4 * MAX_BUFFERED_BYTES` (1 MiB) the socket is closed as a slow consumer. A 30 s `ping`/`pong` heartbeat terminates dead WebSockets before idle timeouts leak them. Events and other messages in the same batch are still sent.

If a world is lost (`lost("crashed")`, or `lost("unavailable")` when no worker is alive or the worker could not build the city), `GameConnection` sends the `error` and closes the socket with `1011` or `1013`. The client reconnects, `Lobby` places the player in a new world, and the old cab is gone. Mid-shift progress of a crashed world is lost with it.

Player id is the account's user id or the guest id; inside a world every cab is addressed by its numeric net id. Snapshots are skipped (events are not) for a socket with more than 256 KiB unsent, so slow clients cannot grow server memory.

## Parties

A party is owned by one node. Its state lives in that node's memory while it runs, and a Redis record lets any node find it. Rules: [[Game Rules#Parties]]. Messages: [[Protocol#Parties]].

```mermaid
stateDiagram-v2
  [*] --> Room: POST /api/parties
  Room --> Countdown: startParty, 2 connected
  Countdown --> Round: GO after 3 s
  Round --> Interlude: clock or hardCap, rounds left
  Round --> Results: clock or hardCap, last round
  Round --> Results: abandoned
  Interlude --> Countdown: 10 s
  Countdown --> Results: under 2 connected, after a round
  Countdown --> Room: under 2 connected, or world failed to open
  Results --> Room: backToRoom from the podium
  Room --> [*]: nobody online for 600 s
```

- **Registry.** `PartyRegistry` holds the live `Party` objects by code. `create` takes a free code with Redis `SET … NX` (up to 10 tries) and adopts the party with its host not yet arrived. `lookup` serves `GET /api/parties/:code` from the live party or from Redis. `open` adopts a record from Redis when a `hello` names a party that is not live.
- **Node rule.** A record whose `node` is another host is not found, for both `lookup` and `open`. There is no routing between nodes yet: `ws` is always `/ws`, so a second instance cannot take over a party it does not own.
- **Record.** `PartyStore` writes `party:{code}` as JSON: `code`, `hostId`, `node`, `phase`, `settings`, `round`, `members` (`id`, `name`, `car`, `persona`, `connected`, `rounds`, `total`), `kicked` and `createdAt`. It is the only Redis key a party uses. Creation sets `EX 600` with `NX`. A save sets `EX 600`.
- **Writes.** Phase and member changes persist the record. The one-second standings refresh does not. Writes are coalesced: while one save is in flight, later changes replace the pending record, and the newest state is written next.
- **TTL.** While anyone is connected, the TTL is refreshed every 60 s (`PARTY_TTL_REFRESH_SECONDS`). With nobody connected, the party closes 600 s after its last save, and its key then expires.
- **Load.** A record loaded from Redis always starts in `room`, whatever its saved phase was. Its settings, members and totals are kept, and each member starts disconnected with a 10 s reconnect grace.
- **Rounds.** Each round is a new `World` in party mode, made by `createWorld` in `app.ts` with id `party-<code>-<n>`. `Lobby` never sees party worlds. `PartyRound` records each listed human's money, fares and grade, and fixes the end reason.

## Passport

The rules and reward numbers are in [[Game Rules#Passport]]. This section covers where the code runs them.

- **Load.** `hello` on a public join (`message.party` undefined) loads the owner's stamps for that city in `GameSocket` (`http/gameSocket.ts`, `loadPassport`), guests included, under the id the player joined with. There is no alias lookup at join. A failed load is logged and the player joins with `[]`.
- **Cab state.** The `CabProfile.passport` becomes the cab's `Map` of landmark id to gold in `passportFor` (`game/simulation.ts`). It is `null` for a party world and for a bot, and then no stamping happens. The map lives as long as the cab, so it survives `beginShift` and a reconnect inside the grace period. `cab.stamps` holds the stamps this shift added or upgraded and resets in `beginShift`.
- **Stamping.** `tryDropoff` calls `stampPassport`, which runs `stampLandmark` (`shared/src/passport.ts`) against the cab's map and the city's page (`passportPage`, built once in the constructor). It records the result in `cab.stamps` and returns `stamp` and `stampCoins` for the `dropoff` event. The cab's wallet is not changed.
- **Welcome.** `World.welcome` sends `cab.passport && stampViews(cab.passport)`, read from the cab, never from a fresh load.
- **Save.** `bank` puts `stampViews(cab.stamps)` into `ShiftOutcome.stamps`. In `DatabaseShiftSink.persist` the metrics insert comes first. If the shift was already recorded, the sink stops and saves no stamps. Otherwise, for a non-party shift, `PassportRepository.save` upserts the stamps (`gold` is kept once true, `gold_at` keeps the first value) and `payStamps` credits the coins. The owner is the one `resolveOwner` returned, so a guest with an alias saves to the account.
- **Payment.** `payStamps` credits `passport` per stamp, plus `passport-gold` for a gold one, with ref `<city>:<landmark>`. It then reads the stored progress for the page (`pageProgress`) and credits `passport-page` when every page landmark is stamped and `passport-gold-page` when every one is gold. The page comes from `PassportPages`, wired in `app.ts` to `CityStore.page` for today (`today()`). Because the ledger key is unique, a reward the player already holds is never paid twice, even when the cab re-stamps it.
- **Route.** `registerPassportRoutes` (`http/passport.ts`) serves `GET /api/passport`, see [[#HTTP API]]. The `stamps` list is `CityStore.page(city, today())`, which is `passportPage(runtime.data.landmarks, runtime.dropoffs)` over today's runtime, so stored ids that are no longer on the page are ignored.
- **Table.** `passport_stamps` is read by `load` (all rows of an owner in one city), written by `save`, counted by `pageProgress`, and moved by `transferOwner` ([[#Guest handover]]).

## Worlds and the tick loop

- `Lobby` keeps worlds per city. A joining player resumes their parked cab if one exists in any world of that city; otherwise they go to the fullest world with fewer than `MAX_PLAYERS_PER_WORLD` (60) humans (joining within the `PUBLIC_ROUND.joinWindowSeconds` 15 s window), or a new world. A world whose last human expires stops and is dropped.
- Ads: `World` computes the round as `floor(clock() / AD_ROTATION_MS)` (3 minutes; `clock` defaults to `Date.now`) and calls `selectAds` with the catalog's campaigns and `PARODY_CREATIVES`. A slot with no eligible paid campaign gets `PARODY_CREATIVES[kind][(slot.id + round) mod n]`. Every world of a city uses the same catalog, slot ids and clock, so they agree without coordination. Each tick checks the round and the catalog `version`; on a change it sends `ads` with only the changed slots to every client. `welcome.ads` carries the full assignment. Every `AD_SAMPLE_MS` the world also samples human cabs for impressions (see [[Advertising#Impression methodology]]). See [[Advertising]].
- A disconnect parks the cab (`World.disconnect`); the simulation removes it after the 10 s reconnect grace and banks its shift. See [[Game Rules#Reconnect grace]].
- Each `World` owns one `Simulation` and a `setInterval` loop at `TICK_RATE`. The loop tracks the due time and runs up to 5 catch-up ticks if the event loop stalls.
- Per tick, `Simulation.step()`:
  1. Bot pilots choose inputs (and items); bots off shift start the next one.
  2. Queued `useItem` requests fire.
  3. Every cab drives with `stepCar` after `applyEffects` (shared physics and effects, one `CollisionWorld` per city). A human cab takes its steps from its input queue ([[#Input queue]]): zero, one or up to four steps. Each step burns nitro only when the input it runs has `nitro` set. Each step ticks the cab's effect timers and handles smashed props and splashes; the tick keeps the merged step result (any launch, landing, wall hit; longest air time) for tips.
  4. Traffic moves.
  5. Cab↔cab collisions (with [[Game Rules#Poaching|poach]] checks) and cab↔traffic collisions.
  6. Per cab: tips (`observeTips`), then passenger reactions (`observePassenger`: nervous scares, tourist sights); then parcels; slicks, pigeons and Hail Horn walking.
  7. Pickups/dropoffs slowest car first; then benched cabs lose their effects, parked timers, fare and shift clocks.
  8. Live board and crown; once a second customers re-roll and top up around empty cabs; customers and parcels refilled to their scaled counts.
- `World` sends each client only the tick's events it can see, and every `TICK_RATE / SNAPSHOT_RATE` ticks builds one `SnapshotFrame` (every entity encoded once) and filters it per client to 250 m. See [[Protocol]].
- Banked shifts go through the `ShiftSink` interface (`game/progress.ts`); `DatabaseShiftSink` writes them, see [[#Shift sink]]. Failures are logged, so the simulation never awaits the database.

### World hosts

`Lobby` and `Party` talk to a `WorldHost` (`game/host/types.ts`), never to `World` directly. `host.open(id, city, options)` is synchronous: it returns a `WorldHandle` at once, so `Lobby.join` can place a player without awaiting, and `handle.ready` settles later (`false` when the city is missing or no worker is alive). Two hosts implement it, and both run the same `World` and `Simulation`:

| Host                 | Runs worlds                       | Used when                                                                                                                               |
| -------------------- | --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `InProcessWorldHost` | On the main thread                | `WORLD_WORKERS=0` and every test that does not ask for workers (`buildApp` defaults `worldWorkers` to `0`).                             |
| `WorkerPool`         | On `WORLD_WORKERS` worker threads | `main.ts` passes `WORLD_WORKERS`, default `clamp(availableParallelism() - 1, 1, 8)`, which is 7 on the 4-core, 8-thread production box. |

`WORLD_WORKERS=0` is a supported kill switch in production.

**Main thread** keeps Fastify, every WebSocket and `GameConnection`, auth, `Lobby` placement, parties, Postgres and Redis writes (`DatabaseShiftSink`, `ImpressionStore`, `AdBonusStore`), `CampaignCatalog`, rate limiting and the 256 KiB check. **A worker** hosts any number of worlds, each with its own `Simulation`, the per-client event and snapshot filtering and the per-client `JSON.stringify`.

**Messages.** Each worker has one ordered `MessagePort`. Main batches its items per worker and flushes with `setImmediate` (`create`, `prewarm`, `add`, `disconnect`, `raw`, `msg`, `startRound`, `start`, `destroy`, `catalog`, `shutdown`). A worker's `Outbox` flushes with `queueMicrotask` and sends `{ t: "batch", sentAt, items }` (`frame`, `binFrame` with `bytes.buffer` transferred zero-copy for `hello.binary` clients, `bad`, `shift`, `adBonus`, `impression`, `log`, `ready`, `lost`, `cabLeft`, `empty`, `roundStarted`, `roundFailed`, `roundEnd`, `cabs`, `stats`, `drained`). The worker's start data (`workerData`) carries the city directory and the catalog state. Its events arrive in messages: `create` carries the world's day's events and `prewarm` carries today's events for each city (see [[#City events]]). Main gives every `add` a connection id (`cid`) and keeps `cid → HostClient`; a frame for an unregistered `cid` is dropped, so a replaced (`4409`) socket never receives frames meant for its successor.

**Side effects stay on main.** A worker's `RelayShiftSink` sends `shift` items and main calls `DatabaseShiftSink.record`. The worker makes the ad-bonus token itself (`newAdBonusToken`) and sends `adBonus` before the `shiftOver` frame, so main can save the claim to Redis ([[#Ad bonus]]). Impressions go to main as `impression` items. Worker logs arrive as `log` items and main writes them through `app.log.child({ worker })`. A party round is requested with `startRound` and answered with `roundStarted` or `roundFailed`; the worker stops a party world itself when its round ends and reports `roundEnd`. For standings, `RemoteWorld` mirrors member cabs from `cabs` items (right before `roundStarted`, then every 15 ticks in party worlds) and clears them on `cabLeft`, so `find` already sees the participants when `startRound` resolves. A `create` for a world id the worker is still creating replaces the earlier one: the earlier create and the items queued behind it are dropped.

**Placement.** `WorkerPool.open` puts a new world on the live worker with the lowest load: the sum of its worlds' tick means from its last `stats`, plus 2 ms for each world opened since. Ties go to the worker with fewer worlds. Worlds never move between workers. When every worker is busy the player is still admitted; the only signal is the [[#Observability]] warnings. With no live worker, `open` returns a handle that reports `lost("unavailable")`.

**Failures.**

- A worker that exits, errors, or sends no `stats` for 5 s while it hosts worlds (heartbeat check every 1 s) is terminated. A check that itself runs more than 2 s late (main was blocked) resets every worker's last heartbeat and skips that round, because the workers' `stats` are still queued behind it. Every world on it is lost: clients get `lost("crashed")` (close `1011`), `Lobby` drops the world and `Party` ends its round early (`abandoned`).
- The slot respawns after `500 ms × 2^n` (n = restarts in the last 60 s). After 3 restarts in 60 s the slot is left dead and logged (`world worker left dead`).
- An exception in one world's `step` stops that world only: the worker reports `lost` for it and keeps the others.
- A city whose runtime cannot be built (`createCityRuntime` throws) is logged (`city runtime unavailable`) and `CityStore.runtime` resolves `null`, which is not cached, so the next request retries. Prewarm survives it, and a `create` for that city answers `lost("unavailable")`.

**Graceful shutdown.** Fastify's `preClose` closes every socket (`1013`), which parks the cabs. Then one `onClose` hook runs in order: `worldHost.close()`, `parties.close()`, `shiftSink.flush()`, `catalog.stop()`, `impressions.stop()`. Closing the host makes every hosted world (started or not, until its handle is stopped) stop and make each human cab leave, which banks partial shifts through the sink in both modes; a cab already off shift is not banked again. A worker then sends `drained`; the pool waits up to 3 s per worker (`world worker did not drain`) and terminates it. Because `worldHost.close()` runs before `shiftSink.flush()`, the banked shifts reach Postgres before the process exits.

**Tick cost.** The server tick is the budget the pool is sized against. Measure what one machine carries with `npm run bench:workers -w server`, see [[#Benchmark on the server]].

### Observability

`PoolMetrics` (worker mode only) logs one `world pool summary` at `info` every 60 s: per worker `alive`, world and human counts and event-loop utilisation; per world tick mean, p50, p95, max, overruns and ticks per second over a ring of the last 300 ticks; and for main its event-loop utilisation, `monitorEventLoopDelay` p99 and the number of stale frames dropped since the last summary. A worker sends a `stats` heartbeat every 1 s (load and utilisation) and the per-world detail every 10 s, so warnings can lag by up to 10 s.

Warnings at `warn`, at most once per 60 s per world and kind:

| Message                      | When                                                                    |
| ---------------------------- | ----------------------------------------------------------------------- |
| `world tick p95 over budget` | A world's tick p95 is above 25 ms.                                      |
| `world tick rate too low`    | A world runs below 29 ticks per second.                                 |
| `main event loop delayed`    | Main's event-loop delay p99 is above 20 ms (checked with each summary). |

`GET /health` answers `503 { ok: false }` when Postgres or Redis fails, or when no worker is alive (`WorldHost.healthy()`). The in-process host is always healthy.

### Input queue

The client sends one `input` per predicted tick. `InputQueue` (`game/inputQueue.ts`, `INPUT_QUEUE`) makes the server simulate the same inputs in the same order, so a client on a steady connection sees no corrections.

- **Receive.** `Simulation.applyInput` drops inputs while the cab is parked or the round is held, and any `seq` at or below the newest one queued. The queue holds at most 6 inputs; past that the oldest is dropped.
- **One step per input.** Each tick takes the oldest input and steps the cab with it. `lastInputSeq` (the snapshot ack) is the `seq` of the last input stepped, so the client replays exactly the inputs the server has not run yet.
- **Late input.** With the queue empty, the cab waits: it does not step that tick, for up to 4 ticks in a row. Each waited tick is owed; when inputs arrive, a tick steps up to 2 owed inputs on top of its own.
- **Standing backlog.** When the queue holds more than 1 input (`target`) at 15 ticks in a row (`standingTicks`), each tick steps one more input until it is back at 1. That extra step is paid from a wall-clock credit: every `take` adds the `performance.now()` time since the last one, in ticks, and every step (input or held) spends one; the credit is clamped to ±6 ticks, and the extra step runs only if at least 1 tick of credit is left after it. So a backlog drains only when the server ran fewer ticks than the wall clock (ticks dropped past `MAX_CATCH_UP_TICKS`, or a stall), never because the client sent faster: a cab never takes more steps than wall-clock ticks have passed, so sending faster than `TICK_RATE` cannot speed it up; the surplus just fills the queue and is dropped at the cap.
- **Hold.** After 4 waited ticks, and from join or resume until the first input arrives, the cab steps every tick with its last input. That input's `nitro` flag stays set, so a held burn keeps draining while the cab waits.
- **Shed after a hold.** The inputs a client sent for held ticks arrive later, for ticks the server already simulated. The first tick that finds inputs after a hold discards as many queued inputs as there were held ticks (only ones already present, always keeping the newest), starting after the inputs still owed for waited ticks. The ack then passes the discarded `seq`s, so the client stops replaying them and takes one correction instead of a standing backlog. Shedding never adds a step, so the speed bound above still holds.
- **Reset.** Parking and resuming empty the queue and reset the newest `seq`; resuming also sets `lastInputSeq` to 0.
- Bot cabs skip the queue and step once per tick with their pilot's input.
- Effect timers tick once per cab step (`stepCab`, after `stepCar`), as the client predictor does: a waited tick does not advance them, a catch-up tick advances them once per input. Benched cabs lose their effects in step 7.

> Probe (30 s, 120 ms RTT, 0–30 ms jitter, client upstream stalled 300 ms every 3 s): mean queue left after a tick 1.01 → 0.28 inputs; corrections over 1 cm 30 → 48 (about one extra 1.5 m correction per stall: the shed steps the cab back by the held steps it already ran); jitter, server stalls and a fast client unchanged.
>
> A probe of the real `Simulation` and `CarPredictor` (30 s at full throttle with a slow slalom, 120 ms RTT, 0–30 ms jitter, wall clock driven by the probe) measured snapshots corrected by more than 1 cm. Server stalls of 200 ms every 1.5 s: 42 → 43 corrections, total 51.6 m → 37.8 m, max 4.8 m → 3.2 m, mean queue left after a tick 1.01 → 0.68. A steady connection, a single stall and a client 2 % slow are unchanged (24 corrections, max 0.04 m for jitter alone). A client running 2 % fast keeps a full queue (mean 3.9 inputs, 74 corrections) by design.
>
> An earlier probe of the real `Simulation` and `CarPredictor` (20 s at full throttle, 120 ms RTT, 0–30 ms jitter per message, 5 seeds) measured corrections after the first 2 s: before the queue, 627 of 1,351 snapshots corrected, mean 0.59 m, max 1.27 m driving straight (slalom: mean 0.70 m, max 1.59 m); with the queue, none. With one message in a hundred delayed by 150 ms, 4 snapshots corrected (max 1.8 m).

### Game modules

| Path                       | Responsibility                                                                                                                         |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `game/lobby.ts`            | Worlds per city, fullest-with-space placement, resume lookup.                                                                          |
| `game/world.ts`            | Clients, welcome, disconnect/park, event filtering, snapshot sending, tick timer.                                                      |
| `game/simulation.ts`       | Cabs, shifts, fares, collisions, poaching, banking, bot balance. Builds the `CityRuntime`.                                             |
| `game/inputQueue.ts`       | Per-cab input queue: ordering, cap, waits and catch-up ([[#Input queue]]).                                                             |
| `game/cab.ts`              | `Cab` model, `isAirborne`, `heightAbove` (the only places that read `z`).                                                              |
| `game/snapshots.ts`        | `SnapshotFrame` (`SpatialGrid` interest index + filtering per client) and event visibility.                                            |
| `game/spatialGrid.ts`      | `SpatialGrid` (reusable integer-keyed spatial hash grid for `Simulation.collide` and `SnapshotFrame`).                                 |
| `game/host/rawMessages.ts` | `parseClientMessage` & `routeRawGameplay` (zero-Zod fast-path validator for 30 Hz `input` frames; Zod fallback for rare messages).     |
| `game/customers.ts`        | `CustomerPool`: scaled count, out-of-sight spawns, people around empty cabs, re-rolls, poach releases, trimming.                       |
| `game/fares.ts`            | Fare state at pickup (`openFare`), tip factor, nervous scares, tourist sights, group legs and `settle` (drop-off pay).                 |
| `game/items.ts`            | Parcels, rank-weighted rolls, item activation, slicks, pigeons, Hail Horn.                                                             |
| `game/poaching.ts`         | Closing speed, attacker choice and every poach condition.                                                                              |
| `game/rank.ts`             | Streak tiers, licence grades, `Standings` (live board, positions, crown).                                                              |
| `game/bots.ts`             | `BotPilot`: goals, path following, stuck recovery, item rules.                                                                         |
| `game/botRoute.ts`         | `BotRoute`: progress along a planned route, aim point ahead, corner speed limits.                                                      |
| `game/roadNetwork.ts`      | Traffic lanes split at shared points, joined at endpoints; one-way lanes entered only at their start; traps dropped.                   |
| `game/traffic.ts`          | Kinematic traffic: count per lane length, one-way, spacing, slowing (see [[#Traffic]]).                                                |
| `game/tips.ts`             | `TipTracker`: drift, near miss, combo, poach payout.                                                                                   |
| `game/shortcuts.ts`        | `ShortcutTracker`: run start, gate order, time limit, voids, `claim` (once per customer, 60 s cooldown) and the prefilter by gate box. |
| `game/progress.ts`         | Persistence contract: `ShiftOutcome`, `ShiftSink`, `Loadout`, `LoadoutSource`.                                                         |

> [!info] Tick cost
> `npm run bench -w server` on the generated London data (1,995 roads, 1,479 spawn points): building the city runtime (collision world, traffic lanes, bot road graph with clearance checks) takes ~50–300 ms once per city. With **100 humans driving random inputs + 20 bots + 463 traffic** (per-class density, one car per 75 m of major lane and 225 m of minor; 120 customers, 68 parcels), a tick including snapshot encoding for all clients takes **≈ 7.7 ms mean, ≈ 9.8 ms p95** on terrain London (budget 33 ms). Cab↔traffic collision is the known cost ([[#Traffic]]). A snapshot averages ≈ 2.2 KB, ≈ 4.0 KB at most; events add ≈ 190 bytes per client per second (prop break/restore events go to everyone).

> [!note] Shortcuts
> `Simulation.stepCab` calls `runShortcuts` after each `stepCar`. A human cab gets a `ShortcutTracker` when its city data has `shortcuts` (`shortcutTracker`); bots never do. A completed run pays through `payFareTip` with the shortcut id, the same path as the other tips. The tracker lives on the cab, so the paid-customer record and the 60 s cooldown are per cab. Rules: [[Game Rules#Shortcuts]].

> [!note] Terrain
> `z` is absolute height ([[Terrain and Physics]]). Grounded-ness is `car.airborne`. `Simulation.handleStepResult` handles every step result: Air Time and Smash tips, prop breaks (restored after 30 s) and splashes. Each `Simulation` builds its own `CollisionWorld`, so broken props are per world.
>
> On terrain London with 20 bots for 180 s: 62 pickups, 15 dropoffs, 2 splashes and about 87 stuck recoveries (mostly tight turns against walls and roads that end at the map edge; flat London has about 114). That count predates the route follower of 2026-12-06 ([[Game Rules#Bots]]); with it, 20 bots on London for 600 s make 343 pickups and 169 drop-offs (310 and 143 before), and the times a bot turns more than 1.25 circles in 12 s while staying within 60 m fall from 38 to 3.

### City runtime

Built once per city and day, and shared by all of its worlds on that day on the same thread. With the in-process host that is main, built lazily on the first `CityStore.runtime(id, day)`, so `GET /api/cities/:id` never waits for a runtime build. The runtime is the base city with that day's events applied (`createCityRuntime` calls `applyCityEvents`). With workers, each worker has its own `CityStore`. It builds a city's runtime when that city's `prewarm` item arrives and when a `create` needs a day it does not have, from the events in the message, about 22 MB per worker. Main builds no runtime then, only the raw JSON for HTTP and the day's events. Nothing is shared between threads. It holds: the parsed `CityData`, a `RoadNetwork` for traffic (major and minor roads split where another lane shares a point, endpoints within 2 m linked, lanes cut at blockades, and trap pockets dropped: a strongly connected set of lane directions — a U-turn at a two-way dead end counts as a move — that loops on itself, is not the main network and is under 10 % of its length, such as an island or a one-way road into a dead-end pocket; see [[Navigation#Road graph (`shared/src/roadGraph.ts`)|Navigation]]), a `RoadGraph` for bots (from `shared/src/roadGraph.ts`, the same graph the client uses for [[Navigation]]), and the city's hotspot landmark ids (`CITY_HOTSPOTS`).

### City events

`CityStore.events(id, day)` caches the picks of two days per city (`DAYS_PER_CITY`). A miss runs `pickInHelper` (`server/src/cities/eventsHelper.ts`): the pick runs in a worker thread (`eventsHelperThread.ts`), off the main and world threads. The helper fails when it errors, exits without a result, or runs past `PICK_TIMEOUT_MS` (30 s); it is then terminated, the failure is logged (`city events unavailable`) and the result is `null`. A `null` is not cached, so the next request picks again.

- `WorkerPool.open` takes the world's day's events and sends them in `create`. Without them the world answers `lost("unavailable")`.
- Each worker start sends one `prewarm` item per city in `CITIES`, with today's events. Workers never pick (`refusePick`), so the events always come from main.
- `Lobby.join` looks only at worlds of the requested day: a parked cab returns to its own world, else the least full world, else a new one opens.
- `today()` is `CITY_EVENTS_DAY` when set, else the current UTC date (`todayFrom`, `server/src/cities/days.ts`). The lobby, the `hello` check, the events route, parties and prewarm all use it.

### Traffic

`Traffic` (`game/traffic.ts`) moves kinematic cars along `RoadNetwork` lanes; snapshots carry id, x, y, heading, `lift` (height of a knocked car above the ground), `knocked` (the car has a `knock`: sliding, lifted or recovering) and `deck` (its lane is a bridge lane, so its height is the top surface), the last three sent only when a flag is set; the client tilts cars to the ground, see [[Client#Interpolation (remote cabs, traffic)|Client]].

- **Count and density by road class**: `TRAFFIC_METRES_PER_CAR` is `{ major: 75, minor: 225 }` (metres of connected lane per car), capped at `TRAFFIC_MAX_CARS` (800). The count is `ceil(sum over connected lanes of length / metres per car)` (`carsOn`), so it follows each city's road data. Generated cities: London 461, Westminster 85, Covent Garden 112, Soho 161; the Driving School city has only service roads and no cars. Lanes with no link at either end get no cars. `Lane.kind` is the road's kind. To keep the density by class while cars drive, `drop` (spawn and every respawn) picks its lane with probability proportional to the lane's target cars, and `pickExit` multiplies each exit's weight by 1 / the metres per car of the lane it enters (see Spawning and Junctions below). Test city (one main street with twelve side streets), five simulated minutes: one seed settled at 1.6 times more cars per metre on major than on minor lanes with spawning weighted but exits not, and the average over four seeds is 2.7 to 2.9 with both (target 3). London, 5 simulated minutes with 21 cabs: 13.0 cars per km of lane on major roads, 4.8 on minor roads. History: 150 m per car and a cap of 300 until Phase 3.10 (user decision, 2026-12-06), then 75 m everywhere (703 cars in London), then this split after the user's playtest the same day (too dense, hard to move around). Measured at 75 m everywhere: London's tick went from 0.97 ms to 2.15 ms mean (p95 1.19 to 2.60) with 21 cabs, of which the traffic step is 0.29 to 0.74 ms, and a snapshot for a cab on a major road from 1,256 to 2,248 bytes (JSON); cars inside one cab's 250 m radius 42 on average (max 92). With the split: snapshot 1,646 bytes, 29 cars on average within 250 m of a major road point (max 43) and 26 on a minor road (max 45).
- **Collision optimization**: `Simulation.collide` calls `traffic.hit` (`shared/src/trafficSim.ts`) for every cab and every traffic car. `Traffic.hit` performs a conservative AABB reach rejection before cloning `car.state` or `other`, avoiding allocations on non-overlapping pairs (`firstCarContact` rewinds at most one tick from `carContact` at `t = now`).
- **Spawning**: `drop` draws a random point in units of target cars (a lane's length divided by its metres per car, so a major metre is three times as likely as a minor metre), up to 40 tries. A try is accepted when no other car is within 18 m (`TRAFFIC_SPACING.spawn`) and no cab is within 150 m (`outOfSight`); otherwise the candidate with the best score (not crowded, then the farthest cab up to 150 m) wins. Cars start at rest and accelerate.
- **One-way**: a car on a `oneway` road drives only in its point order (mapgen reverses `oneway=-1`). A two-way dead end is a U-turn; a one-way dead end respawns the car elsewhere.
- **Steering**: the lane logic (`along`, spacing, speed) runs on the lane's driving line, but the car's pose steers after the driving-line point 5 m ahead: it turns at most 1.5 rad/s, slows with the heading error (speed × cos(error), at least 15 %) and speeds up or eases off by 0.8 m/s per metre the target is farther or nearer than 5 m, so the pose stays level with `along`. Corners and dead-end U-turns are driven as arcs instead of heading snaps; cars cut corners by up to ≈ 3.5 m, ≈ 0.05 % of the time. A pose more than 15 m off its lane spot (a respawn) snaps onto it.
- **Junctions**: the next lane is weighted by the turn into it, `(1 + cos turn)² + 0.25`, times 1 / the lane's metres per car, so among lanes of one class straight on is about three times as likely as a turn, and a turn onto a major lane is three times as likely as the same turn onto a minor lane. Preference order: lanes leading to a junction the car has not reached in its last 4 lanes and not a dead-end stub under 30 m; then any non-stub; then unvisited; then anything. This keeps cars off roundabout laps and block loops.
- **Speed**: each car has a cruise speed (8–14 m/s). Its target is cruise × climb × crest × turn: climbs steeper than 3 % slow it (down to 55 %), a crest ahead (grade dropping over the next 16 m) down to 65 %, and a bend within 18 m down to 45 % for a U-turn. Heights come from `terrainHeight` (`groundHeight` on bridges). Cars accelerate at 2.5 m/s² and brake at 7 m/s².
- **Bodies**: `trafficBodies(id)` (`shared/src/traffic.ts`) gives each car its heavy and knocked contact body. A car is the 2.2 m car capsule (`TRAFFIC_CONTACT_BODY.heavy` and `.knocked`). Every ninth id (`isTrafficBus`: `id % 9 === 4`) is a bus: half length 4.2 m and half width 1.3 m (`TRAFFIC_CONTACT_BODY.bus`), with the same masses. The renderer's `trafficLook` draws the bus model by the same rule, and the drawn bus measures 8.37 m × 2.70 m with its mirrors (2.6 m body) in `client/public/models/traffic.glb`, drawn unscaled. The cab hit, traffic against traffic, the client predictor, `BumpWatch` and the Close Shave obstacles all use the car's own body. Walls keep the 2.2 m circle for every car (`TRAFFIC_BODY.radius`): wider than a bus's half width, so its sides stay off walls, and a 4.2 m circle would need 8.4 m of clear width and stick a knocked bus in streets it drove down. Prop smashing on the client (`smashersFrom`) also keeps the 2.2 m circle for every traffic car, so a passing bus does not break kerbside props a car would miss.
- **Spacing**: a car follows the nearest car or cab ahead in its lane and direction, or at the start of the lane it will enter next, at that car's speed plus (gap − 8 m) × 0.6 m/s, and stops within 8 m. The gap is the distance between centres along the lane, less the extra half length of each bus in the pair (the bus's 4.2 m minus 2.2 m), so a bus stops with the same 3.6 m between bumpers as two cars, behind a car, a bus or a cab. A cab counts when its centre is within 60 m of the car in both x and y, and its projection onto the lane falls strictly inside the lane (not clamped to either end) with its centre within 1.8 m of the car's driving line; on the car's own lane it must also be ahead of the car; its speed is its velocity projected on the car's heading (min 0). A car stopped for 4 s stops looking into the next lane (breaks roundabout gridlock); stopped for 12 s, it respawns elsewhere.
- Respawns (one-way dead end, stuck, knocked for more than 12 s) land at least 150 m from every cab (humans and bots); after 40 tries the candidate farthest from the nearest cab wins. Initial spawns happen before any cab joins.

### Knocks

`Simulation.collide` calls `Traffic.hit(car, cab, cabBody)` for every cab and traffic car. Values live in `TRAFFIC_KNOCK`.

- **Airborne**: a knocked car whose `lift` is above 1.2 m (`TRAFFIC_CONTACT_BODY.airborne`) is not hit at all, so a cab drives under it. The client predictor uses the same rule.

- **Hit**: the cab and the traffic car are capsules ([[Terrain and Physics#Car pairs]]), the traffic car with its own body (a bus is longer and wider, see Bodies above). `resolveCarPair` runs against a trial copy with the traffic car as mass 0.8. It finds the first touch inside the tick with `firstCarContact`: both cars rewind up to one tick (`TICK_DT`, 1/30 s), and the touch time is bisected in 8 steps. A fast head-on does not pass through a car within one tick (F1 measured 20 to 90 m/s closing at 16 tick phases, all hit). If the traffic car's velocity would change by less than 1.5 m/s, the cab keeps the trial result when the car is already knocked, and a car that is not knocked gets the old kinematic push (mass 1000) instead. Otherwise the cab keeps the trial result and the car is knocked, again if it already was. With `kick` the raw velocity change in m/s, `flungVelocity` sets the car's velocity to its old velocity plus the velocity change times `1.3 + 0.06 × kick` (`TRAFFIC_FLING`), scaled down to 45 m/s. Spin is `−(n·forward)(n·left) × applied × 1.4` rad/s (capped at 14) with `applied` that scaled velocity change and `n` the direction from the hitter to the car, so a hit straight on the nose, tail or side does not spin it and a corner hit spins it most, and the lift starts at `min(12, 0.5 × kick + 0.012 × kick²)` m/s.
- **Lift**: `lift` rises against 22 m/s² gravity; landing faster than 1.5 m/s bounces back at 35 %.
- **Slide**: the car moves on its velocity and turns at its spin. On the ground speed decays by `exp(−1.2·dt)` and 6 m/s² of grip, spin by `exp(−2·dt)`. The slide ends once the car is grounded, settled and under 1.5 m/s, or after 1.2 s.
- **Recover**: the car steers (2.5 rad/s) towards the point 5 m ahead of its nearest spot on its lane, accelerating at 5 m/s² up to 8 m/s, and rejoins the lane (lane following, gap and gridlock rules again) once within 0.8 m of it and 0.3 rad of its heading.
- Every knocked tick: `resolveWalls`, height from `groundHeight(x, y, z + DECK_STEP)`, and collision with other traffic, each car with its own knocked body (a lane car hit hard enough is knocked in turn). A knocked bus flies like a car. A car still knocked 12 s after its last hit respawns like a stuck car.
- Lane cars behind a knocked car still see it at its old place on the lane until it rejoins.

## Advertising

Migration `005_advertising.sql` adds:

- `advertisers (email unique, password_hash, company, balance_micros ≥ 0, terms_accepted_at)`.
- `advertiser_ledger (advertiser_id, delta_micros, reason topup | impressions | refund, ref)`: unique `(advertiser_id, reason, ref)` makes credits and refunds idempotent.
- `ad_creatives (id text PK, advertiser_id, kind, name, image bytea, status, review_note, reviewed_at)`.
- `ad_campaigns (budget_micros > 0, daily_budget_micros, cpm_pence > 0, spent_micros ≥ 0, markets text[], starts_on, ends_on, status active | paused)`.
- `ad_campaign_creatives (campaign_id, creative_id)`: the creative set of a campaign.
- `ad_impressions_daily (campaign_id, market, day, impressions, cost_micros)`.
- `ad_topups (checkout_session PK, advertiser_id, amount_pence, status open | paid | expired, payment_intent, refunded_pence ≤ amount_pence, paid_at)`.
- `ad_refund_parts (request_id, checkout_session, advertiser_id, amount_pence, sent_at)`: one row per top-up a refund request drew from.

`AppOptions` (`server/src/app.ts`) takes these ad fields:

- `adDirectory`: where the shipped parody WebPs live (`server/ads/`).
- `adAdmins`: admin advertiser ids from `AD_ADMIN_IDS`.
- `payments`: a `Payments` adapter from `createStripePayments`, or `null` when Stripe is not configured.
- `portalDirectory`: `portal/dist`, served at `/advertise/`. Set only in production.
- `redis` must also support `set`, `incr`, `sadd`, `srem`, `smembers` and `getdel` for the impression store.

## Portal builds

Server support for the [[Poki]] build: the rewarded ad bonus, portal-embed WebSockets and CORS. Portal players are always guests.

### Ad bonus

`AdBonusStore` (`game/adBonusStore.ts`) keeps one-time claims in Redis under `adbonus:<token>` as `{ owner, amount, ref }`, TTL 600 s. The token is 18 random bytes, base64url.

- **Issue.** When a human cab banks a public shift (`Simulation.endShift`), its platform is `poki` (which needs a portal embed, so `CORS_ORIGINS` set) and `walletEarned + payout > 0`, the store saves a claim of `amount = walletEarned + payout` with the shift's wallet ref (`<owner>:<played at ISO>`), and the token goes into that cab's `shiftOver.bonus`. Party shifts never get one. A failed Redis write is logged and the token is still sent, so the claim then answers `404`.
- **Claim.** `POST /api/wallet/ad-bonus` (`http/wallet.ts`): body `{ bonus }` matching `^[A-Za-z0-9_-]{1,64}$`. It first reads the claim without taking it and checks that its owner is the session owner (or a guest id aliased to that account in `owner_aliases`), so someone else's claim stays for its owner. Then `GETDEL` takes it, and one transaction credits `amount` under reason `adBonus` with the same ref. The unique `(owner, reason, ref)` makes a second credit impossible. If crediting throws, the claim goes back with a full TTL before the error propagates. A missing, used, expired, foreign or already credited claim answers `404 "No bonus to claim"`. Success is `200 { wallet }` with the new balance.
- The route is always registered. Without `CORS_ORIGINS` no cab is a portal cab, so no claims exist and it only ever answers `404`. Public worlds always get the store; party worlds never do.

### WebSocket origins

`classifySocketOrigin` (`http/origins.ts`) runs before the upgrade in `http/gameSocket.ts` and returns one of:

| Result    | When                                                                              | Effect                                            |
| --------- | --------------------------------------------------------------------------------- | ------------------------------------------------- |
| `direct`  | No `Origin` header, or `CORS_ORIGINS` is empty, or the origin is the server's own | Normal socket.                                    |
| `portal`  | The origin matches `CORS_ORIGINS` and is not the server's own                     | Normal socket, marked as a portal embed.          |
| `refused` | Any other origin, or one that is not a well-formed origin                         | `403 { error: "Origin not allowed" }`, no socket. |

The server's own origin is the origin of `PUBLIC_URL` when set, otherwise the request's `Host` header (so the same host on another port is not its own). With `CORS_ORIGINS` empty nothing is checked, as before.

`hello.platform` is optional. The cab plays as `poki` only when the hello says so and the socket is `portal`; every other combination plays as `web`. Bots are `web`. See [[Protocol#Client → server]].

### CORS

When `CORS_ORIGINS` is non-empty, `@fastify/cors` is registered for every route with the same matcher: an allowed origin is echoed in `access-control-allow-origin`, `Authorization` and `Content-Type` are the allowed request headers, and credentials are not enabled. Creative images are covered, so WebGL textures load from the game's origin. With an empty list no CORS headers are sent.

### Environment

| Key                   | Meaning                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `CORS_ORIGINS`        | Comma-separated origins or `https://*.domain` patterns. Default empty. Each entry is a bare origin (`https://play.example.com`, `http://localhost:8080`), or `scheme://*.domain` for any subdomain at any depth (`https://*.poki-gdn.com`). The apex does not match a wildcard, ports must match, and a wildcard needs a dot after it (`https://*.com` is refused). Invalid entries stop startup. Empty means no CORS headers and no WebSocket origin check. |
| `TRUST_PROXY`         | `true`, `false` or comma-separated proxy IPs and CIDRs (`127.0.0.1,10.0.0.0/8`), passed to Fastify `trustProxy`. Hop counts are refused at startup because Fastify ignores them. Unset means `false`. Affects `request.ip`, so every per-IP rate limit: set it behind a reverse proxy, or every limit keys on the proxy's address.                                                                                                                           |
| `PUBLIC_URL`          | Also the server's own origin for [[#WebSocket origins]]. Set it when the `Host` header can differ from the public origin (behind a proxy), so the server does not mistake its own origin for a portal.                                                                                                                                                                                                                                                       |
| `WORLD_WORKERS`       | Worker threads hosting worlds, integer 0–32. Unset means `clamp(availableParallelism() - 1, 1, 8)`. `0` runs worlds on the main thread.                                                                                                                                                                                                                                                                                                                      |
| `STORAGE_MODE`        | `"postgres"` (default) or `"lean"`. In `"lean"` (Poki production), `/ws` joins read `hello.profile` and `startShift.profile` statelessly without Postgres/Redis lookups, `REDIS_URL` is optional, `InMemoryPartyStore` and `LocalAdBonusIssuer` stay in memory, and `BatchedMetricsSink` flushes sampled `shift_metrics`, `client_metrics`, and top-100 `leaderboard_scores` every 5 s / 500 rows.                                                           |
| `PG_POOL_MAX`         | Postgres pool max connections, integer 1–200, default `30`.                                                                                                                                                                                                                                                                                                                                                                                                  |
| `METRICS_SAMPLE_RATE` | Fraction of owners sampled into telemetry in `STORAGE_MODE=lean`, number 0–1, default `1` (deterministic per-owner hash via `ownerSampleHit`).                                                                                                                                                                                                                                                                                                               |
| `MAX_CCU`             | WebSocket active-player admission cap (`0` = unlimited, max `100000`). Rejects new players at capacity with `unavailable` (`1013`) while allowing reconnects for already-connected player IDs.                                                                                                                                                                                                                                                               |
| `METRICS_TOKEN`       | Optional Bearer token enabling `GET /metrics` for server observability (`ccu`, `lobby`, `ws`, `batchedMetrics`, `pool`).                                                                                                                                                                                                                                                                                                                                     |
| `CITY_EVENTS_DAY`     | Dev override for today's UTC day, `YYYY-MM-DD`. Unset means the real UTC date. A malformed or impossible date stops startup (`server/src/config.ts`).                                                                                                                                                                                                                                                                                                        |

> [!warning] CPU limits
> `availableParallelism()` does not see a container CFS CPU limit (Coolify's CPU limit). With a limit, set `WORLD_WORKERS` to the number of cores you were given, and pick it with `npm run bench:workers -w server` ([[#Benchmark on the server]]).

`AppOptions` gains `worldWorkers`, `corsOrigins`, `publicUrl` and `trustProxy`; `main.ts` fills them from the config.

## Background jobs

Started in `onReady` and stopped in `onClose` (`server/src/app.ts`):

| Job              | Interval | What it does                                                                                                                                                                                     | On stop                               |
| ---------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------- |
| Campaign catalog | 30 s     | Reloads servable campaigns from Postgres. Bumps `version` only when the serialized list changes.                                                                                                 | Timer cleared.                        |
| Impression flush | 60 s     | Moves Redis impression counts into `ad_impressions_daily`, `advertiser_ledger` and the balances. Skips a tick while one runs.                                                                    | Timer cleared, then one final flush.  |
| Batched metrics  | 5 s      | In `STORAGE_MODE=lean`, flushes buffered `shift_metrics`, `client_metrics`, and `leaderboard_scores` rows (or sooner at 500 queued items) to Postgres and prunes leaderboard buckets to top 100. | Timer cleared, then `stop()` flushes. |

With workers, a catalog change is pushed to every live worker as a `catalog` item, and a worker started later gets the current state in its start data. Creative approvals and pulls refresh the catalog on the handling node only. See [[Advertising#Known limits]].

## Benchmark on the server

`npm run bench:workers -w server` (`scripts/benchmarkWorkers.ts`) measures how many full worlds a machine carries on worker threads. It builds a `WorkerPool` directly, without Fastify, Postgres or Redis, and opens the worlds on real threads. Shifts, impressions and ad bonuses go nowhere, and the ad catalog is empty.

Each world gets `HUMANS` fake clients. They count every frame they receive and drop nothing. Main sends each human a pre-built input string through `handleRaw` 30 times a second, so main handles real inbound traffic. Measurement starts after a 5 s warm-up. If a world has not reported detailed stats by the end, the run waits up to 15 s longer for them.

| Env       | Default                                   | Meaning                       |
| --------- | ----------------------------------------- | ----------------------------- |
| `WORLDS`  | 4                                         | Worlds to open.               |
| `WORKERS` | `availableParallelism() - 1`, clamped 1–8 | Worker threads in the pool.   |
| `HUMANS`  | 100                                       | Fake human clients per world. |
| `BOTS`    | 20                                        | Bots per world on top.        |
| `SECONDS` | 60                                        | Measured seconds.             |
| `BINARY`  | (unset; `1` enables binary snapshots)     | Encode snapshots as binary.   |
| `CITY`    | `london`                                  | City every world runs.        |

```sh
WORLDS=6 npm run bench:workers -w server
```

How to read the output:

- **World table:** tick times in ms from the workers' 10 s stats windows. Mean and p50 are averaged over the windows. p95 and max are the worst window. ticks/s is the lowest window, and `>33ms` is the total of ticks over budget.
- **Workers:** the event-loop utilisation of each worker and how many worlds it hosts.
- **Main:** event-loop utilisation and the `monitorEventLoopDelay` p99, minus its 1 ms sampling interval.
- **out / in:** frames and MB per second delivered to the fake clients, and inputs per second. Stale frames are snapshots that a real socket would drop because they are older than `STALE_FRAME_MS`.
- **verdict:** `OK` when every world's tick p95 is under 25 ms, every world runs at least 29.5 ticks/s, and main's delay p99 is under 20 ms. Otherwise `OVER BUDGET`, followed by each limit that was missed. The script exits with 0 on `OK` and 1 on `OVER BUDGET`, after it closes the pool and prints the table. Raise `WORLDS` until the verdict flips. The last `OK` count is what the box carries, and it sets `WORLD_WORKERS`.

> [!warning] Coolify
> Run the benchmark when the game is quiet. It competes for the same cores as the live worlds. Open a terminal on the app's container in Coolify, or start a one-off container from the same image, and run:
>
> ```sh
> npm ci && npm run bench:workers -w server
> ```
>
> A CFS CPU limit on the container is not reflected by `availableParallelism()`. In that case, set `WORKERS` to match the limit.

## Tests

`npx vitest run --project server`

A global setup (`src/test/globalSetup.ts`) migrates one PGlite database per run and dumps it to a temp folder. `startTestDatabase()` starts each file's database from that dump when it uses the default migrations directory. `migrate` still runs on every call, and a custom directory or a call outside vitest starts from an empty database.

- `src/game/*.test.ts` — simulation rules on a synthetic city built in `src/test/fixtures.ts` (seeded RNG, no I/O; helpers in `src/test/simulation.ts`). Bots are off (`botTarget: 0`) unless a test is about them.
- `src/http/api.test.ts` — HTTP API through `fastify.inject` against real Postgres SQL (PGlite served over `@electric-sql/pglite-socket`, so `pg` talks the wire protocol) and `ioredis-mock`.
- `src/http/gameSocket.test.ts` — a listening server on an ephemeral port driven by a `ws` client. It runs on both hosts (`describe.each([0, 1])` world workers).
- `src/game/host/**` — most tests need no thread: `runWorldWorker.test.ts` drives the worker core over a `MessageChannel`, `remoteWorld.test.ts` and `workerPool.test.ts` use fake ports and fake workers (`SpawnWorker`), `inProcessHost.test.ts` the in-process host. `workerPool.threads.test.ts` is the only one on real worker threads, which load the code through `tsx`; in the Claude Code sandbox it can fail with `EPERM` and needs to run outside it.
- `scripts/workerBenchReport.test.ts` — the benchmark's verdict logic.

## Related

- [[Game Rules]]
- [[Protocol]]
