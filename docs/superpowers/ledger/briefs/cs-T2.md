# T2 — server: owner tables, guest shop, sliding sessions, handover, hello check

Read first: `docs/superpowers/ledger/briefs/cs-common.md`, the spec's Contract sections "Shop items", "Protocol" and "Guest identity and ownership (server)", then the code you change. Style references: `server/src/db/passport.ts` and `server/src/db/school.ts` (`transferOwner`), `server/src/auth/guestHandover.test.ts`, `server/src/http/shop.test.ts`.

## What to build

1. **Migration `server/migrations/011_owner_loadouts.sql`** as the spec says, for `inventory`, `equipped_tuning`, `equipped_cosmetics`, `equipped_parts`, `cab_plates`, `personas`. Rename `user_id` to `owner_id`, type `text`, drop the foreign key, keep `NOT NULL` and each primary key's shape. Existing uuid values become their text form. It must run on a database that already holds rows. Read how migrations are applied (`server/src/db/`) and follow the existing file conventions.
2. **`server/src/db/loadouts.ts`**
   - Queries use `owner_id`. Remove the `guest` parameters and the `UUID` guard: `load(ownerId: string, car: CarId)`, `state(ownerId: string)`. Update every caller (`rg "loadouts\.(load|state)\("` and the `LoadoutSource` interface in `server/src/game/progress.ts`).
   - Add `transferOwner(client: Queryable, guestId: string, userId: string): Promise<void>` with the spec's merge rule (inventory union; for equipped tuning, cosmetics, parts, plate, persona the account's row wins and the guest's fills gaps; then delete the guest's rows). One statement pair per table, in the style of `passport.transferOwner`.
3. **`server/src/auth/guestHandover.ts`**: `GuestHandoverRepositories` gains `loadouts`; `handOverGuest` calls `loadouts.transferOwner` after `school` and before `users.alias`. Wire it at both call sites (`server/src/http/auth.ts` register, `server/src/http/crazyGamesAuth.ts`).
4. **`server/src/http/shop.ts`**: remove `accountId` and the 403. Every route uses `sessionOf(request).identity.id` for guests and accounts alike. `GET /api/shop` returns `loadouts.state(identity.id)`.
5. **`server/src/auth/sessions.ts`**: `GUEST_SESSION_TTL_SECONDS = 400 * 24 * 60 * 60`. `resolve` resets the TTL of a guest session to that value on every successful resolve (add `"expire"` to `SessionRedis`). Account sessions are not extended. A session whose JSON fails to parse is not extended.
6. **`server/src/http/gameSocket.ts` hello**: after the loadout is loaded, if `!ownsCar(owned, message.car)` send `{ t: "error", code: "carLocked", message: "You don't own that cab" }` and close the socket, and do not join the world or a party. Read how `reject` and `badMessage` work today and how the client reacts to each close code; pick the path that does NOT make the client drop its session (the client side is task T3; tell the lead in your report which close code and reason you used). Bots are not affected. A party join with a locked cab is refused the same way.
7. **User deletion**: `rg` for any path that deletes a `users` row. If one exists, it deletes that owner's rows in the six tables in the same transaction. If none exists, say so in the report and add nothing.
8. Any other reader or writer of the six tables (`rg` the table names across `server/`): move it to `owner_id`.

## Rules and edge cases

- A guest can buy, equip, unequip, set a plate and save a persona. `plateError` and `sanitisePersona` keep applying; do not loosen any existing validation or rate limit.
- A guest buying with too few coins gets 402 as an account does; the inventory insert rolls back.
- Handover when the account already owns an item the guest owns: one row remains, no error, no refund.
- Handover when both have a plate, persona or an equipped slot: the account's stays.
- Handover moves cabs: after a guest who bought the Dawn Float registers, the account's `owned` contains `"float"` and the guest's inventory is empty.
- Handover failing halfway rolls back everything (it already runs in the register transaction; keep it there).
- The guest route keeps a guest's id when it presents a live guest token (existing behaviour, keep it).
- Sliding TTL: resolving a guest token resets its TTL; resolving an account token leaves its TTL alone; an expired or unknown token still resolves to null.
- Hello with a free cab works for a guest with an empty inventory. Hello with `"bus"` and no `"bus"` in the inventory is refused with `carLocked`. Hello with `"bus"` after buying it works.

## Tests

Update the existing tests that pin the old behaviour (names from recon: `server/src/http/shop.test.ts` "shows the guest balance only", every "refuses guests", "gives guests an empty loadout"; `server/src/http/api.test.ts` "expires the session after a day"). Turn each "refuses guests" into the positive behaviour; do not delete coverage. New cases, one per rule above: guest buys and owns; guest 402 leaves no inventory row; guest equips what it bought; handover union; handover account-wins for plate, persona, equipped slot; handover moves a cab; guest TTL value and slide; account TTL not slid; hello refused with `carLocked` for an unowned paid cab, accepted for a free cab, accepted after purchase. Do not test the migration file or constants.

Run the migration against the dev database once as part of your check and say in the report that it applied on existing rows.

## Fence

`server/**` only. Not `shared/**`, not `client/**`, not `docs/**`. If the contract in `shared/` is missing something you need, stop and report.

## Done check

```
npm_config_cache=$TMPDIR/npm-cache timeout 600 npm run typecheck
npm_config_cache=$TMPDIR/npm-cache timeout 600 npm run lint
npm_config_cache=$TMPDIR/npm-cache timeout 600 npx vitest run --project server
```

All clean. Fix until it passes, at most 3 attempts. Commit as "Let guests own cabs and items, refuse unowned cabs at hello".

## Amendments (builder check) — these override the text above where they differ

- Item 7 (user deletion) is void: no path deletes a user. Add nothing.
- **Close code.** Add `carLocked: 4403` to `CLOSE_CODES` in `gameSocket.ts`; close with it and the reason `"car locked"`. Run the ownership check after `loadouts.load` and BEFORE `this.connections.get(player.id)?.close(...)` / `connections.set` — today those run before the load, so reorder: a refused hello must not evict the player's live connection. Test it: "keeps the live connection when refused".
- **Sliding TTL** uses `expire` after a successful guest parse (add `"expire"` to `SessionRedis`).
- **`buy` locks the owner**: call `lockOwner(client, ownerId)` first inside the `buy` transaction (same helper `handOverGuest` uses).
- **Handover on login.** `POST /api/auth/login` accepts an optional `guestToken` exactly as register does (read how register resolves it with `guestSessionOf` or its body field and reuse that, no second mechanism). When it resolves to a live guest session, hand the guest over to the logged-in user in one transaction and revoke the guest token. A wrong password hands nothing over. A `guestToken` that is unknown, expired or an account token is ignored and login succeeds. `server/src/http/crazyGamesAuth.ts`: hand over for an existing account as well as a new one. Tests: "moves a guest's cabs on login", "hands nothing over on a wrong password", "ignores a guest token it cannot resolve", and the CrazyGames existing-account case.
- The equip route must reject a cab id before it reads `COSMETICS[item]` (T0 should have done this; confirm with the "refuses to equip a cab" test).
- `LoadoutSource` in `server/src/game/progress.ts` and every test fixture implementing it change with `load`'s signature.
- Report which close code and reason you used (must be 4403 / "car locked"; the client task relies on it).
