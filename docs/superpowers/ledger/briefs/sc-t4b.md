# T4b — client: entrance signs in the world (Opus)

Read `sc-common.md`, the spec (Rule 6), recon section E.

## Build

1. New `client/src/render/shortcutMarkers.ts`: for every shortcut in the city, at EACH end gate: a sign sprite reading `SHORTCUT` (small kicker line) over the shortcut's name, mounted above the gate midpoint and readable from a cab approaching from outside the shortcut at 20–60 m; and one post at each gate end (`left`, `right`) in the school-gate vocabulary (`client/src/render/lessonMarkers.ts`). Reuse the existing label drawing (`arcadeLabel` in `client/src/render/markers.ts`: generalise it to take the kicker and the title, keep the drop-off label's look unchanged) and the existing post/cone meshes; no new art, no new fonts. Heights come from the same ground/deck height lookup other markers use, so a sign on a bridge abutment sits on the deck, not under it.
2. Build once per city load, static (no per-frame allocation), disposed with the city view; hidden nowhere (signs show with or without a fare). Wire it where city-level static objects are built (find how lesson markers or landmark views are owned), with the smallest diff in `worldView.ts`/`cityView.ts`.
3. Checkpoint gates (not first or last) get posts only, no sign.
4. Dev staging: add a `shortcut` shot to the dev camera (`client/src/dev/cameraParams.ts`, `cameraActors.ts`; see the existing `stamps` shot) that frames an entrance sign on a synthetic or real city, for the later visual pass.
5. Tests: a pure layout function (shortcuts → sign and post placements: positions, facing, text) tested for a two-gate and a three-gate shortcut and for a city without shortcuts; no tests of three.js internals.

## Fence

Edit: `client/src/render/shortcutMarkers.ts` (new) + test, `client/src/render/markers.ts` (label generalisation only), the one wiring site, `client/src/dev/**`.
Do NOT touch: `client/src/ui/**`, `client/src/game/**`, `client/src/play/match.ts`, `shared/**`, `server/**`, data, docs.

## Done check

```sh
timeout 600 node_modules/.bin/tsc -p shared --noEmit && timeout 600 node_modules/.bin/tsc -p client --noEmit
timeout 600 node_modules/.bin/eslint client
timeout 600 node_modules/.bin/prettier --check client
timeout 900 node_modules/.bin/vitest run client/src/render/shortcutMarkers.test.ts client/src/render/markers.test.ts client/src/render/worldView.test.ts client/src/dev --maxWorkers=4
```

(Drop a file from the last command if it does not exist.)
