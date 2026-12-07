# Ledger — music system

Spec: `docs/superpowers/specs/2026-12-07-music-system-design.md`. Integration branch `feat/music-system` (worktree `.claude/worktrees/music-system`). No written plan: the tasks below are the plan. Contracts are stubbed on the base in `client/src/audio/{audioEngine,musicDirector,musicCache,tracks,musicPlayer}.ts`.

## Decisions

- User: hybrid playback (stream songs, decode stings and the panic loop); cache on the player's device; a speaker mute button on home, garage and lobby; stings from the "alternatives" column.
- Lead: one app-wide `AudioEngine` (context, buses, mute, gesture unlock, tab-hidden suspend); `Sound` builds its nodes on the engine's buses and never closes the context; `GameAudio` stays as the per-screen owner of a `Sound` and delegates mute to the engine.
- Lead: `musicPlayer` is the only module that touches song/sting/panic nodes; it owns a 20 Hz timer started by `start()`. Callers never import Web Audio for music.
- Lead: every clip gets its source take's gain to -16 LUFS integrated at encode (stings keep their song's level), so catalogue gains start at 1.
- Lead: match and school mount set scene `silent`; GO plays the `go` sting then the shift/school song; `shiftOver` sets `results` and plays `timeUp`; the grade slam plays `goodResult` (grade S, A or B) or `badResult` (C, D, E).
- Lead: source takes stay in the repo-root `music/`, untracked; only encoded clips are committed. `.gitignore` is NOT edited on this branch: the user has uncommitted edits to it in the main checkout, and a merge touching it would be refused.
- Lead: stings go to `buses.master` through their own gain at the music level, NOT `buses.music`: the synth GO and slam cues duck the music bus at the same moment the go and result stings play.
- Lead: `AudioEngine.install(window)` (called once from `main.ts` `boot()` after `initPlatform()`) owns the first-gesture unlock, tab-hidden suspend and ad mute; the music bus starts at 0.35 (songs are -16 LUFS, the old synth loop sat at 0.15), to be tuned by ear.

## Pitfalls

- `music/` source files live only in the main checkout: `/Users/mswiszcz/Labs/Taxiworld/music/`. Read them there; never copy them into git.
- In the Claude Code sandbox prefix npm/npx with `npm_config_cache=$TMPDIR/npm-cache`.
- Client tests run in vitest's node environment (no jsdom, no DOM): stub `document`, `window` and Web Audio with fakes as `client/src/play/chatter.test.ts:87` does; never add jsdom. There is no `AudioContext` in tests: anything constructed at module load must not touch Web Audio, `window` listeners or timers (the `audioEngine` and player singletons are imported by `match.ts`, which tests import).
- Run `npx prettier --write` on every file you touch, Markdown included.

## Tasks

| Task | Tier  | What                                                                              | Depends   | Status                                                                                | Next action   |
| ---- | ----- | --------------------------------------------------------------------------------- | --------- | ------------------------------------------------------------------------------------- | ------------- |
| T1   | opus  | `AudioEngine`; `Sound` on shared buses; `GameAudio` thin; sequencer removed       | -         | merged 9fc0a724 (install in boot() after initPlatform: platform is swapped there)     | none          |
| T2   | haiku | `musicDirector.ts` pure rules + tests                                             | -         | merged 96a2072f                                                                       | none          |
| T3   | haiku | `musicCache.ts` IndexedDB blob cache + tests                                      | -         | merged 11cfff96                                                                       | none          |
| T4   | haiku | cut script, encoded clips in `client/src/audio/music/`, `tracks.ts` catalogue     | -         | merged 554f5b1e; panic loop 161.5 BPM, 15 bars (0.023–22.314 s), user to check by ear | none          |
| T5   | opus  | `musicPlayer.ts`: decks, crossfades, panic, stings, mix, preload                  | contracts | merged bded5ceb (stings to master at 0.35)                                            | none          |
| T7   | haiku | `ui/muteButton.ts` component + css + test                                         | contracts | merged f0384dbf                                                                       | none          |
| T6   | opus  | wiring: `main.ts` scenes + mute button mount, match and school hooks              | T1–T5, T7 | merged d47dd774 (mount takes a scene; party rounds silent, room menu; exit unpauses)  | none          |
| D    | haiku | docs from code                                                                    | T6        | running                                                                               | verify report |
| R    | opus  | review of the merged range                                                        | T6        | done: S1 0, S2 5, S3 7 → F1 audio fixes, F2 wiring fixes                                                                               | none |
| V    | opus  | box run: console clean, music requests, IndexedDB filled, mute button screenshots | T6        | running                                                                               | verify report |
| F1   | opus  | review fixes in audio modules (panic at 0, hidden-tab silence, iOS gesture replay, warm stages, rotate/deck/go-gate, alias, comment) | R | running ms/f1 (base d0b17a65) | verify report |
| F2   | opus  | review fixes in wiring (warm calls, mid-shift scene, last-fare stings, party panic latch, shared low-time, GameAudio pass-throughs) | R | running ms/f2 (base d0b17a65) | verify report |
| G    | lead  | gate on the merge result with `main`                                              | D, R, V   | pending                                                                               | wait          |

## Worker runs

| #   | Tier  | Kind | Task                            | Wall time | Outcome | Notes                                                                                                                                                               |
| --- | ----- | ---- | ------------------------------- | --------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | haiku | impl | T2 director rules               | 9 min     | clean   | 41 tests, 12 mutation checks; one equivalent mutant (spin `max`) reported honestly                                                                                  |
| 2   | haiku | impl | T4 cut script, clips, catalogue | 10 min    | clean   | clips at -16.5 LUFS measured by lead; 8.7 MB total; loop 15 bars exactly (may break a phrase: user ear check)                                                       |
| 3   | haiku | impl | T7 mute button, first pass      | 8 min     | blocked | tests needed a DOM; brief said jsdom, client tests run in node (brief gap)                                                                                          |
| 4   | haiku | impl | T3 music cache                  | 9 min     | clean   | 10 tests, 8 mutation checks; one redundant `typeof indexedDB` guard kept (harmless)                                                                                 |
| 5   | haiku | impl | T7 mute button, fix round       | 6 min     | fixed   | fake document per chatter.test.ts; 9 tests, 5 mutation checks                                                                                                       |
| 6   | opus  | impl | T1 audio engine                 | 14 min    | clean   | 4,835 client tests green on lead re-run; moved install into boot() for the Poki platform swap (good call); exposed a sting-vs-duck seam (lead design gap)           |
| 7   | opus  | impl | T5 music player                 | 22 min    | clean   | 27 player tests, 18 mutation checks; rebase + sting re-route in one round; songs load the whole blob before playing on a cache miss (not streamed: note for review) |
| 8   | opus  | impl | T6 wiring                       | 17 min    | clean   | 4,928 client tests green on lead re-run; added unpause on exit (good catch); party: time's up only, no grade shown so no result sting                               |
| 9   | opus  | review | R merged range | 12 min | accurate | S2: panic off at 0 on last fare, hidden-tab deck resumes over silence, mid-shift join stays silent, preload before landing, iOS play outside gesture (all lead design gaps); 7 S3 |
