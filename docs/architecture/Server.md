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

| Path                                  | Responsibility                                                                                                                         |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `src/main.ts`                         | Reads env, connects Postgres + Redis, runs migrations, listens, graceful shutdown on SIGINT/SIGTERM.                                   |
| `src/config.ts`                       | Zod-validated env (`DATABASE_URL`, `REDIS_URL`, `PORT`, `NODE_ENV`). Fails fast listing invalid keys, never values.                    |
| `src/app.ts`                          | `buildApp()` wires repositories, sessions, city store, lobby and routes. Transport-free deps are injected so tests build the same app. |
| `src/db/migrate.ts`                   | Applies `server/migrations/*.sql` in name order, each in a transaction, tracked in `schema_migrations`.                                |
| `src/db/users.ts`, `src/db/shifts.ts` | Repositories: users, shift rows, leaderboard and personal bests.                                                                       |
| `src/auth/sessions.ts`                | Opaque session tokens in Redis for accounts and guests.                                                                                |
| `src/cities/cityStore.ts`             | Loads `shared/data/<id>.json` once, caches the raw JSON (for HTTP) and the [[#City runtime]] (for worlds).                             |
| `src/http/*`                          | HTTP routes and the `/ws` connection handler.                                                                                          |
| `src/game/*`                          | Pure simulation, no sockets, no database: see [[#Game modules]].                                                                       |
| `scripts/benchmark.ts`                | London load benchmark (`npm run bench -w server`), see [[#Tick cost]].                                                                 |

> [!note] Migration runner
> Plain ordered `.sql` files plus a ~30 line runner instead of `node-pg-migrate`: one table, no down-migrations needed yet, and no extra dependency.

## HTTP API

| Method | Path                                               | Auth   | Result                                                                                                                                                                                                                                                  |
| ------ | -------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET`  | `/health`                                          | –      | `200 { ok: true }` when Postgres and Redis answer, else `503 { ok: false }`.                                                                                                                                                                            |
| `POST` | `/api/auth/register`                               | –      | `{ username, password }` → `201 AuthResponse`. `400` invalid input, `409` name taken (case-insensitive). Rate-limited.                                                                                                                                  |
| `POST` | `/api/auth/login`                                  | –      | `{ username, password }` → `200 AuthResponse`. Any failure → `401 "Invalid username or password"`. Rate-limited.                                                                                                                                        |
| `POST` | `/api/auth/guest`                                  | –      | `{ name }` → `201 AuthResponse` with `user.guest = true`. Name 3–16 letters, digits or underscores; need not be unique. 5 per minute per IP.                                                                                                            |
| `POST` | `/api/auth/logout`                                 | Bearer | Deletes the session (account or guest) → `204`.                                                                                                                                                                                                         |
| `GET`  | `/api/me`                                          | Bearer | `{ user: { id, username, guest }, best: [{ city, money, fares, grade, car, driver, playedAt }] }` — best shift per city; guests get `best: []`.                                                                                                         |
| `GET`  | `/api/cities/:id`                                  | –      | City JSON (gzip/brotli when accepted). `404` unknown id, `503` when the data file has not been generated yet.                                                                                                                                           |
| `GET`  | `/api/leaderboard?city=london&period=day&limit=20` | –      | `LeaderboardEntry[]` (`username, money, fares, grade, car, driver, playedAt`), one best shift per account, highest money first (ties: earliest). `period` = `day` (since 00:00 UTC), `week` (since Monday 00:00 UTC) or `all` (default). `limit` 1–100. |
| `GET`  | `/ws`                                              | hello  | Gameplay WebSocket, see [[#WebSocket flow]].                                                                                                                                                                                                            |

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

## WebSocket flow

```mermaid
sequenceDiagram
  participant C as Client
  participant S as Server
  C->>S: connect /ws
  C->>S: hello { token, city, car, driver }  (within 20 s)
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
| City data missing                                               | `error badMessage`                            | `1013`                                          |

Player id is the account's user id or the guest id; inside a world every cab is addressed by its numeric net id. Snapshots are skipped (events are not) for a socket with more than 256 KiB unsent, so slow clients cannot grow server memory.

## Worlds and the tick loop

- `Lobby` keeps worlds per city. A joining player resumes their parked cab if one exists in any world of that city; otherwise they go to the fullest world with fewer than `MAX_PLAYERS_PER_WORLD` (100) humans, or a new world. A world whose last human expires stops and is dropped.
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
- Finished shifts go through the `ShiftRecorder` interface; the app adapter writes them with `ShiftRepository` and logs failures, so the simulation never awaits the database.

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
