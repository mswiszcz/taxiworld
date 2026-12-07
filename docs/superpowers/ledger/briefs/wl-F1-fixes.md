# F1 · Review fixes: one projection, approach fares, small items

Workspace: `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/wl-f1`, branch `wl-f1`. Base SHA is in your prompt. Read `docs/superpowers/ledger/briefs/wl-common.md` first and follow it.

Do these five items exactly. Nothing else.

1. **One `projectLatLon`.** It exists twice: `shared/src/viewpoints.ts` (line 38) and `client/src/render/landmarks.ts` (line 70), same body.
   - Move the function and its two constants (`EARTH_RADIUS`, `DEG`) from `shared/src/viewpoints.ts` into `shared/src/landmarkSolids.ts`, below the `LatLon` interface. `viewpoints.ts` imports it from `./landmarkSolids.ts` (it still needs its own `DEG` for `passesFacing`: keep that one constant there).
   - Check `shared/src/index.ts` exports `landmarkSolids.ts` with `export *`; if it lists names, add `projectLatLon`.
   - Delete the copy in `client/src/render/landmarks.ts` together with its `EARTH_RADIUS` constant (keep `DEG` there if `headingOf` still uses it). Every client file that imported `projectLatLon` from `./landmarks.ts` imports it from `@taxiworld/shared` instead. Find them: `rg -n "projectLatLon" client server shared tools --glob '!node_modules'`. Known: `client/src/render/landmarks.ts` (its own uses), `client/src/render/ambience.ts`, `client/src/render/landmarks.test.ts`, `client/src/dev/*` if any.
   - The `describe` block for `projectLatLon` in `client/src/render/landmarks.test.ts` moves to `shared/src/landmarkSolids.test.ts`, with the same cases. If `shared/src/viewpoints.test.ts` has its own `projectLatLon` cases, merge them there and keep each distinct case once.
   - Do not touch `tools/mapgen`.
2. **Approach destination only on the approach path** (`server/src/game/customers.ts`). Today `spawnAt` looks the stop up in `this.approaches` and forces the landmark for every spawn at that stop. Change:
   - `openApproach` returns the `Approach` (`{ stop, destination }`) or `undefined`, not the stop.
   - `chooseStop` cannot return a destination today. Read every caller of `chooseStop` and `spawnAt` (`rg -n "chooseStop|spawnAt" server/src`). Give `spawnAt` an optional third parameter `destination?: Destination`, used in place of `this.pick(stop.destinations)` when present. The spawn path that rolls the approach share passes it; every other caller (surround spawns and the like) does not.
   - Keep the order and number of `this.random()` calls unchanged for a pool with no approaches.
   - Tests in `server/src/game/customers.test.ts`: keep "spawns there bound for the landmark" for the approach path; add one: with an approach stop, a spawn that reaches the same stop by another path (use the pool's surround entry point the existing tests use) can get another destination. Make the test fail first by asserting on the old behaviour's opposite, then fix.
3. **Drop the test-only parameter.** Remove the `approachShare` constructor parameter of `CustomerPool`; use `CUSTOMERS.approachShare` directly. Delete the test that passed share 0 ("spawns nobody there" or similar). `rg -n "new CustomerPool" server` and fix every call.
4. **`Restyle.turrets` is required** (`client/src/render/landmarks.ts`, interface `Restyle`): change `turrets?: boolean` to `turrets: boolean`. Fix every `Restyle` literal that typecheck then flags (tests included; `rg -n "pinnacles:" client/src` finds them) by adding `turrets: false`.
5. **Error text** in `client/src/dev/cameraParams.ts` near line 195: the landmark branch's error message was copied from the cab one ("masks its own cab"). Read both branches and reword the landmark one so it names the landmark mask. Update the test that pins the text, if one does.

## Fence

`shared/src/landmarkSolids.ts`, `shared/src/landmarkSolids.test.ts`, `shared/src/viewpoints.ts`, `shared/src/viewpoints.test.ts`, `shared/src/index.ts`, `client/src/render/landmarks.ts`, `client/src/render/landmarks.test.ts`, `client/src/render/ambience.ts`, any other client importer of `projectLatLon`, `server/src/game/customers.ts`, `server/src/game/customers.test.ts`, test files with `Restyle` literals, `client/src/dev/cameraParams.ts` and its test. Not `shared/src/physics.ts`, not `shared/src/waterfront.ts`, not `client/src/render/waterfrontGeometry.ts`: another worker is in them.

## Done check

```sh
timeout 600 npx vitest run --project shared
timeout 600 npx vitest run --project server
timeout 600 npx vitest run --project client client/src/render client/src/dev
timeout 600 npm run typecheck
timeout 600 npm run lint
```

Report in the common template, one line per item: done, or why not.
