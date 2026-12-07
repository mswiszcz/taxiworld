# T1 · Buildings: one look per building, no sliver plots

Workspace: `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/sf-buildings`, branch `sf/buildings`. Task id for scratch: `sf-buildings`.

Read first: `docs/superpowers/ledger/briefs/sf-common.md`; `docs/art/City and Landmarks.md` lines 200–225 (the plot rules as shipped); `client/src/render/buildings/plots.ts` (whole); `client/src/render/buildings/decor/walls.ts`; `client/src/render/buildings/roofPlots.ts`; `client/src/render/facades.ts` lines 200–360; `client/src/render/facadeAtlas.ts` around `wallSpan` (181) and `BAY_METRES` (64). The user's screenshot of the sliver defect: `/private/tmp/claude-501/s/242202966954/scratchpad/shots/small-plots.png` (read it with the Read tool).

## Part A · One look per building (rule change)

User rule: "Buildings should always have JUST one color and JUST one type of window, even when these are plotted, those should never change on the one building."

Behaviour required:

1. Every plot of one building footprint has the same wall colour (palette pick and jitter), the same window row, the same brick course and the same roof colour as the building itself. Today `plots.ts:399-425` rolls these per plot (salts `810 + 8p + k`, k = 0..5) and enforces a ΔE 10 gap between neighbours. That per-plot variation and the gap rule are removed, not switched off behind a flag.
2. One window type per building also across floors: the civic attic row (`storeyBands`, `plots.ts:206-224`, applied at `decor/walls.ts:73`) that swaps the top storey's windows is removed. Ground-floor shopfronts are not windows and stay as they are.
3. Plots keep their structure: joints, pilasters at joints (`cityGeometry.ts:846`), roof break (`roofPlots.ts:30-47`, the break stays, its colour is the building's), cornice step (`decor/cornice.ts:25-28`), bay or balcony feature (`decor/projections.ts:75-97`, :184).
4. Remove fields, types and helpers that only carried per-plot looks. If `Plot` still needs a `seed` for projections, it stays.
5. Two different neighbouring buildings may still differ; nothing changes there.

Tests that pin the old rule and must be rewritten to the new rule (not deleted without a replacement): `plots.test.ts:165` "never gives neighbouring plots the same colour", `:178` "keeps the building's look on the first plot"; `decor/walls.test.ts:222` "paints each plot in its own look", `:256` "swaps the top storey's windows"; `decor/projections.test.ts:148` "takes the plot's windows"; `roofPlots.test.ts:74` "gives each piece its plot's roof colour". New invariant test: for a long frontage split into several plots, every wall quad of the building carries one colour and one window row, and every roof piece one roof colour.

## Part B · No sliver plots or panels (diagnose first)

User report: "some of our changes resulted in some plots being unreasonably small". In the screenshot a pale stucco or office-like building on a curved frontage shows normal-width panels and, between them, strips about a quarter as wide whose windows are squeezed into very thin slits, on every floor.

The cause is not known. Candidates from recon, none verified:

- `plots.ts:331-332`: with a previous building, a chain of 24 m or less becomes one plot of any width, so a short chain can be a sliver.
- `plots.ts:306-326`: cuts at corners that turn under 20°, on a curved frontage made of many short wall segments.
- Not plots at all: short wall segments on a curve where `wallSpan` fits a window bay into a wall far narrower than `BAY_METRES`, squeezing the window texture.

Do this in order:

1. Diagnose. Find where it happens in a real city (London data in `shared/data/`), reproduce it in a dev view or a test, and name the cause with numbers: how many walls or plots are affected across each city file, and the narrowest widths.
2. Fix the cause with a rule, for example: a plot narrower than its kind's minimum width merges into its neighbour; a wall segment too narrow for one full window bay at natural proportions gets a plain wall (no window) or shares one window layout with the adjoining collinear or near-collinear segments, so windows are never horizontally squeezed. Pick what the diagnosis supports. A window is never drawn narrower than its natural width by more than 15 %.
3. Check the rule against `shared/data/school.json` and every other city file in `shared/data/`.
4. If the cause lies outside your fence, or the blast radius is large (more than about 300 lines of change), stop and report cause, numbers and your proposal instead of fixing.

Tests: the rule on a small synthetic footprint (a curved frontage made of short segments; a short chain beside a previous building). Whole-city tests may ratchet a maximum (for example "no plot under N metres") but never pin exact counts.

## Fence

`client/src/render/buildings/**`, `client/src/render/facades.ts`, `client/src/render/facadeAtlas.ts`, `client/src/render/cityGeometry.ts` (building wall code only), and their tests. Dev pages under `client/src/dev/` only to add a view you need for verification, if none exists. No docs.

## Verify by looking

After both parts pass their tests, commit and follow `docs/superpowers/ledger/briefs/remote-browser.md`. From street level (chase camera height or a dev camera view at about 3 m above the road, 20–40 m from the facade) take:

- before and after of the building from the user's screenshot or of one with the same defect (base SHA for before);
- three long terraced frontages in London that are split into plots, showing one colour and one window type per building, with joints, roof breaks and cornice steps still visible.

Read every screenshot yourself at full size. A fix that tests green but still shows a sliver or a second colour is not done.

## Done check

```
cd /Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/sf-buildings
timeout 600 npx vitest run --project client client/src/render
timeout 600 npx vitest run --project city
timeout 600 npm run typecheck
timeout 600 npm run lint
```

All pass with zero warnings. After the tests pass, break each new rule once (give one plot its own colour; let one sliver through) and note which test went red, then restore.

## Report

The template in sf-common.md. Under "Measured": the diagnosed cause with counts per city before and after, the minimum widths you chose, every removed symbol.
