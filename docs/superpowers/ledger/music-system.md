# Ledger — music system

Spec: `docs/superpowers/specs/2026-12-07-music-system-design.md`. Integration branch `feat/music-system` (worktree `.claude/worktrees/music-system`). No written plan: the tasks below are the plan. Contracts are stubbed on the base in `client/src/audio/{audioEngine,musicDirector,musicCache,tracks,musicPlayer}.ts`.

## Decisions

- User: hybrid playback (stream songs, decode stings and the panic loop); cache on the player's device; a speaker mute button on home, garage and lobby; stings from the "alternatives" column.
- Lead: one app-wide `AudioEngine` (context, buses, mute, gesture unlock, tab-hidden suspend); `Sound` builds its nodes on the engine's buses and never closes the context; `GameAudio` stays as the per-screen owner of a `Sound` and delegates mute to the engine.
- Lead: `musicPlayer` is the only module that touches song/sting/panic nodes; it owns a 20 Hz timer started by `start()`. Callers never import Web Audio for music.
- Lead: every clip gets its source take's gain to -16 LUFS integrated at encode (stings keep their song's level), so catalogue gains start at 1.
- Lead: match and school mount set scene `silent`; GO plays the `go` sting then the shift/school song; `shiftOver` sets `results` and plays `timeUp`; the grade slam plays `goodResult` (grade S, A or B) or `badResult` (C, D, E).
- Lead: source takes stay in the repo-root `music/`, untracked; only encoded clips are committed. `.gitignore` is NOT edited on this branch: the user has uncommitted edits to it in the main checkout, and a merge touching it would be refused.
- Lead: `AudioEngine.install(window)` (called once from `main.ts`) owns the first-gesture unlock, tab-hidden suspend and ad mute; the music bus starts at 0.35 (songs are -16 LUFS, the old synth loop sat at 0.15), to be tuned by ear.

## Pitfalls

- `music/` source files live only in the main checkout: `/Users/mswiszcz/Labs/Taxiworld/music/`. Read them there; never copy them into git.
- In the Claude Code sandbox prefix npm/npx with `npm_config_cache=$TMPDIR/npm-cache`.
- jsdom has no `AudioContext`: anything constructed at module load must not touch Web Audio, `window` listeners or timers (the `audioEngine` and player singletons are imported by `match.ts`, which tests import).
- Run `npx prettier --write` on every file you touch, Markdown included.

## Tasks

| Task | Tier  | What                                                                              | Depends   | Status  | Next action |
| ---- | ----- | --------------------------------------------------------------------------------- | --------- | ------- | ----------- |
| T1   | opus  | `AudioEngine`; `Sound` on shared buses; `GameAudio` thin; sequencer removed       | -         | pending | dispatch    |
| T2   | haiku | `musicDirector.ts` pure rules + tests                                             | -         | pending | dispatch    |
| T3   | haiku | `musicCache.ts` IndexedDB blob cache + tests                                      | -         | pending | dispatch    |
| T4   | haiku | cut script, encoded clips in `client/src/audio/music/`, `tracks.ts` catalogue     | -         | pending | dispatch    |
| T5   | opus  | `musicPlayer.ts`: decks, crossfades, panic, stings, mix, preload                  | contracts | pending | dispatch    |
| T7   | haiku | `ui/muteButton.ts` component + css + test                                         | contracts | pending | dispatch    |
| T6   | opus  | wiring: `main.ts` scenes + mute button mount, match and school hooks              | T1–T5, T7 | pending | wait        |
| D    | haiku | docs from code                                                                    | T6        | pending | wait        |
| R    | opus  | review of the merged range                                                        | T6        | pending | wait        |
| V    | opus  | box run: console clean, music requests, IndexedDB filled, mute button screenshots | T6        | pending | wait        |
| G    | lead  | gate on the merge result with `main`                                              | D, R, V   | pending | wait        |

## Worker runs

| #   | Tier | Kind | Task | Wall time | Outcome | Notes |
| --- | ---- | ---- | ---- | --------- | ------- | ----- |
