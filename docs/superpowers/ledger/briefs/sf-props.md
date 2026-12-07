# T5 · Prop textures

Workspace: `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/sf-props`, branch `sf/props`. Task id for scratch: `sf-props`.

Read first: `docs/superpowers/ledger/briefs/sf-common.md`; `tools/art/city_props.py`; `tools/art/prop_atlas.py` (the docstring, `GAP` and `PAD` at 70–71, the bake); `tools/art/source/props_atlas.json` (34 cells, 25–410 px a side); `tools/art/ktx2.sh`; `tools/art/check.ts`; `client/src/render/propAtlas.ts`; `client/src/render/quality.ts` lines 50–100 (atlas size and anisotropy per profile: desktop 1024/16, phone 512/4, low 256/2); `client/src/render/cityView.ts` around 466 (prop material); `docs/superpowers/ledger/fidelity-phase3.md` rows 13, 15 and 27 (earlier atlas defects).

## Goal

User: "Some of the newly added models (benches, etc) have really bad textures, improve it."

Props are procedural Blender models UV-mapped into one shared atlas baked by Cycles (base colour × AO). Phase 3 added or changed these: a_board, banner_pole, barrel, bike_rack, bush, cafe_set, crate_stack, flower_cart, flower_planter, guard_rail, hedge, parasol, signal_*, street_sign, traffic_light, bench, bin, bollard, bus_stop, lamp_post, phone_box, planter, post_box, stall, the trees and their far versions.

Which props look bad and why is not known. Do this in order:

1. **Look.** Render every prop that uses the atlas as a full-size contact strip (front, back, side, three-quarter) with the shipped atlas, at the size it has on screen from the chase camera at about 8 m and at 25 m, for the desktop (1024), phone (512) and low (256) atlases. Also capture benches and five other props in the running game from the chase camera (remote stack). Read every image yourself. List each prop with what is wrong: blur from a tiny cell, ETC1S block noise, AO smears or dark blotches, bake bleed from the gap, seams, stretched UVs, flat or muddy colour, wrong colour, blank areas.
2. **Find causes** with evidence, not guesses: cell size in pixels against the prop's on-screen size, texel density per prop (texels per metre), islands rotated or stretched, bake samples and margin, the Lanczos downscale and ETC1S encode in `ktx2.sh` (compare the source PNG against the decoded KTX2 for the same cell), client filtering and anisotropy.
3. **Fix** the causes for every prop on the list, benches first. Likely tools, pick by evidence: give cells area by on-screen importance and size (a bench seen up close needs far more than 36 px; a prop with flat colours needs only a few texels); a common texel density floor for props seen from the pavement; a larger bake margin so mips do not bleed the fill colour; cleaner AO (more samples, limited distance, clamped contrast); authored detail where a surface reads flat (bench slats and wood grain bands, bin panels, post box plate, planter rim) in the game's flat low-poly style, not photo noise; a better encode for this atlas if ETC1S is the cause (measure file size and GPU memory, and keep every quality profile working).
4. **Stay inside budgets.** The atlas stays 1024 px on desktop unless evidence shows the fix needs 2048; if so, stop and report the numbers (download size, GPU memory on phone and low) before doing it. No new draw calls, no new materials. Triangle budgets in `tools/art/budgets.json` hold. No art on faces the chase camera never sees (undersides, backs against walls): take their texels away and give them to visible faces.
5. Re-bake through the existing scripts (`npm run art:props`, which runs `city_props.py` then `prop_atlas.py`, and the KTX2 step), so the result is reproducible. Blender runs on this Mac. Run `npm run art:check`: every cell holds baked texels, not the fill colour. If your work exposes a defect class the check misses (for example a cell under a minimum texel density), add it to `tools/art/check.ts` with a test.
6. Model files of other families (vehicles, crowd, landmarks, facades) must come out byte-identical; restore them otherwise. `git status` shows only prop GLBs, the prop atlas files and the scripts.
7. **Look again.** Same strips and the same in-game shots after the fix, side by side with the before set, for all three profiles. Read them at full size. If a prop still looks bad after two rounds, change the approach for that prop rather than repeat it, and say so.

Known open item, in scope if cheap: `street_sign` has a blank plate (phase 3 ledger row at line 69 and line 108). Give it a generic plate look (no real street names), or leave it and say so.

## Fence

`tools/art/city_props.py`, `tools/art/prop_atlas.py`, `tools/art/ktx2.sh` (only a prop-atlas-specific mode or flag; other atlases must encode exactly as before), `tools/art/check.ts` and its test, `tools/art/source/props_atlas.*`, `client/public/textures/props_atlas-*.ktx2`, prop GLBs under `client/public/models/` (not `ped_*`, not `crowd_anims.glb`, not vehicles or landmarks), `client/src/render/propAtlas.ts` and its test. `client/src/render/quality.ts` only if evidence demands a profile change; report it as an open question first.

## Done check

```
cd /Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/sf-props
timeout 600 npm run art:check
timeout 600 npx vitest run --project client client/src/render
timeout 600 npx vitest run tools/art
timeout 600 npm run typecheck
timeout 600 npm run lint
```

All pass with zero warnings. (If `npx vitest run tools/art` is not how the `tools/art/*.test.ts` files run in this repo, find the project name in the vitest config and use it.)

## Report

The template in sf-common.md. Under "Measured": the per-prop defect list with cause, cell size before and after for each prop, texel density floor, atlas file sizes before and after per profile, any encode change. Under "Screenshots": before and after strips and in-game shots.
