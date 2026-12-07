# D — docs for the cab shop

Read first: `docs/superpowers/ledger/briefs/cs-common.md`, the spec `docs/superpowers/specs/2026-12-06-cab-shop-design.md`, the ledger's Decisions, and the code as it is at your base SHA (`git diff 77f2e969..HEAD --stat` shows what changed; main's own changes are in there too, document only the cab shop).

Docs are Obsidian-flavoured Markdown (wikilinks, frontmatter as the neighbouring files use). Rule: every sentence you write needs a line of code behind it. Read the code, not the spec, for what is true; where the code and the spec differ, document the code and list the difference in your report. At the end of your report list things in the code that look wrong to you (at most ten lines).

## Update

1. `docs/gdd/Game Design Document.md`
   - The roster section (near "All are available from the start"): seven cabs; three free; four bought with Cab Coins (names, one-line characters, prices from `shared/src/roster.ts`); the sidegrade rule and that it is enforced by a test.
   - Economy and metaprogression: cabs as a coin sink; the new garage content in one line per kind; guests keep and spend (replaces "the shop needs an account").
   - The no-pay-to-win line stays; add one sentence on why paid cabs do not break it (performance index band).
   - The Driving School spec's non-goal "unlocking cars with stars" stays true: cars are bought with coins, not stars. Do not edit that spec.
2. `docs/gdd/Improvement Loop.md`: mark the roster/unlockable-cabs item as built (coins, no career licence), following how other built items are marked there.
3. `docs/architecture/Game Rules.md`: Coins, Wallet, Shop, Tuning/Cosmetics sections — cabs as shop items (`isCar`, `ownsCar`, buy and equip rules and their exact error strings), kit items that fit every cab vs Hackney Classic only, the hello ownership check.
4. `docs/architecture/Server.md`: shop route table (guests allowed), Sessions (guest TTL 400 days, sliding, account sessions unchanged; **production Redis must persist and must not evict session keys, because a guest's progress hangs on that key** — write this as a warning callout), Guest handover (register, login, CrazyGames; the merge rules per table; the wallet rule for `buy` rows and the clamp, as the code does it), migration `012_owner_loadouts.sql` (owner_id text, no foreign key; a dev database that ran it under the name 011 needs its `schema_migrations` row renamed).
5. `docs/architecture/Protocol.md`: error code `carLocked`, close code 4403, terminal for the client.
6. `docs/architecture/Client.md`: Garage and landing sections — picker with shown cab vs driving cab, lock and price, buy row strings, one shop state, results-card next-cab line and how its balance is computed, carLocked handling, car roster, chase camera fit by cab height, name tag and bubble by cab size, three-wheel support.
7. `docs/architecture/Persona.md`: guests can buy and save persona pieces (only what the code does).
8. `docs/architecture/Poki.md` (and `docs/distribution/research/Poki.md` only if it states the 24-hour guest limit as a current fact): guests keep progress in this browser for 400 days sliding.
9. `docs/art/Vehicles and Characters.md`: the four new cabs (builder functions, sizes, triangles and bytes from `npm run art:check` output or the GLBs, nodes), the `trike` family, kit slots on the `car` family, the group total against its cap. `docs/art/Cab Customisation.md`: which slots fit which cabs, Wire Wheels and Big Wing, the float's empty stock exhaust, the new decals and horns. `docs/art/Model Delivery.md` only if its checklist is now wrong.
10. The spec: fix what the build changed (migration is `012_owner_loadouts.sql`; anything else you find), set nothing else.
11. `docs/superpowers/ledger/cab-shop.md`: do not edit (the lead owns it).

Privacy text lives in code (`client/src/ui/privacy.ts`), not docs: read it and report if any doc contradicts it.

## Fence

`docs/**` except `docs/superpowers/ledger/**` and other specs/plans. No code.

## Done check

```
npm_config_cache=$TMPDIR/npm-cache timeout 600 npx prettier --check docs
rg -n "24 hours|24-hour|available from the start|Register to use the shop|011_owner" docs --glob '!docs/superpowers/ledger/**' --glob '!docs/superpowers/plans/**'
```

Prettier clean. The `rg` must return only lines that are still true (say which and why in the report). Commit as "Document the cab shop, guest ownership and the new cabs". Report: files changed, what you verified against code by hand, spec/code differences, and the "looks wrong" list.
