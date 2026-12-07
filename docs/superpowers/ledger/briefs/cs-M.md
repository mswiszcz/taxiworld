# M — merge main, renumber the migration, fix the review findings

Read first: `docs/superpowers/ledger/briefs/cs-common.md`, the spec, and the review `docs/superpowers/ledger/briefs/cs-review.md` (finding numbers below refer to it). Before fixing a finding, try to disprove it; if you disprove one, say how and skip it.

## Step 1 — merge main

`main` moved while this branch was built (persona clothing sold as items: `git log --oneline 77f2e969..main`). In your worktree run `git merge main` (the local branch `main`; note its SHA in your report). Expect conflicts in `server/src/db/loadouts.ts`, `server/src/http/shop.ts`, `server/src/http/shop.test.ts`, `shared/src/cosmetics.ts`, `shared/src/cosmetics.test.ts`, `client/src/ui/personaEditor.ts`. Resolve by keeping BOTH sides' behaviour:

- main's persona items stay sold exactly as main sells them; this branch's cabs, kit ids and twenty new cosmetics stay; `ShopItemId` is the union of everything; append-only orders are preserved (main's ids keep main's positions; this branch's new `COSMETIC_IDS` entries stay after everything main has in that list, in this branch's order).
- every query main added or changed on `inventory`, `equipped_*`, `cab_plates`, `personas` uses `owner_id` and works for guests (no account-only gate comes back).
- main's "Reject a missing hello persona" behaviour stays, and the ownership check at hello stays after the loadout load and before the connection replace.
- Read main's commits (`git show 66fd2818 2e16660b --stat`, then the diffs) before resolving, so nothing main did is dropped. After resolving, `rg -n "user_id" server/src | rg -i "inventory|equipped|cab_plates|personas"` must be empty outside comments in migrations.

Never chain the commit after the merge with `;`. Check for conflict markers (`rg -n "^(<<<<<<<|=======|>>>>>>>)" -g '!*.md'`) before committing the merge.

## Step 2 — finding 1 (S1): migration order

Main has `server/migrations/011_persona_items.sql`, which inserts into `inventory (user_id, …)`. Rename this branch's migration to `012_owner_loadouts.sql` so it runs after it. Main's `personaItemsMigration.test.ts` copies every migration that sorts before its own: confirm it passes. Check any other place that names the migration file (`rg -n "011_owner|owner_loadouts"`). The whole server project must pass on a fresh database.

## Step 3 — review fixes

- **2 (S2)** `server/src/db/wallet.ts` `transferOwner`: a guest's `buy` rows must always move (never deduplicated away), so a handover never refunds a purchase. Keep the dedup for the once-only reward reasons. Read where each `reason` is written before choosing the rule; state the rule in the report. Test: account owns `bus`, guest earns 900 and buys `bus`, handover → the account's balance is unchanged by the guest's purchase (earned 900 − spent 900 = +0) and it owns one `bus`.
- **3 (S2)** `client/src/game/personaSync.ts` and its callers: a guest session is a session. A guest's bought persona pieces are kept across landing renders and saved through `PUT /api/persona`. Recheck `PersonaSession.enter` and `takeGuestEdit` as the review says; a visitor with no session keeps today's local-only behaviour. Tests in the existing personaSync test style: "keeps a guest's bought pieces", "saves a guest's persona", "keeps local edits without a session".
- **4 (S2)** `client/src/ui/landingScreen.ts`: the persona editor's `guest` flag is true for a guest session and for no session (same rule as `ui/garage.ts`), so the register invitation shows.
- **5 (S3)** `server/src/auth/guestHandover.ts`: lock the guest, then the user (`lockOwner` twice, that order), matching `shiftSink.resolveOwner`.
- **6 (S3)** `server/src/http/auth.ts` and `crazyGamesAuth.ts`: if `sessions.destroy(guest.token)` throws after the handover committed, log it and still answer the login/register successfully. Test one path. Do not add a database read to session resolution.
- **7 (S3)** Move the results-line balance arithmetic out of `client/src/play/match.ts` into a pure function `resultsBalance` in `client/src/game/nextCab.ts` and test: first shift, second shift without revisiting the landing screen, after the ad response. Party matches do not compute or show the line.
- **9 (S3)** Delete the constant-only tests the review names (`cabLook.test.ts` rows that restate the catalogue, `cosmetics.test.ts` `isCar` and "returns the price of a cab"). Keep `ownsCar`, the sidegrade tests and the behaviour tests.
- **10 (S3)** `client/src/ui/garage.ts` plate hint for a visitor with no session: `Drive once to set your own plate.` A guest with a session can set a plate.
- Finding 8 belongs to the models worker. Skip it.

Every fix that has a test: write the test first and see it fail.

## Fence

Everything the merge conflicts in, plus `server/**`, `client/src/game/**`, `client/src/play/match.ts`, `client/src/ui/landingScreen.ts`, `client/src/ui/garage.ts`, `client/src/main.ts`, `shared/src/cosmetics.ts` and its test. Not `tools/**`, `client/public/**`, `client/src/render/**`, `client/src/play/chatter.ts`, `docs/**`. Two other workers are active: the models worker (render, art, `match.ts` tag height and overlay call site only) and the visual-pass worker (CSS and layout in `client/src/ui/*`): keep your edits in `ui/` files minimal and local so they merge.

## Done check

```
npm_config_cache=$TMPDIR/npm-cache timeout 600 npm run typecheck
npm_config_cache=$TMPDIR/npm-cache timeout 600 npm run lint
npm_config_cache=$TMPDIR/npm-cache timeout 600 npx vitest run --project shared
npm_config_cache=$TMPDIR/npm-cache timeout 600 npx vitest run --project server
npm_config_cache=$TMPDIR/npm-cache timeout 600 npx vitest run --project client
npm_config_cache=$TMPDIR/npm-cache timeout 600 npm run art:check
```

All clean (`client/src/render/riverBank.test.ts` and `client/src/render/buildings/check.london.desktop.test.ts` time out under load on this machine: if only those fail, rerun them alone once and report). At most 3 attempts. Two commits: the merge, then "Renumber the owner migration and fix the review findings". Report per finding: fixed / disproved, and the test that went red.
