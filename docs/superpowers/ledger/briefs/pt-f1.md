# Brief F1: passenger types — review fixes

## Workspace

- Worktree `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/pt-f1`, branch `pt-f1`, base SHA given in your prompt.
- Your workspace is that worktree. Stay there even if a system note names another directory; those notes belong to the lead. Use absolute paths.
- First confirm `git log -1 --format=%H` shows the base SHA.

## Read first

- `docs/superpowers/specs/2026-12-06-passenger-types-design.md` (server rule 7, the Client section).
- The code named in each fix below, with 40 lines of context around it.

## Fixes (do all six, in this order, one commit each or one commit for all)

### 1. Group riders stay seated between stops (client)

`client/src/play/match.ts` `animateRiders` calls `this.alight(event.net)` on every `dropoff`, and `alight` calls `this.riders.leave(net)`, which empties the cab's seat. For a group drop-off that continues (`event.stopsLeft > 0`) the fare is still running, so the cab shows no passenger for the remaining legs.

- When `event.kind === "dropoff" && event.stopsLeft > 0`: still play the alight jumper (one of the group hops out), but keep the seat.
- Add `peek(net: number): Passenger | undefined` to `Riders` in `client/src/render/passengers.ts` (returns the seat without removing it). `alight` takes a second parameter `stays: boolean`; with `stays` it uses `peek`, without it `leave`.
- `Riders.seated` hides the seated figure while a jumper with the same `customerId` is in the air. So that the seated rider stays visible during the hop-out, the jumper for a `stays` alight uses the id `-rider.customerId` (a different id; jumper ids are only used as a look variant and a hide key — check `animateJumpers` and `figurePose` handle a negative id without an array index going negative; if a negative id is unsafe, use `rider.customerId + 1_000_000` instead and say so).
- Tests: in `client/src/render/passengers.test.ts`, `peek` returns the seat and `seated` still returns it afterwards; `leave` still removes it. If `match.ts` has a test file that drives events, add: a `dropoff` with `stopsLeft: 1` keeps `riders.seated(net, true, new Set())` defined, and one with `stopsLeft: 0` clears it. If `match.ts` has no such test, do not build a harness; say so.

### 2. A benched cab does not replay its last step (server)

`server/src/game/simulation.ts`: `observeTips` and `observePassenger` run for every cab each tick and read `cab.lastStep`, but `lastStep` is only refreshed for cabs that are driven that tick (see `drive`, around lines 712–722, and `solid`, around 552). A benched (disconnected) cab keeps the `lastStep` of its last driven tick, so a nervous passenger is scared every 1.5 s until the calm bonus is gone if that last step had `hitWall`, `splashed` or a long `landed`.

- Fix: in the `step()` loop, skip `observePassenger` for a cab that is not `this.solid(cab)`; and in `bench()` set `cab.lastStep = STILL_STEP`. Read `solid()` first: if it is false for reasons other than being benched, say which in the report.
- Test in `server/src/game/passengers.test.ts`, in the style of the existing nervous tests: a cab carrying a nervous passenger hits a wall (one scare), is then benched (find how existing tests bench a cab; `rounds.test.ts` or `simulation.test.ts` have examples; benching may need the party option), and after 5 simulated seconds its calm bonus is unchanged and no further `scare` event was emitted.

### 3. Rivals cannot scare a nervous passenger by bumping (server + spec text)

Rule change: cab-to-cab contact is no longer a scare. Only traffic contact, wall hits, splashes and long landings are. (Reason for you, not for the code: a rival could wipe the calm bonus with four light bumps at no cost.)

- `server/src/game/simulation.ts` `observePassenger`: `collided.size > 0` becomes "the set has a key starting with `traffic:`" (the same test `observeTips` uses for the combo reset; reuse one helper for both rather than writing the expression twice).
- Tests: change the existing "cab contact" scare test to assert that cab contact does NOT lower the bonus and emits no `scare`; keep traffic, wall, splash and landing tests.
- `docs/superpowers/specs/2026-12-06-passenger-types-design.md`, server rule 7: replace "touched traffic or another cab (the `collide()` set for that cab is not empty)" with "touched traffic (a `traffic:` key in the `collide()` set for that cab; another cab bumping you is not a scare, so rivals cannot burn the bonus)". This one sentence is the only docs edit allowed.

### 4. Pickup pitch for a one-stop group (client)

A group poached on its last leg is released with `stops` 1; the pickup line then reads `GROUP: 1 drop-offs`. In `client/src/game/passengerCopy.ts` `pickupPitch`: for group, `stops === 1` returns `Last drop-off`; otherwise `${stops} drop-offs`. Add both cases to `passengerCopy.test.ts`.

### 5. `vip` is mapped explicitly (client)

`vip` reaches the world view's `CabPose` only through object spreads (`client/src/net/worldModel.ts` around line 86 builds the remote from `...car`; `client/src/play/match.ts` around line 1139 builds each remote pose from `...cab`). In `match.ts`, where the `remotes` array for `worldView.update` is built, add `vip: cab.vip` explicitly next to `passenger: …`. In `client/src/render/worldView.ts`, make `CabPose.vip` required for remotes if the type allows it without touching other callers; if it does not, leave the type and say so. Do not change anything else in `worldView.ts` (another worker is editing its emblem code right now).

### 6. Tests the review asked for (client)

`client/src/game/passengerCopy.test.ts` or a new small pure function, your choice of the smaller diff: the `match.ts` drop-off handler decides "reset the combo" (`stopsLeft === 0`) and "show Next stop toast" (`stopsLeft > 0 && next !== null`) inline. Move that decision into one pure function in `client/src/game/passengerCopy.ts`:

```ts
export function dropoffFollowUp(
  event: { stopsLeft: number; next: number | null },
  landmarkName: (index: number) => string | undefined,
): { resetCombo: boolean; toast: string | undefined };
```

- `stopsLeft === 0` → `{ resetCombo: true, toast: undefined }`.
- `stopsLeft > 0 && next !== null` → `{ resetCombo: false, toast: "Next stop: {name}" }` with the fallback name `the next stop`.
- `stopsLeft > 0 && next === null` → `{ resetCombo: false, toast: undefined }`.

`match.ts` uses it. Test the three rows plus the fallback name.

## Not in scope

Anything in `client/src/render/passengerEmblems.ts` or its test, the emblem code in `worldView.ts`, `client/src/styles.css`, `client/src/ui/**`: another worker owns them right now.

## Pitfalls

- Never symlink `node_modules`; it is already cloned into the worktree.
- Prefix npm/npx with `npm_config_cache=$TMPDIR/npm-cache`.
- No code comments explaining why. Never put `.env` in a command.
- Seed every random test. Do not weaken an existing assertion except the one named in fix 3.
- No new dependencies. No alias methods (`peek` is new behaviour, not an alias).
- Run every check in the FOREGROUND wrapped in `timeout 600`. Never end your turn waiting for a background run.
- `git commit` in this worktree needs the sandbox off (index.lock). If a hook aborts the commit, re-add and commit again. Never amend, never set core.hooksPath, never `git reset --hard`.
- If a command is denied, stop and report. Never read or print secret files or env output.
- Stay in the fence. If you need a change outside it, stop and ask the lead.
- Every search, loop and retry has an explicit bound.
- Use your own session's Co-Authored-By line.

## Fence

`client/src/play/match.ts`, `client/src/render/passengers.ts` (+ test), `client/src/game/passengerCopy.ts` (+ test), `client/src/render/worldView.ts` (the `CabPose` type line only), `server/src/game/simulation.ts`, `server/src/game/passengers.test.ts`, `server/src/test/fixtures.ts`, and the one sentence in the spec. Commit on `pt-f1`, imperative subjects of at most 72 characters. Do not push.

## Done check

From the worktree root, foreground:

```
timeout 600 npm run typecheck
timeout 600 npx eslint server client
timeout 600 npx prettier --check server client docs/superpowers/specs
timeout 900 npx vitest run --project server server/src/game
timeout 600 npx vitest run --project client client/src/game client/src/play client/src/render/passengers.test.ts client/src/render/worldView.test.ts
```

Zero errors and zero warnings. Fix until it passes, at most 3 attempts per failure; then report what is still red with its output.

After the tests pass, break each fix once (1: `stays` uses `leave`; 2: remove both guards; 3: restore `collided.size > 0`; 4: drop the `stops === 1` case; 6: always reset the combo) and note which test went red.

## Report

Your final reply is the report, under 3,000 characters. Commit BEFORE reporting.

```
SHA: <full sha>
Scoped tests: <command> → <result>
Break checks: <fix n → test that went red>
Fix 1 jumper id: <negative | offset> because <reason>
Fix 2 solid(): <what else makes it false>
Fix 5 CabPose.vip: <required | left optional because …>
Pitfalls: <each pitfall line: ok / n/a / fixed>
Open questions: <none | list>
```
