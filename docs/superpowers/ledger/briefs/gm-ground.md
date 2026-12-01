# gm-ground — sane terrain and buildings that sit on it

Read `docs/superpowers/ledger/briefs/gm-common.md` first and follow it. Your worktree: `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/gm-ground` (branch `gm-ground`, base SHA given in your prompt). Ports: server 3131, client 5231, browser session `gm-ground`.

## Problem (player view)

"Sometimes the mountains are buggy, the buildings are intersecting the elevation." The user's screenshot `/Users/mswiszcz/Labs/Taxiworld/07.png` (look at it) shows a road and pavement climbing a steep ramp straight into a building facade.

Measured on the committed data (8 m grid, ×3 exaggeration; script: `/private/tmp/claude-501/-Users-mswiszcz-Labs-Taxiworld/776b78a5-2e5f-47c2-9fc0-a61668d3c446/scratchpad/gm/slopes.mjs`, run `node <script>` from your worktree root):

| city          | p95 slope | p99  | max  | building rise p95 / max | buildings rise > 3 m |
| ------------- | --------- | ---- | ---- | ----------------------- | -------------------- |
| london        | 0.225     | 0.61 | 3.48 | 8.0 / 29.0 m            | 765 / 2942           |
| covent-garden | 0.275     | 0.83 | 2.75 | 11.1 / 28.9 m           | 292 / 759            |
| soho          | 0.20      | 0.34 | 1.11 | 6.4 / 27.0 m            | 270 / 1346           |
| westminster   | 0.225     | 2.28 | 3.69 | 10.7 / 22.1 m           | 77 / 236             |

Slope = |Δh| / 8 m between horizontal neighbours. Building rise = highest grid node near a footprint vertex minus `Building.base`. Central London is gently sloped in reality; a slope of 3 is a 72° cliff. These come from elevation-source artefacts (embankments, structures, noise) multiplied by 3.

## Read first

- `docs/architecture/City Pipeline.md` (§Elevation, §Terrain grid, §Buildings `base`), `docs/architecture/Terrain and Physics.md`.
- `tools/mapgen/terrain.ts` (grid sampling, masked blur, exaggeration, water flattening, `base`), `tools/mapgen/convert.ts` (~line 380, how terrain and `base` are wired), `tools/mapgen/terrain.test.ts`, `tools/mapgen/index.ts`, `tools/mapgen/cities.ts`.
- Client consumers, read-only (out of fence): `client/src/render/terrainGeometry.ts`, `client/src/render/roadBed.ts`, `client/src/render/cityGeometry.ts` (how buildings are placed at `base`), `shared/src/terrain.ts`.

## What to deliver

1. **Slope limit in mapgen.** After exaggeration and water flattening, no two land neighbours (8-neighbourhood, diagonal distance √2·cell) differ by more than `MAX_SLOPE × distance`. Design it so artefact spikes are removed rather than spread into wide mounds: the expected shape is "the largest surface ≤ the data that satisfies the limit" (iterated `h[i] = min(h[i], h[n] + MAX_SLOPE·d)` passes until no change, bounded), but you decide after looking at results. Water nodes and the river wall are left as they are (the Victoria Embankment road must stay at street level; see "No flattened bank margin" in City Pipeline). Pick `MAX_SLOPE` from evidence (start around 0.2, keep real hills such as the rise to Trafalgar Square / Covent Garden readable) and state why.
2. **Buildings that sit on the ground.** After the slope limit, recompute `base` as today and make the ground under and right around each footprint not stand far above it, so facades are not buried and roads do not climb into walls. Your call how (e.g. lower grid nodes inside each footprint and its ~1-cell apron toward its base, then re-apply the slope limit), as long as roads stay smooth and the result measures well. Target after regeneration in every city: max slope ≤ `MAX_SLOPE` (+ rounding) on land, building rise p95 ≤ 2 m and max ≤ 4 m. If a target is not reachable without wrecking the streets, stop at what looks right and report the numbers.
3. **Regenerate all four cities** (`london`, `london-westminster`, `london-covent-garden`, `london-soho`) with the real pipeline: `NODE_USE_ENV_PROXY=1 node --import tsx tools/mapgen/index.ts <city>` (sandbox note in City Pipeline; network to `overpass-api.de` and `s3.amazonaws.com` only if the cache in `tools/mapgen/.cache` misses; copy the main checkout's `tools/mapgen/.cache` into your worktree first: `cp -R /Users/mswiszcz/Labs/Taxiworld/tools/mapgen/.cache tools/mapgen/`). Diff only terrain heights and building `base` should change; if anything else in the JSON changes (OSM drift), report it and keep the regeneration only if the drift is small, otherwise stop and ask.
4. **Tests** in `tools/mapgen/terrain.test.ts` (behaviour): a single-node spike is cut to the limit; a uniform slope under the limit is untouched; a cliff above the limit becomes a ramp at the limit; water nodes are not lowered or raised; ground under a footprint ends within the bound of `base`. Plus whatever the server/shared/client suites need to stay green on the new data (e.g. physics or spawn tests that read city files). No tests that pin `MAX_SLOPE`.
5. **See it**: screenshots before (main checkout's running game at http://localhost:5173 is the "before") and after (your own server/client) of the same 3 spots: the worst-slope spot in London, a street lined with buildings on a slope, and the Embankment by the river. Rerun the measuring script and paste the after-table.
6. **Docs** (in fence): City Pipeline §Terrain grid and §Buildings, Terrain and Physics if anything there changes. Obsidian-flavoured, every sentence backed by code.

## Fence

`tools/mapgen/**`, `shared/data/*.json`, `docs/architecture/City Pipeline.md`, `docs/architecture/Terrain and Physics.md`. A fix in `shared/src/**` or `client/**` or test expectations in `server/**` is allowed only if the new data breaks an existing test; list each such edit and why.

## Done check

```
cd /Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/gm-ground
timeout 600 ./node_modules/.bin/tsc -p server --noEmit
timeout 600 ./node_modules/.bin/tsc -p client --noEmit
timeout 600 ./node_modules/.bin/vitest run
timeout 600 ./node_modules/.bin/eslint tools shared server client
timeout 600 ./node_modules/.bin/prettier --check tools shared server client docs
```

(`tools/mapgen` may have its own tsconfig/vitest project: find it in the root `vitest` config / `package.json` and include it.)

Report per gm-common, plus the before/after measurement table and `MAX_SLOPE` with its reason.
