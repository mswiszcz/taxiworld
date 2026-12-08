# D — docs from code (music system)

Read `ms-common.md` in this folder first. Worktree, branch and base SHA are in the dispatch message.

Every sentence you write needs a line of code behind it. Read the code, not only the spec. Docs are Obsidian-flavoured Markdown (wikilinks `[[Note#Heading]]`). Plain, short sentences.

## Files to update

1. `docs/architecture/Client.md`: the `audio/` row in the module table (now `audioEngine.ts`, `sound.ts`, `gearbox.ts`, `bark.ts`, `mute.ts`, `musicDirector.ts`, `musicCache.ts`, `musicPlayer.ts`, `tracks.ts`; `sequencer.ts` is gone), the `ui/` row for `muteButton.ts`, and a new `### Music` section: the shared `AudioEngine` (context, buses, mute, `install` in `boot()`), the player's graph and scenes, panic hysteresis, stings to master, the reactive mix table (values from `musicDirector.ts`), the cache, the preload order, the menu mute button and which screens show it. Fix any sentence elsewhere in the file that still describes the procedural music loop or per-screen mute.
2. `docs/gdd/Game Feel.md`, section `Audio`: replace anything about the procedural loop with the reactive mix (what the player hears in air, crash, spin, boost, pause, last 10 s, stings) and link `[[Client#Music]]`.
3. `docs/gdd/Game Design Document.md`, section `Audio`: one short paragraph on the chosen style and a link to `[[Music Direction]]`. Keep the "original music only" rule.
4. `docs/architecture/Instant Load.md`: the music cache (`poki_ignore_taxiworld_music`, excluded from Poki cloud sync like the city packs) and that music loads on idle after the first gesture, never before first frame.
5. New `docs/audio/Music Direction.md` from the facts below.
6. `docs/index.md`: add `[[Music Direction]]` where the other audio/GDD notes are listed.

`rg -n -i "sequencer|procedural music|music loop|tick\(\)" docs` before you finish; fix every stale hit in the files above and list any other hits in your report without editing them.

## Facts for `docs/audio/Music Direction.md`

- Style: original instrumental British indie rock, mid-2000s garage-rock revival. Floor-tom drum groove, wiry twangy guitars with a slight surf-rockabilly edge, crunchy not heavy distortion, tight bass, stop-start hits. Cocky, deadpan, playful.
- Generated with Google Lyria 3 / Lyria 3 Pro on 2026-12-07. Tempos: gameplay theme A 172 BPM (176 felt fast, 168 slow), theme B ~158, garage/menu 112, panic take measured at about 161 BPM.
- Shared style block used in every prompt:

  > Original instrumental British indie rock, mid-2000s garage-rock revival sound. Pounding floor-tom drum groove with a tight snappy snare, wiry twangy electric guitar riffs with a slight surf-rockabilly edge, crunchy but not heavy distortion, tight fast bass moving with the riff, sharp stop-start band hits. Cocky, deadpan, a little menacing but playful, like a cheeky getaway through London traffic. Dry, tight, live band sound, clear space in the upper mids. Steady tempo, no fade-out.

- Negative prompt: `metal, heavy distortion, doom, aggressive, pop-punk, cheesy, happy, anime, heroic, epic, triumphant, pirate, folk, ska, swing, synths, orchestral, lyrics, vocals, fade-out`.
- Styles tried and rejected, with the reason: ska-punk (fun but did not feel like driving), surf-punk (too frantic), anthemic melodic punk (anime/pirate feel), gritty street punk (sounded like a shooter), pop-punk (too cheesy).
- Lyria cannot make short stings (it fills 30 s with music); stings are cut from the songs by `tools/music/cut_music.py`, which records every cut (read its table and cite it).
- Listening reference for direction only (never named in a prompt): Arctic Monkeys "Brainstorm". Copyright checks: never name bands or songs in a prompt; before using a take, play it next to the reference and reject it if a riff or the opening drum pattern is too close; GDD rule "original music only, no sound-alikes".
- Adding a song: generate with the style block, keep the source in the untracked repo-root `music/` folder, add a row to the cut table and run the script, add one entry in `client/src/audio/tracks.ts`.
- Open: the panic loop points and sting cuts are first estimates and still need checking by ear.

## Fence

The six docs files above. Nothing else.

## Done check

```sh
cd <worktree>
npx prettier --check docs
```

Report: the files changed, the stale hits outside the fence, and a "looks wrong in the code" list (anything you noticed that seems like a bug).
