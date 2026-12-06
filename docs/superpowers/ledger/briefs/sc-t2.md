# T2 — open decks, mapgen overlay, London data (Opus)

Read `sc-common.md`, the spec, and ALL of `sc-recon.md` (sections A, B, C, F hold your coordinates, OSM way ids and file:line pointers).

## Build

1. **Open decks.** `bridgeSpans` in `shared/src/physics.ts` produces no rails for a road with `parapets: false`; physics, the validator and the client renderer all read `span.rails`, so they follow. Tests in the physics test file: a cab steered off an open deck over deep water splashes; the same deck with rails still blocks; a cab can drive an open deck end to end.
2. **Overlay.** New `tools/mapgen/overlays/london.ts` (authored data, typed) and the merge inside `convertCity` (`tools/mapgen/convert.ts`; loaded per city id from `tools/mapgen/index.ts`): (a) admit listed OSM footway bridges as `pedestrian`, `bridge: true`, `parapets: false` roads with a width override and optional trim; (b) cut passages (buffered polyline from an OSM way id or hand points, given width) out of building footprints before footprints are resolved — the output stays plain buildings; (c) append authored props (ramps, smashables) outside the `MAX_SMASHABLES` cap, respecting landmark and spawn keep-outs; (d) emit `city.shortcuts` with gates generated from the path ends (gate = segment perpendicular to the path at that end, authored `gateWidth`) plus authored checkpoints; `maxSeconds = ceil(path length / 10)`.
3. **Validator** (`tools/mapgen/validate.ts`): reject a shortcut whose path is blocked for a 2.2 m radius cab at any sample (deck present over deep water), whose gates fall outside the perimeter, or whose id repeats.
4. **The seven shortcuts** from the spec table, at the places in recon section B: Jubilee Dash (trim the north end so the abutment clears the Victoria Embankment carriageway), Birdcage Cut (Blue Bridge, width 3), Horse Guards Arch, Somerset Court, Beadle Run (Burlington Arcade), Embankment Steps (one kicker ramp at the Water Gate, landing clear of the long building in the gardens), Chinatown Gate (`noSmash`; add a bollard slalom along Gerrard Street that a clean line can thread at speed). End gates must sit on drivable ground a cab reaches from a road; each path must be shorter than the road route between its ends.
5. **Regenerate London** offline: set `MAPGEN_CACHE_DIR=/Users/mswiszcz/Labs/Taxiworld/tools/mapgen/.cache` (read-only for you) and run the project's mapgen for london (see `package.json` scripts and `docs/architecture/City Pipeline.md`). The checked-in file drifts slightly from today's generator (recon C): accept that drift, and list it in your report. Do not hand-edit `shared/data/london.json`.
6. **Prove each one drives.** A test that loads the real London data and, for every shortcut, steps the shared car physics along the path in both directions and reaches the far gate within `maxSeconds` without a splash (for Embankment Steps the downhill direction must work; say in the report if uphill cannot, and why). Also one test per bridge shortcut that steering off the deck splashes.
7. **Refresh pinned data**: `client/src/render/buildings/checkBaseline.json` through its documented ratchet/update path (find it from `client/src/render/buildings/ratchet.ts` and the docs; do not edit the JSON by hand), and fix any other test that reads London and legitimately changed. Never weaken a guard to make it pass: if a guard fails for a real defect (a cut that leaves a sliver, a deck humping a road), fix the overlay.

## Fence

Edit: `shared/src/physics.ts` + its tests (rails rule only), `tools/mapgen/**`, `shared/data/london.json` (generated), `client/src/render/buildings/checkBaseline.json` (generated), tests that load London and pin its shape, a new test file for step 6 (put it next to similar London data tests).
Do NOT touch: `server/**`, `client/src/ui/**`, `client/src/render/**` source files, `shared/src/cityEvents.ts`, `shared/src/constants.ts`, `shared/src/city.ts`, docs (a docs worker follows; put what docs must say in your report).

## Done check

```sh
timeout 600 node_modules/.bin/tsc -p shared --noEmit && timeout 600 node_modules/.bin/tsc -p server --noEmit && timeout 600 node_modules/.bin/tsc -p client --noEmit
timeout 600 node_modules/.bin/eslint shared tools client/src/render
timeout 600 node_modules/.bin/prettier --check shared tools client/src/render
timeout 900 node_modules/.bin/vitest run shared tools client/src/render server/src/cities --maxWorkers=4
```

Heavy London render tests can time out under load: rerun a timed-out file alone before calling it a failure.

Extra report lines: per shortcut — entry, exit, path length, road-route length, `maxSeconds`, time your test took each way; the data drift; new counts (roads, buildings, props, ramps, coin sites) for the docs.
