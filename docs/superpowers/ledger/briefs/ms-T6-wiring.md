# T6 — wire music and the menu mute button into the game

Read `ms-common.md` in this folder first. Worktree, branch and base SHA are in the dispatch message.

## Context

Everything below `client/src/audio/` is built and merged: `audioEngine` (shared context, mute, `install`), `music` (the `MusicPlayer` singleton in `musicPlayer.ts`), the director rules, the cache and the catalogue. `client/src/ui/muteButton.ts` is the menu mute component. Your job is to call them from the screens. Read the spec sections "Event map" and "Menu mute", the ledger decisions, and the public API of `musicPlayer.ts`, `audioEngine.ts` and `muteButton.ts`. Do not change anything under `client/src/audio/` or `muteButton.*` except to fix a bug you can show with a failing test; report any such change.

## Calls to add

`client/src/main.ts`:

1. In `boot()`, after `audioEngine.install(window)`: `music.start()`; create one mute button with `createMuteButton(audioEngine)` and append its element to `document.body` (outside `#app`, so `mount` never removes it).
2. Scenes, set where each screen mounts:
   - home / landing / garage (`showLanding`, `goHome`) and the party lobby (`joinParty`) → `music.setScene("menu")`, mute button shown;
   - the driving-school screen that lists lessons (`renderSchoolScreen`) → `"menu"`, button shown;
   - a match (`play`) and a school lesson → `"silent"` on mount, button hidden (`element.hidden = true`). The match and lesson own their own mute in their settings.
     Find every mount in `main.ts` (`rg -n "mount\(" client/src/main.ts`) and give each one a scene and a button state; list them in your report.

`client/src/play/match.ts` (and `presentation.ts` if the GO beat only exists there):

3. GO (the countdown's go beat, solo ceremony and party countdown both): `music.sting("go")`, then `music.setScene("shift")`.
4. Every frame where `this.audio.sound.drive(...)` is called: `music.drive({ throttle, speedRatio, airborne, boosting })` from the same values, plus `music.setTimeLeft(<self timeLeft>)`.
5. Impacts: where `sound.impact(kind, strength)` fires for `wall`, `bump` or `splash` → `music.impact(strength)`. The `spun` event → `music.spin()`. If impacts are only known inside `cabFeel.ts`, pass the player into `CabFeel` as a constructor argument rather than importing the singleton there.
6. Pause menu open → `music.setPaused(true)`; closed → `false`.
7. `shiftOver` → `music.setScene("results")`, `music.sting("timeUp")`. At the grade slam (the `slam` callback near `match.ts:879`) → `music.sting(grade is "S", "A" or "B" ? "goodResult" : "badResult")`.
8. Party mode skips the solo `shiftOver` results path. Find how a party shift ends and apply 7 there (time's up at the end of the shift; result sting by the player's grade if one is shown, else skip it). Report what you found.
9. `fareFailed` for this player → `music.sting("fareLost")`. Being poached (this player is the victim in `onPoach`) → `music.sting("fareLost")`.
10. Starting the next shift from the results card goes through GO again (3); results to the next GO stays `"results"`/`"silent"`, which is correct.
11. Match teardown: nothing (main.ts sets the next scene on the next mount).

`client/src/play/schoolRun.ts`:

12. GO (`showCountdown` with value 0) → `music.sting("go")`, `music.setScene("school")`.
13. Per frame: `music.drive(...)` as in 4. No `setTimeLeft` (school has no panic).
14. Impacts and pause as in 5 and 6.
15. Lesson result: `music.setScene("results")`, then `music.sting(stars >= 2 ? "goodResult" : "badResult")`. Find where stars are known.

## Rules

- `music` and `audioEngine` are imported singletons. Nothing here constructs Web Audio.
- Tests run in node with no DOM. If a test file imports a module you changed and now fails because `music` runs, mock `../audio/musicPlayer.ts` in that test (`vi.mock`) rather than adding guards in production code.
- Where an existing test covers the event you hook (results flow, countdown, poach), add one assertion that the matching `music` call happens, with `musicPlayer.ts` mocked. Do not write new test files for pure one-line calls without an existing test home.

## Fence

`client/src/main.ts`, `client/src/play/match.ts`, `client/src/play/presentation.ts`, `client/src/play/schoolRun.ts`, `client/src/play/cabFeel.ts` (only to pass the player through), and their existing test files. Ask before touching anything else.

## Done check

```sh
cd <worktree>
timeout 600 npx vitest run --project client
timeout 600 npx tsc -p client --noEmit
timeout 600 npx eslint client/src/main.ts client/src/play
npx prettier --check client/src/main.ts client/src/play
```

Fix until all pass, at most 3 attempts per failure. In the report list every hook as `path:line — event → music call`.
