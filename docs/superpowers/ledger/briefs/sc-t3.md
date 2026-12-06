# T3 — server: shortcut runs and the Shortcut tip (Opus)

Read `sc-common.md`, the spec (Rules 2–5), recon section D.

## Build

1. A pure tracker in new `server/src/game/shortcuts.ts` implementing spec rules 3 and 4 exactly, one instance per human cab, fed once per physics step with the position before and after the step, the time, whether the step splashed, whether it smashed anything, and the car state identity. It reports the id of a shortcut completed on that step. Use `crossesGate` from shared. A city without `shortcuts` costs nothing per step.
2. Hook it into `server/src/game/simulation.ts` where the cab is stepped (`stepCab`), with the smallest possible diff (other branches edit this file): feed the tracker, and on completion pay per spec rule 5 the way the Smash tip is paid (tips ledger + fare tip + event), with `shortcut: id` on the event. "Once per fare per shortcut" must survive the fare being the same object across steps and reset with a new fare. Bots get no tracker. No `TIP_STATS` entry.
3. Edge cases you must decide and test: two shortcuts whose end gates are crossed on the same step; a step long enough to cross two gates of one shortcut; a cab that starts a run, picks up no fare, completes (no tip, no event); a run started before pickup and completed after (pays); reconnect inside the grace period (cab kept: run continues or is dropped — pick the safe one and say which); Nervous passenger (tip factor 0: no tip, no event); Thrill-Seeker (doubled, through the existing factor); combo with a tip just before.

## Tests

Tracker: each clause of rules 3 and 4 on a hand-built shortcut (two gates, and three gates), both directions, timeout boundary, splash, car replaced, noSmash with and without a smash, restart by re-crossing an end gate. Simulation: a synthetic city with one shortcut — a fare-carrying cab driving through gets one `tip` event with `tip: "shortcut"`, `shortcut: <id>` and the fare's tips grow by the factored amount; a second pass on the same fare pays nothing; a new fare pays again; no fare pays nothing. Use the existing simulation test helpers and factories.

## Fence

Edit: `server/src/game/shortcuts.ts` (new) + test, `server/src/game/simulation.ts` (the hook only) + its test file or a new `server/src/game/shortcutTip.test.ts`, `server/src/game/cab.ts` if the tracker lives on the cab.
Do NOT touch: `shared/**`, `client/**`, `tools/**`, data, docs.

## Done check

```sh
timeout 600 node_modules/.bin/tsc -p shared --noEmit && timeout 600 node_modules/.bin/tsc -p server --noEmit
timeout 600 node_modules/.bin/eslint server
timeout 600 node_modules/.bin/prettier --check server
timeout 900 node_modules/.bin/vitest run server/src/game --maxWorkers=4
```
