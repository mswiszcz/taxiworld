# gm-roads — dual carriageways without doubled yellow lines

Read `docs/superpowers/ledger/briefs/gm-common.md` first and follow it. Worktree `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/gm-roads` (branch `gm-roads`, base SHA in your prompt). Ports 3143/5243, browser session `gm-roads`.

## Problem (user)

"Some roads are really messy with double yellow lines right next to the other double yellow lines."

## Cause (lead)

- OSM maps dual carriageways (Whitehall, Strand, Victoria Embankment, Northumberland Avenue …) as two parallel `oneway=yes` ways. Mapgen drops the `oneway` tag (`tools/mapgen/convert.ts`, `Road` in `shared/src/city.ts` has no such field) and gives each half the two-way default width (major 12 m), so the two halves overlap.
- `client/src/render/streetMarkings.ts` `lineMarkings`: every `major` road gets a double-yellow centre line (+ lane dashes when wide). Each half of a dual carriageway gets one, so two double-yellows sit side by side, on overlapping asphalt.
- In London 518 of 722 major segments ≥ 10 m have a parallel (cos ≥ 0.95) major road within 16 m (`/private/tmp/claude-501/-Users-mswiszcz-Labs-Taxiworld/776b78a5-2e5f-47c2-9fc0-a61668d3c446/scratchpad/gm/bumps.mjs` prints this).

## What to do

1. **Data**: add `oneway?: true` to `Road` (`shared/src/city.ts`, omitted when false) from OSM `oneway=yes|1|true|-1` (reverse the points for `-1`), `junction=roundabout|circular`, and `highway=motorway(_link)` unless `oneway=no`. A one-way road without a `width` tag gets a one-way default width (pick from evidence, e.g. major 7 m, minor 4.5 m; state why). Update the city JSON schema/validation if `tools/mapgen/validate.ts` or a zod schema checks roads.
2. **Markings** (`streetMarkings.ts`): a one-way road never gets a double-yellow centre line; it gets white lane dashes between lanes when wide enough (≥ 2 lanes), and nothing else in the centre. Two-way roads keep today's markings. Where a two-way road still has a parallel twin within a few metres (OSM duplicates without `oneway`), draw the centre line once (decide a rule and state it; measure how many such pairs remain after step 1).
3. **Overlap**: after the width change, report how many parallel half-pairs still overlap their asphalt, and whether physics/bots/traffic (`shared/src/roadGraph.ts`, `server/src/game/roadNetwork.ts`, traffic) need anything for one-way roads. Do NOT add one-way driving rules for players or bots in this task (arcade game, cabs may drive both ways); if traffic cars currently drive both directions on a one-way half, report it, don't change it.
4. **Regenerate** all four cities (City Pipeline doc, sandbox note). Copy `/Users/mswiszcz/Labs/Taxiworld/tools/mapgen/.cache` in first; after any download, copy new cache files back into `/Users/mswiszcz/Labs/Taxiworld/tools/mapgen/.cache/` (gitignored, shared). Another worker (gm-smooth) changes `tools/mapgen/terrain.ts` in parallel; do not edit terrain code; the lead regenerates once more after merging both.
5. **See it live** on your own server/client: chase-camera screenshots of Whitehall, the Strand and Victoria Embankment before (main checkout's game on http://localhost:5173) and after, plus one two-way major road to show it is unchanged. Screenshots to `/private/tmp/claude-501/-Users-mswiszcz-Labs-Taxiworld/776b78a5-2e5f-47c2-9fc0-a61668d3c446/scratchpad/gm/roads/`. A temporary dev-only spawn hook is fine; delete it before committing.
6. Tests (behaviour): mapgen sets `oneway` and the narrower default from tags, reverses `-1`; markings: one-way major has no yellow, two-way major keeps it; the twin rule. Break each rule once and note which test went red.
7. Docs: `docs/architecture/City Pipeline.md` §Roads (oneway, widths), `docs/art/City and Landmarks.md` or wherever road markings are described.

## Fence

`shared/src/city.ts` (Road type), any road schema/validation, `tools/mapgen/convert.ts` (road code only), `tools/mapgen/convert.test.ts`, `tools/mapgen/validate*.ts`, `client/src/render/streetMarkings.ts` (+ test), `shared/data/*.json`, `docs/architecture/City Pipeline.md` §Roads, the doc describing road markings. Test expectations elsewhere that break only from new data may be updated; list each.

## Done check

```
cd /Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/gm-roads
for p in shared server client tools; do timeout 600 ./node_modules/.bin/tsc -p $p --noEmit; done
timeout 600 ./node_modules/.bin/vitest run
timeout 600 ./node_modules/.bin/eslint tools shared server client
timeout 600 ./node_modules/.bin/prettier --check tools shared server client docs
```

Report per gm-common, plus counts before/after (parallel major pairs with double-yellow, overlapping halves).
