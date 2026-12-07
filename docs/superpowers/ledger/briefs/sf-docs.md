# T9 · Docs for the street fixes

Workspace: `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/sf-docs`, branch `sf/docs`. Task id for scratch: `sf-docs`.

Read first: `docs/superpowers/ledger/briefs/sf-common.md` (working rules; the "no docs edits" line there does not apply to you), then the whole of `docs/superpowers/ledger/street-fixes.md`. Its "Decisions" and "Measured numbers" sections are your source for what changed and for every number. Then read the code named below before you write about it.

## Goal

Bring the Obsidian docs under `docs/` in line with the code at this commit. Docs describe what the code does now: no history ("previously", "was changed", "no longer"), no ledger talk, no task ids. Obsidian flavour: `[[wikilinks]]` for other notes as the surrounding text does, existing heading levels and table styles kept. Plain short sentences.

Rule for every sentence you write or keep in a section you touch: it needs a line of code that makes it true. Open the code and check. Numbers come from the code first, the ledger second. Do not write a number you could not find in either.

## What changed, and where the docs talk about it

1. Turn signs are deleted (module `turnSigns.ts`, the sign helpers and `routeTurns` in `client/src/game/navigation.ts`, the sign part of the dev `route` stage). Remove every description of them: `docs/architecture/Navigation.md` (the "Turn signs" section around lines 68–75), `docs/architecture/Client.md` (file table near line 72, the `route` stage and `all` near 740), `docs/art/UI and VFX.md` (near 211, 276, 317), `docs/art/Low-Poly Fidelity Plan.md` (near 223: mark the item as removed at the user's request on 2026-12-07 if that file tracks plan status; otherwise delete the line). `client/src/ui/howToPlay.ts` "Chevrons on the road" means the route ribbon and stays.
2. Destination label and plates: `DestinationBeacon.placeLabel` in `client/src/render/markers.ts` and `platePlacement` in `client/src/render/plates.ts` keep the label and the PICK UP / DROP-OFF plates at their world anchor; there is no clamp to the frame and no behind-camera fallback. Docs: `docs/architecture/Client.md` (near 562, 580–584, 735), `docs/architecture/Navigation.md` (near 42, 51), `docs/architecture/Game Rules.md` (near 238, 665), `docs/art/UI and VFX.md`.
3. Buildings: one look per building, plots keep structure only; bays 85–115 % of natural width with plain end strips; cropped bays on short facets; folded runs along curves (`client/src/render/buildings/frontage.ts`, `MAX_FOLD_TURN`); dormer rule; invariants I12, I13, I14; shop clearance to the shelf's full depth; exposure probes. Code: `client/src/render/buildings/plots.ts`, `frontage.ts`, `decor/walls.ts`, `decor/projections.ts`, `roofPlots.ts`, `exposure.ts`, `checkWalls.ts`, `client/src/render/facadeAtlas.ts`, `client/src/render/roofKit/dormers.ts`. Docs: `docs/art/City and Landmarks.md` (plots section near 208–221, and wherever window bays, I-invariants and dormers are described), `docs/art/Low-Poly Fidelity Plan.md` (near 166), `docs/art/fidelity/phase3/Review Pack.md` (near 30), `docs/architecture/Client.md` where it lists building modules.
4. Walkers: pace bands, gaits and the `stroll`, `brisk`, `run` clips, stride per gait, gait hold and hysteresis, unit discs and avoidance, steering rules, edge-only spawns, frame clamp, crossers. Code: `client/src/render/walkers.ts`, `crowdMotion.ts`, `crowd.ts`, `tools/art/crowd_anims.py`. Docs: `docs/art/Vehicles and Characters.md` (crowd rules near 188–297), `docs/art/Model Delivery.md` (crowd clips near 429–452), `docs/architecture/Client.md` (near 48, 63, 768).
5. Crowd figures and faces: regenerated `ped_casual_woman` (prompt in `tools/art/tripo/assets.tsv`), skirt crotch fallback, bridge rule for garments below the hips, `pressed_face` intake step, random faces (16 faces, facial hair cells, bold row by distance, face band in the atlas, `faceLook` instance attribute, `npm run art:faces`, the `art:check` face band guard). Code: `client/src/render/models/people.ts`, `crowdMaterial.ts`, `crowdFaces.ts`, `client/src/render/figures.ts`, `instanceLayer.ts`, `tools/art/crowd_faces.ts`, `tools/art/intake_core.py`, `tools/art/check.ts`. Docs: `docs/art/Model Delivery.md` (crowd figures 368–402, colour zones 403–428, and line 375 which says faces are painted once per figure), `docs/art/Vehicles and Characters.md`, `docs/art/Tripo Queue.md` (the ped_casual_woman row).
6. Props: tight-cage bake, cell area by on-screen importance, texel density floor in `art:check`, bench slats, street sign and post box plates, no embankment lamp. Code: `tools/art/prop_atlas.py`, `tools/art/city_props.py`, `tools/art/atlasCells.ts`, `tools/art/check.ts`. Docs: `docs/art/Model Delivery.md` has no prop section: add a short one ("Street props and the prop atlas": how props are textured, the bake command, cell sizing rule, the density floor, the checks), and fix any other note that describes the prop atlas (`rg -n -i "props_atlas|prop atlas" docs`). A final re-bake that makes the bake byte-reproducible is still being merged; do not write that the bake is reproducible, and do not copy cell sizes per prop into the docs (they move with every bake).

Also run `rg -n -i "turn sign|turnSign|PlotLook|besideWalls|roofFamily|nearestPlot|storeyBands|LABEL_ACROSS|FALLBACK_DISTANCE|STRIDE_METRES|embankment_lamp|embankment lamp" docs --glob '!docs/superpowers/**'` and clear every hit that describes removed code. Files under `docs/superpowers/` are history: do not edit them.

## Looks wrong

While checking sentences against code, keep a list of things in the code that look wrong or that contradict a doc sentence you did not write (at most 10 lines, `path:line — what`). Put it in your report. Do not fix code.

## Fence

Files under `docs/` except `docs/superpowers/**`. No code.

## Done check

```
cd /Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/sf-docs
timeout 600 npx prettier --check docs
timeout 600 npm run lint
```

Both pass. Commit on `sf/docs`, do not push.

## Report

SHA; the list of files changed with one line each; what you verified by reading code and what you took from the ledger only; the looks-wrong list; open questions. At most 3,000 characters.
