# T1 — app-wide audio engine; Sound on shared buses; sequencer removed

Read `ms-common.md` in this folder first. Worktree, branch and base SHA are in the dispatch message.

## Why

Music must outlive screens, so the `AudioContext`, buses and mute move out of the per-screen `Sound`/`GameAudio` into one app-wide `AudioEngine`. Read first: `client/src/audio/sound.ts`, `client/src/play/gameAudio.ts`, `client/src/audio/mute.ts`, `client/src/app/storage.ts` (`loadMuted`, `saveMuted`), `client/src/platform/index.ts` (`platform.onAdPlaying`), the stub `client/src/audio/audioEngine.ts`, and every caller of `GameAudio` (`match.ts`, `schoolRun.ts`, `ui/garage.ts`).

## API (keep the stub's exported names; `install` replaces nothing else)

```ts
export interface AudioBuses {
  context: AudioContext;
  master: GainNode;
  sfx: GainNode;
  music: GainNode;
}
export class AudioEngine {
  get buses(): AudioBuses | undefined;
  unlock(): void;
  onReady(listener: (buses: AudioBuses) => void): Unsubscribe;
  install(target: Window): Unsubscribe;
  get playerMuted(): boolean;
  setPlayerMuted(muted: boolean): string;
  onMuteChange(listener: (playerMuted: boolean) => void): Unsubscribe;
  duckMusic(seconds: number): void;
}
export const audioEngine: AudioEngine;
```

## Rules

- Construction touches nothing but plain fields: no `AudioContext`, no `window` listeners, no timers, no platform subscription. Player mute starts from `loadMuted(import.meta.env.DEV)`, ad mute `false`. (`match.ts` imports this module and tests import `match.ts` under jsdom, which has no `AudioContext`.)
- `unlock()`: if no context yet, `new AudioContext()` inside try/catch (on throw: stay without buses, return). Build the graph moved from `Sound.start()`: compressor limiter (threshold -10, ratio 6) → destination; `master` gain (0 when effectively muted, else `MASTER = 0.8`) → limiter; `sfx` gain → master; `music` gain (`MUSIC = 0.35`) → master. Then call every queued `onReady` listener once, in subscription order. Then, created or not, `void context.resume()` when its state is `"suspended"`. A second `unlock()` never builds a second context.
- `onReady(listener)`: buses exist → call it synchronously now and return a no-op unsubscribe; otherwise queue it; the returned function removes it from the queue.
- Effective mute = `effectiveMute({ player, ad })` from `mute.ts`. Any change ramps `master.gain` with `setTargetAtTime(muted ? 0 : MASTER, now, 0.05)` when buses exist; before unlock the next built master starts at the right value.
- `setPlayerMuted(muted)`: update, `saveMuted(muted)`, apply, call every `onMuteChange` listener with the new player value, return `muteNotice(...)`.
- `duckMusic(seconds)`: the old `Sound.duck` body on the shared `music` gain (`DUCKED = 0.35`): cancel scheduled values, `setTargetAtTime(MUSIC * DUCKED, now, 0.03)`, then `setTargetAtTime(MUSIC, now + seconds, 0.25)`. No buses → no-op.
- `install(target)`: (a) first `keydown` or `pointerdown` on `target` → `unlock()`, then both listeners removed; (b) `visibilitychange` on `target.document`: hidden → `void context.suspend()`, visible → `void context.resume()` (only when a context exists); (c) `platform.onAdPlaying((ad) => …)` sets ad mute. Returns one unsubscribe that removes all three.

## Sound (`client/src/audio/sound.ts`)

- `constructor(private readonly engine: AudioEngine = audioEngine)`. Build its own nodes (noise buffer, engine oscillators, engine filter/gain, screech source/filter/gain) inside an `engine.onReady` callback, connected to `buses.master` exactly as today. Effects keep using `buses.sfx`; `play(voice)` passes `buses.context` and `buses.sfx`.
- Every existing public method keeps its signature and does nothing until ready or after dispose.
- `duck(seconds)` call sites → `this.engine.duckMusic(seconds)`.
- `dispose()`: unsubscribe the pending `onReady`, stop the oscillators and the screech source, disconnect its nodes, mark disposed. Never close or suspend the shared context.
- Delete: the `muted` constructor parameter, `isMuted`, `setMuted`, `resume`, `tick`, `playNote`, `start`, the private `context`/`master`/`sfx`/`music` fields, and the constants `MASTER`, `MUSIC`, `DUCKED`, `TEMPO`, `LOOKAHEAD`.
- Delete `client/src/audio/sequencer.ts` and `client/src/audio/sequencer.test.ts`.

## GameAudio (`client/src/play/gameAudio.ts`)

- Keeps: `readonly sound = new Sound()`, `playerMuted` (→ `audioEngine.playerMuted`), `setPlayerMuted` (→ `audioEngine.setPlayerMuted`), `start()` (→ `audioEngine.unlock()`), `listen(container)` (first gesture → `audioEngine.unlock()`; button click → `sound.cue("click")`), `dispose()` (remove its listeners, `sound.dispose()`).
- Its own mute state and ad subscription go away.

## Callers

- Remove the `this.audio.sound.tick();` line in `client/src/play/match.ts` and `client/src/play/schoolRun.ts`.
- `client/src/main.ts`: add `audioEngine.install(window);` once at module start-up, next to the other start-up calls. Nothing else in `main.ts`.
- Before finishing, `rg -n "sequencer|midiToHz|\.tick\(\)|isMuted|sound\.setMuted|sound\.resume|new Sound\(" client/src` and fix every hit inside the fence; report any outside it.

## Tests (`client/src/audio/audioEngine.test.ts`)

Fake `AudioContext` via `vi.stubGlobal` (record created contexts, gain `setTargetAtTime` calls, `resume`/`suspend` calls; `state` settable). Use `new AudioEngine()` per test, not the singleton. Cases: unlock builds once across two calls; `AudioContext` throwing → `buses` undefined, no throw; `onReady` before and after unlock, unsubscribe before unlock; mute ramps master to 0 and back; master built while muted starts at 0; `setPlayerMuted` persists (mock `../app/storage.ts`), notifies listeners, returns the notice; ad mute through a mocked `platform.onAdPlaying`; `install` unlocks on the first gesture only and unsubscribes everything; hidden suspends, visible resumes, both no-ops before unlock; `duckMusic` targets.

## Fence

`client/src/audio/audioEngine.ts`, `client/src/audio/audioEngine.test.ts`, `client/src/audio/sound.ts`, `client/src/audio/sequencer.ts` (delete), `client/src/audio/sequencer.test.ts` (delete), `client/src/play/gameAudio.ts`, the single `tick()` line in `match.ts` and `schoolRun.ts`, the single `install` line in `main.ts`. Any test elsewhere that fails because of these changes may be fixed (report each).

## Done check

```sh
cd <worktree>
timeout 600 npx vitest run --project client
timeout 600 npx tsc -p client --noEmit
timeout 600 npx eslint client/src/audio client/src/play/gameAudio.ts client/src/play/match.ts client/src/play/schoolRun.ts client/src/main.ts
npx prettier --check client/src/audio client/src/play/gameAudio.ts client/src/main.ts
```

Fix until all pass, at most 3 attempts per failure.
