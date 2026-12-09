---
title: Music Direction
tags:
  - audio
  - gdd
---

# Music Direction

The soundtrack's style, how the clips were made and cut, and how to add a track. Playback is in [[Client#Music]].

## Style

Original instrumental British indie rock, mid-2000s garage-rock revival. Floor-tom drum groove, wiry twangy guitars with a slight surf-rockabilly edge, crunchy rather than heavy distortion, tight bass, sharp stop-start band hits. Cocky, deadpan and playful. Steady tempo, no fade-out.

Every prompt starts with this shared style block:

> Original instrumental British indie rock, mid-2000s garage-rock revival sound. Pounding floor-tom drum groove with a tight snappy snare, wiry twangy electric guitar riffs with a slight surf-rockabilly edge, crunchy but not heavy distortion, tight fast bass moving with the riff, sharp stop-start band hits. Cocky, deadpan, a little menacing but playful, like a cheeky getaway through London traffic. Dry, tight, live band sound, clear space in the upper mids. Steady tempo, no fade-out.

Negative prompt: `metal, heavy distortion, doom, aggressive, pop-punk, cheesy, happy, anime, heroic, epic, triumphant, pirate, folk, ska, swing, synths, orchestral, lyrics, vocals, fade-out`.

Styles tried and rejected:

- Ska-punk: fun, but did not feel like driving.
- Surf-punk: too frantic.
- Anthemic melodic punk: anime and pirate feel.
- Gritty street punk: sounded like a shooter.
- Pop-punk: too cheesy.

## Generation

Generated with Google Lyria 3 and Lyria 3 Pro on 2026-12-07. Lyria fills 30 s with music, so it cannot make short stings. The stings are cut from the songs (see [[#Cut table]]).

Listening reference, for direction only and never named in a prompt: Arctic Monkeys, "Brainstorm". Before a take is used, play it next to the reference. Reject it if a riff or the opening drum pattern is too close. The GDD rule is "original music only, no sound-alikes" ([[Game Design Document#Audio]]).

## Tempos

| Track            | Tempo         | Notes                        |
| ---------------- | ------------- | ---------------------------- |
| Gameplay theme A | 172 BPM       | 176 felt fast, 168 felt slow |
| Gameplay theme B | about 158 BPM |                              |
| Garage (menu)    | 112 BPM       |                              |

## Rush (last seconds)

Instead of cutting to a separate panic song, the active shift song ramps its `playbackRate` smoothly from `1.00` to `1.07` (`preservesPitch = false`) between `15 s` and `5 s` left on the shift clock, paired with a +12 % mix lift and a `tick` meter cue each second from `10 s` down. A Speedy drop-off that pushes the clock back above `15 s` smoothly eases the speed back down. Shift songs start immediately on `GO!` without a separate intro sting.

## Cut table

`tools/music/cut_music.py` holds the cut table (`CUTS`). Each clip is cut from its source take, levelled per cut to -16 LUFS integrated (capped at -1 dBTP), and encoded as MP3 at 128 kbps, 44.1 kHz, stereo. Song intros are trimmed right up to their first beat so `GO!` launches immediately without dead air. Stings get a 0.03 s fade-in and a 0.25 s fade-out.

| Clip              | Source take                                  | From (s) | To (s) |
| ----------------- | -------------------------------------------- | -------- | ------ |
| `theme-a.mp3`     | British Garage-Rock Instrumental-172.mp3     | 0.13     | end    |
| `theme-b.mp3`     | B-British Indie Garage Rock Instrumental.mp3 | 0.88     | end    |
| `garage.mp3`      | GARAGE-British Indie Rock Style Guide.mp3    | 0.03     | end    |
| `time-up.mp3`     | British Garage-Rock Instrumental-172.mp3     | 62.4     | 65.4   |
| `good-result.mp3` | British Garage-Rock Instrumental-172.mp3     | 31.1     | 34.1   |
| `bad-result.mp3`  | B-British Indie Garage Rock Instrumental.mp3 | 143.7    | end    |
| `fare-lost.mp3`   | GARAGE-British Indie Rock Style Guide.mp3    | 58.1     | 61.1   |

Source takes live in the untracked repo-root `music/` folder. Only the encoded clips in `client/src/audio/music/` are committed.

## Adding a track

1. Generate with the style block and the negative prompt. Keep the source take in `music/`.
2. Add a row to `CUTS` in `tools/music/cut_music.py`, then run `python3 tools/music/cut_music.py music client/src/audio/music`. The script needs `ffmpeg` and prints each clip's length, size, and applied gain.
3. Add one entry to `MUSIC` in `client/src/audio/tracks.ts`.

## Open

- The sting cuts are first estimates. They still need checking by ear in the game.
