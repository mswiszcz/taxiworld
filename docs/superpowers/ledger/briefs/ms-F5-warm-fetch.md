# F5 — fetch the menu song before the first click

Read `ms-common.md` in this folder first. Worktree, branch and base SHA are in the dispatch message.

## Problem

`MusicPlayer.warm("menu")` (in `client/src/audio/musicPlayer.ts`, the menu-stage method) fetches the sting and panic blobs, then waits for the audio buses (`this.ready`, which needs the first click) to decode them, and only then fetches the menu songs. So the menu song download starts only after the first click, and the song starts late.

## Change

In the menu stage: fetch sting and panic blobs, then fetch the menu-role songs (one after another, as today), and only then await the buses and decode the stings and panic. Fetching needs no `AudioContext`; only decoding does. The shift stage and the prune are unchanged.

## Tests

Update the warm-order tests in `client/src/audio/musicPlayer.test.ts`: with buses not ready yet, `warm("menu")` fetches the stings, panic and menu songs and decodes nothing; once ready, it decodes the stings and panic. After the tests pass, move the song fetch back after the await and note which test went red.

## Fence

`client/src/audio/musicPlayer.ts`, `client/src/audio/musicPlayer.test.ts`.

## Done check

```sh
cd <worktree>
timeout 600 npx vitest run --project client client/src/audio
timeout 600 npx tsc -p client --noEmit
timeout 600 npx eslint client/src/audio/musicPlayer.ts client/src/audio/musicPlayer.test.ts
npx prettier --check client/src/audio/musicPlayer.ts client/src/audio/musicPlayer.test.ts
```
