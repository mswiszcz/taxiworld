# vq-roofs — Westminster view and big-block roofs

First read `docs/superpowers/ledger/briefs/vq-common.md` and `docs/superpowers/ledger/visual-quality.md` (gaps, budgets, follow-ups), with these overrides:

- Worktree `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/vq-roofs`, base `f2a3189`. Browser session `vq-roofs`.
- **Hard time cap: 75 minutes.** At most 3 browser sessions in total. Never loop on retries; if rendering fails, report what you have.
- Fence: `client/src/render/{facades,facadeAtlas,cityGeometry,landmarks,landmarkView,stage}.ts` and their tests. A temporary harness page is allowed (below) but must be deleted before you report.

## How to see the city (no game server)

Do not drive the live game. Build a temporary harness page in the client: `client/vq-harness.html` plus `client/src/vqHarness.ts` that loads `shared/data/london.json`, the city models, and constructs the real `CityView` (see how `client/src/play/match.ts` builds `Stage`, `CollisionWorld`/world, models and `CityView`) on the desktop quality profile, then renders from fixed cameras chosen by URL hash (e.g. `#westminster-street`, `#westminster-wide`, `#aerial-block`, `#street`). Run only Vite: `cd <worktree>/client && ../node_modules/.bin/vite --port 5231 --strictPort` (background, sandbox off), open `http://localhost:5231/vq-harness.html#<view>`. Get Big Ben / Parliament positions from `LONDON_LANDMARKS` in `render/landmarks.ts` projected with the city origin. Delete both harness files before reporting and confirm with `git status`.

## Goals

1. **Westminster vs `docs/gdd/reference/london-pickup.png`.** Frame a street-level view toward Parliament and Elizabeth Tower like the reference (road, pavement, the Palace and the tower against the sky). Compare side by side. Fix what reads worse than the reference within your fence: stone colour (warm sandstone/cream, not grey), contrast against the sky, gothic detail visibility, clock faces. Before/after pair required.
2. **Big flat roofs.** From above (and from a raised chase angle), large blocks show uniform flat slate-grey roofs. Make them read as varied city roofs without new draw calls: per-building roof tone variation (slates, warm greys, some darker/lighter, occasional green roof on big blocks), a visible parapet/edge trim, and a little roof furniture on big flat roofs (plant boxes, skylight strips, raised lift housing) within the triangle budget (desktop building chunks ≤ +10 % over today; phone/low unchanged). Deterministic per footprint. Before/after pair required.

Keep everything that already works (party walls, gable ends, pitched/mansard roofs, landmark restyles). Report per the common template with the before/after image paths.
