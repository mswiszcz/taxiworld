# T5 — music player (Web Audio glue)

Read `ms-common.md` in this folder first. Worktree, branch and base SHA are in the dispatch message.

## Context

You build `client/src/audio/musicPlayer.ts` against the contracts stubbed on the base. Other workers are implementing `audioEngine.ts` (T1), `musicDirector.ts` (T2), `musicCache.ts` (T3) and `tracks.ts` with real clips (T4) in parallel. Code against their stubbed APIs and the rules in their briefs (`ms-T1-engine.md`, `ms-T2-director.md`, `ms-T3-cache.md`, `ms-T4-assets.md` in this folder; read them). Use a fake engine, fake catalogue and fake loader in your tests, never the stubs' bodies. Before your final commit, stop and report "ready for rebase" with your SHA; the lead answers with a base SHA that holds T1–T4, you merge it (`git merge <sha>`), rerun the done check, then commit and report.

## API

Keep the stub's class and method signatures. Add:

```ts
export const music = new MusicPlayer(audioEngine);
```

You may add optional trailing constructor parameters purely as test seams (for example a media element factory, a timer, a clock). No other exports.

## Graph (built in an `engine.onReady` callback after `start()`)

- Two song decks: `HTMLAudioElement` → `MediaElementAudioSourceNode` → deck gain.
- Panic: `AudioBufferSourceNode` (loop, `loopStart`, `loopEnd`) → panic gain.
- Decks and panic → low-pass `BiquadFilterNode` (mix cutoff) → mix gain → duck gain → `buses.music`.
- Stings: `AudioBufferSourceNode` → sting gain (catalogue `gain`) → `buses.music` directly (not filtered, not ducked by the player).

## Behaviour

- Constructor: no side effects (jsdom imports this module through `match.ts`).
- `start()`: idempotent. Subscribes `engine.onReady`; starts a 50 ms interval timer that runs `tick()` only once buses exist; listens to `document` `visibilitychange` (hidden → pause playing deck elements; visible → resume the ones it paused); schedules preload on idle (`requestIdleCallback`, else `setTimeout` 50 ms).
- Preload order: decode every sting and the panic clip (`load(url)` → `blob.arrayBuffer()` → `context.decodeAudioData`), then fetch menu-role songs, then shift-role songs (`load(url)` only, to warm the cache), then `pruneMusicCache(<every catalogue url>)`. Decoding waits for buses. Any failure: skip that clip, carry on. Never throws, never logs per clip more than one `console.warn`.
- Song start: `load(url)` → blob → `URL.createObjectURL`; set `audio.src`, `currentTime = 0`, `play()` (catch and ignore the rejection). `load` returning `undefined` → skip, try again on the next scene change. Revoke a deck's previous object URL when the deck is reused.
- `setScene(scene)`:
  - `songRole(scene)` defined and the audible deck already plays a song of that role → keep it (home → garage → lobby must not restart the menu song).
  - Role defined otherwise → `nextSong(pool of that role, last id, random)` on the idle deck from 0:00; crossfade 1.5 s (fade-in 0.3 s if nothing is audible). If the `go` sting is playing, start the song when the sting ends.
  - Role undefined (`results`, `silent`) → fade decks out over 0.5 s then pause them; stop panic (0.3 s fade); clear panic state and time left.
  - Any scene other than `shift`/`school` clears the stored drive state.
- Song end: on tick, when the audible deck has a finite `duration` and `currentTime >= duration - 1.5` and no crossfade is running → next song of the same role on the other deck with a 1.5 s crossfade (one-song pool: the same song again, so it restarts without a hard gap).
- `setTimeLeft(seconds)`: stored. On tick, only in scene `shift`: `panic = panicState(panic, timeLeft)`.
  - Enter panic: play `panicEnter`; fade the song deck out over 0.3 s and pause it (keep its position); start the panic loop when the sting ends (now if the sting is missing), fade in 0.2 s. Panic clip missing → keep the song playing.
  - Leave panic: panic fades out 0.5 s and stops; the paused deck resumes and fades in 1.0 s.
- `sting(id)`: decoded buffer missing → do nothing. Otherwise play it. If a song deck or panic is audible, dip the duck gain to 0.35 for the sting's duration and recover with `setTargetAtTime(1, end, 0.25)`. Exception: `go` and `panicEnter` never duck (they lead into the music).
- Mix: `drive(state)`, `impact(strength)`, `spin()`, `setPaused(paused)` feed one `MixEnvelope`. Each tick: `target = envelope.update(dt, drive, paused)`; `mixGain.gain.setTargetAtTime(target.gain, now, 0.3)`; `filter.frequency.setTargetAtTime(target.cutoff, now, 0.08)`. `dt` from the tick clock, capped at 0.25 s.
- All gain changes use `setTargetAtTime` or linear ramps from the current value; never step a playing gain.
- Mute is handled by the engine's master gain: nothing to do here.

## Tests (`client/src/audio/musicPlayer.test.ts`)

Fakes: engine (`onReady` calling back with fake buses, `buses`), `AudioContext`/nodes recording connects, `start`/`stop` and gain target calls, media elements recording `src`/`play`/`pause`/`currentTime` with settable `duration`, a manual timer and clock. Cases:

- menu scene twice keeps the same song; menu → shift crossfades to a shift song from 0:00;
- shift after `go` waits for the sting to end;
- results fades out and pauses decks;
- song near its end rotates without repeating; a one-song pool restarts itself;
- panic enters at 10 s with `panicEnter` first, stays at 12 s, leaves above 15 s and resumes the paused deck;
- panic only in scene `shift` (school ignores time left);
- `fareLost` mid-song dips the duck gain; `go` does not;
- missing sting or song (loader returns `undefined`) does nothing and does not throw;
- hidden tab pauses the playing deck, visible resumes it;
- mix targets reach the filter and mix gain from drive, impact and pause;
- preload order: stings and panic decoded before songs are fetched; prune gets every url.

## Fence

`client/src/audio/musicPlayer.ts`, `client/src/audio/musicPlayer.test.ts`. Nothing else.

## Done check

```sh
cd <worktree>
timeout 600 npx vitest run --project client client/src/audio
timeout 600 npx tsc -p client --noEmit
timeout 600 npx eslint client/src/audio/musicPlayer.ts client/src/audio/musicPlayer.test.ts
npx prettier --check client/src/audio/musicPlayer.ts client/src/audio/musicPlayer.test.ts
```

Fix until all pass, at most 3 attempts per failure. Before the rebase, failures that come only from the other stubs throwing are expected; after the rebase everything passes.
