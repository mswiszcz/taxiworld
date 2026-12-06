# ps-server: persona on the server

Read `ps-common.md` in this directory first. You own everything under `server/`. Design within the rules below.

Your base already contains the shared switch (`ps-shared`): `DriverId` and the `outfit` cosmetic kind are gone, the hello message carries `persona` (a parsed `Persona`, untrusted), `RosterEntry.persona` and `PartyMemberView.persona` are encoded strings, `PartyResultEntry` and `LeaderboardEntry` have no driver, `ShopState.persona: string | null` exists, and persona pieces are `ShopItemId`s. `server/` does not typecheck at your base; making it green is this task. `client/` stays red: not yours.

## Read first

- Spec section "Data" and the ledger's decisions.
- `shared/src/persona.ts`, `shared/src/protocol.ts`, `shared/src/cosmetics.ts`, `shared/src/shopApi.ts`.
- `server/src/http/gameSocket.ts` (hello, around line 127), `server/src/http/shop.ts`, `server/src/db/loadouts.ts`, `server/src/db/shifts.ts`, `server/src/game/simulation.ts` (cab profile and bots, around 533 and 666), `server/src/game/party.ts`, `partyRegistry.ts`, `partyStore.ts`, `cab.ts`, `progress.ts`, `server/src/test/database.ts`, `server/migrations/`.
- Start with `timeout 600 env npm_config_cache=$TMPDIR/npm-cache npx tsc -p server --noEmit` to get the full list of breakages.

## Rules

1. **Migration `server/migrations/008_persona.sql`** (one file):
   - drop `shifts.driver`;
   - owned outfits become tops: in `inventory`, `outfitNavyBlazer` → `top_blazer`, `outfitTweedBrown` → `top_tweed_jacket`, `outfitHiVis` → `top_hivis`, `outfitOxfordRed` → `top_oxford`;
   - delete `equipped_cosmetics` rows of kind `outfit`;
   - create `personas (user_id uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE, persona text NOT NULL, updated_at timestamptz NOT NULL DEFAULT now())`.
   - `wallet_ledger` history is left as it is.
   - Before writing it, check every other table and query for a place where an outfit id or a driver id can be stored, and report what you found.
   - Test the data conversion on real rows: a user owning two outfits and wearing one ends up owning the two tops, with no `outfit` row equipped. If the migration runner cannot stop at 007, run the file's statements against tables you seed in the test database; say which you did.
2. **Join.** The persona a cab carries is `encodePersona(sanitisePersona(message.persona, owned))`, where `owned` is the account's inventory and the empty set for a guest. This is the only place a persona enters a world or a party, and it runs on every hello. A stored persona is NOT consulted at join (storage is for syncing devices). Do not add a second query if the loadout load can return the owned items it already reads; measure the queries per hello before and after and report the two numbers.
3. **Storage.** `LoadoutRepository` gains reading and writing the stored persona (upsert). `ShopState.persona` is the stored string or `null`. Extend the test database's TRUNCATE list.
4. **Route `PUT /api/persona`**, body `{ persona: string }` validated with `personaSchema`: session required, guests get the same 403 the other shop writes give, rate-limited like them. It stores `encodePersona(sanitisePersona(parsed, owned))` and answers with the full `ShopState`. A malformed body is a 400 in the style of the other routes.
5. **Shop routes with pieces.** Buy works for a persona piece like any item (price from `shopPrice`). Buying a piece whose price is 0 → 400 with the message `That piece is free.` Equip and unequip reject a persona piece with a 400 (pieces are worn through the persona, never equipped); use the route's existing "unknown item" style of error.
6. **Bots** get `encodePersona(randomPersona(random))` from the same seeded random stream that picked their driver before, so worlds stay deterministic under a seed. A party member with no persona yet (the registry default) gets `encodePersona(defaultPersona("male"))`.
7. **Everything that named a driver**: shifts insert and leaderboard select, party snapshots and results, cab profile, progress, benchmark scripts, fixtures. Delete, do not stub. `rg -n "driver" server/` afterwards must show only words unrelated to the old roster (for example "driver" in prose about cab drivers); list what remains.
8. Never trust the client: there must be no path where a persona string from a message reaches a roster, a party view or the database without `sanitisePersona`.

## Tests (server tests run on in-process PGlite; no external services)

- Hello as an account that owns `top_hoodie` and wears it: the roster entry's persona decodes to a persona wearing it.
- Hello as an account that does not own it: the roster persona wears the default top. Same for a guest.
- Hello with an optional paid piece not owned: the slot is empty.
- `PUT /api/persona`: stores the sanitised form (assert the stored string, not the sent one, for an unowned piece); guest → 403; malformed → 400; a second PUT replaces the first; `GET /api/shop` returns it.
- Buy a paid piece: balance drops, the piece is owned, then a PUT wearing it keeps it. Buy a free piece → 400. Equip a piece → 400.
- Bots in a seeded world have the same personas on two runs, and every bot persona survives `sanitisePersona(…, new Set())` unchanged.
- The migration conversion (rule 1).
- Update every existing test that used a driver or an outfit. Do not delete a test's assertions to make it pass: change the fixture and keep what it checked.

## Fence

Everything under `server/`. Nothing in `shared/` or `client/`: if the shared contract is wrong or missing something, stop and report.

## Done check

```
timeout 600 env npm_config_cache=$TMPDIR/npm-cache npx tsc -p server --noEmit
timeout 900 env npm_config_cache=$TMPDIR/npm-cache npx vitest run --project server
timeout 600 env npm_config_cache=$TMPDIR/npm-cache npx eslint server
timeout 600 env npm_config_cache=$TMPDIR/npm-cache npx prettier --check server
```

## Report additions

- Queries per hello, before and after.
- Where an outfit or driver id could be stored besides the tables in rule 1.
- The `rg driver server/` leftovers.

## Known breakages found by the shared task (fix them)

- `server/src/http/shop.ts` equip (around line 70) and `server/src/db/loadouts.ts` `cosmeticFor` (around line 44) read `COSMETICS[item].kind` for any `ShopItemId`; a persona piece is not in `COSMETICS`, so this throws. Guard with `isPersonaPiece` (rule 5) and add a test that an inventory holding a persona piece loads a loadout without throwing.
- Every place that builds a `ShopState` must set `persona`.
