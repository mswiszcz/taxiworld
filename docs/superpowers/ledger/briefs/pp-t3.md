# T3 — passport: database, shift sink, guest handover, `/api/passport`

Read `docs/superpowers/ledger/briefs/pp-common.md` first: its rules, pitfalls, contract summary and report template all apply.

## Read first

- `docs/superpowers/specs/2026-12-06-passport-design.md` — Rules 7–9, Data, Server.
- `server/src/db/challenges.ts` and `server/src/db/wallet.ts` — repository style (`pool` for reads, a `Queryable` client for writes inside a transaction, `transferOwner`).
- `server/src/db/shiftSink.ts` and `server/src/db/shiftSink.test.ts` — where the save goes and how sink tests are written.
- `server/src/auth/guestHandover.ts` and every caller of `handOverGuest` (`rg -n "handOverGuest|GuestHandoverRepositories" server/src`).
- `server/src/http/challenges.ts` and `server/src/http/challenges.test.ts` — the route and test to copy the style from (auth with `authenticate(sessions)`, `sessionOf(request).identity.id`).
- `server/src/http/shop.ts` — how a route validates input and returns a 4xx (copy that exact mechanism and error shape).
- `server/src/cities/cityStore.ts` — `runtime(id): Promise<CityRuntime | null>`; the runtime has `data.landmarks` and `dropoffs`.
- `server/src/test/database.ts` — `startTestDatabase()` and the `TRUNCATE` list in `reset()`.
- `server/src/app.ts` — where repositories are built and routes registered.

## What to build

### 1. Migration `server/migrations/009_passport.sql` (exactly this; 007 and 008 exist on other branches, so the gap is intended)

```sql
CREATE TABLE passport_stamps (
  owner_id text NOT NULL,
  city text NOT NULL,
  landmark_id text NOT NULL,
  gold boolean NOT NULL DEFAULT false,
  stamped_at timestamptz NOT NULL DEFAULT now(),
  gold_at timestamptz,
  PRIMARY KEY (owner_id, city, landmark_id)
);
```

Add `passport_stamps` to the `TRUNCATE` list in `server/src/test/database.ts`.

### 2. `server/src/db/passport.ts`

```ts
export class PassportRepository implements PassportSource {
  constructor(pool: Pool);
  /** Stamps `ownerId` holds in `city`, ordered by landmark id. */
  load(ownerId: string, city: CityId): Promise<StampView[]>;
  /** Upserts inside the caller's transaction. Gold never goes back to false. No query when `stamps` is empty. */
  save(
    client: Queryable,
    ownerId: string,
    city: CityId,
    stamps: readonly StampView[],
  ): Promise<void>;
  transferOwner(client: Queryable, fromOwner: string, toOwner: string): Promise<void>;
}
```

SQL (use these statements; one statement per call, no loop of single-row inserts):

```sql
-- load
SELECT landmark_id, gold FROM passport_stamps WHERE owner_id = $1 AND city = $2 ORDER BY landmark_id

-- save: $3 text[] of landmark ids, $4 boolean[] of gold flags, same length and order
INSERT INTO passport_stamps (owner_id, city, landmark_id, gold, gold_at)
SELECT $1, $2, s.landmark_id, s.gold, CASE WHEN s.gold THEN now() END
FROM unnest($3::text[], $4::boolean[]) AS s (landmark_id, gold)
ON CONFLICT (owner_id, city, landmark_id) DO UPDATE SET
  gold = passport_stamps.gold OR EXCLUDED.gold,
  gold_at = COALESCE(passport_stamps.gold_at, EXCLUDED.gold_at)

-- transferOwner, then DELETE FROM passport_stamps WHERE owner_id = $1
INSERT INTO passport_stamps (owner_id, city, landmark_id, gold, stamped_at, gold_at)
SELECT $2, city, landmark_id, gold, stamped_at, gold_at FROM passport_stamps WHERE owner_id = $1
ON CONFLICT (owner_id, city, landmark_id) DO UPDATE SET
  gold = passport_stamps.gold OR EXCLUDED.gold,
  stamped_at = LEAST(passport_stamps.stamped_at, EXCLUDED.stamped_at),
  gold_at = LEAST(passport_stamps.gold_at, EXCLUDED.gold_at)
```

(`LEAST` ignores NULLs in Postgres, so `gold_at` stays NULL only when both are NULL.) If the test database (PGlite) rejects the two-array `unnest`, stop and report the exact error rather than switching to a loop.

### 3. Shift sink (`server/src/db/shiftSink.ts`)

The sink builds its own repositories; add a `PassportRepository`. In `persist`, after the `recordShift` duplicate guard has let the shift through: `if (!outcome.party) await this.passport.save(client, outcome.ownerId, outcome.city, outcome.stamps)`. `outcome` there is already the resolved owner (a guest with an alias saves to the account). A duplicate shift (the guard returns early) saves nothing.

### 4. Guest handover (`server/src/auth/guestHandover.ts`)

`GuestHandoverRepositories` gains `passport: PassportRepository`; `handOverGuest` calls `passport.transferOwner(client, guestId, userId)` next to the wallet and challenges transfers. Update every place that builds that object (`rg` for it; expect `server/src/http/auth.ts`, `server/src/http/crazyGamesAuth.ts`, `server/src/app.ts` and their route deps types).

### 5. Route `server/src/http/passport.ts`

```ts
export interface PassportDeps {
  sessions: SessionStore;
  passport: PassportRepository;
  cities: CityStore;
}
export function registerPassportRoutes(app: FastifyInstance, deps: PassportDeps): void;
```

`GET /api/passport?city=<id>`, authenticated exactly like `/api/challenges`.

- `city` must be one of `PUBLIC_CITIES` (`shared/src/constants.ts`). Missing or anything else → 400, with the same error body shape the shop routes use for bad input, message `Unknown city`.
- `cities.runtime(city)` returning null → 404 in that same shape, message `Unknown city`.
- Response (`PassportResponse` from `@taxiworld/shared`): `city`; `stamps` = one entry per id of `passportPage(runtime.data.landmarks, runtime.dropoffs)`, in that order, with the landmark's `name` and `gold: true | false` when the caller holds the stamp, `gold: null` when not; `total = stamps.length`. Stored stamps whose landmark is not on the page are left out.
- The owner is `sessionOf(request).identity.id`, as `/api/challenges` does (no alias lookup).

### 6. `server/src/app.ts`

Build one `PassportRepository`, pass it as `passport` to `registerGameSocket` (replacing the stub `{ load: () => Promise.resolve([]) }`), to the handover deps and to `registerPassportRoutes(app, { sessions, passport, cities })` (register it next to `registerChallengeRoutes`).

## Tests (real database through `startTestDatabase()`; scope every assertion to rows the test seeded)

- `server/src/db/passport.test.ts`: load of nothing → `[]`; save then load (order by landmark id); save is scoped by owner and by city; saving `gold: false` over a gold stamp keeps gold; saving `gold: true` over a plain stamp upgrades it and keeps the original `stamped_at`; empty save runs no query (assert no row and no throw); transferOwner: moves rows, deletes the guest's rows, on conflict keeps gold if either side has it and the earlier `stamped_at`, a guest with no rows is a no-op. Compare timestamps in SQL, not by parsing in JS.
- `server/src/db/shiftSink.test.ts`: an outcome with stamps saves them; a `party: true` outcome saves none; a duplicate outcome (recorded twice) leaves one set of rows and does not throw; a guest outcome whose guest id has an alias saves under the user id.
- Handover: extend the existing coverage (`server/src/http/api.test.ts` registers a guest with a wallet; find that test) with a guest stamp that ends up on the account.
- `server/src/http/passport.test.ts` (copy the harness of `challenges.test.ts`): 401 without a session; 400 for a missing and for an unknown city; page order equals `passportPage` order for the test city; `gold: null` / `false` / `true` per entry; a stored stamp with an id not on the page is left out; `total` equals the page length; one user's stamps are not shown to another.
- After the tests pass, break each rule once (the `OR` in save, the `party` check, the guard position, each transfer rule, the page filter, the 400) and list which test went red.

## Fence

Create: `server/migrations/009_passport.sql`, `server/src/db/passport.ts`, `server/src/db/passport.test.ts`, `server/src/http/passport.ts`, `server/src/http/passport.test.ts`.
Edit: `server/src/db/shiftSink.ts`, `server/src/db/shiftSink.test.ts`, `server/src/auth/guestHandover.ts`, `server/src/http/auth.ts`, `server/src/http/crazyGamesAuth.ts`, `server/src/app.ts`, `server/src/test/database.ts`, `server/src/http/api.test.ts`, and any test helper that builds `GuestHandoverRepositories` or the auth route deps.
Do NOT touch `server/src/http/gameSocket.ts`, `server/src/game/*`, `shared/`, `client/` or docs: other workers own them.

## Done check

```sh
timeout 600 npx tsc -p shared --noEmit && timeout 600 npx tsc -p server --noEmit
timeout 600 npx eslint server
timeout 600 npx prettier --check server
timeout 600 npx vitest run --project server
```

(If `--project server` is not a valid project name, run `npx vitest run server/src`.)
