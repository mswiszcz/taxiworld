# gm-fix-terrain — review fixes: fountain basins, mapgen robustness

Read `docs/superpowers/ledger/briefs/gm-common.md` first and follow it. Worktree `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/gm-fix-terrain` (branch `gm-fix-terrain`, base SHA in your prompt). No browser needed.

Review: `/private/tmp/claude-501/-Users-mswiszcz-Labs-Taxiworld/776b78a5-2e5f-47c2-9fc0-a61668d3c446/scratchpad/gm/review.md` — findings F12 and F14.

## Context

Cabs now drive through small water (fountains, ponds < `DEEP_WATER_M2` 2000 m², `shared/src/constants.ts`, see `docs/architecture/Terrain and Physics.md`). Mapgen flattens each water body to its own lowest node and excludes water from the slope limit (`tools/mapgen/terrain.ts`), so some fountain basins are pits with steps up to 5.5 m per 8 m cell: a cab wading in drops into a hole.

## Fixes

1. **F12** Water bodies smaller than `DEEP_WATER_M2` (import it from shared; same area formula physics uses) are treated as land by the slope limit and are flattened to their **highest** surrounding-consistent level instead of the lowest node: concretely, set the body to the minimum height of the land nodes directly bordering it (its rim), so it sits level with the square around it (a shallow pool, not a pit). Deep water keeps today's behaviour exactly. Tests: a small pool inside a slope ends level with its rim and no step beyond `MAX_SLOPE` into it; the river is unchanged.
2. **F14** `tools/mapgen/index.ts:32`: no `Math.max(...array)` / `Math.min(...array)` over grid-sized arrays anywhere in `tools/mapgen` (loop instead).
3. **Regenerate** all four cities with the real pipeline (City Pipeline doc, sandbox note). The Overpass cache for the three districts is gone, so it re-downloads (`overpass-api.de`, `s3.amazonaws.com`); if the download drifts more than a few roads/props per city, stop and report. Only heights near small water, `base` of nearby buildings and spawn points may change otherwise. Copy the main checkout's `tools/mapgen/.cache` in first. Commit the new cache-independent results only (the cache is gitignored; check).
4. Report the max step into any small-water body per city, before and after.
5. Docs: `docs/architecture/City Pipeline.md` §Terrain grid (small water levelled to rim) and `docs/architecture/Terrain and Physics.md` if it mentions basin depth.

## Fence

`tools/mapgen/**`, `shared/data/*.json`, `docs/architecture/City Pipeline.md`, `docs/architecture/Terrain and Physics.md`. A test expectation elsewhere that breaks only because of new data may be updated; list each.

## Done check

```
cd /Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/gm-fix-terrain
timeout 600 ./node_modules/.bin/tsc -p tools --noEmit
timeout 600 ./node_modules/.bin/tsc -p shared --noEmit
timeout 600 ./node_modules/.bin/vitest run
timeout 600 ./node_modules/.bin/eslint tools shared server client
timeout 600 ./node_modules/.bin/prettier --check tools shared docs
```

Report per gm-common, plus the before/after step table and any drift.
