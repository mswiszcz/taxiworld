# gm-crowd — quiet hails while carrying a fare; pedestrians that roam on pavements

Read `docs/superpowers/ledger/briefs/gm-common.md` (in your worktree) first and follow it. Your worktree: `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/gm-crowd` (branch `gm-crowd`, base `14c4d81c983c8628e704af6c189e78918bd0c52d`). Ports: server 3134, client 5234, browser session `gm-crowd`.

## Problem (user)

1. "When player already has a passenger, do not highlight other passengers waiting."
2. "Make people roam around, keep them off the streets (only on crosswalks, and rarely jaywalking)."

## 1. No hail highlights while carrying a fare

Find everything that singles out waiting customers to the own player: pickup rings, hail markers/icons, waving/hail animations aimed at the cab, glow/outline, minimap dots, speech bubbles, HUD "N waiting nearby" counts, sounds (search `client/src/render/crowdMood.ts`, `worldView.ts`, `markers.ts` `PickupRing`, `client/src/ui/minimap.ts`, `speechBubbles.ts`, `client/src/game/navigation.ts`, `client/src/play/presentation.ts`). While the own cab has a fare (`snapshot.self.fare` or equivalent), none of them show for waiting customers: they stand as ordinary pedestrians (no waving at the cab, no ring, no dot). The destination beacon and guidance to the destination stay. As soon as the fare ends they come back. Remote/other players are not affected.

## 2. Pedestrians that roam

Today: read `client/src/render/crowd.ts`, `streetLife.ts`, `crowdMood.ts`, `figures.ts`, `client/src/render/streetMarkings.ts` (crossings/zebras), `client/src/render/fauna/*` (fauna already walk and flee: reuse its patterns, e.g. `behaviour.ts`, `placement.ts`), and `docs/art/City and Landmarks.md` / `docs/art/Vehicles and Characters.md` for how the crowd is meant to look.

Target behaviour (decorative pedestrians, client-only, deterministic per seed, no protocol change):

- They walk along pavements (the strip beside roads, plazas and squares) at a walking pace with small pauses and turns, not standing still; waiting customers keep standing at their stop (they are server-placed).
- They never walk on the carriageway except: crossing at a crosswalk (the zebra/crossing positions the renderer already draws; if there are none at a junction, use the road-graph junction mouths) — straight across, perpendicular to the road; and rarely jaywalking: about 1 in 20 crossings happen mid-block (choose and state the rate).
- A pedestrian about to step onto the road waits while a car (own cab, remote cabs, traffic) is near the crossing; mid-crossing they hurry. Existing scatter/dodge reactions to the cab stay.
- Performance: the crowd is instanced; keep allocation-free per frame and cost within the existing budget (measure frame time before/after with the same camera, report both). Cap counts as today.
- Keep the rule logic in pure modules with tests (path picking on pavement vs road, crossing choice, jaywalk rate over a seed sample, waiting for cars), render glue thin.

## Tests (behaviour)

- with a fare: waiting customers produce no highlight/ring/dot/wave/count; without a fare they do;
- pavement walkers stay off road polygons except inside crossings (property-style over many seeds/steps);
- jaywalk share within bounds over a large sample; walkers wait while a car is near.
  After they pass, break each rule once and note which test went red.

## See it

Screenshots (1280×720) to `/private/tmp/claude-501/-Users-mswiszcz-Labs-Taxiworld/776b78a5-2e5f-47c2-9fc0-a61668d3c446/scratchpad/gm/crowd/`: carrying a fare near waiting customers (none highlighted), after drop-off (highlights back), a crosswalk with people crossing, a pavement with people walking (two frames a second apart).

## Fence

`client/src/render/**` except `markers.ts`; `client/src/ui/minimap.ts`, `client/src/ui/speechBubbles.ts`, `client/src/game/**` except `navigation.ts` and anything named `menu*`; new files under `client/src/render/` or `client/src/game/`; `docs/art/City and Landmarks.md`, `docs/art/Vehicles and Characters.md`. A parallel worker edits `client/src/play/match.ts`, `client/src/ui/hud.ts`, `client/src/render/markers.ts`, `client/src/input/**`, `client/src/game/navigation.ts`, `client/src/styles.css`, `docs/architecture/Client.md`, `docs/art/UI and VFX.md`: do not edit those. If you need a change there (e.g. passing `hasFare` into a view from `match.ts`, or the HUD count in `navigation.ts`), make your side take a parameter, and put the exact other-side edit as a unified diff in your report; the lead applies it at merge.

## Done check

```
cd /Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/gm-crowd
timeout 600 ./node_modules/.bin/tsc -p client --noEmit
timeout 600 ./node_modules/.bin/vitest run --project client
timeout 600 ./node_modules/.bin/eslint client
timeout 600 ./node_modules/.bin/prettier --check client docs
```

Report per gm-common, plus the frame-time before/after and the out-of-fence diffs.
