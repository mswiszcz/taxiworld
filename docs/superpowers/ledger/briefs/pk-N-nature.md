# N — More pack props and pack nature in the city (Opus)

Read `docs/superpowers/ledger/briefs/pk-common.md` first and follow it.

**Workspace:** `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/pk-trees-ground`, branch `pk/nature`, base `dffde19f`.

## Goal (user decision)

Add the pack's other fitting props and its nature elements to London, so streets, parks and riverside read richer and match the pack look.

## Read first

- Recon: `/private/tmp/claude-501/s/658470383129/scratchpad/recon-props.md` (every pack family with London fit yes/maybe/no, and our placement systems with `path:line`: `scatter.ts` kinds 38–63, road rules 238/303, park 993, plaza 934; `blockDressing.ts` 139/166/204; `junctionFurniture.ts` 107–139; `waterfrontProps.ts` 73).
- `tools/art/pack_props.py` (your own pipeline), `client/src/render/streetLife.ts` (pack batch), `scatter.ts`, `vegetation*.ts`.

## Scope

1. **Nature (Environment/Nature):** rocks, plants, bushes, flowers, grass tufts that read in a city park or riverside (no mountains, cliffs, farm crops, desert). Place them in parks, green areas, planters' surroundings and river banks: clusters, not uniform scatter; denser at park edges and paths, none on roads/pavement walkways.
2. **Props (only "yes" families, plus "maybe" ones you judge London-fitting on renders):** park fences, park paths/lights where parks have none, playground sets (one per park above a size threshold, on grass, clear of paths), fire hydrants, utility/telegraph poles only where they fit London (skip if they read US), scaffolding sidewalk sheds (a few on street fronts, clear of junctions and bus stops), rooftop chimneys/vents/AC units (only if a roof placement system exists; otherwise list it as an open question for the buildings task — do not touch buildings files, another worker owns them), riverside seawall pieces only if the riverside has a slot for them.
3. Skip: anything with US branding, US road signs, beach, farm, airport, amusement park, billboards (parody-ads rule), mailbox (we have post_box), bus stop and phone (ours are London).

## Rules

- One texture: everything on the shipped pack atlases (move 01_A faces to identical swatches, as you did before). Far LODs for anything tall enough to be seen beyond 60 m.
- Budgets: new families in `tools/art/budgets.json` as needed; raise byte totals only with the measured number in your report.
- Performance: instanced/batched like the existing pack batch; report added draw calls and instance counts for London desktop and phone, and frame time before/after on the box. Phone/low quality may thin nature density.
- Placement rules must hold on `shared/data/school.json` (plazas and service roads only); never pin whole-city counts in tests.
- Collision: decide per kind whether the cab hits it (rocks, playground, hydrant, poles, sheds yes, solid or smashable as similar existing props are; grass/flowers no). Follow the existing smash/collision registries.

## Fence

`tools/art/pack_props.py` (or a new `pack_nature.py`), new GLBs, `tools/art/budgets.json` new families, `client/src/render/{scatter,streetLife,vegetation*,blockDressing,junctionFurniture,waterfrontProps,smashables,propHits*,cityView}.ts` and their tests, the props/collision registries those use. Not buildings/facade/decor/roofKit/cityGeometry files (worker B1 owns them), not garage files, not docs, not package.json.

## Done check

```sh
timeout 600 npm run art:check
timeout 900 npx vitest run --project client client/src/render
timeout 600 npx vitest run tools/art
timeout 600 npm run typecheck
timeout 600 npx eslint <every file you touched>
```

Visual: Blender renders of each new model; box captures before vs after of a park, a riverside, a shopping street and a residential street, plus one phone capture. Report per model tris/bytes and the placement rule.
