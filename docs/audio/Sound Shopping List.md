---
title: Sound Shopping List
tags:
  - audio
---

# Sound Shopping List

Every sound effect the game needs, and what to buy or make for each. Use it to judge a sound pack before purchase.

Music is recorded ([[Music Direction]]). Recorded effects from the free GDC 2023 bundle are cut into `client/src/audio/sfx/` and play wherever a clip exists ([[#Wired in]]); the rest is still synthesised in `client/src/audio/sound.ts` and `client/src/audio/bark.ts`. The synthesised UI sounds clash with the live-band soundtrack, so they are replaced by recordings too, not retuned.

## Rule

Each sound is a real recording: a real car, a real object, or a real band hit. No synth bleeps. Pitch steps, layering and RPM blending stay in code.

## Car

| Sound               | Game event                                      | What to get                                                                              |
| ------------------- | ----------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Engine              | `Sound.drive`, follows speed, throttle and gear | Ordinary sedan or cab: steady loops at idle, low, mid and high RPM, on-load and off-load |
| Drift screech       | Drifting on the ground                          | Car tyre on tarmac skid loops, plus start and release                                    |
| Nitro               | `whoosh` cue on ignition                        | Turbo or exhaust whoosh, flame burst                                                     |
| Landing             | `thud` after a jump                             | Suspension bottoming out, body thud                                                      |
| Wall, bump, spin    | `impact` kinds `wall`, `bump`, `spin`           | Car impacts at light, medium and heavy strength, metal scrapes                           |
| Splash              | `impact` kind `splash`                          | Car driving into water                                                                   |
| Horn                | `horn` cue, 7 garage variants (`HORN_VARIANTS`) | 7 real horns: classic car, bugle, duck call, bus, foghorn, chime, tuk-tuk                |
| Passenger in or out | `doorOpen` on pickup, `doorClose` on dropoff    | Car door open, close, slam                                                               |

## World

| Sound         | Game event                              | What to get                  |
| ------------- | --------------------------------------- | ---------------------------- |
| Smashed props | `crunch` kinds `wood`, `glass`, `metal` | Wood, glass and metal debris |
| Dog           | `bark`                                  | Real dog barks               |

## UI and feedback

| Sound                  | Game event                   | What to get                                           |
| ---------------------- | ---------------------------- | ----------------------------------------------------- |
| Fare paid              | `kaching`                    | Mechanical cash register                              |
| Coin pickup and streak | `coin`, rising pitch in code | Real coins                                            |
| Trail bonus            | `trailBonus`                 | Coin pile or jackpot spill                            |
| Timer tick             | `tick`                       | Mechanical taxi meter or clock click                  |
| Countdown              | `beep`, `go`                 | Drum hits or guitar stabs, cut from our songs         |
| Time up                | `slam`                       | Full band hit, cut from our songs                     |
| Fail                   | `fail`                       | Muted guitar scrape, cut from our songs               |
| Notifications          | `blip` at several pitches    | Short drum hits, cowbell, rimshot, cut from our songs |
| Button click           | `click`                      | Mechanical switch or typewriter key                   |

The band sounds (countdown, time up, fail, notifications) are cut from our own Lyria songs, like the music stings ([[Music Direction#Cut table]]). Everything else comes from a bought pack.

## Candidate set

Researched 2026-12-08. Not bought yet. Prices exclude VAT.

| Pack                                                                                                                                                                                           | Price  | Covers                                                                                                                                                                |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Universal Sound FX](https://imphenzia.itch.io/universal-sound-fx) (Imphenzia, itch.io)                                                                                                        | $39.95 | 28 tyre skid loops, 9 horns, doors, glass, wood and metal debris, dogs, cash register, coins, slot-machine coin spill, clock ticks, switches, splashes, metal scrapes |
| [IndieSFX S017C Car Sounds](https://indiesfx.itch.io/indiesfx-s017c)                                                                                                                           | $10    | Car crashes medium and heavy, bumps, landing, 5 horns, doors, slide to stop                                                                                           |
| [Skril Japanese i4 Engine](https://www.fab.com/listings/e99fb2b4-208e-4219-848b-322b830abc6a) or [2.5L German Diesel](https://www.fab.com/listings/49429c91-ab0b-4cbd-8d00-4d8890082132) (Fab) | ~$11   | Engine: on-load and off-load loops across 7 RPM bands, interior and exterior; the diesel also has turbo and tyre samples                                              |
| [Sonniss GDC bundles](https://sonniss.com/gameaudiogdc)                                                                                                                                        | free   | Antique cash register, typewriter, coins, real named-car horns and doors, skids, car destruction                                                                      |
| [Freesound taximeter](https://freesound.org/people/alexdarek/sounds/701642/)                                                                                                                   | free   | Real mechanical taxi meter; CC BY 4.0, needs a credit                                                                                                                 |

Total about $61. Optional: Skril Turbo Sounds (~$13) for the nitro.

Gaps:

- Car into water: no recording exists in any of these. Layer a big splash with a crash.
- Car body scraping along a wall: only generic metal scrapes. Pole Position "Car Debris, Impacts & Crashes" ($149 on sale) is the real fix.
- Skid start and release: no separate files. Build them from loop fades and IndieSFX `SlideToStop`.

Licences: all allow commercial games and reuse in other projects, no attribution except Freesound CC BY. All forbid reselling the raw files and AI training. Buy Skril packs on Fab, not the Unity store, where they are per-seat.

## GDC 2023 bundle match

The free Sonniss GDC 2023 bundle, 855 files, unpacked locally to `~/Downloads/sfx/GDC2023` (checked against the published tracklist 2026-12-08). Each library holds only a few teaser files. Matched by file name and length; nothing auditioned yet.

| Need             | Best candidates (folder / file, length)                                                                                                                                                                                                                                                      |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Engine           | Ford Crown Victoria `t6 ONBRD STEADY RPMS` (224 s), Volvo V70 `t5 STEADY RPMS` (258 s), Honda S2000 `t6 STEADY RPMS` (286 s), Chevrolet Cruze `Idle 2000RPM 3000RPM 4000RPM Exterior` (218 s), Crown Victoria `t11 EXT IDLE` (73 s). Long takes to cut into loops; on-load only, no off-load |
| Drift screech    | None. Only a tram screech and a sprint car tyre squeak                                                                                                                                                                                                                                       |
| Nitro            | Whooshes: JSE Transition Whooshes (`Whoosh Short 06`, `Whoosh Low 07`), InspectorJ `Whooshing_Low_Double`, Chef Audio `Whoosh_03`                                                                                                                                                            |
| Landing          | None                                                                                                                                                                                                                                                                                         |
| Wall, bump, spin | Pole Position Bumper Cars `t4 EXT IMPACTS` (107 s of hits), Bluezone `demolisher_metal_impact_002`, InspectorJ chains dropping                                                                                                                                                               |
| Splash           | Gladestock `projectile splash 004` (2.5 s), Rogue Waves water splash (3.6 s)                                                                                                                                                                                                                 |
| Horn             | Crown Victoria `t12 Horn Various Distant` (35 s), Dodge Viper `t8 Horn Various` (44 s), Yamaha Kodiak horn, horns inside Golf Diesel `t2` and DB9 `t2`/`t8` drive takes                                                                                                                      |
| Car door         | Opel Zafira driver's door (27 s), Kia Niro door from outside (52 s), VW Golf back door (28 s), Ferrari doors (12 s), Citroen C2 trunk                                                                                                                                                        |
| Glass            | Bluezone Broken Glass: 3 breaks (0.6–1.4 s)                                                                                                                                                                                                                                                  |
| Wood             | Eneas Mentzel `scrap wood falling` (2.6 s), Bluezone `forest_wood_log_debris_falling` (1.6 s)                                                                                                                                                                                                |
| Metal            | Bluezone metal impact, JSE `Debris Falling On Ceramic Roof Tile With Metal Trash`                                                                                                                                                                                                            |
| Dog              | None. Only distant howling inside an ambience                                                                                                                                                                                                                                                |
| Cash register    | None                                                                                                                                                                                                                                                                                         |
| Coins            | CB Sound Design Coins: `coins_9`, `handling_coins_7`, `many_coins_12`                                                                                                                                                                                                                        |
| Coin spill       | `falling_coins_rotation_1` (1.3 s)                                                                                                                                                                                                                                                           |
| Meter tick       | InspectorJ Clocks `Clock-07_Ticking_Single` (1 s) and two tick loops, JSE pocket watch ticking (96 s)                                                                                                                                                                                        |
| Button click     | Olivetti typewriter (3 takes), Sonic Bat typewriter, SanojSounds switch, Sonic Bat plastic knob, Golf Diesel fan dial                                                                                                                                                                        |

Still missing after 2023: drift screech, landing, dog, cash register, and a proper car crash. The 2018–2020 bundles cover skids, crashes, dogs and an antique register.

## GDC 2023 import

> [!warning]
> Nobody has listened to these clips yet. The cut points and gains were picked by analysis alone. They are wired into the game; listen in game before relying on them.

### Imported

| Need         | Status                                                          | Clips                                                                                                                                                  |
| ------------ | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Engine       | Partly done: on-load only, no off-load                          | `engine-idle`, `engine-low`, `engine-mid`, `engine-high` (Chevrolet Cruze, exterior); `engine-cv-low`, `engine-cv-high` (Ford Crown Victoria, onboard) |
| Nitro        | Done, but cinematic whooshes, not a turbo                       | `whoosh-nitro-1` to `-3`                                                                                                                               |
| Wall, bump   | Partly done: bumper-car hits, no car body crash or metal scrape | `impact-wall-1`, `-2`, `impact-bump-1` to `-3`                                                                                                         |
| Spin         | Missing                                                         | —                                                                                                                                                      |
| Splash       | Partly done: water splashes, not a car going in                 | `splash-1`, `-2`                                                                                                                                       |
| Horn         | 3 of the 7 `HORN_VARIANTS`                                      | `horn-1` (Dodge Viper), `horn-2` (Crown Victoria, distant), `horn-3` (Yamaha Kodiak ATV)                                                               |
| Car door     | Done                                                            | `door-open-1`, `-2`, `door-close-1`, `-2` (Opel Zafira driver's door)                                                                                  |
| Glass        | Done                                                            | `crunch-glass-1` to `-3`                                                                                                                               |
| Wood         | Done                                                            | `crunch-wood-1`, `-2`                                                                                                                                  |
| Metal        | Done                                                            | `crunch-metal-1`                                                                                                                                       |
| Coins        | Done                                                            | `coin-1` to `-3`                                                                                                                                       |
| Coin spill   | Done                                                            | `trail-bonus`                                                                                                                                          |
| Meter tick   | Done, but a clock, not a taxi meter                             | `tick`                                                                                                                                                 |
| Button click | Done                                                            | `click-1` (typewriter key), `click-2` (switch), `click-3` (light switch)                                                                               |

### Wired in

`client/src/audio/sfx.ts` lists the clips per event with each clip's measured LUFS. The level per event and the trim live in `client/src/audio/mix.json`, tuned in game with the dev mixer ([[Client#Dev panel]]). See [[Client#Sound effects]] for loading, fallback and the engine crossfade.

| Event                                     | Plays                                                                    |
| ----------------------------------------- | ------------------------------------------------------------------------ |
| Engine (`drive`)                          | `engine-idle`, `-low`, `-mid`, `-high`, crossfaded by RPM                |
| Nitro (`whoosh` cue)                      | `whoosh-nitro-1` to `-3`                                                 |
| `impact` `wall`, `bump`, `splash`         | `impact-wall-*`, `impact-bump-*`, `splash-*`                             |
| `crunch` `glass`, `wood`, `metal`         | `crunch-glass-*`, `crunch-wood-*`, `crunch-metal-1`                      |
| `coin`                                    | `coin-1` to `-3`, pitch rising 6 % per streak step (8 steps at most)     |
| `trailBonus`                              | `trail-bonus`                                                            |
| `tick` cue                                | `tick`                                                                   |
| `click` cue                               | `click-1` to `-3`                                                        |
| `horn` cue, variant `classic`             | `horn-1`                                                                 |
| Pickup, dropoff (match and school lesson) | `door-open-*` (new `doorOpen` cue), `door-close-*` (new `doorClose` cue) |

Still synthesised: drift screech, landing `thud`, `impact` `spin`, the `kaching`, `fail`, `beep`, `go` and `slam` cues, `blip`, the dog bark, and the six horn variants other than `classic`.

Not used yet: `horn-2`, `horn-3` (no horn variant maps to them), `engine-cv-low`, `engine-cv-high` (Crown Victoria loops; the engine uses the Cruze set only).

Per-clip gain is `10^((level + trim − clip LUFS) / 20)`. `level` is the event's entry in `mix.json` (`sfx`), `trim` is `clips.trim` = `0 dB` (crest-clamped active levels in `sfx.ts` make the old `-10 dB` global trim unnecessary). Seed values in `mix.json`:

| Level (dB) | Events                  |
| ---------- | ----------------------- |
| -18        | `doorClose`             |
| -20        | `coin`, `trailBonus`    |
| -21        | `doorOpen`              |
| -22        | `splash`                |
| -23        | `wall`, `whoosh`        |
| -24        | `bump`, `horn`          |
| -25        | `glass`, `wood`, `tick` |
| -26        | `metal`                 |
| -28        | `click`                 |
| -31        | `engine`                |

Impacts and crunches also scale by their strength, as the synth did. Each crunch plays at a random pitch within ±15 %, so a single clip does not repeat audibly, and prop smashes are throttled per material (`0.08 s` cooldown) while server-synced smashables (`stall`, `bin`, `bollard`, `cone`, `barrier`) also fire crunch audio. Remote cab and traffic collisions (including knocked traffic pileups) play spatialized `bump` impacts via `client/src/audio/spatial.ts` (quadratic rolloff to `50 m`, subtle stereo pan, distance low-pass, `0.15 s` cooldown, no camera shake or music ducking). Balance by ear in the dev mixer, or edit `mix.json` directly. A synth fallback of a recorded event moves with its level: it plays at its built-in volume at the level in the table above (`FALLBACK_LEVEL` in `sound.ts`), louder or softer by the same dB as the level moves. Synth-only events (screech, thud, spin, kaching, beep, go, slam, fail, blip, bark) are 0 dB = their built-in volume.

### Cut table

`tools/sfx/cut_sfx.py` holds the cut table (`CUTS`). Run it with `python3 -I tools/sfx/cut_sfx.py [source-folder] [output-folder]`. The defaults are `~/Downloads/sfx/GDC2023` and `client/src/audio/sfx/`. The script is idempotent: a second run writes the same bytes.

- Every clip is mono, encoded as MP3 at 128 kbps and 44.1 kHz. This matches the music settings except for the channel count: the sources are mono or close-miked, and mono halves the size.
- Every clip is levelled to -16 LUFS integrated, with true peak capped at -1 dBTP. Most one-shots hit the cap first and come out quieter. Because padding 1 s of silence makes short percussive transients read artificially quiet in integrated LUFS, `cut_sfx.py` computes `effective_loudness_db` for one-shots (`max(active_rms_db, peak_db - 12 dB)` over 10 ms frames gated at `-24 dB` below peak) and `sfx.ts` stores that level so variants balance consistently without boosting past `0 dBFS`. Engine loops keep integrated LUFS.
- One-shots get a 5 ms fade-in and a fade-out over the last 30 % of the clip, capped at 0.3 s.
- Engine loops are made seamless in the file. The script reads 0.1 s of source before the cut. It trims up to 0.05 s off the end so that the end lines up in phase with that pre-roll, then crossfades the end into the pre-roll. The crossfade law follows how well the two match: linear when they match, equal-power when they do not. 0.05 s of the loop is copied before and after it. Play the loop between `loopStart` and `loopEnd`. Any decoder delay up to 0.05 s still lands inside the copies, so the seam stays clean even when a browser does not trim the MP3 encoder delay.
- Match is the correlation between the loop end and the pre-roll (1 = same waveform). A low match means the take is noisy or drifts in pitch, so the crossfade blends noise rather than lining up cycles. The script flags a match under 0.9.

RPM is estimated from the firing frequency, the strongest steady low harmonic in the spectrogram and autocorrelation. A four-cylinder fires at RPM / 30 Hz, a V8 at RPM / 15 Hz.

Folder and file names are shortened in the table; `CUTS` holds the full paths. PPP = Pole Position Production, JSE = Justsoundeffects.

| Clip                 | Source (folder / file)                                                                            | From (s) | To (s) | Loop        | LUFS  | Notes                                                                          |
| -------------------- | ------------------------------------------------------------------------------------------------- | -------- | ------ | ----------- | ----- | ------------------------------------------------------------------------------ |
| `engine-idle.mp3`    | Sonic Bat - Vehicle Essentials / `SBve_Chevrolet Cruze Idle 2000RPM 3000RPM 4000RPM 002 Exterior` | 8.0      | 11.0   | 0.050–3.010 | -21.2 | 27.3 Hz, about 820 rpm. Quiet take, +25 dB gain, peak-capped. Match 0.54       |
| `engine-low.mp3`     | same Cruze take                                                                                   | 40.0     | 43.0   | 0.050–3.016 | -16.4 | 71.4 Hz, about 2140 rpm. Match 0.76                                            |
| `engine-mid.mp3`     | same Cruze take                                                                                   | 62.0     | 65.0   | 0.050–3.006 | -16.5 | 102.9 Hz, about 3090 rpm. Match 0.92                                           |
| `engine-high.mp3`    | same Cruze take                                                                                   | 78.0     | 81.0   | 0.050–3.047 | -16.5 | 128 Hz, about 3840 rpm. Match 0.92                                             |
| `engine-cv-low.mp3`  | PPP Ford Crown Victoria 2007 / `t6 - ONBRD - STEADY RPMS - Drive - ENGINE - Left`                 | 42.3     | 44.6   | 0.050–2.304 | -16.5 | About 89 Hz, about 1340 rpm. Level falls about 2 dB across the cut. Match 0.28 |
| `engine-cv-high.mp3` | same Crown Victoria take                                                                          | 82.0     | 85.0   | 0.050–3.016 | -16.4 | About 178 Hz, about 2670 rpm. Road noise. Match 0.51                           |
| `whoosh-nitro-1.mp3` | Marek Klemczak - ARTA Cinematic Sound FX Pack / `WHSH_Whoosh_Chef Audio_Cinematic Sound FX_03`    | 0.05     | 1.4    | no          | -20.4 |                                                                                |
| `whoosh-nitro-2.mp3` | JSE Transition Whooshes Vol. 1 / `WHSH_Whoosh Short 06`                                           | 0.05     | 0.8    | no          | -18.8 | First of five whooshes in the take                                             |
| `whoosh-nitro-3.mp3` | JSE Transition Whooshes Vol. 1 / `WHSH_Whoosh Low 07`                                             | 6.85     | 8.95   | no          | -17.2 | Loudest of five                                                                |
| `impact-wall-1.mp3`  | PPP Bumper Cars / `t4 - EXT - IMPACTS - Start Maneuvers Hit Stop Various`                         | 64.69    | 65.5   | no          | -22.1 | Strongest hit in the take. Motor hum about 30 dB under the hit                 |
| `impact-wall-2.mp3`  | same bumper-car take                                                                              | 26.07    | 26.9   | no          | -28.1 | Hum about 19 dB under the hit                                                  |
| `impact-bump-1.mp3`  | same bumper-car take                                                                              | 33.61    | 34.4   | no          | -27.9 | Hum about 20 dB under the hit                                                  |
| `impact-bump-2.mp3`  | same bumper-car take                                                                              | 44.41    | 45.2   | no          | -23.3 | Hum about 21 dB under the hit                                                  |
| `impact-bump-3.mp3`  | same bumper-car take                                                                              | 76.88    | 77.6   | no          | -16.9 | Small knock, then the main hit 0.2 s in                                        |
| `splash-1.mp3`       | Gladestock Studios - Naval Warfare / `GS projectile splash 004`                                   | 0.12     | 2.45   | no          | -23.7 |                                                                                |
| `splash-2.mp3`       | Rogue Waves - Druid Magic / `MAGElem_Water Spell Splash Attack Medium 2`                          | 1.4      | 3.3    | no          | -21.3 | A designed magic splash                                                        |
| `horn-1.mp3`         | PPP Dodge Viper GTS V10 Race Engine 2014 / `t8 - VAR SFX - Horn Various`                          | 0.75     | 1.55   | no          | -16.4 | First single press                                                             |
| `horn-2.mp3`         | PPP Ford Crown Victoria 2007 / `t12 - VAR SFX - Horn Various Distant`                             | 2.3      | 3.9    | no          | -16.4 | Distant, +29 dB gain, low hum about 24 dB under the horn                       |
| `horn-3.mp3`         | PPP Yamaha Kodiak EPS Grizzly 2019 / `t10 - VAR SFX - Horn`                                       | 6.4      | 7.4    | no          | -16.5 | Small ATV horn                                                                 |
| `door-open-1.mp3`    | JSE Doors / `VEHDoor-INT_Opel Zafira Open Close Drivers Door`                                     | 0.4      | 1.3    | no          | -23.2 | Handle, then the latch at 0.4 s in                                             |
| `door-close-1.mp3`   | same Zafira take                                                                                  | 2.35     | 3.0    | no          | -19.3 |                                                                                |
| `door-open-2.mp3`    | same Zafira take                                                                                  | 3.95     | 4.7    | no          | -23.2 |                                                                                |
| `door-close-2.mp3`   | same Zafira take                                                                                  | 5.9      | 6.55   | no          | -20.6 |                                                                                |
| `crunch-glass-1.mp3` | BluezoneCorp - Broken Glass / `Bluezone_BC0274_glass_impact_break_002`                            | 0.15     | 1.0    | no          | -20.2 |                                                                                |
| `crunch-glass-2.mp3` | BluezoneCorp - Broken Glass / `Bluezone_BC0274_glass_impact_break_falling_debris_004`             | 0        | 1.38   | no          | -16.4 |                                                                                |
| `crunch-glass-3.mp3` | BluezoneCorp - Broken Glass / `Bluezone_BC0274_glass_impact_break_small_014`                      | 0.3      | 0.6    | no          | -23.4 |                                                                                |
| `crunch-wood-1.mp3`  | BluezoneCorp - Forest Textures / `Bluezone_BC0279_forest_wood_log_debris_falling_3_007`           | 0.2      | 1.61   | no          | -17.4 |                                                                                |
| `crunch-wood-2.mp3`  | Eneas Mentzel - Debris & Rubble / `DESTRCrsh_scrap wood falling interior perspective_05`          | 1.79     | 2.62   | no          | -25.9 | The last and loudest crash of the take                                         |
| `crunch-metal-1.mp3` | BluezoneCorp - Demolisher - Robot / `Bluezone_BC0290_demolisher_metal_impact_002`                 | 0.05     | 1.1    | no          | -17.2 |                                                                                |
| `coin-1.mp3`         | CB Sound Design - Essential Sounds Vol.01 Coins / `coins_9`                                       | 0.03     | 0.45   | no          | -25.6 | First hit and its jingle                                                       |
| `coin-2.mp3`         | same library / `handling_coins_7`                                                                 | 0.03     | 0.5    | no          | -27.3 |                                                                                |
| `coin-3.mp3`         | same library / `many_coins_12`                                                                    | 0.03     | 0.5    | no          | -21.5 |                                                                                |
| `trail-bonus.mp3`    | same library / `falling_coins_rotation_1`                                                         | 0.03     | 1.34   | no          | -32.8 | A loud first hit, then quiet spinning coins                                    |
| `tick.mp3`           | InspectorJ - Essentials 02 Clocks / `CLOCKTick_InsJ_Clock-07_Ticking_Single-01`                   | 0.04     | 0.3    | no          | -24.7 |                                                                                |
| `click-1.mp3`        | Sonic Bat - Turning The Page / `SBttp_Typewriter 001`                                             | 20.07    | 20.25  | no          | -29.3 | The cleanest key strike in the take                                            |
| `click-2.mp3`        | SanojSounds - Essentials Vol.1 / `MECHSwtch_OscillatorSwitchContactMic`                           | 0.09     | 0.3    | no          | -24.1 |                                                                                |
| `click-3.mp3`        | PPP Textron Alterra 500 2017 / `t8 - VAR SFX - Light Switch`                                      | 1.67     | 1.9    | no          | -28.9 |                                                                                |

All 39 clips total about 790 KB.

How the cut points were found:

- One-shots: onsets found as peaks in a 10 ms energy envelope of the signal high-passed at 1 kHz, keeping the strongest peaks at least 0.25–0.4 s apart. Each cut starts 0.03–0.05 s before the peak and ends where the hit has decayed about 25 dB. Waveform pictures of the results were checked.
- Horns: presses found as runs of the envelope above the take's noise floor, cross-checked against spectrograms.
- Doors: the Zafira take alternates two kinds of event. A short, sharp one, preceded by a handle click, is taken as the open. A longer one that rings for 0.2–0.3 s is taken as the close. Open and close come from the order of events in the take, so check them by ear.
- Engines: the firing frequency was tracked in 1–2 s windows. Cuts sit in the steadiest stretch of pitch and level.

Least certain, listen to these first: `engine-cv-low` (weak match, level drift), `engine-idle` (quiet take, noise lifted by +25 dB), `horn-2` (distant, hum lifted), the bumper-car impacts (motor hum, and a bumper car is not a taxi), the door open/close labels, and `trail-bonus` (quiet after the first hit).

### Rejected candidates

- `crunch-metal-2` (metal trash on roof tile) and `crunch-metal-3` (chains dropping): removed after the in-game listen on 2026-12-08. They rattled like a purse, not a hit.
- Aston Martin DB9 `t8` horn: the horn sits only 16 dB over the engine and road noise inside the car. The pure tones at 1, 2 and 3 kHz in the same take are a warning chime, not a horn.
- Horns inside VW Golf Diesel `t2`, Volvo V70 `t3` and Polaris `t3` drive takes: masked by the engine or mixed into a fast pass-by.
- Ford Crown Victoria `t6` from 20 to 40 s: the engine is quiet under road noise and has no steady pitch.

### Still missing

| Need                                                  | Where to get it                                                                      |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Drift screech, skid start and release                 | Universal Sound FX (28 tyre skid loops), GDC 2018–2020 bundles                       |
| Landing thud                                          | IndieSFX S017C                                                                       |
| Heavy car crash, car body impacts, metal scrape       | IndieSFX S017C, GDC 2018–2020 bundles, Pole Position "Car Debris, Impacts & Crashes" |
| Spin impact                                           | Same as heavy crash                                                                  |
| Off-load engine loops                                 | Skril Japanese i4 or 2.5L German Diesel                                              |
| Car into water                                        | No recording found; layer `splash-1` with a crash                                    |
| Horns 4–7                                             | Universal Sound FX (9 horns), IndieSFX S017C (5 horns)                               |
| Dog                                                   | Universal Sound FX, GDC 2018–2020 bundles                                            |
| Cash register                                         | Universal Sound FX, antique register in the GDC 2018–2020 bundles                    |
| Taxi meter tick                                       | Freesound taximeter (CC BY 4.0, needs a credit)                                      |
| Band sounds (countdown, time up, fail, notifications) | Cut from our own songs ([[Music Direction#Cut table]])                               |

Source WAVs stay outside the repo; the Sonniss licence forbids redistributing the raw files. Only the encoded clips are committed.

## ElevenLabs SFX & Cab-Radio Announcer pipeline

`tools/sfx/elevenlabs_sfx.py` generates cohesive exterior arcade SFX (`eleven_text_to_sound_v3` for one-shots, `eleven_text_to_sound_v2` with `loop=True` for drift tyre screech) and a synthetic London cab-radio announcer (`eleven_multilingual_ttv_v2` voice design + `eleven_multilingual_v2` TTS, processed with bandpass `380–3200 Hz`, compression, and soft clipping) into untracked `sfx-raw/`, builds levelled mono MP3s into `client/src/audio/sfx/`, and updates `client/src/audio/sfxLevels.json`. Any unbuilt slot falls back cleanly to the existing clip or synth in `sound.ts`.

Workflow (requires `ELEVENLABS_API_KEY` in env or `.env`):

1. `python3 tools/sfx/elevenlabs_sfx.py --dry-run` — inspect all specs and credit estimate.
2. `python3 tools/sfx/elevenlabs_sfx.py sfx --takes 2` — generate SFX takes.
3. `python3 tools/sfx/elevenlabs_sfx.py voice-design`, audition `sfx-raw/voice-previews/preview-*.mp3`, run `voice-save <1|2|3>`, then `announcer --takes 2`.
4. `python3 tools/sfx/elevenlabs_sfx.py audition` — open `sfx-raw/audition.html`, record winning filenames in `sfx-raw/picks.json`, then run `python3 tools/sfx/elevenlabs_sfx.py build`.

### Gameplay Foley, Drive Loops & Quick-Chat Emotes Pack (2026-12-11)

36 additional levelled mono clips were auditioned and built into `client/src/audio/sfx/` (metadata in `client/src/audio/sfxLevels.json`, mix entries in `client/src/audio/mix.json`):

- **Continuous drive loops (`Sound.drive`, seamless `0.05–3.05 s`):**
  - `nitro-burn.mp3` (`nitroBurnLoop`) — sustained afterburner flame loop routed to the `engine` bus while boosting, scaling playback rate and low-pass cutoff with speed; followed by `turbo-bov.mp3` on release.
  - `wind-rush.mp3` (`windRushLoop`) — high-speed (> 55 % top speed) and airborne wind bed.
  - `wet-spray.mp3` (`wetSprayLoop`) — wet tarmac tyre spray driven by active mood `wetness`, speed, and drift slip.
- **Gameplay foley one-shots:** `close-shave.mp3` (stereo-panned near-miss whoosh), `turbo-bov.mp3` (boost release hiss), `nitro-empty.mp3` (empty-tank valve sputter), `traffic-honk.mp3` (rate-limited spatialized traffic honk on hits and near-misses), `combo-fire.mp3` / `combo-overdrive.mp3` / `combo-unstoppable.mp3` (tier-entry combo ignitions at `×5`, `×8`, `×11+`; Warm `×2–×4` is silent), `combo-break.mp3` (shattered combo sting), `heavy-slam.mp3` (`slam` cue), `poach-steal.mp3` (poach stinger), `pinball-boing.mp3` (pinball bounce), `electric-zap.mp3` (Drift Storm activation & arc hits).
- **24 Quick-Chat emote clips (`EMOTE_SFX`):** dedicated `emote-<id>.mp3` for every `QuickChatId` (full volume for self, spatialized up to `65 m` for rivals/bots).
- **WebAudio tonal UI cues:** clean procedural synthesis in `sound.ts` for rising 3-2-1 countdown gantry pips (`beep`) and major-chord `go`, cyan/gold `driftTier(1 | 2)` lock cues, `nitroReady()` double sparkle chirp, and descending two-step `fail` dip.

## Rejected packs

- Sonniss "Unique Racing Vehicles" (checked 2026-12-08): mostly a KTM 250 enduro motorbike and stock-car announcers. Only a Ford F150 door and engine takes on gravel fit, with no fixed-RPM loops, car skids, impacts or horns.
