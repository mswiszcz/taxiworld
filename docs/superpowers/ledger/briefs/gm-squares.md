# gm-squares — no position reset while driving properly through squares

Read `docs/superpowers/ledger/briefs/gm-common.md` (in your worktree) first and follow it. Your worktree: `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/gm-squares` (branch `gm-squares`, base `14c4d81c983c8628e704af6c189e78918bd0c52d`). Ports: server 3133, client 5233, browser session `gm-squares`.

## Problem (user)

"Do not reset player position when he is properly traveling through main squares etc."

## Lead's lead (verify, don't trust)

`Simulation.splash` (`server/src/game/simulation.ts:735`) teleports the cab to the nearest spawn point and costs `SPLASH_PENALTY_SECONDS` whenever `stepCar` reports `splashed` (grounded inside a water area, `CollisionWorld.isSubmerged`, `shared/src/physics.ts`). London has 18 water areas; most are tiny: areas of 3–38 m², and the two Trafalgar Square fountains (~490 m² each, around (-128, 228) and (-178, 216); the square's landmark is at (-202, 230)). Driving across a square clips a fountain and resets you. There may be other causes: find every path in server and shared code that moves a cab without the player driving it (splash, bounds clamp, wall resolve pushes, stuck handling, perimeter, decks, client prediction snapping against the server) and test each in squares: Trafalgar, Leicester, Parliament, Piccadilly Circus, Covent Garden piazza, in all four city files.

## Decision (lead)

- Only real water resets you: the Thames (and any water body ≥ `DEEP_WATER_M2`, pick the threshold from the data so every fountain and ornamental pool is below it and the river and St James's Park lake are above it; print the areas you based it on).
- Smaller water (fountains, pools) is **shallow**: no teleport and no time penalty. Driving through slows the cab (a drag you choose, modest) and still emits the existing splash event kind only if the client can show it without the "Taxis don't swim" toast; simplest acceptable: a new event kind is NOT allowed (protocol change); instead emit nothing and let the cab just slow. Decide by reading the client `splash` handling (`client/src/play/match.ts:584`, read-only) — keep the protocol unchanged.
- Rule lives in shared physics (both server and client prediction must agree), area computed once when the `CollisionWorld` is built. Data files are not edited (another worker regenerates `shared/data/*.json` in parallel).
- Any other unwanted reset you find: fix it if the fix is inside your fence and clearly right, else report it with `path:line` and a scenario.

## Tests (behaviour)

- grounded in a small water area → not submerged / not splashed, speed reduced;
- grounded in the river → splashed as today;
- simulation: a cab driving through a fountain keeps its position progression and time; a cab in the river is moved to a spawn point and loses time;
- break each new rule once afterwards and note which test went red.

## See it

In the live game (your own server/client), drive a cab through Trafalgar Square across a fountain and through Leicester Square; screenshot before/after positions. A harness is fine if driving there is too slow; or teleport via a temporary dev-only hook you delete before committing.

## Fence

`shared/src/physics.ts`, `shared/src/physics.test.ts`, `shared/src/constants.ts`, `server/src/game/**`, `server/src/test/**`, `docs/architecture/Terrain and Physics.md`, `docs/architecture/Game Rules.md`. Not `shared/data/**`, `tools/**`, `client/**`.

## Done check

```
cd /Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/gm-squares
timeout 600 ./node_modules/.bin/tsc -p server --noEmit
timeout 600 ./node_modules/.bin/tsc -p client --noEmit
timeout 600 ./node_modules/.bin/vitest run --project shared
timeout 600 ./node_modules/.bin/vitest run --project server
timeout 600 ./node_modules/.bin/eslint shared server
timeout 600 ./node_modules/.bin/prettier --check shared server docs
```

Report per gm-common, plus the list of reset paths you checked with a verdict each.
