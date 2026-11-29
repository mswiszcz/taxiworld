# vq-final — Parliament silhouette and raised-view roofs

Read `docs/superpowers/ledger/briefs/vq-common.md` and `docs/superpowers/ledger/visual-quality.md` first, with these overrides:

- Worktree `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/vq-final`, base `6d89351`. Browser session `vq-final`.
- **Hard time cap: 75 minutes.** At most 3 browser sessions. No retry loops.
- Fence: `client/src/render/{facades,facadeAtlas,cityGeometry,landmarks,landmarkView}.ts` and their tests. The temporary harness page (below) is allowed and must be deleted before you report.
- See the city with a fixed-camera harness, not the live game: `client/vq-harness.html` + `client/src/vqHarness.ts` building the real `CityView` (as `client/src/play/match.ts` does) on the desktop profile, one view per `?view=` query (open a fresh URL per view; hash changes lose the page in agent-browser). Run only Vite on port 5241. The previous round's views were `westminster-wide` (Parliament Square toward the Palace), `palace`, `aerial-north`, `chase` (raised chase angle over big blocks). Recreate those cameras so before/after pairs line up with `/private/tmp/claude-501/-Users-mswiszcz-Labs-Taxiworld/776b78a5-2e5f-47c2-9fc0-a61668d3c446/scratchpad/vq/roofs/after-*.png`. Save yours under `scratchpad/vq/final/`.

## Goals

1. **Parliament reads long, low and spiky like `docs/gdd/reference/london-pickup.png`.** Today the estate restyle makes 24 m+ boxes with a 6-floor window grid that read as a tall hotel block (`roofs/after-palace.png`). The reference shows a long, low horizontal river-front facade (≈ 3–4 floors of tall gothic windows), a dense row of thin pinnacles/spires along the whole roofline, and Elizabeth Tower clearly the tallest thing. Make the estate restyle cap the height (not only raise it: "never lower than the original" must not keep the estate tall — Elizabeth Tower and the Victoria Tower model stay as they are), use denser, thinner pinnacles, and make the gothic tile read as tall pointed windows with vertical buttresses rather than a window grid. Physics footprints are untouched (look only).
2. **Big flat roofs from a raised camera** (`roofs/after-chase.png`, `after-aerial-north.png`) still read as large flat grey slabs. Make roofs of big blocks break up visually: split large roofs into a few tone patches or bands, add parapet/ridge lines or plant/skylight rows across the roof proportionally to area, and bias big-block roof tones toward the warmer greys, browns and greens rather than blue-slate. Deterministic per footprint, no new draw calls, desktop building chunks at most +8 % over today, phone and low unchanged.

Before/after pairs for `westminster-wide`, `palace`, `chase`, `aerial-north` are required. Report per the common template.
