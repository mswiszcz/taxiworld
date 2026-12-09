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

| Task                                     | Status           | Merge                                  | Next action                                                                                                                                                                                                                                                     |
| ---------------------------------------- | ---------------- | -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Props 2–3, cleanup 1–2                   | merged           | 79cb3a20, e2125848, f0fa04c5, 641b72c7 | none                                                                                                                                                                                                                                                            |
| Garage interior + light                  | merged           | e0a924ee, ec8c4fcd, 90cf0be5           | none                                                                                                                                                                                                                                                            |
| Trees on ground                          | merged           | 1b0cbe6c                               | none                                                                                                                                                                                                                                                            |
| Nature 1–2                               | merged           | b38284b3, 0ea7461c                     | none                                                                                                                                                                                                                                                            |
| Facades (kit, B3) + pilasters (B4)       | merged           | 81d8da68, f8905d8d                     | `CITY_PACK_VERSION` 3 bumped early so the trial rejects main's v2 packs (done)                                                                                                                                                                                  |
| Stepped buildings on slopes (B5)         | merged           | 95948bcd                               | follow-ups: shared bay layout across sections (b1149), corner buildings set by another street                                                                                                                                                                   |
| Debris for every break, 2× momentum (B6) | merged           | 6b4e6b29                               | none                                                                                                                                                                                                                                                            |
| Placement + fill (B7)                    | merged           | 4a75b0a3                               | plaza tree/bench grid, forecourt islands, yards behind service lanes, lane nooks; courtyards left bare (not seen from roads)                                                                                                                                    |
| Park crowds 3×, streets −10 % (B8)       | merged           | crowd-parks merge                      | none (park density 13× accepted)                                                                                                                                                                                                                                |
| Balconies (B9)                           | merged           | balconies merge                        | none (glass towers get none; +15 % building tris accepted)                                                                                                                                                                                                      |
| crash particles                          | merged           | aea9eb34                               | none                                                                                                                                                                                                                                                            |
| Line-ups + floating animals (B8b)        | merged           | crowd-parks round 3 merge              | none                                                                                                                                                                                                                                                            |
| Sunken road, visual only (B10)           | merged           | db015379                               | CITY_PACK_VERSION 6 (road mask ~3.2 MB). Follow-ups: skirt edge jagged at 0.5 m mask cells; faint seam where minor and service asphalt overlap; Waterloo island kerb reads thinner; streetSmash "throws the debris at 25 m/s" flaky (~2/8)                      |
| Roof z-fighting (B5c)                    | dispatched       |                                        | verify pk-stepped round 3 (rebased on art/pack-trial)                                                                                                                                                                                                           |
| Simple shopfronts (B11)                  | reverted         | 46ba1098                               | user chose the plain kit shop bay, no art: replacement commits reverted, removal kept. Follow-up: black door-frame slivers in shopfront.webp                                                                                                                    |
| Windows never cut (B5d)                  | merged           | 25a0e331                               | I16 at 0; I14 +10 London (bays dropped near walls) accepted                                                                                                                                                                                                     |
| Deeper balconies (B9b)                   | rejected by user |                                        | replaced by B9c                                                                                                                                                                                                                                                 |
| Roof z-fight (B5c)                       | merged           | 6cccd409                               | follow-up: 4 mansard sibling slivers (cornice ends at cuts, ledges.ts profileQuads); London b1108/b1113 is a map data fault, baselined at 1                                                                                                                     |
| Balcony models (B9c)                     | merged           | 1d828b42                               | 4 Blender kit pieces, instanced via StreetTrimView; CITY_PACK_VERSION 4 (instance layout changed). Docs pending                                                                                                                                                 |
| Projecting parts (B12)                   | merged           | bays merge + slab shadow               | ledges wrap bays, hipped caps, bay brick tint, shadow bias -0.0001 / normal 0.02, balcony slabs cast                                                                                                                                                            |
| Ledge tone (B12b)                        | merged           | 214b4410                               | user wanted the plot ledges distinct, not bays (lead misread "those parts"): bays back to wall colour, stucco ledges ±12 %                                                                                                                                      |
| Leash dogs (B13)                         | merged           | e1495cd2                               | dogs drawn only beside owners WorldView drew. Ball games removed (user, B15, 8b79e09f)                                                                                                                                                                          |
| Flat bridges (B14)                       | merged           | 54b0cb0a                               | CITY_PACK_VERSION 5. Follow-ups: checkCity.ts loads raw JSON (still sees fake bridges); building at (576.8,-809.3) now grazes a 3.5 m service road at (588,-808)                                                                                                |
| Mixamo crowd clips                       | built            | branch `mixamo-crowd-clips`            | 31 clips from `mixamo/` (not in git), see [[2026-12-08-mixamo-crowd-clips-design]] and [[Model Delivery#Crowd clips]]                                                                                                                                           |
| Pack persona kit (`feat/pack-persona`)   | built            | branch `feat/pack-persona`             | 202 quantized GLBs (3.70 MB) via `pack_persona.py` sharing `pack_characters`, v4 wire format, migration 016, 6-tab editor; Tripo fit/skins/gloves removed; remote gate green and visually verified via headless captures (`[[2026-12-09-pack-persona-design]]`) |
| Tripo animals                            | not started      |                                        | brief: text prompts only, named parts for `animalLayer`, dog without leash                                                                                                                                                                                      |
| Final                                    | not started      |                                        | merge main, citybake, Opus review, remote gate, user judges on :5175                                                                                                                                                                                            |
| Docs                                     | after final      |                                        | include stale lines `docs/art/Textures.md` 16, 62 and `docs/architecture/Client.md` 178, 427; `art:trims` script                                                                                                                                                |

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
| 14  | opus  | impl  | B8 park crowds                                 | ~55 min   | clean     | 4 files outside fence, asked first and approved                                                        |
| 15  | opus  | impl  | B7 benches, elevation, street fill             | ~75 min   | fixed     | fill too mild in captures (brief gap: no visibility bar for the fill)                                  |

## Pitfalls (lead)

- `npm run citybake` skips packs whose city JSON hash and version exist; after code changes that alter pack contents, run `npm run citybake -- --force` and restart the server. Browsers cache packs by the same key (IndexedDB `poki_ignore_taxiworld_city_packs`): clear site data to see new contents.
  | 16 | opus | impl | B5 stepped buildings (2 rounds) | ~110 min | fixed | round 2 for ratchet rises left unproven (worker reported them honestly) |
  | 17 | opus | impl | B8b line-ups + floating animals (2 rounds) | ~40 min | fixed | round 1 missed the confirmed cause (brief updated after dispatch: lead timing gap) |
  | 18 | opus | impl | B9 balconies (2 rounds) | ~50 min | fixed | round 1 claimed "nothing floating" from cameras placed inside buildings (worker miss); glass bands dropped |
  | 19 | opus | impl | B5c roof z-fight (2 rounds) | ~60 min | fixed | round 3 left a parapet regression and unexplained rises (worker miss); round 4 traced them |
  | 20 | opus | impl | B9b deeper balconies | ~30 min | clean | asked before editing check.ts outside its fence |
  | 21 | opus | impl | B11 simple shopfronts (2 rounds) | ~70 min | fixed | round 1: fascia too tall, dark interiors, glare stripe, name/type mismatches (brief gap: no proportions or brightness given) |
  | 22 | opus | impl | B9b deep procedural balconies | ~30 min | discarded | user: "look like shit"; lead passed it on captures (lead miss: procedural box/line look accepted) |
  | 23 | opus | impl | B5d windows never cut + merge | ~70 min | clean | stalled once waiting on a background done check; resolved projections.ts conflict |
  | 24 | opus | impl | B9c balcony models (Blender kit) | ~60 min | clean | changed the pack layout without a version bump (lead bumped to 4); first merge instruction missed |
  | 25 | opus | impl | B12 projecting parts (2 rounds) | ~90 min | fixed | round 1 tone too subtle on brick (brief gap: "a bit more distinguishable" unquantified) |
  | 26 | opus | impl | B7 placement + fill (3 rounds) | ~4 h | fixed | stalled twice waiting on the box; round 2 scattered crates on plazas (brief gap: no per-context recipe rule) |
  | 27 | haiku | impl | B12b ledge tone | ~15 min | clean | missed a stale test in cityGeometry.test.ts outside its done-check scope (brief gap: done check scoped to buildings/) |
  | 28 | opus | recon | raised slab cause | ~20 min | accurate | street-level OSM bridge decks |
  | 29 | opus | impl | B13 leash dogs | ~40 min | clean | no in-game capture (dev camera has no fauna) |
  | 30 | opus | impl | B14 flat bridges | ~25 min | clean | |
  | 31 | haiku | impl | B15 remove ball games | ~15 min | clean | rebuilt animals.glb, updated docs |
  | 32 | opus | impl | B10 sunken road (2 rounds) | ~2.5 h | fixed | round 1 left sky holes at kerbless mouths and floating overlays (brief listed them; worker deferred) |
