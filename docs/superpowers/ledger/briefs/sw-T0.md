# T0 — roster swap, per-cab tables, tests that used the bus

Read first: `docs/superpowers/ledger/briefs/cs-common.md` (its rules apply; where it names the cab-shop spec and ledger, read `docs/superpowers/specs/2026-12-06-cab-swap-design.md` and the Pitfalls of `docs/superpowers/ledger/cab-swap.md` instead).

## What to do

1. `shared/src/roster.ts`: remove `bus` from `CAR_IDS` and `CARS`. Append `ebike`, `cabrio`, `limo`, `pickup` after `icecream`, with the name, tagline, colour, price and stats from the spec's Roster table, character for character.
2. `shared/src/roster.test.ts`: replace the four character tests with these seven (descriptions ≤ 40 characters), computed from `CARS` with the helpers already in the file (extend the `Stat` type with `grip` and `dashImpulse`):
   - the float: lowest `maxSpeed`, highest `acceleration`.
   - the tuk-tuk: highest `turnRate`; and its `mass` and `radius` are below those of every cab except `ebike`.
   - the van: highest `driftGrip`.
   - the bike: lowest `mass`, lowest `radius`.
   - the cabrio: highest `grip`.
   - the limo: lowest `turnRate`; its `radius` is the highest and equals `MAX_CAR_RADIUS`.
   - the pickup: highest `mass`, highest `dashImpulse`, lowest `acceleration`.
3. Every `Record<CarId, …>` and per-cab literal: remove the `bus` key, add the four new keys. Known places (find the rest with `npm run typecheck`):
   - `client/src/render/models/car.ts` `PLATES`: drop the bus's plate; the new cabs take the next free `TXW-nn` numbers in roster order.
   - `client/src/render/models/library.ts` `MODEL_FILES`: drop `bus.glb`; add `ebike.glb`, `cabrio.glb`, `limo.glb`, `pickup.glb`.
   - `client/src/ui/garage.ts` `EMPTY_SHOP`.
   - Test fixtures: `server/src/http/shop.test.ts`, `client/src/game/garage.test.ts`, `client/src/game/personaSync.test.ts`, `client/src/game/cabPicker.test.ts`.
4. Tests that use `bus` as "some paid cab": use `pickup` instead (same price, 900, so expected numbers stay). Files: `client/src/game/cabPicker.test.ts`, `client/src/game/nextCab.test.ts`, `shared/src/cosmetics.test.ts`, `client/src/render/models/car.test.ts`, `server/src/http/gameSocket.test.ts`, `server/src/http/parties.test.ts`, `server/src/auth/guestHandover.test.ts`, `server/src/http/crazyGamesAuth.test.ts`, `server/src/http/shop.test.ts`. Where a test's expectation depends on the list of paid cabs or their order by price (cheapest next cab, picker rows), recompute the expectation from the new roster and say in the report which numbers changed.
5. Tests about a tall cab (`client/src/render/cabSize.test.ts`, `client/src/render/chaseCamera.test.ts`, `client/src/render/models/car.test.ts` near the tag and camera cases, `client/src/render/previewStage.test.ts` if it names the bus): use `icecream`, the tallest cab left. If an expectation was a number measured on the bus, re-derive it for the van from the same function and keep the test's meaning (tag above the roof, road visible, cab in frame). If a test only makes sense for a 3.5 m cab and the van cannot stand in, delete that test and list it in the report.
6. `tools/art/budgets.json`: remove `bus.glb` from the `car` family; raise the vehicles-and-characters group `maxBytes` to `1835008`. Nothing else there.
7. Delete `client/public/models/bus.glb` with `git rm`.
8. Do NOT touch: `tools/art/*.py`, the traffic bus (`client/src/render/models/traffic.ts`, `traffic.test.ts`, `tools/art/budget.test.ts`), the `bus` horn voice (`client/src/audio/sound.ts`, `client/src/game/cabLook.ts`), the Double-Decker effect (`server/src/game/simulation.ts`, `server/src/game/items.test.ts`, `client/src/render/worldView.ts`), any docs.

## Expected red

After your change these may be red and are NOT yours to fix; list each one in the report with its one-line reason:

- tests that load a real GLB for `ebike`, `cabrio`, `limo` or `pickup` (the files do not exist yet);
- `shared/src/schoolLessons.test.ts` cases for the four new cabs (the stats get tuned next);
- `npm run art:check`.

Everything else must be green. A red test that fits neither list is yours.

## Fence

`shared/src/roster.ts`, `shared/src/roster.test.ts`, the files named above, plus any other file `typecheck` forces, changed only by removing a `bus` key and adding the four keys. No production logic changes.

## Done check

```
npm_config_cache=$TMPDIR/npm-cache timeout 600 npm run typecheck
npm_config_cache=$TMPDIR/npm-cache timeout 600 npm run lint
npm_config_cache=$TMPDIR/npm-cache timeout 900 npx vitest run --project shared --project server --project client
rg -n '"bus"|\bbus:' shared/src server/src client/src -g '*.ts' | head -40
```

In the report classify every remaining `rg` hit (traffic, horn, effect). At most 3 attempts. Commit as "Swap the Double Decker for four new cabs in the roster". The mutation check does not apply to the fixture edits; apply it to the seven character tests (change one stat per test, name the test that went red, restore).
