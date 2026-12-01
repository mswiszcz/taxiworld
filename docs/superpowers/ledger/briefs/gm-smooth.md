# gm-smooth — smooth roads, no "hill on a hill"

Read `docs/superpowers/ledger/briefs/gm-common.md` first and follow it. Worktree `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/gm-smooth` (branch `gm-smooth`, base SHA in your prompt). Ports 3142/5242, browser session `gm-smooth`.

## Problem (user, after the first terrain fix)

"I still see the road being very bumpy and like hill on a hill — it shouldn't look like that."

The first fix (`tools/mapgen/terrain.ts`: σ = 1 cell blur, `MAX_SLOPE` 0.2 slope limit, `settleBuildings` lowering ground within 8 m of every footprint by up to 4 m) made roads **bumpier**. Lead measurement with `/private/tmp/claude-501/-Users-mswiszcz-Labs-Taxiworld/776b78a5-2e5f-47c2-9fc0-a61668d3c446/scratchpad/gm/bumps.mjs` (`node <script> <city.json>`; samples every road centreline every 4 m; curvature = |second difference| / 16):

| london.json                                                                     | grade p50 / p95 | curvature p50 / p95 / p99 |
| ------------------------------------------------------------------------------- | --------------- | ------------------------- |
| main (`/Users/mswiszcz/Labs/Taxiworld/shared/data/london.json`, before any fix) | 0.027 / 0.139   | 0.002 / 0.016 / 0.038     |
| this branch (base)                                                              | 0.037 / 0.174   | 0.004 / 0.029 / 0.044     |

Causes to verify: the slope limiter turns slopes into level stretches + ramps (terraces); the building apron lowering dips every street lined with buildings; σ = 1 cell (8 m) keeps LiDAR-scale bumps that ×3 exaggeration amplifies into hills on hills.

## Goal

Roads read as smooth, broad, rolling hills from the cab: long gentle grades, no short bumps, no terraces, no dips beside buildings. Central London is gentle; one or two clear hills per district (e.g. up to Trafalgar Square / Covent Garden / the Strand from the Embankment) is the target character, not texture.

## What to do (your design, evidence-led)

- Rework the height pipeline for smoothness first: e.g. a much wider low-pass on land (σ ≈ 3–4 cells, masked by water class as today), then exaggeration, then only a **gentle** slope safety limit that does not create terraces (if a limit is still needed, apply it as a smooth operation, not min-clamping that makes flats + ramps). Remove `settleBuildings` apron lowering if the smoother terrain makes it unnecessary; buildings still sit at `base` = lowest ground under the footprint.
- Keep what earlier fixes guaranteed: river wall/Embankment at street level, deep water unchanged, small water level with its rim (`DEEP_WATER_M2`), no Math.max spreads.
- Targets on all four cities (report a before/after table with `bumps.mjs` and `/private/tmp/claude-501/-Users-mswiszcz-Labs-Taxiworld/776b78a5-2e5f-47c2-9fc0-a61668d3c446/scratchpad/gm/slopes.mjs`): road curvature p95 ≤ 0.008 and p99 ≤ 0.02 (half of main's); road grade p95 ≤ 0.12; building rise p95 no worse than main's (london 8.0 m); max land slope ≤ 0.25. If a target fights another, say which and why, and pick the one the player sees (smooth roads win).
- Regenerate all four cities. The Overpass cache for the three districts is missing in the main checkout: copy `/Users/mswiszcz/Labs/Taxiworld/tools/mapgen/.cache` in first; after your downloads, copy your new cache files back into `/Users/mswiszcz/Labs/Taxiworld/tools/mapgen/.cache/` (gitignored, shared) so later runs reuse them. Another worker (gm-roads) changes `tools/mapgen/convert.ts` road output in parallel; you must not edit `convert.ts` road code; the lead regenerates once more after merging both.
- **See it from the cab**, in the live game on your own server/client (not only a fixed camera): drive or place the cab on 3 streets that were bumpy (find them by the largest curvature in `bumps.mjs` — print the top 5 locations), chase camera, before (main checkout's game on http://localhost:5173) and after. Screenshots to `/private/tmp/claude-501/-Users-mswiszcz-Labs-Taxiworld/776b78a5-2e5f-47c2-9fc0-a61668d3c446/scratchpad/gm/smooth/`. A temporary dev-only spawn hook is fine; delete it before committing.
- Tests (behaviour) in `tools/mapgen/terrain.test.ts`: a noisy slope comes out smooth (bounded second difference); no terraces (no flat run followed by a ramp on a uniform input slope); river and small-water rules still hold. Update or remove tests of rules you drop. Break each new rule once and note which test went red.
- Docs: `docs/architecture/City Pipeline.md` §Terrain grid — replace the slope-limit/building-lowering text with what the code now does; every sentence backed by code.

## Fence

`tools/mapgen/terrain.ts`, `tools/mapgen/terrain.test.ts`, `tools/mapgen/index.ts`, the terrain call in `tools/mapgen/convert.ts` only, `shared/data/*.json`, `docs/architecture/City Pipeline.md` (§Terrain grid, §Buildings `base`), `docs/architecture/Terrain and Physics.md`. Test expectations elsewhere that break only from new data may be updated; list each.

## Done check

```
cd /Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/gm-smooth
for p in shared server client tools; do timeout 600 ./node_modules/.bin/tsc -p $p --noEmit; done
timeout 600 ./node_modules/.bin/vitest run
timeout 600 ./node_modules/.bin/eslint tools shared server client
timeout 600 ./node_modules/.bin/prettier --check tools shared server client docs
```

Report per gm-common, plus the metrics table and the top-5 bumpy locations before/after.
