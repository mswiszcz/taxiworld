---
title: Pack swap ledger
tags:
  - art
  - ledger
---

# Pack swap ledger

Replace Tripo and hand-scripted traffic, crowd, street props and trees with models from the purchased Poly Pro Universe pack (formerly Simpligon Universe). Integration branch `art/pack-trial`, worktree `.claude/worktrees/pack-trial`, base `499936bf`.

## Decisions (2026-12-07, user)

1. **Style:** adopt the pack's look (clean low-poly, realistic proportions). No reshaping toward the old chunky-toy direction. `docs/art/Art Direction.md` gets rewritten to it.
2. **Scope:** pack for traffic, crowd, street props and trees. Buildings and roads stay generated from OSM. London-only models (black cab, double-decker, phone box, landmarks) stay ours, recoloured to match.
3. **Traffic paint:** keep the runtime per-car tint. Blender splits each pack car's paint into a white `paint_*` material.
4. **Traffic windows:** tinted dark, so interiors are deleted entirely.
5. **Budgets:** raise moderately. Cars about 4–5k tris (interiors gone, wheels simplified); crowd figures about 1,500 tris (heavy outfits decimated). Check phone frame rate in the trial.
6. **Licence:** the pack's models must not ship as plain extractable files. Before release, models go into an encrypted pack loaded by `client/src/render/assets.ts` `loadModel`. Source and derived files never go to a public place. Pack source lives in `3dmodels/package/` (gitignored).

## Decisions, round 3 (2026-12-07)

8. Buildings: rework how buildings are made using the pack's facades; current buildings do not meet the target quality. Design first (recon `rc-buildings`), then decide with the user.
9. Add the pack's other fitting props and its nature elements (rocks, plants, bushes) to the city.
10. No coins or animals in the pack. Animals: regenerate in Tripo to match the pack style (text prompts only, no pack renders as input: licence forbids AI use of pack assets); the dog has no leash.
11. Crowd animation looks stiff: move to Mixamo clips retargeted to the 18-bone rig (clips from a Mixamo stock character, no pack upload).
12. Normal maps: skipped.
13. Garage scene: dress the interior with pack interior items.

## Source facts (measured)

- FBX: `3dmodels/package/src/FBX/Individual Assets/{Vehicle/Land,Characters,Props,Environment,...}`. Blend: `src/Blend/Assets.blend`. Textures: `src/Textures/T_SimpligonUniverse_0N_*.png` (FBX names them `TextureNN.png`: relink).
- Cars: 9–12k tris; body + `_Door_FL/FR/RL/RR` (+`_Glass`), `_Trunk`, `_SteeringWheel`, `_Wheel_FL/FR/RL/RR`, `_Glass`, `_NumberPlate*`; one material `M_SimpligonUniverse_03_A` + `M_SimpligonUniverse_Glass_Vehicle`; atlas `T_SimpligonUniverse_03_*` 4096².
- Characters: `Characters.fbx`, 40 meshes `SK_Char_*` on one 36-bone armature (spine…spine.03, neck, head, shoulder/upperarm/forearm/hand + 6 finger bones per side, pelvis/thigh/shin/foot/toe per side); 1.2–2.8k tris; 1.76 m; atlas `T_SimpligonUniverse_02_*_01`. Attachments (hair ~300 tris, beards, glasses, hats) are separate unskinned meshes.
- Blender must run with the sandbox off (Metal detection crashes in the sandbox).

7. **Texture route (lead, from design recon):** the client samples the pack's own atlases (Route A). `client/src/render/packAtlas.ts` loads `textures/pack_<vehicles|characters|props>-<1024|512>.ktx2` (UASTC). Re-baking into our 25–320 px cells would lose the pack's detail. Paint becomes a white `paint_body` material re-pointed at a white texel, so the runtime tint still works (the A–D variant textures differ in 47 % of texels, so they are no paint mask).

## Trial feedback (2026-12-07, user)

- Cars: windows must look like the previous cars' windows.
- Crowd: brighten the textures, add variety (12 figures, per-person clothing tint).
- Trees: bring back the old colours by recolouring.
- Props: pack quality is better; keep replacing (café chairs and other elements). London-specific props (phone box, post box, bus stop, street sign, traffic lights, Thames boats, pier, gulls) stay ours.
- `pack_props` and `pack_characters` stay separate files: the characters atlas gets its own colour grade.

## Open

- Fare colour: customers no longer wear the fare colour on their shirt (rule 6); ring and marker carry it.
- `PASSENGER_HIP` 0.66 → 0.74 (pack hips at 0.765–0.803 m).
- `totalBytes` raised 3,932,160 → 4,718,592 and group `vehicles and characters` 2,097,152 → 2,949,120 (now includes `pack traffic`; measured 2,753 KB after T2b).
- Props and trees use `T_SimpligonUniverse_02_A_01`, the same image as the characters: `pack_props` and `pack_characters` are duplicate files (378 KB each). Merge into one set in cleanup.
- Pack trees are smaller (4.2–5.75 m vs 5–10.3 m) and darker green than ours; pack bollard is a 0.15 m wooden post, pack lamp 3.68 m vs 4.72 m. User to judge London fit.
- `scatter.ts` `CANOPY_HALF_WIDTH` 2.5–2.9 m now wider than pack crowns (~2.1 m).
- London localisation of the vehicle atlas (NYC plates, US signs) after the trial is judged.
- Encrypted model pack (licence) after the trial is judged.

## Round 3 status (2026-12-08)

| Task                                               | Status      | Merge                                  | Next action                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| -------------------------------------------------- | ----------- | -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Props 2–3, cleanup 1–2                             | merged      | 79cb3a20, e2125848, f0fa04c5, 641b72c7 | none                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Garage interior + light                            | merged      | e0a924ee, ec8c4fcd, 90cf0be5           | none                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Trees on ground                                    | merged      | 1b0cbe6c                               | none                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Nature 1–2                                         | merged      | b38284b3, 0ea7461c                     | none                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Facades (kit, B3) + pilasters (B4)                 | merged      | 81d8da68, f8905d8d                     | `CITY_PACK_VERSION` 3 bumped early so the trial rejects main's v2 packs (done)                                                                                                                                                                                                                                                                                                                                                                     |
| Stepped buildings on slopes (B5)                   | dispatched  |                                        | verify pk-stepped report (base bb5db546)                                                                                                                                                                                                                                                                                                                                                                                                           |
| Debris for every break, 2× momentum (B6)           | merged      | 6b4e6b29                               | none                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Bench placement, prop elevation, empty spaces (B7) | dispatched  |                                        | verify pk-placement report (base aea9eb34)                                                                                                                                                                                                                                                                                                                                                                                                         |
| Park crowds 3×, streets −10 % (B8)                 | dispatched  |                                        | verify pk-crowd-parks report (base aea9eb34)                                                                                                                                                                                                                                                                                                                                                                                                       |
| Balconies (B9)                                     | queued      |                                        | after B5 merges: 3D balconies only on `stucco` kind and off where the stucco stack bakes them (`decor/projections.ts:59-80`); brief to bring them to terraces and mansions                                                                                                                                                                                                                                                                         |
| crash particles                                    | merged      | aea9eb34                               | none                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Line-ups + floating animals (B8b)                  | queued      |                                        | send scratchpad brief B8b-lineup.md to pk-crowd-parks after its B8 report (crossing queue on wall line, dodge stacking, squirrel on undrawn tree, dog spot.z)                                                                                                                                                                                                                                                                                      |
| Raised pavement, visual only (B10)                 | queued      |                                        | after B5 and B7 merge: `KERB_RISE` 0.1 → 0.15 m (user). The kerb is a 0.45 m wedge sloping from the top back down to `KERB_FOOT` 0.02 m (`kerbProfiles`, cityGeometry.ts:1606-1623) and the pavement is the ground: raise the whole pavement surface to the kerb top up to the building line (user: "it should stay 0.15 m above the road"). People, props, animals, building bases, cars on the pavement sit on the visual top; physics unchanged |
| Mixamo crowd clips                                 | waiting     |                                        | user downloads clips to `3dmodels/mixamo/`; then brief a retarget worker                                                                                                                                                                                                                                                                                                                                                                           |
| Tripo animals                                      | not started |                                        | brief: text prompts only, named parts for `animalLayer`, dog without leash                                                                                                                                                                                                                                                                                                                                                                         |
| Final                                              | not started |                                        | merge main, citybake, Opus review, remote gate, user judges on :5175                                                                                                                                                                                                                                                                                                                                                                               |
| Docs                                               | after final |                                        | include stale lines `docs/art/Textures.md` 16, 62 and `docs/architecture/Client.md` 178, 427; `art:trims` script                                                                                                                                                                                                                                                                                                                                   |

## Tasks

| #   | Task                                                                                     | Tier  | Status            | Branch     | SHA | Next action   |
| --- | ---------------------------------------------------------------------------------------- | ----- | ----------------- | ---------- | --- | ------------- |
| T1  | Traffic cars (Blender + client)                                                          | opus  | dispatched        | pk/traffic |     | verify report |
| T2  | Crowd figures (Blender + client)                                                         | opus  | dispatched        | pk/crowd   |     | verify report |
| T3  | Street props and trees (Blender + client)                                                | opus  | dispatched        | pk/props   |     | verify report |
| D   | Docs: Art Direction rewrite, Model Delivery, Vehicles and Characters, City and Landmarks | haiku | after T1–T3 merge |            |     |               |

## Worker runs

| #   | Tier  | Kind  | Task                                           | Wall time | Outcome   | Notes                                                                                                  |
| --- | ----- | ----- | ---------------------------------------------- | --------- | --------- | ------------------------------------------------------------------------------------------------------ |
| 1   | haiku | recon | model contracts (traffic, crowd, trees, props) | 4 min     | accurate  |                                                                                                        |
| 2   | opus  | recon | texture route A vs B                           | 2 min     | accurate  |                                                                                                        |
| 3   | opus  | impl  | T1 traffic                                     | ~35 min   | fixed     | black tail-lamp segments: back-facing lamp faces culled (worker miss); report truncated at 3,000 chars |
| 4   | opus  | impl  | T2 crowd                                       | ~45 min   | clean     | kept pack skin weights (36→18 bones); report truncated at 3,000 chars                                  |
| 5   | opus  | impl  | T3 props and trees                             | ~50 min   | clean     | re-bake touched 21 other prop GLBs' UVs (forced, reported)                                             |
| 6   | opus  | impl  | T1b traffic windows + notch                    | ~25 min   | clean     | needed one budgets.json line outside fence (brief gap: lead named `interior` in the family)            |
| 7   | opus  | impl  | T2b crowd round 2                              | ~35 min   | clean     |                                                                                                        |
| 8   | opus  | impl  | T3b trees + props                              | ~45 min   | clean     | hedge gaps found and fixed by the worker                                                               |
| 9   | opus  | impl  | B1 facades rounds 1–2 (pack bakes + 3D fronts) | ~3 h      | discarded | lost London character, 17× tri budget, sill wedges, fence breach (reported)                            |
| 10  | opus  | impl  | B3 London facade kit (2 phases)                | ~2.5 h    | clean     | merge bar met in terrace and stucco, curve and shopping about equal; I2 low 1258→1445 explained        |
| 11  | opus  | impl  | B4 plot pilasters + string courses             | ~20 min   | fixed     | round 2 for horizontal ledges: brief gap (user said "ledges", brief scoped them to doubled bands only) |
| 12  | opus  | impl  | B6 debris + 2× momentum                        | ~35 min   | clean     | propBreaks.ts outside fence (4 lines, reported); no capture possible for smashes                       |
| 13  | opus  | impl  | B6b debris only, speed + 5 m/s                 | ~25 min   | fixed     | round 2 removed dead code in match/schoolRun/chunks (outside fence, cleared by lead)                   |
