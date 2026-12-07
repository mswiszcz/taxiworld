# Music system: songs, stings and a reactive mix

Date: 2026-12-07. Status: design, awaiting approval.

## Intent

Replace the procedural music loop with the soundtrack the user generated in Lyria (2000s British garage-rock revival, see [[Game Design Document#Audio]]). The music should behave the way it does in modern arcade racers: it sits under the car, so throttle, engine and tyres stay audible, and it reacts to what happens (air, crashes, the last ten seconds, results). Adding a song later must be one file plus one line.

## Goals

- One song plays per screen role: a menu song on home, garage and lobby; gameplay songs during a shift and the driving school.
- Songs carry on across screen changes inside the same role, and crossfade when the role changes.
- The last 10 seconds of a shift switch to a panic loop, with a sting on entry.
- Short stings mark shift start, time's up, a good or bad result and a lost fare.
- A reactive mix: music sits under the engine, muffles in the air and on crashes, lifts slightly on boost, and keeps the existing ducking for big cues.
- Music files download once and are then played from the player's device (IndexedDB), excluded from Poki cloud sync like the city packs.
- Adding a song: drop the file into `client/src/audio/music/` and add one entry to the catalogue.

## Non-goals

- The engine sound itself. It stays the two-oscillator synth. Sample-based engine loops (the real "NFS engine") are a separate project.
- A music volume slider or song picker in settings. Mute stays the only control.

## Menu mute (decided by the user)

Home, garage and lobby get a small speaker button in a corner that toggles the same saved mute setting (`taxiworld.muted`) as the in-match and driving-school settings. Mute state (player and ad) therefore moves out of the per-screen `GameAudio` into one app-wide owner next to the shared `AudioContext`, so every screen and the music player read and change one value. The button needs an accessible name and pressed state, and keyboard focus like the other menu buttons.

- Vertical layering or stems. Lyria gives full mixes only.
- A "new personal best" sting: the game has no personal-best tracking (not found in client or shared).

## Anti-goals

- Music that masks the engine, horn, ka-ching or tyre screech.
- Any music bytes on the critical path to first frame on Poki.
- Memory spikes on phones from holding full songs decoded.
- An audible restart of the menu song when the player moves between home, garage and lobby.

## Constraints

- Poki only (CrazyGames removed in `5a19f54b`). Initial load budget matters: music loads after the first frame.
- iOS Safari and Android Chrome must play every format used.
- Audio starts only after a user gesture; mute (player setting or an ad playing) silences music too. See `client/src/audio/mute.ts`, `client/src/play/gameAudio.ts`.
- Shifts are 90 seconds (`NEXT_SHIFT_SECONDS`, `shared/src/constants.ts`). A 2:30 song never finishes inside one shift.
- GDD rule: original music only, no sound-alikes. Files come only from the user's Lyria takes.

## How it works today

- `client/src/audio/sound.ts` owns an `AudioContext` with master → sfx/music buses, a synth engine and the procedural `Sequencer` (`sequencer.ts`), pumped by `Sound.tick()` from `match.ts` and `schoolRun.ts` render loops. `duck(seconds)` dips the music bus for horn, ka-ching, GO, slam and trail bonus.
- Each screen makes its own `GameAudio`/`Sound` and disposes it on teardown (match, school run, garage). Menus have no music.
- Screen switching is in `client/src/main.ts` (`mount`, `showLanding`, `joinParty`, `play`, school routes). The garage lives inside the landing screen. Results are an overlay inside the match (`match.ts` `showResults`, `ui/resultsCard.ts`).
- Hook points: GO in `presentation.ts` (`countdown`, `runCeremony`) and `schoolRun.ts` `showCountdown`; shift clock `self.timeLeft` read in `match.ts`, low-time threshold `LOW_TIME = 10` local in `ui/hud.ts`; `shiftOver` event in `match.ts` (fields include `grade`, skipped in party mode); `fareFailed` in `match.ts` (cues `"fail"`); poach in `match.ts` `onPoach`; drive state via `Sound.drive(EngineState)`; impacts and landing in `cabFeel.ts`; `spun` event in `match.ts`; boost via `feel.boostCues()`.
- City packs are cached in IndexedDB by `client/src/play/packCache.ts` under the `poki_ignore_` prefix.

## Approaches

|                    | A. Stream everything | B. Decode everything | C. Hybrid (chosen)               |
| ------------------ | -------------------- | -------------------- | -------------------------------- |
| Songs              | `<audio>` streamed   | full `AudioBuffer`   | `<audio>` streamed               |
| Stings, panic loop | streamed             | full `AudioBuffer`   | full `AudioBuffer`               |
| Memory             | lowest               | ~55 MB per 2:30 song | low (short clips only)           |
| Timing             | loose, loop gap      | sample-accurate      | sample-accurate where it matters |

The user picked **C**, plus caching on the player's device. Songs never need gapless loops because a song rotates to the next one instead of looping; the panic loop and stings do need exact timing and are short.

## Design

### Catalogue (`client/src/audio/tracks.ts`)

One typed list, the only place a song is registered. Files sit in `client/src/audio/music/` and are imported with Vite `?url`, so URLs are content-hashed and cache-busted by the build.

```ts
// shape, not final code
songs: [{ id: "theme-a", url, role: "shift", gain: 1 }, …]
panic: { url, loopStart, loopEnd, gain }
stings: { go, panicEnter, timeUp, goodResult, badResult, fareLost }: { url, gain }
```

`gain` evens out loudness between takes. Adding a song is one array entry.

### Music director (pure, `client/src/audio/musicDirector.ts`)

Takes the current game situation and returns what should be playing and how the mix should sit. No Web Audio in it, fully unit-tested in Node.

- Input: screen role (`menu` | `shift` | `school` | `results` | `silent`), shift time left, boosting, airborne, recent impact strength, spin, throttle and speed ratio, paused overlay.
- Output: wanted song role or panic, and mix targets (music gain multiplier, low-pass cutoff).
- Song choice: rotate within the role pool, never the same song twice in a row; each shift starts its song from 0:00.
- Panic: enter when `timeLeft <= 10`; leave only if a time bonus lifts it above 15 (hysteresis so a +Ns clock bonus near the line does not flap).
- The 10-second threshold becomes one shared client constant used by both `hud.ts` and the director (replaces the local `LOW_TIME`).

### Player (glue, `client/src/audio/musicPlayer.ts`)

One app-wide instance created in `main.ts`, so music survives screen mounts.

- Songs: two `HTMLAudioElement`s → `MediaElementAudioSourceNode` → per-deck gain, crossfading (about 1.5 s) between them. When a song ends, the director's next pick starts.
- Panic loop and stings: decoded `AudioBuffer`s played with `AudioBufferSourceNode` (`loop`, `loopStart`, `loopEnd` for panic). Entering panic: sting, then the panic loop crossfades in over the song.
- Mix chain: decks and panic → music low-pass filter → music gain → master. Targets from the director are applied with `setTargetAtTime`, never stepped.
- Mute and ad mute apply to music through the same master path as effects.

### One `AudioContext` for the app

The player needs a context that outlives screens. **Call:** create one app-wide `AudioContext` on the first user gesture; `Sound` receives it instead of creating its own, and its `dispose` disconnects its nodes instead of closing the context. The existing `duck()` then acts on the shared music bus, so horn, ka-ching, GO and slam keep ducking the songs.

### Reactive mix (the "modulation")

All values are starting points to tune by ear on the remote box captures and in play.

| Situation                | Music does                             | Starting value                                    |
| ------------------------ | -------------------------------------- | ------------------------------------------------- |
| Base level               | sits under the engine                  | music bus roughly −6 dB below today's engine peak |
| Throttle × speed high    | dips slightly, like a sidechain        | up to −3 dB, smoothed ~0.3 s                      |
| Airborne                 | low-pass sweeps down, opens on landing | 800 Hz in air, 20 kHz on ground                   |
| Impact above a threshold | short low-pass and volume dip          | 1.2 kHz, −4 dB, 0.4 s                             |
| Spin-out (`spun`)        | same as impact, longer                 | 0.9 s                                             |
| Boost / nitro            | small lift                             | +1.5 dB                                           |
| Pause menu over a match  | muffled                                | 1.5 kHz                                           |
| Existing cue ducking     | unchanged                              | `DUCKED` in `sound.ts`                            |

### Event map

| Moment                                     | Music                                                                   |
| ------------------------------------------ | ----------------------------------------------------------------------- |
| Home / garage / lobby                      | menu song (`garage` take)                                               |
| GO (shift and driving school)              | `go` sting, shift song starts from 0:00                                 |
| Last 10 s of a shift                       | `panicEnter` sting, then panic loop                                     |
| Time's up (`shiftOver`)                    | panic stops, `timeUp` sting                                             |
| Results: good / bad grade                  | `goodResult` or `badResult` sting, then silence until the player leaves |
| Fare lost (`fareFailed`) and being poached | `fareLost` sting on the music bus (the synth `"fail"` cue stays)        |
| Leaving results                            | menu song                                                               |

Party mode skips the `shiftOver` results path today; the builder checks how a party shift ends and applies time's up and results there too.

### Sting and loop sources

From the user's choices ("go for alternatives"), cut from the takes in the repo-root `music/` folder:

| Sting        | Source clip                                                      |
| ------------ | ---------------------------------------------------------------- |
| `go`         | `Urgent British Garage-Rock Instrumental.mp3` 0:00–0:04          |
| `panicEnter` | `Urgent…` stop near 2:19 (clip 2:17–2:20)                        |
| `timeUp`     | `British Garage-Rock Instrumental-172.mp3` stop near 1:04        |
| `goodResult` | `…-172.mp3` stop near 0:33                                       |
| `badResult`  | `B-British Indie Garage Rock Instrumental.mp3` ending (fade-out) |
| `fareLost`   | `GARAGE-British Indie Rock Style Guide.mp3` stop near 1:00       |
| panic loop   | `Urgent…` 1:30–1:54, trimmed to whole bars                       |

Songs: `theme-a` = `British Garage-Rock Instrumental-172.mp3`, `theme-b` = `B-British Indie Garage Rock Instrumental.mp3` (both `shift`), `garage` = `GARAGE-British Indie Rock Style Guide.mp3` (`menu`).

All files re-encoded to 128 kbps MP3 (plays everywhere; songs ~2.4 MB each), stings trimmed with short fades. A small script under `tools/` records the source file and cut points of every clip so cuts can be redone.

### Cache (`client/src/audio/musicCache.ts`)

- IndexedDB database `poki_ignore_taxiworld_music`, `Blob` values keyed by the hashed asset URL. Keys not in the current catalogue are deleted on open.
- Songs: play from an object URL of the cached blob; on a miss, play the network URL and store the blob in the background.
- Stings and panic: decode from the cached bytes.
- Preload order after first frame, when idle: stings and panic, the menu song, then shift songs. Missing audio never blocks play: the cue is skipped.
- `packCache.ts` holds IndexedDB helpers that this would duplicate; extracting a shared helper is the builder's call (this is the second user).

### Removed

`client/src/audio/sequencer.ts`, its test, `Sound.tick()`, `playNote` and the `TEMPO`/sequencer wiring in `sound.ts`, and the `tick()` calls in `match.ts` and `schoolRun.ts`.

## Testing

- `musicDirector`: role → song, rotation without repeats, panic entry at 10 and hysteresis at 15, results by grade, mix targets for air, impact, spin, boost, pause, throttle.
- `musicCache`: hit, miss then store, stale key cleanup, IndexedDB unavailable (fallback to network, no throw).
- Player glue gets no unit tests; it is verified on the remote box with a capture run (`docs/superpowers/ledger/briefs/remote-browser.md`) and by the user listening in play.

## Docs

- `docs/architecture/Client.md`: audio row and a Music section.
- `docs/gdd/Game Feel.md#Audio`: the reactive mix table.
- `docs/gdd/Game Design Document.md#Audio`: link to a new `docs/audio/Music Direction.md` holding the Lyria prompts, references, rejected styles and the copyright checks.
- `docs/architecture/Instant Load.md`: the music cache and preload order.

## Calls made after the builder check

Marked as the designer's calls, open to correction by the user.

- **Source takes stay out of git.** The Lyria takes in the repo-root `music/` folder (about 36 MB) are not committed; `music/` is git-ignored. Only the encoded 128 kbps clips in `client/src/audio/music/` are committed. The cut script takes the source folder as an argument and records each clip's source file name and cut times, so a cut can be redone from the user's local copy.
- **A song pool with one song repeats by crossfade.** When the only song in a role ends, it crossfades into its own start using the second deck (same 1.5 s crossfade as a song change), so the restart is never a hard gap. Rotation without repeats applies once a pool has two or more songs.
- **Mid-song stings duck the song.** A sting while a song plays (fare lost, poached) uses the existing `duck()` for the sting's length. At GO the sting plays first and the shift song starts as the sting ends.
- **Driving school gets the song, the GO sting and a result sting only.** No panic loop, time's up or fare-lost sting. Lesson results with 2 or 3 stars play `goodResult`, fewer play `badResult`.
- **`British Indie Garage Rock Sting.mp3` is not used.** The user judged it unusable (Lyria filled 30 s with music); the stings are cut from the songs instead.

## Left to the builder

- Exact component names, file layout inside `client/src/audio/`, crossfade curves.
- Whether to extract IndexedDB helpers shared with `packCache.ts`.
- How party mode ends a shift, and wiring time's up and results there.
- Grade thresholds for good versus bad (read from the grade scale in `shared`).
