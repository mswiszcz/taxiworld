# F2 — review fixes in the wiring

Read `ms-common.md` in this folder first. Worktree, branch and base SHA are in the dispatch message. Another worker (F1) changes the audio modules in parallel. Use this API exactly; do not edit `client/src/audio/`.

## API you rely on (F1 implements it)

- `music.warm(stage: "menu" | "shift"): void` — stubbed as a no-op on your base. First call per stage only; later calls are ignored.
- `panicState` will keep panic at `timeLeft <= 0` (a cab on its last fare); you do not need to special-case 0.
- `AudioEngine.install` keeps a gesture listener for the app's life, so per-screen first-gesture unlocks are redundant.

## Fixes

1. Preload timing (`main.ts`, `match.ts`, `schoolRun.ts`): call `music.warm("menu")` in `landingShown()` (after the landing's first frame). Call `music.warm("shift")` once a match or lesson has finished loading its level (find the point where the scene is ready and the countdown/ceremony can begin).
2. Joining or resuming mid-shift (`match.ts`): the scene becomes `"shift"` only on the GO beat today. When an own snapshot shows the player on shift and the music scene is not already shift or results, call `music.setScene("shift")` with no sting. Track the music scene in the match (a small field) instead of asking the player. Cases: reload mid-shift (resumed welcome skips the ceremony), joining a party round after GO.
3. Last-fare stings (`match.ts`): on the tick where `fareFailed` or being poached arrives together with this player's `shiftOver`, do not play `fareLost` (the `timeUp` sting wins). Use `self.timeLeft <= 0` as the brief rule: skip `fareLost` when the own cab's time left is 0 or below.
4. Party shared clock (`match.ts`): in a party round, once `timeLeft` has gone to 10 s or below, feed the player `Math.min(timeLeft, 10)` for the rest of the round so a pickup bonus does not flip panic off and on. Solo shifts keep the real value (a solo clock bonus leaving panic above 15 s is wanted).
5. Shared low-time threshold (`ui/hud.ts`): replace the local `LOW_TIME = 10` with `PANIC_ENTER_SECONDS` from `client/src/audio/musicDirector.ts`, so the red clock and the panic music start together.
6. `GameAudio` pass-throughs (`play/gameAudio.ts` and its callers): remove `playerMuted`, `setPlayerMuted`, `start` and the first-gesture listener. Callers use `audioEngine.playerMuted`, `audioEngine.setPlayerMuted(...)` and `audioEngine.unlock()` directly (`match.ts`, `schoolRun.ts`, `ui/garage.ts` if it calls them). `GameAudio` keeps `sound`, the button-click cue in `listen`, and `dispose`. `rg -n "playerMuted|setPlayerMuted|\.start\(\)" client/src/play client/src/ui` to find every caller.

## Tests

Where an existing test covers the code you change, add one assertion per fix (mock `../audio/musicPlayer.ts` with `vi.mock`). Client tests run in node, no DOM. After the tests pass, break each fix once and note which test went red; for fixes with no test home, say so.

## Fence

`client/src/main.ts`, `client/src/play/match.ts`, `client/src/play/schoolRun.ts`, `client/src/play/presentation.ts`, `client/src/play/gameAudio.ts`, `client/src/ui/hud.ts`, `client/src/ui/garage.ts` (only the GameAudio calls), and their existing test files.

## Done check

```sh
cd <worktree>
timeout 600 npx vitest run --project client
timeout 600 npx tsc -p client --noEmit
timeout 600 npx eslint client/src/main.ts client/src/play client/src/ui/hud.ts client/src/ui/garage.ts
npx prettier --check client/src/main.ts client/src/play client/src/ui/hud.ts client/src/ui/garage.ts
```
