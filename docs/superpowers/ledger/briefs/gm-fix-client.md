# gm-fix-client — review fixes: client pickup, text, walkers, docs

Read `docs/superpowers/ledger/briefs/gm-common.md` first and follow it. Worktree `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/gm-fix-client` (branch `gm-fix-client`, base SHA in your prompt). Ports 3141/5241, browser session `gm-fix-client` (optional; screenshots only if cheap).

Review: `/private/tmp/claude-501/-Users-mswiszcz-Labs-Taxiworld/776b78a5-2e5f-47c2-9fc0-a61668d3c446/scratchpad/gm/review.md` — read findings F5, F6 (client docs), F7, F8 (customerCue test), F9 (kerbside part), F13.

## Fixes

1. **F5 Pickup from the kerb figure.** The boarding jump (`client/src/play/match.ts` ~686) and the guidance pickup ring (~1260, `PickupRing`) start at / centre on the customer's kerbside display point, the same point `WorldView` draws the figure at, so there is no pop and only one ring. Expose the point from `WorldView` (e.g. `kerbPointOf(customer)` reusing its cache) rather than computing it twice. Test the rule where it lives (pure function or WorldView method).
2. **F7** `client/src/ui/howToPlay.ts`: water text must match the rule — only the river and big lakes splash you back to a stand with a time penalty (read `SPLASH_PENALTY_SECONDS` and `DEEP_WATER_M2` from shared as the other numbers are); fountains and ponds just slow you.
3. **F13** `client/src/render/walkers.ts` ~123: tether only groups that actually have a leashed dog at the current quality tier (phone/low have fewer dogs); a group without a dog walks. Test on each tier.
4. **F8 (client)** Replace the `customerCue` constant-table test with a behaviour test through the code that draws customers (e.g. carrying hides ring/marker/wave for every waiting customer; not carrying shows them).
5. **F9 (kerbside)** `kerbside.ts`: reuse an existing segment-distance helper and the road lookup `CrowdSpots` already has (`onRoad` or equivalent spatial index) instead of scanning every road, if their meaning matches; keep results identical (existing kerbside tests stay green, London ≥ 90 % moved).
6. **F6 (client docs)** `docs/architecture/Navigation.md` (lines ~21, ~34 and the guide-arrow section), `docs/architecture/Client.md`, `docs/art/UI and VFX.md`: guidance targets the drop-off point; the guide arrow is off by default (`G`, Settings); waiting customers draw at the kerbside point. Every sentence backed by code.

## Fence

`client/**` except the `dropoffPoints` call site and its imports in `client/src/play/match.ts` (another worker changes that call), `docs/architecture/Navigation.md`, `docs/architecture/Client.md`, `docs/art/UI and VFX.md`, `docs/art/Vehicles and Characters.md`.

## Done check

```
cd /Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/gm-fix-client
timeout 600 ./node_modules/.bin/tsc -p client --noEmit
timeout 600 ./node_modules/.bin/vitest run --project client
timeout 600 ./node_modules/.bin/eslint client
timeout 600 ./node_modules/.bin/prettier --check client docs
```

Report per gm-common.
