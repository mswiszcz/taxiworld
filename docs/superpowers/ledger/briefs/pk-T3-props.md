# T3 — Street props and trees from the pack (Opus)

Read `docs/superpowers/ledger/briefs/pk-common.md` first and follow it.

**Workspace:** `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/pk-props`, branch `pk/props`, base SHA given in your dispatch message.

## Goal

Four street props and the four trees (with their far LODs) become pack models, keeping their file names so placement code is untouched.

| Our file (kept)                                                   | Pack candidates (`FBX/Individual Assets/...`)                                                             |
| ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `bench`                                                           | `Props/City/SM_Props_City_Park_Bench_01..03.fbx`                                                          |
| `bin`                                                             | `Props/City/SM_Props_Street_Dustbin_01..02.fbx` (or `Garbage_Bin_01..02`)                                 |
| `bollard`                                                         | `Props/City/SM_Props_Street_Bollard.fbx`                                                                  |
| `lamp_post`                                                       | `Props/City/SM_Props_City_Park_Light_01..02.fbx` or `Environment/Road/SM_Envr_Road_Props_StreetLight.fbx` |
| `tree_round`, `tree_tall`, `tree_small`, `tree_autumn` (+ `_far`) | `Environment/Nature/Generic/SM_Envr_Nature_Tree_01..09.fbx`                                               |

Pick the candidate that reads best for a London street at chase-camera distance, judged on renders; prefer trees with solid foliage over alpha-cut leaves (the street batches have no alpha test). An `autumn` tree may be a pack tree whose foliage UVs move to an orange/brown swatch of the same atlas.

## Read first

- `tools/art/prop_atlas.py` (how these files are built today, export settings, `props_atlas`/`props_glow` materials, `BAKE_SOURCE`, far-LOD specs), `tools/art/source/props_atlas.json` (cells), `tools/art/atlasCells.ts` and `tools/art/check.ts` (cell rules `art:check` enforces).
- `client/src/render/streetLife.ts` (solid and glow `BatchedMesh`, `map: atlas`, per-instance `setColorAt`, signal lamps by name), `client/src/render/cityView.ts` around 150–170 (loading) and 520–600 (`bakeModel`, smashables material with `propAtlas`), `client/src/render/scatter.ts` (`SCATTER_KINDS`, `FAR_LOD_KINDS`, `farModelName`), `client/src/render/modelBake.ts` (`glowing()` by emissive), `client/src/render/propAtlas.ts`.

## Rules

1. **Atlas:** find which pack texture set the chosen models use. If they all use one set, encode it as `client/public/textures/pack_props-1024.ktx2` and `-512.ktx2` (common). If they span several sets, bake the used swatches into one new 2048 sheet in Blender and remap the UVs onto it (swatch centres, 4-texel margin at 2048), then encode that sheet. Report which way you went and why.
2. **Client:** the pack models render through a second solid batch (and glow batch if a lamp glows) whose material uses `loadPackAtlas("props", quality)`; the remaining prop-atlas models keep the current batches. The smashables material (`cityView.ts` ~596) uses the pack atlas for pack models. Per-instance `setColorAt` tints must stay white for pack models unless a kind relied on tint for variety (then pick from pack swatches instead and report).
3. **Lamp glow:** the lamp head keeps glowing at night/bloom as today (`glowing()` is emissive-based): give the lamp's light faces an emissive material.
4. **Scale and footprint:** real-world scale from the pack; the base sits at z = 0 and the origin is where today's model stands (centre of the base). Report each model's height next to today's.
5. **Budgets:** props ≤ 800 tris, trees ≤ 1,200 tris, far LODs ≤ 200 tris. Move the replaced names out of the `atlas prop`, `tree` and `tree far lod` families in `tools/art/budgets.json` into new families `pack prop` (800), `pack tree` (1,200) and `pack tree far lod` (200); you may edit only those entries.
6. **Replace, don't deprecate:** remove the replaced models from `prop_atlas.py`/`city_props.py` generation and their cells from `props_atlas.json`. If that forces a re-bake of the prop atlas, run it (`npm run art:props` with the sandbox off), check `npm run art:check` (every cell must hold baked texels, not the fill colour), and report its wall time. If the re-bake changes other props visibly, stop and report instead of committing.
7. Far LODs are simplified from the near model, same atlas, keeping the silhouette and colours at 120 m.

## Tests

Update `streetLife.test.ts`, `propAtlas.test.ts`, `scatter.test.ts`, `smashables.test.ts`, `tools/art/atlasCells.test.ts`, `tools/art/treeTrunks.test.ts` where they name the replaced models. Add: one test that pack models land in the pack-atlas batch and the rest in the prop-atlas batch. No tests of GLB content beyond `art:check`.

## Fence

New `tools/art/pack_props.py`, `tools/art/{prop_atlas,city_props}.py`, `tools/art/source/props_atlas.json`, the families named in rule 5 in `tools/art/budgets.json`, `client/public/models/{bench,bin,bollard,lamp_post,tree_*}.glb`, `client/public/textures/pack_props-*.ktx2`, `client/public/textures/props_atlas-*.ktx2` and its source PNG if rule 6 re-bakes, `client/src/render/{streetLife,cityView,scatter,propAtlas,modelBake}.ts`, `client/src/render/smashables*.ts`, their tests, `tools/art/{atlasCells,treeTrunks}*.ts`. Not `package.json`, not docs, not traffic or crowd files.

## Done check

```sh
timeout 600 npm run art:check
timeout 600 npx vitest run --project client client/src/render/streetLife client/src/render/scatter client/src/render/propAtlas client/src/render/smashables client/src/render/packAtlas client/src/render/modelBake
timeout 600 npx vitest run tools/art
timeout 600 npm run typecheck
timeout 600 npx eslint <every file you touched>
```

Visual: Blender renders of each chosen model front/side next to today's model at the same scale; then one in-game capture of a street with trees, lamps, benches and bins. Report tris and bytes per file.
