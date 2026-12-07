# B3 — New London facade kit in the pack's style (Opus)

Read `docs/superpowers/ledger/briefs/pk-common.md` first and follow it.

**Workspace:** `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/pk-facades`, branch `pk/facades-kit`, base `63fe3342` (art/pack-trial; today's facades). Branch `pk/facades` (5b3267b3, rounds 1–2) stays for reference: cherry-pick or copy what works from it (`bayOfRow`, the door-bay band, `wallRunsOf`, the portico piece and its placement, tests), not its pack-texture rows.

## Why (user decision after two failed rounds)

Baking the pack's own building fronts lost London character (arches, sash proportions), brought US details and pink curtains, and the 3D fronts cost 17× the triangle budget with sill artefacts. Instead we author **our own** London facade modules, modelled in the pack's visual language (clean low-poly, realistic proportions, flat palette colours with crisp bevels and soft baked AO), bake them into our atlas rows the way `facade_kit.py` → `facade_bake.py` already does, and add a few cheap 3D trims.

## Phase 1 — style sheet (stop and report after this)

Model in `tools/art/facade_kit.py` (Blender Python, the existing kit) new versions of these modules, at real London proportions:

1. Georgian/Victorian terrace: brick, tall 6-over-6 sash (≈1:1.8), stone lintel and sill, ground-floor door with fanlight.
2. Stucco terrace (Belgravia/Notting Hill): painted render, rusticated ground floor, window surrounds, balcony rail on first floor.
3. Classical stone (Regent St / Westminster): arched first-floor windows, keystones, string courses, cornice band.
4. Mansion block: red brick with stone banding, bay rhythm.
5. Shop ground floor: pilasters, fascia band (our shop signs sit on it), stall riser, glazing.
6. Plain/industrial brick and modern office (only where today's rows use them).

Keep every role today's rows have (including arched rows), so no street loses its character. Use the pack palette (sample swatches from `T_SimpligonUniverse_01_A`, describe colours by hex; never copy the PNG). Night windows: the window mask must keep working.

Output: a sheet image of every new row next to today's row (`$TMPDIR/pk-facades-kit/sheet.png`), plus Blender close renders of one bay of each module. Commit, then reply with the report template and the sheet paths. **Do not integrate further until the lead replies.**

## Phase 2 — integrate (after the lead's go)

- Bake the rows, wire `bayOfRow`/door band from `pk/facades` if the new modules need non-4 m bays, rebake city packs.
- 3D trims on street walls only: the portico/door surround (one per street wall, fix the floating sliver), and optionally a cornice run. Budget: ≤ 10k extra tris and ≤ 8 draw calls per view on desktop; phone thinner, low off. Find and fix the cause of the dark wedges under 3D sills before adding any sill geometry (likely the baked sill shadow showing below a 3D sill: don't double them).
- Ratchet: no check count may rise without a stated, proven-harmless reason.
- Captures before/after: terrace, shopping, Regent St curve, a stucco street, high view, phone. Merge bar: clearly better than base up close in terrace, curve and shopping.

## Fence

`tools/art/{facade_kit,facade_bake}.py` and kit sources, rebaked facade textures/maps and city packs, `facadeAtlas.ts`, `facades.ts`, `buildings/**`, `decor/**`, `roofKit/**`, `cityGeometry.ts`, `skyline.ts`, `landmarkSurface.ts`, `checkBaseline.json`, `cityPack.ts`/`cityQuality.ts`/`cityView.ts` only for the trims, `budgets.json` facade/front families, their tests. Do not change `CITY_PACK_VERSION` (the lead bumps it once at the final merge). Not docs, not package.json (report scripts).

## Done check

```sh
timeout 600 npm run art:check
timeout 900 npx vitest run --project client client/src/render
timeout 900 npx vitest run --project city
timeout 600 npx vitest run tools/art
timeout 600 npm run typecheck
timeout 600 npx eslint <every file you touched>
```
