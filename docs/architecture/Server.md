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

| Path                                                                | Responsibility                                                                                                                         |
| ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `src/main.ts`                                                       | Reads env, connects Postgres + Redis, runs migrations, listens, graceful shutdown on SIGINT/SIGTERM.                                   |
| `src/config.ts`                                                     | Zod-validated env (`DATABASE_URL`, `REDIS_URL`, `PORT`, `NODE_ENV`). Fails fast listing invalid keys, never values.                    |
| `src/app.ts`                                                        | `buildApp()` wires repositories, sessions, city store, lobby and routes. Transport-free deps are injected so tests build the same app. |
| `src/db/migrate.ts`                                                 | Applies `server/migrations/*.sql` in name order, each in a transaction, tracked in `schema_migrations`.                                |
| `src/db/users.ts`, `src/db/shifts.ts`                               | Repositories: users and guest aliases, shift rows, leaderboard and personal bests.                                                     |
| `src/db/wallet.ts`                                                  | `WalletRepository`: balance, idempotent credit, spend, guest → account transfer. See [[Game Rules#Wallet]].                            |
| `src/db/loadouts.ts`                                                | `LoadoutRepository`: inventory, purchases, equipped tuning per car and cosmetics, `ShopState`. Also the `LoadoutSource` for joins.     |
| `src/db/challenges.ts`                                              | `ChallengeRepository`: progress per owner, period and goal; completion; guest → account transfer.                                      |
| `src/db/metrics.ts`                                                 | `MetricsRepository`: `shift_metrics` and `client_metrics` rows.                                                                        |
| `src/db/shiftSink.ts`                                               | `DatabaseShiftSink`: one transaction per banked shift, see [[#Shift sink]].                                                            |
| `src/http/shop.ts`, `src/http/challenges.ts`, `src/http/metrics.ts` | Shop, challenge and first-drive metric routes.                                                                                         |
| `src/metrics/report.ts`                                             | Turns the metrics rows into the signals in [[Improvement Loop#What "better" means]].                                                   |
| `scripts/metrics.ts`                                                | `npm run metrics -- --days N` (run from the repo root; `N` 1–365, default 7), needs `DATABASE_URL`.                                    |
| `src/game/party.ts`                                                 | `Party`: one live party's state machine, members, kicks, lock and host handover. See [[#Parties]].                                     |
| `src/game/partyRegistry.ts`                                         | `PartyRegistry`: the live parties on this node, code allocation, lookup and adoption from Redis.                                       |
| `src/game/partyStore.ts`                                            | `PartyStore`: the `party:{code}` record in Redis, with TTL.                                                                            |
| `src/game/rounds.ts`                                                | `PartyRound`: one party round's standings and end reason.                                                                              |
| `src/http/parties.ts`                                               | `POST /api/parties` and `GET /api/parties/:code`.                                                                                      |
| `src/auth/sessions.ts`                                              | Opaque session tokens in Redis for accounts and guests.                                                                                |
| `src/cities/cityStore.ts`                                           | Loads `shared/data/<id>.json` once, caches the raw JSON (for HTTP) and the [[#City runtime]] (for worlds).                             |
| `src/ads/houseAds.ts`                                               | `HOUSE_CREATIVES`: the house-ad creative ids per slot kind. Adding a PNG does nothing until it is listed here.                         |
| `src/ads/rotation.ts`                                               | `assignAds` (slot id + round, modulo the list) and `changedAds` (only slots whose creative changed).                                   |
| `src/http/adCreatives.ts`                                           | `GET /api/ads/creatives/:file`, serving PNGs from `server/ads/`.                                                                       |
| `src/http/*`                                                        | HTTP routes and the `/ws` connection handler.                                                                                          |
| `src/game/*`                                                        | Simulation with no sockets or database: see [[#Game modules]]. The party modules are the exception, see [[#Parties]].                  |
| `scripts/benchmark.ts`                                              | London load benchmark (`npm run bench -w server`), see [[#Worlds and the tick loop]].                                                  |

> [!note] Migration runner
> Plain ordered `.sql` files plus a ~30 line runner instead of `node-pg-migrate`: one table, no down-migrations needed yet, and no extra dependency.

## HTTP API

| Method | Path                                               | Auth                      | Result                                                                                                                                                                                                                                                                                                                                                                                     |
| ------ | -------------------------------------------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET`  | `/health`                                          | –                         | `200 { ok: true }` when Postgres and Redis answer, else `503 { ok: false }`.                                                                                                                                                                                                                                                                                                               |
| `POST` | `/api/auth/register`                               | Bearer (optional)         | `{ username, password }` → `201 AuthResponse`. `400` invalid input, `409` name taken (case-insensitive). Rate-limited. A guest bearer token is handed over to the new account ([[#Guest handover]]).                                                                                                                                                                                       |
| `POST` | `/api/auth/login`                                  | –                         | `{ username, password }` → `200 AuthResponse`. Any failure → `401 "Invalid username or password"`. Rate-limited.                                                                                                                                                                                                                                                                           |
| `POST` | `/api/auth/guest`                                  | –                         | `{ name }` → `201 AuthResponse` with `user.guest = true`. Name 3–16 letters, digits or underscores; need not be unique. 5 per minute per IP.                                                                                                                                                                                                                                               |
| `POST` | `/api/auth/logout`                                 | Bearer                    | Deletes the session (account or guest) → `204`.                                                                                                                                                                                                                                                                                                                                            |
| `GET`  | `/api/me`                                          | Bearer                    | `{ user: { id, username, guest }, best: [{ city, money, fares, grade, car, driver, playedAt }], wallet }` — best shift per city; guests get `best: []`. `wallet` is the Cab Coin balance (guests included).                                                                                                                                                                                |
| `GET`  | `/api/shop`                                        | Bearer                    | `ShopState { balance, owned, tuning, cosmetics }`. Guests get an empty inventory.                                                                                                                                                                                                                                                                                                          |
| `POST` | `/api/shop/buy`                                    | Account                   | `{ item }` → `200 ShopState`. `400` unknown item, `402` not enough Cab Coins, `409` already owned. Guests `403`.                                                                                                                                                                                                                                                                           |
| `POST` | `/api/shop/equip`                                  | Account                   | `{ item, car? }` → `200 ShopState`. Tuning parts need `car`. `403` not owned or guest. Rules: [[Game Rules#Shop]].                                                                                                                                                                                                                                                                         |
| `POST` | `/api/shop/unequip`                                | Account                   | `{ slot, car }` or `{ kind }` → `200 ShopState`. Guests `403`.                                                                                                                                                                                                                                                                                                                             |
| `GET`  | `/api/challenges`                                  | Bearer                    | `{ daily, weekly }` boards: `period`, `key`, `endsAt`, and `goals` with `progress` and `done`. See [[Game Rules#Challenges]].                                                                                                                                                                                                                                                              |
| `POST` | `/api/metrics/first-drive`                         | Bearer                    | `{ ms }` (0–600000) from the client, time from page load to first drive. `204`. Rate-limited.                                                                                                                                                                                                                                                                                              |
| `GET`  | `/api/cities/:id`                                  | –                         | City JSON (gzip/brotli when accepted) for any id in `CITIES`: parent cities and districts. `cache-control: no-cache` with a strong `ETag` (sha1 of the body), `304` with no body when `If-None-Match` matches. `404` unknown id, `503` when the data file has not been generated yet.                                                                                                      |
| `GET`  | `/api/leaderboard?city=london&period=day&limit=20` | –                         | `city` takes public cities only (`PUBLIC_CITIES`, today `london`). `LeaderboardEntry[]` (`username, money, fares, grade, car, driver, playedAt`), one best shift per account, highest money first (ties: earliest). `period` = `day` (since 00:00 UTC), `week` (since Monday 00:00 UTC) or `all` (default). `limit` 1–100.                                                                 |
| `POST` | `/api/parties`                                     | Bearer (guest or account) | `201 { code, ws }`. The caller becomes host. Rate-limited to 5 per minute per IP. Messages: [[Protocol#Parties]].                                                                                                                                                                                                                                                                          |
| `GET`  | `/api/parties/:code`                               | –                         | `200 { code, phase, humans, locked, hostName, ws }`, or `404` for a malformed code, an unknown code or a party owned by another node. Rate-limited to 30 per minute per IP.                                                                                                                                                                                                                |
| `GET`  | `/api/ads/creatives/:file`                         | –                         | `:file` is `<creativeId>.png` with a creative id matching `AD_CREATIVE_ID`. `200` PNG with `cache-control: public, max-age=86400`, `ETag` and `Last-Modified`, `304` on a matching revalidation. `404 { error: "notFound" }` for a name that is not a `.png` or fails the id pattern, or a file that does not exist in `server/ads/`. Rendered by [[Advertising#Adding a house creative]]. |
| `GET`  | `/ws`                                              | hello                     | Gameplay WebSocket, see [[#WebSocket flow]].                                                                                                                                                                                                                                                                                                                                               |

Errors are `{ error: string }`. Request bodies are capped at 16 KiB.

> [!warning] Security notes
>
> - Passwords: argon2id (library defaults), 8–128 characters. Login runs a decoy verification for unknown usernames so timing does not reveal which names exist.
> - Register and login: 10 requests per minute per IP; guest creation: 5 per minute per IP (`@fastify/rate-limit`, in-memory store — move it to Redis if the server ever runs as more than one instance).
> - Tokens never reach Postgres or logs; Redis only stores their SHA-256.

In production (`NODE_ENV=production`) the server also serves `client/dist` when it exists, with an SPA fallback to `index.html` for any non-`/api/` GET.

## Sessions

- Token: 32 random bytes, base64url, returned once in `AuthResponse`.
- Redis key `session:<sha256(token) hex>` → JSON identity:
  - account: `{ "guest": false, "id": <user id> }`, TTL 7 days;
  - guest: `{ "guest": true, "id": "guest-<uuid>", "name": <display name> }`, TTL 24 h. Guests have no Postgres row.
- HTTP uses `Authorization: Bearer <token>`; the WebSocket sends it in `hello`. A logged-in player's display name is their username; a guest's is the name they chose.

## Postgres schema

```sql
users(id uuid PK default gen_random_uuid(), username text, username_lower text UNIQUE,
      password_hash text, created_at timestamptz)
shifts(id bigint identity PK, user_id uuid FK → users ON DELETE CASCADE, city text, car text,
       driver text, money numeric(10,2), fares int, poaches int, grade text,
       duration_seconds int, played_at timestamptz)
INDEX shifts_best_per_user_idx ON shifts (city, user_id, money DESC, played_at)
INDEX shifts_city_played_at_idx ON shifts (city, played_at)
```

`poaches`, `grade` and the `played_at` index come from `002_v2_shifts.sql`. The leaderboard filters by period start, then uses `DISTINCT ON (user_id)` to keep one best row per user and sorts by money. Only accounts' shifts with money > 0 are stored (see [[Game Rules#Persistence]]).

Migration `003_economy.sql` adds:

- `wallets (owner_id PK, coins ≥ 0)`: balance per owner (account id or guest id).
- `wallet_ledger (owner_id, delta, reason, ref)`: every credit and spend; unique `(owner_id, reason, ref)` makes credits idempotent.
- `inventory (user_id, item)`: owned shop items per account.
- `equipped_tuning (user_id, car, slot)`: one part per slot per car.
- `equipped_cosmetics (user_id, kind)`: one item per cosmetic kind.
- `challenge_progress (owner_id, period_key, goal_id)`: progress and `completed_at`.
- `shift_metrics`: one row per human shift (guests included): city, duration, money, fares, poaches, tips, carrying seconds, contested pickups, average crowd. Unique `(owner_id, played_at, session_shift)` guards the [[#Shift sink]] against recording a shift twice.
- `owner_aliases (guest_id PK, user_id)`: a guest id that was handed over to an account ([[#Guest handover]]). Cascades on account delete.
- `client_metrics`: client-posted values, currently `firstDrive` in milliseconds.

`wallets`, `wallet_ledger` and `challenge_progress` key on `owner_id` (text) so guests can hold them. `inventory` and the equipped tables key on `users.id` and cascade on account delete.

### Shift sink

`DatabaseShiftSink` (`db/shiftSink.ts`) is the `ShiftSink` the app wires in. `record(outcome)` runs one transaction per banked shift and never blocks the tick; failures are logged. Inside it, in order:

1. Resolve the owner: take a per-owner advisory lock (`pg_advisory_xact_lock(hashtext(owner))`), then, for a guest id with a row in `owner_aliases`, switch to the account id (locked too) and treat the shift as an account shift. The lock serializes challenge progress and handover for one owner.
2. Insert the `shift_metrics` row with `ON CONFLICT DO NOTHING` on the unique `(owner_id, played_at, session_shift)`. If nothing was inserted the shift was already recorded and the sink stops: no `shifts` row, no credit, no progress.
3. Insert a `shifts` row only for accounts with money > 0.
4. Credit the wallet `walletEarned + payout` under reason `shift`, ref `<owner>:<played at>`, if above 0.
5. For the `day` and `week` periods, advance each active goal with the shift's stats and credit each newly completed goal's reward under reason `challenge`.

`flush()` waits for pending transactions. Rules behind the numbers: [[Game Rules#Wallet]], [[Game Rules#Challenges]].

Migration `004_party_shifts.sql` adds `party boolean NOT NULL DEFAULT false` to `shifts` and `shift_metrics`. Party shifts are written like any other shift with `party = true`. `leaderboard` and `bestByUser` filter `party = false`, and `npm run metrics` counts party shifts apart. Rules: [[Game Rules#Parties]].

### Guest handover

On `POST /api/auth/register` with a guest bearer token, one transaction takes the guest's owner lock, creates the user, moves the guest's wallet and challenge progress to it, and records an `owner_aliases` row. Any failure rolls all of it back. After commit the guest session token is destroyed, so it answers `401`.

- Wallet: guest ledger rows move to the account. Rows the account already has under the same reason and ref are dropped instead of moved, and their coins are not added. The account is credited the sum of the rows that actually moved; the guest's wallet and leftover rows are deleted.
- Challenges: progress keeps the higher value and any completion.
- Later shifts: a guest cab still in a match (parked or mid-shift) banks under the guest id. The [[#Shift sink]] resolves it through `owner_aliases`, so the coins, progress and leaderboard row go to the account.

### Metrics

- `POST /api/metrics/first-drive` stores the client's time to first drive.
- `npm run metrics -- --days 7` (from the repo root) reads the last N days and prints the [[Improvement Loop#What "better" means]] signals: first-drive median and p90, contested per shift, tips per carrying minute, next-shift rate, crowd density. Target for first drive is 5 s.

## WebSocket flow

```mermaid
sequenceDiagram
  participant C as Client
  participant S as Server
  C->>S: connect /ws
  C->>S: hello { token, city or party, car, driver }  (within 20 s)
  S-->>C: welcome { selfId, net, city, tickRate, resumed, roster }
  loop every tick (30 Hz)
    S-->>C: events { events[] }  (only visible ones, only when non-empty)
  end
  loop every 2nd tick (15 Hz)
    S-->>C: snapshot (compact, within 250 m, see Protocol)
  end
  C->>S: input { seq, throttle, steer, handbrake, hop, dash }
  C->>S: useItem
  C->>S: startShift
```

| Situation                                                       | Server reply                                  | Close code                                      |
| --------------------------------------------------------------- | --------------------------------------------- | ----------------------------------------------- |
| No `hello` within 20 s                                          | `error unauthorized`                          | `4408`                                          |
| First message is not `hello`                                    | `error unauthorized`                          | `4401`                                          |
| Unknown or expired token                                        | `error unauthorized`                          | `4401`                                          |
| Same identity connects again                                    | old socket closed, cab resumed by the new one | `4409` (old socket)                             |
| Message fails `clientMessageSchema` / bad JSON / second `hello` | `error badMessage`                            | stays open; closes `1008` after 10 bad messages |
| More than 90 messages in one second                             | –                                             | `1008`                                          |
| Message larger than 1 KiB                                       | –                                             | `1009` (ws)                                     |
| Fatal party error (`full`, `locked`, `notFound`, `kicked`)      | `partyError`, then close                      | `4404` (reason is the error code)               |
| City data missing                                               | `error badMessage`                            | `1013`                                          |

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
- **Record.** `PartyStore` writes `party:{code}` as JSON: `code`, `hostId`, `node`, `phase`, `settings`, `round`, `members` (`id`, `name`, `car`, `driver`, `connected`, `rounds`, `total`), `kicked` and `createdAt`. It is the only Redis key a party uses. Creation sets `EX 600` with `NX`. A save sets `EX 600`.
- **Writes.** Phase and member changes persist the record. The one-second standings refresh does not. Writes are coalesced: while one save is in flight, later changes replace the pending record, and the newest state is written next.
- **TTL.** While anyone is connected, the TTL is refreshed every 60 s (`PARTY_TTL_REFRESH_SECONDS`). With nobody connected, the party closes 600 s after its last save, and its key then expires.
- **Load.** A record loaded from Redis always starts in `room`, whatever its saved phase was. Its settings, members and totals are kept, and each member starts disconnected with a 10 s reconnect grace.
- **Rounds.** Each round is a new `World` in party mode, made by `createWorld` in `app.ts` with id `party-<code>-<n>`. `Lobby` never sees party worlds. `PartyRound` records each listed human's money, fares and grade, and fixes the end reason.

## Worlds and the tick loop

- `Lobby` keeps worlds per city. A joining player resumes their parked cab if one exists in any world of that city; otherwise they go to the fullest world with fewer than `MAX_PLAYERS_PER_WORLD` (100) humans, or a new world. A world whose last human expires stops and is dropped.
- House ads: `World` computes the round as `floor(clock() / AD_ROTATION_MS)` (3 minutes; `clock` defaults to `Date.now`) and assigns each slot `HOUSE_CREATIVES[kind][(slot.id + round) mod n]`. Every world of a city uses the same slot ids and the same clock, so they agree without coordination. Each tick checks the round; on a change it sends `ads` with only the changed slots to every client. `welcome.ads` carries the full assignment. See [[Advertising]].
- A disconnect parks the cab (`World.disconnect`); the simulation removes it after the 10 s reconnect grace and banks its shift. See [[Game Rules#Reconnect grace]].
- Each `World` owns one `Simulation` and a `setInterval` loop at `TICK_RATE`. The loop tracks the due time and runs up to 5 catch-up ticks if the event loop stalls.
- Per tick, `Simulation.step()`:
  1. Bot pilots choose inputs (and items); bots off shift start the next one.
  2. Queued `useItem` requests fire.
  3. Every cab drives with `stepCar` after `applyEffects` (shared physics and effects, one `CollisionWorld` per city). Hop/dash are consumed by that tick. `handleStepResult` handles landing and splashes.
  4. Traffic moves.
  5. Cab↔cab collisions (with [[Game Rules#Poaching|poach]] checks) and cab↔traffic collisions.
  6. Tips; parcels; slicks, pigeons and Hail Horn walking.
  7. Pickups/dropoffs slowest car first; then effect timers, parked timers, fare and shift clocks.
  8. Live board and crown; customers and parcels refilled to their scaled counts.
- `World` sends each client only the tick's events it can see, and every `TICK_RATE / SNAPSHOT_RATE` ticks builds one `SnapshotFrame` (every entity encoded once) and filters it per client to 250 m. See [[Protocol]].
- Banked shifts go through the `ShiftSink` interface (`game/progress.ts`); `DatabaseShiftSink` writes them, see [[#Shift sink]]. Failures are logged, so the simulation never awaits the database.

### Game modules

| Path                  | Responsibility                                                                                 |
| --------------------- | ---------------------------------------------------------------------------------------------- |
| `game/lobby.ts`       | Worlds per city, fullest-with-space placement, resume lookup.                                  |
| `game/world.ts`       | Clients, welcome, disconnect/park, event filtering, snapshot sending, tick timer.              |
| `game/simulation.ts`  | Cabs, shifts, fares, collisions, poaching, banking, bot balance. Builds the `CityRuntime`.     |
| `game/cab.ts`         | `Cab` model, `isAirborne`, `heightAbove` (the only places that read `z`).                      |
| `game/snapshots.ts`   | `SnapshotFrame` (encode once, filter per client) and event visibility.                         |
| `game/customers.ts`   | `CustomerPool`: scaled count, hotspot/near-cab spawns, reservations, poach releases, trimming. |
| `game/items.ts`       | Parcels, rank-weighted rolls, item activation, slicks, pigeons, Hail Horn.                     |
| `game/poaching.ts`    | Closing speed, attacker choice and every poach condition.                                      |
| `game/rank.ts`        | Streak tiers, licence grades, `Standings` (live board, positions, crown).                      |
| `game/bots.ts`        | `BotPilot`: goals, path following, stuck recovery, item rules.                                 |
| `game/roadNetwork.ts` | Traffic lanes joined at endpoints.                                                             |
| `game/traffic.ts`     | Kinematic traffic.                                                                             |
| `game/tips.ts`        | `TipTracker`: drift, near miss, hop, combo, poach payout.                                      |
| `game/progress.ts`    | Persistence contract: `ShiftOutcome`, `ShiftSink`, `Loadout`, `LoadoutSource`.                 |

> [!info] Tick cost
> `npm run bench -w server` on the generated London data (1,995 roads, 1,479 spawn points): building the city runtime (collision world, traffic lanes, bot road graph with clearance checks) takes ~50–130 ms once per city. With **100 humans driving random inputs + 20 bots + 40 traffic** (84 customers, 68 parcels), a tick including snapshot encoding for all clients takes **≈ 1.3 ms mean, ≈ 1.7 ms p95, < 4 ms worst** on terrain London (budget 33 ms, target < 8 ms). A snapshot averages ≈ 0.9–1.1 KB, ≈ 1.9 KB at most; events add ≈ 90 bytes per client per second (prop break/restore events go to everyone).

> [!note] Terrain
> `z` is absolute height ([[Terrain and Physics]]). Grounded-ness is `car.airborne`; hop clearance compares the two cars' `z`. `Simulation.handleStepResult` handles every step result: Air Time and Smash tips, prop breaks (restored after 30 s) and splashes. Each `Simulation` builds its own `CollisionWorld`, so broken props are per world.
>
> On terrain London with 20 bots for 180 s: 62 pickups, 15 dropoffs, 2 splashes and about 87 stuck recoveries (mostly tight turns against walls and roads that end at the map edge; flat London has about 114).

### City runtime

Built once per city and shared by all of its worlds: the parsed `CityData`, a `RoadNetwork` for traffic (major and minor roads whose endpoints within 2 m are linked, lanes cut at blockades, see [[Navigation#Road graph (`shared/src/roadGraph.ts`)|Navigation]]), a `RoadGraph` for bots (from `shared/src/roadGraph.ts`, the same graph the client uses for [[Navigation]]), and the city's hotspot landmark ids (`CITY_HOTSPOTS`).

## Tests

`npx vitest run --project server`

- `src/game/*.test.ts` — simulation rules on a synthetic city built in `src/test/fixtures.ts` (seeded RNG, no I/O; helpers in `src/test/simulation.ts`). Bots are off (`botTarget: 0`) unless a test is about them.
- `src/http/api.test.ts` — HTTP API through `fastify.inject` against real Postgres SQL (PGlite served over `@electric-sql/pglite-socket`, so `pg` talks the wire protocol) and `ioredis-mock`.
- `src/http/gameSocket.test.ts` — a listening server on an ephemeral port driven by a `ws` client.

## Related

- [[Game Rules]]
- [[Protocol]]
