# T4 — cut script, encoded clips, catalogue

Read `ms-common.md` in this folder first. Worktree, branch and base SHA are in the dispatch message.

## Goal

1. Write `tools/music/cut_music.py` (plain Python 3 standard library plus the `ffmpeg`/`ffprobe` binaries; no numpy, no pip installs).
2. Run it to produce the clips in `client/src/audio/music/`.
3. Fill `client/src/audio/tracks.ts` with the real catalogue.

Source takes are only in the main checkout: `/Users/mswiszcz/Labs/Taxiworld/music/`. Read them there. Never copy a source file into the worktree or git.

## Cut table (put this table in the script as data)

| Output file       | Source file                                    | Start (s) | End (s)        |
| ----------------- | ---------------------------------------------- | --------- | -------------- |
| `theme-a.mp3`     | `British Garage-Rock Instrumental-172.mp3`     | 0         | whole file     |
| `theme-b.mp3`     | `B-British Indie Garage Rock Instrumental.mp3` | 0         | whole file     |
| `garage.mp3`      | `GARAGE-British Indie Rock Style Guide.mp3`    | 0         | whole file     |
| `panic.mp3`       | `Urgent British Garage-Rock Instrumental.mp3`  | 90.0      | 114.0          |
| `go.mp3`          | `Urgent British Garage-Rock Instrumental.mp3`  | 0.0       | 4.0            |
| `panic-enter.mp3` | `Urgent British Garage-Rock Instrumental.mp3`  | 137.2     | 140.2          |
| `time-up.mp3`     | `British Garage-Rock Instrumental-172.mp3`     | 62.4      | 65.4           |
| `good-result.mp3` | `British Garage-Rock Instrumental-172.mp3`     | 31.1      | 34.1           |
| `bad-result.mp3`  | `B-British Indie Garage Rock Instrumental.mp3` | 143.7     | whole file end |
| `fare-lost.mp3`   | `GARAGE-British Indie Rock Style Guide.mp3`    | 58.1      | 61.1           |

## Encoding rules

- Loudness: per SOURCE file, measure integrated loudness once (`ffmpeg -i SRC -af ebur128 -f null -` and parse the summary `I:` value, LUFS). Gain in dB = `-16 - I`. Apply the same `volume=<gain>dB` to every clip cut from that source, so stings keep their song's level.
- Stings (not songs, not panic): `afade=t=in:d=0.03` and `afade=t=out:st=<len-0.25>:d=0.25`.
- Songs: no fades (they already start and end on the band).
- Panic: no fades.
- Output: `-c:a libmp3lame -b:a 128k -ar 44100 -ac 2`, overwrite existing outputs.
- Seek with `-ss <start>` before `-i` and `-t <length>`.

## Panic loop points

The panic clip loops in the game with `loopStart`/`loopEnd` (seconds). Estimate them in the script:

1. Decode `panic.mp3` to mono 11025 Hz signed 16-bit raw via `ffmpeg -f s16le -ac 1 -ar 11025 -`.
2. Frame energy over 256-sample frames; onset strength = `max(0, log(e[i]+1e-9) - log(e[i-1]+1e-9))`.
3. Autocorrelate the onset strength for lags covering 140–200 BPM; the best lag gives the beat period. Confidence = best value / mean value over that lag range.
4. `bar = 4 × beat`. `loopStart` = time of the largest onset in the first 0.6 s. `loopEnd = loopStart + n × bar` with the largest whole `n` such that `loopEnd <= duration - 0.3`.
5. If confidence < 1.5 or `n < 2`: use `loopStart = 0.05`, `loopEnd = duration - 0.05` and print `LOW CONFIDENCE`.
6. Print BPM, confidence, `loopStart`, `loopEnd`, duration, rounded to 3 decimals.

The user will check the loop by ear; your job is a sound first estimate, reported honestly.

## Script interface

```sh
python3 tools/music/cut_music.py /Users/mswiszcz/Labs/Taxiworld/music client/src/audio/music
```

Arguments: source folder, output folder. Exit non-zero with a clear message if a source file is missing or ffmpeg fails. At the end print one line per output: name, duration (ffprobe), size in KB, and the panic loop line.

## Catalogue (`client/src/audio/tracks.ts`)

Keep every exported type and the `MUSIC` name exactly as in the stub. Import each clip with Vite's `?url` suffix (as `client/src/dev/crowdFigure.ts:11` does for a `.glb`):

```ts
import themeA from "./music/theme-a.mp3?url";
```

- `songs`: `theme-a` (role `"shift"`), `theme-b` (role `"shift"`), `garage` (role `"menu"`), each `gain: 1`, in that order.
- `panic`: `panic.mp3`, `gain: 1`, `loopStart`/`loopEnd` from the script output.
- `stings`: `go`, `panicEnter`, `timeUp`, `goodResult`, `badResult`, `fareLost` → the matching files, `gain: 1`.

If `tsc` rejects the `.mp3?url` import, stop and report the exact error; do not add a type declaration file on your own.

## Fence

`tools/music/cut_music.py`, `client/src/audio/music/*.mp3`, `client/src/audio/tracks.ts`. Nothing else. Do not edit `.gitignore`.

## Done check

```sh
cd <worktree>
timeout 600 python3 tools/music/cut_music.py /Users/mswiszcz/Labs/Taxiworld/music client/src/audio/music
timeout 600 npx tsc -p client --noEmit
timeout 600 npx eslint client/src/audio/tracks.ts
npx prettier --check client/src/audio/tracks.ts
du -ch client/src/audio/music/*.mp3 | tail -1
```

Report the script's printed table, the total size, and the panic loop line.
