# T2 — Crowd figures from the pack (Opus)

Read `docs/superpowers/ledger/briefs/pk-common.md` first and follow it.

**Workspace:** `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/pk-crowd`, branch `pk/crowd`, base SHA given in your dispatch message.

## Goal

The six crowd figures (and their far LODs) become pack characters wearing pack hair, animated by the existing clips in `crowd_anims.glb`, textured from the pack's character atlas. Every consumer of the `ped_*` figures (crowd, hailing fares, passengers, cheering) shows the new figures.

| New file           | Pack mesh (`Characters/Characters.fbx`) | Hair (`Characters/SK_Char_Attachment_*.fbx`) |
| ------------------ | --------------------------------------- | -------------------------------------------- |
| `ped_casual_man`   | `SK_Char_Casual_Male_01`                | pick a male hair that suits it               |
| `ped_office_man`   | `SK_Char_Professional_Male_02`          | different male hair                          |
| `ped_old_man`      | `SK_Char_Old_Male`                      | short or none                                |
| `ped_casual_woman` | `SK_Char_Casual_Skirt_Female_01`        | female hair                                  |
| `ped_office_woman` | `SK_Char_Professional_Female_01`        | different female hair                        |
| `ped_gym_woman`    | `SK_Char_Gym_Female`                    | ponytail-like female hair                    |

The six old `ped_*` files and their `_far` files are deleted (replace, don't deprecate); `client/src/render/models/library.ts` lists the new names.

## Read first

- `docs/art/Model Delivery.md` (intake), `tools/art/intake.py` and `tools/art/intake_core.py` (`crowd_figure` path, rig fitting, rigid weights, ped cells, bake), `tools/art/crowd_anims.py` (the 18-bone rest pose the clips are authored against).
- `client/src/render/models/crowdRig.ts` (`RIG_BONES`, parents, `sampleClips`, baked bone texture), `client/src/render/models/people.ts` (`skinnedFigure`, zones from material names, `dressedPerson`, `crowdFace`, facial hair), `client/src/render/models/crowdMaterial.ts` (crowd atlas, zones, faces), `client/src/render/figures.ts` (`figureLayer`), `client/src/render/crowd.ts` (`FIGURE_SCALE`), `client/src/render/models/library.ts`.

## Rules

1. **Rig:** the figure must be skinned to our 18 bones (`root`, `hips`, `spine`, `chest`, `neck`, `head`, and `_l`/`_r` `upper_arm`, `forearm`, `hand`, `thigh`, `shin`, `foot`) in the rest pose the clips expect, with nodes `figure` (mesh) and `hips`, rig node `rig`. Either fit our rig with intake's code, or transfer the pack's own skin weights by merging its 36 bones into ours (fingers → hand, toe → foot, spine.0x → spine/chest, shoulder and pelvis split sensibly). Choose by deformation quality at the elbows, knees and hips, and prove it: render frames of `walk`, `run`, `hail` and `sit` for one male and one female figure.
2. **Pose:** the pack meshes are in a T-pose; the result must match whatever rest pose our clips assume.
3. **Height:** keep the pack's proportions; scale to 1.75 m (men) and 1.68 m (women) like the current figures.
4. **Hair:** merged into `figure`, weighted fully to `head`. Bald pack heads must not show through.
5. **Texture:** UVs stay on the pack character atlas `T_SimpligonUniverse_02_A_01.png` (nudged off swatch edges); encode it to `client/public/textures/pack_characters-1024.ktx2` and `-512.ktx2`. The figure material in the client uses `loadPackAtlas("characters", quality)` as its map.
6. **Colour zones and faces:** pack figures keep the colours of their texture. The per-instance zone tint and the painted faces from `crowd_faces` must not change them (zones neutral / face overlay off for these figures). Variety comes from the six figures and their hair; keep the per-instance randomness that still applies (which figure, which clip phase).
7. **Budgets:** near ≤ 1,500 tris, far LOD ≤ 400 tris (families `crowd figure` and `crowd figure far` in `budgets.json`; you may change only those two entries' `nodes`/`materials` lists to match your design, not the tris). The far LOD must keep the silhouette and colours at 40 m.
8. If the crowd atlas (`crowd-*.ktx2`) and its face rows become unused by any figure, say so in the report; do not delete them in this task.

## Tests

Update `models/crowdRig.test.ts`, `models/people.test.ts`, `models/peoplePin.test.ts`, `models/crowdMaterial.test.ts` and any fixture that names the old figures. Add: one test that a pack figure's zone colours do not change its texture colour (material level), one that the six new names load. No tests of GLB content beyond `art:check`.

## Fence

New or changed Blender scripts under `tools/art/` for the figures (a new `tools/art/pack_crowd.py` is fine; changes to `intake.py`/`intake_core.py` only if you reuse their functions and keep `npm run art:intake:dryrun` and `python3 tools/art/intake_test.py` green), `client/public/models/ped_*.glb`, `client/public/textures/pack_characters-*.ktx2`, the two crowd entries in `tools/art/budgets.json`, `client/src/render/models/{people,crowdRig,crowdMaterial,library}.ts`, `client/src/render/{figures,crowd}.ts`, their tests. Not `package.json`, not docs. If a change outside the fence is needed (passenger or driver code), stop and report.

## Done check

```sh
timeout 600 npm run art:check
timeout 600 npx vitest run --project client client/src/render/models client/src/render/figures client/src/render/crowd client/src/render/packAtlas
timeout 600 python3 tools/art/intake_test.py
timeout 600 npm run typecheck
timeout 600 npx eslint <every file you touched>
```

Visual: Blender renders of all six figures front/back/side in rest pose plus the clip frames from rule 1; then one in-game capture of a pavement crowd and one of a fare hailing. Report tris and bytes per file.
