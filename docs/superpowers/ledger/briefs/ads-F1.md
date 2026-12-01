# Task F1 — angle billboards towards traffic, tighten slot validation, regenerate

Workspace: /Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/ads-f1 (branch ads/f1). Base: given in your prompt. Read `ads-common.md` (ignore its base SHA) and the review findings S2-1, S3-4 and S3-7 in `ads-review.md` next to this file.

Read: `tools/mapgen/adSlots.ts`, `adSlots.test.ts`, `validate.ts`, `validate.test.ts`, `shared/src/physics.ts` `addAdSlot` (legs follow the heading automatically), `docs/architecture/City Pipeline.md` "Advertising slots" section.

## 1. Billboard angle (S2-1)

- Today a billboard face is parallel to its road, looking straight across it. Turn every billboard (procedural and OSM) so it looks back up the road at approaching traffic: start from the road-facing normal and rotate it 35° towards `-d`, where `d` is the travel direction of the lane on the billboard's side. London drives on the left, so the near lane on the billboard's side travels in the direction that has the billboard on its LEFT.
- Keep the face centre where it is, then check the whole face against the existing rules (samples along the face, off-road distance, isClear). The near end of the board swings ~3.4 m towards the road. If it now fails the off-road check, push the centre further back along the road-facing normal in 1 m steps, up to +4 m. Drop the billboard if it still fails.
- Tests: heading is the road normal rotated 35° towards approaching traffic, for a billboard on each side of the road; the face still keeps off the road.

## 2. Wall validation (S3-4)

`validate.ts` wall checks gain the same conditions generation uses: the wall lies on an edge of a building with `height ≥ AD_FACES.wall.elevation + AD_FACES.wall.height + 2`, the edge is at least `AD_FACES.wall.width` long, and the edge is not a party edge. Each condition gets its own error text and a test.

## 3. Exports (S3-7)

Un-export `adFaceSamples` and `Segment` in validate.ts if nothing outside the file uses them (check with rg). Rename the local `Segment` so it doesn't clash with the physics/geometry name.

## 4. Regenerate

- london and london-westminster: `npm run mapgen -- <id>` (Node fetch needs `NODE_USE_ENV_PROXY=1` in the sandbox; the cache is in `tools/mapgen/.cache`. If it is missing in your worktree, copy it with `cp -c -R /Users/mswiszcz/Labs/Taxiworld/tools/mapgen/.cache tools/mapgen/.cache`).
- london-covent-garden and london-soho must keep their committed geometry. Their JSON is older than the OSM cache. Recompute only `adSlots` from the committed CityData with a one-off script in $TMPDIR (not committed), run `validateCity` with zero errors, then write. Their bboxes contain no OSM advertising nodes.
- Prove for all four that everything except `adSlots` is byte-identical to the base. Report the counts per kind.

## Fence

`tools/mapgen/**`, `shared/data/*.json`, and the City Pipeline doc's advertising section (update the billboard sentence).

## Done check

```
cd /Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/ads-f1
timeout 600 ./node_modules/.bin/vitest run --project tools
timeout 600 ./node_modules/.bin/vitest run --project shared
timeout 600 ./node_modules/.bin/tsc -p tools --noEmit
./node_modules/.bin/eslint tools/mapgen
./node_modules/.bin/prettier --check tools/mapgen docs/architecture
```
