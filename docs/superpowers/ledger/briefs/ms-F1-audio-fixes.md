# F1 — review fixes in the audio modules

Read `ms-common.md` in this folder first. Worktree, branch and base SHA are in the dispatch message. Another worker (F2) fixes the wiring in parallel against the API below; keep it exact.

## Shared API change (contract with F2)

`MusicPlayer.warm(stage: "menu" | "shift"): void` (stubbed as a no-op on the base) replaces the preload that `start()` schedules today:

- `start()` no longer preloads anything.
- `warm("menu")`, first call only: once buses exist, decode every sting and the panic clip, then fetch the menu-role songs. Later calls do nothing.
- `warm("shift")`, first call only: fetch the shift-role songs (after the menu stage's work if both are pending), then `pruneMusicCache(<every catalogue url>)`.
- Failures skip the clip, as today. F2 calls `warm("menu")` after the landing's first frame and `warm("shift")` once a match or lesson has loaded.

## Fixes (numbered as in the review)

1. `musicDirector.ts` `panicState`: `undefined` → `false`; `timeLeft <= 0` → keep `wasPanic` (a cab on its last fare stays on shift at 0). Update its tests.
2. `musicPlayer.ts` `silence()`: also handle decks paused by a hidden tab: clear `hiddenPaused`, set their gain to 0 (`cancelScheduledValues` + value 0) so a later visible event cannot resume a deck that should be silent. Test: hidden tab, then a `silent` scene, then visible → nothing plays.
3. iOS autoplay (`audioEngine.ts`, `musicPlayer.ts`):
   - `AudioEngine.install`: the gesture listener stays for the app's life. Every `keydown`/`pointerdown`/`touchend` calls `unlock()`; `unlock()` already resumes a context whose state is not `"running"` (make it resume for `"interrupted"` too, iOS uses it).
   - Add `AudioEngine.onGesture(listener: () => void): Unsubscribe`, called synchronously inside every gesture after `unlock()`.
   - `MusicPlayer.start()` subscribes `onGesture`: on each gesture, every deck that should be audible (the audible deck, or the panic-held deck while not in panic) and is paused gets `play()` synchronously; on the first gesture only, prime both deck elements by calling `play()` then `pause()` synchronously on any deck with no song yet (so iOS allows later `play()` calls outside gestures).
   - Tests for the engine (listener persists, `onGesture` order after unlock, `"interrupted"` resumes) and the player (gesture replays a deck whose `play()` was rejected).
4. Preload moves to `warm` (contract above). Update the preload-order test: menu stage then shift stage, prune only after shift.
5. `applyScene`: the `goPlaying` early return applies only when the role is `"shift"` (leaving to the menu during the go sting starts the menu song at once).
6. `rotate`: use `songRole(this.scene)` for the next song, do nothing when it is undefined, when it differs from the deck's role, or while `pendingRole` is set.
7. `playSong` deck choice: with no audible deck, take a paused deck (prefer the one not fading out); if both are fading, take the one whose `stopAt` is earliest and cut it.
8. `sting(id)` and `playSting`: one method. Make the public `sting(id)` the implementation; the panic path calls a private helper only if it needs the `after` callback, named for what it does (not an alias).
9. `musicCache.ts:59`: remove the comment and keep eslint green without it (restructure the empty catch if `no-empty` complains).

## Fence

`client/src/audio/audioEngine.ts`, `audioEngine.test.ts`, `musicPlayer.ts`, `musicPlayer.test.ts`, `musicDirector.ts`, `musicDirector.test.ts`, `musicCache.ts`, `musicCache.test.ts`. Nothing else.

## Done check

```sh
cd <worktree>
timeout 600 npx vitest run --project client client/src/audio
timeout 600 npx tsc -p client --noEmit
timeout 600 npx eslint client/src/audio
npx prettier --check client/src/audio
```

After the tests pass, break each fix once and note which test went red.
