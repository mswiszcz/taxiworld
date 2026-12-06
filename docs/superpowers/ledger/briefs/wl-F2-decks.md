# F2 · Review fixes: one deck builder, gap rule proven both ways

Workspace: `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/wl-f2`, branch `wl-f2`. Base SHA is in your prompt. Read `docs/superpowers/ledger/briefs/wl-common.md` first and follow it.

Read: `shared/src/waterfront.ts` (`openShore`, `deckLines`, `shoreChains`), `shared/src/physics.ts` (`decksOf`, `halfWidthOf` near line 1460, `Deck`, `DECK_STEP`, `groundAt` near line 475, `resolveShore` line 711, `waterAt`), `client/src/render/riverBank.city.test.ts`, `shared/src/waterfront.test.ts`.

1. **One deck builder.** `deckLines`, `middle` and `halfWidthOf` in `shared/src/waterfront.ts` repeat `decksOf` and `halfWidthOf` in `shared/src/physics.ts`. `physics.ts` imports `Waterfront` as a value, so `waterfront.ts` cannot import values from `physics.ts`. Move `Deck` (the type), `decksOf` and `halfWidthOf`, with the bridge types they need if moving those avoids a cycle, into a new `shared/src/bridgeDecks.ts`. `physics.ts` imports them from there and re-exports whatever it exported before under the same names, only if something outside `shared/src/physics.ts` imports them from `physics.ts` or the package index today (`rg` first; no re-export without a caller). `openShore` uses `decksOf` and the `Deck` shape; delete `DeckLine`, `deckLines`, `middle` and the local `halfWidthOf`. No behaviour change: `shared/src/physics.test.ts` and `shared/src/waterfront.test.ts` stay green without edits to their expectations.
2. **Gap rule, both directions.** The reviewer's claim: `openShore` opens the parapet where a deck's height `h` satisfies `floor ≤ h < floor + SHORE_PARAPET + PARAPET_CLEARANCE` (1.3 m), while a grounded car is only carried onto a deck when `h ≤ car.z + DECK_STEP` (`physics.ts` near line 475). So for `DECK_STEP ≤ h − floor < 1.3` a gap may be drawn where a car is stopped.
   - Measure it first, on `london`, `london-westminster` and `london-covent-garden`: for every open piece, sample its midpoint and both ends; record `h − floor` and whether a car can cross the shore line there. A car can reach the shore line either at grade (`z = floor`) or already on the deck (`z = h`, arriving along the bridge). "Can cross" = `CollisionWorld.resolveShore` does not stop it; drive it through the real `stepCar` or `resolveShore`, do not re-derive the rule.
   - Add to `client/src/render/riverBank.city.test.ts`: in all three maps, every open piece's midpoint is crossable by a car at grade or by a car on the deck. This is the direction the test lacks (it already proves no crossing where stone is drawn).
   - If the measurement finds open pieces no car can cross: change the gap rule in `openShore` so that it opens exactly where physics lets a car cross, expressed through the same shared constants physics uses (export `DECK_STEP` from where it lives rather than repeating the number). Stone must then stand there, and the existing test (no crossing where stone is drawn) must stay green. If it finds none: keep the rule, keep the new test, and state the measured maximum of `h − floor` over open pieces in the report.
   - If stone would then poke through a deck surface a car drives on (deck 1.0 to 1.3 m above the bank), stop and report the places with coordinates instead of choosing.
3. **Load cost.** `openShore` filters all decks per edge. Measure `openShore` alone on `london` (best of 10, `performance.now()`, do not commit the timing code). If it takes more than 15 ms, index the decks with the `SpatialGrid` physics already uses (after item 1 it can live with the deck builder); otherwise leave it and report the number.

## Fence

`shared/src/bridgeDecks.ts` (new), `shared/src/physics.ts`, `shared/src/waterfront.ts`, `shared/src/waterfront.test.ts`, `client/src/render/riverBank.city.test.ts`. Not `shared/src/index.ts`, not `shared/src/viewpoints.ts`, not `shared/src/landmarkSolids.ts`, not `server/`: another worker is in them. If `index.ts` must change, stop and report the exact line.

## Done check

```sh
timeout 600 npx vitest run --project shared
timeout 600 npx vitest run --project city client/src/render/riverBank.city.test.ts
timeout 600 npx vitest run --project client client/src/render/waterfrontGeometry.test.ts client/src/render/cityGeometry.test.ts
timeout 600 npm run typecheck
timeout 600 npm run lint
```

Report in the common template, plus the measurements of items 2 and 3.
