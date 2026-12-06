---
title: Model Delivery
tags:
  - art
  - tools
date: 2026-12-06
---

# Model Delivery

How to hand over [[Tripo Queue|Tripo]] models so they drop into the game with one command each. Everything below is checked by `tools/art/intake.py` (Blender, headless); a delivery that breaks a rule fails with a message that says which one. The rules themselves are pure Python in `tools/art/intake_core.py`, with unit tests.

> [!info] Scope
> Character bodies and the kit pieces (hair, hats, glasses, tops, bottoms, shoes, gloves, bags) go through intake. Animals are staged only ([[#Animals]]). The player cab does **not** go through intake: its cutting into swappable parts is specified in [[Cab Customisation]]; `intake.py` refuses the name `cabbie`.

## Checklist (per file)

1. **Format:** one `.glb` (glTF binary) with the texture embedded. Base colour only matters; no lighting or shadows painted into it.
2. **Name:** exactly the [[Tripo Queue]] name, lower case: `body_base_male.glb`, `hair_neat.glb`, `top_tshirt.glb`. A name that is not in the queue is refused.
3. **Drop folder:** `tools/art/tripo/models/<name>.glb`.
4. **One piece per file.** A kit piece is only that piece: no body, no head, no stand.
5. **Bodies:** A-pose, upright, feet flat, [[#Faces|face parts]] as separate objects.
6. **Pieces:** already sitting on the base body ([[#Pieces]]).
7. **Triangles to request:** set Tripo's face limit to about 5,000–10,000 per file. More is fine (intake subsamples), fewer loses detail the decimation cannot invent.
8. **Texture:** Tripo's 1,024 or 2,048 px base colour is plenty. Design for colour blocks, not fine print: the game cell is 64–256 px ([[#Texture atlas]]).
9. **Skin and tints:** bodies are bald, one neutral light skin tone, plain bodysuit (skin is tinted in game). Each piece is drawn in one main colour so it can be tinted.

## Where the files live

`tools/art/tripo/models/` is **git-ignored** (rule added to `.gitignore`).

- Tripo exports are large (a textured model is several MB, 36 of them are hundreds of MB) and every revision would stay in history for ever.
- What the game needs is small and is committed: `client/public/models/<name>.glb`, the lossless atlas `tools/art/source/character_kit_atlas.png` and `client/public/textures/character_kit-{1024,512,256}.ktx2`.
- Tripo is not deterministic, so **keep your own copy of the sources** (cloud drive, zip). Intake re-runs from them; the atlas PNG already holds every earlier bake, so redoing one asset never disturbs the others.

## Scale, origin and facing

| What          | Rule                                                                                                                                                                                                                                                                       |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Body scale    | Any. Intake scales it to **1.75 m** (`body_base_male`) or **1.68 m** (`body_base_female`), visual size only: gameplay ranges are unchanged ([[Vehicles and Characters]]).                                                                                                  |
| Body origin   | Any. Intake stands it on `z = 0`, centred on the body axis.                                                                                                                                                                                                                |
| Body facing   | Tripo's default (the front looks along glTF +Z, which is Blender −Y). Intake checks that the toes point ahead of the shins and fails otherwise; pass `--facing +X\|-X\|+Y\|-Y` with the direction the face looks to in Blender. The game contract is **+X forward**, Z up. |
| Piece frame   | The frame of the exported body: metres, +X forward, Z up (glTF +Y up), feet on the floor. No scale or origin is fixed up for pieces.                                                                                                                                       |
| Female pieces | Pieces are fitted on `body_base_male`. Intake refits each male piece to the female skeleton as `<name>_f.glb`. A piece fitted on the female body is delivered with `--body female`, and that file is kept as hand-fitted ([[#What intake does]]).                          |

## Bodies

- **A-pose:** arms about 35° from vertical, palms toward the thighs, thumbs forward, a visible gap between the legs from the feet up to the crotch, feet hip-width apart, head level, neutral relaxed face. The skeleton is fitted from slices of the mesh, so the gap between the legs and the arm angle are what it finds the crotch and the hands with.
- **Proportions:** toy scale, head about 0.33 m (a fifth of the height), hands 1.3×, feet 1.2× ([[Fidelity Gap - Vehicles and Characters#T2. Character pipeline spike (VC-06, VC-29, VC-30). Build, about 5 days|T2]]).
- **Hands:** mittens with a **separate thumb on the front (+X) side**. Intake derives `fist_*`, `thumbs_up_*` and `point_*` shape keys from them.
- **Neck:** a visible narrowing between head and shoulders (the neck bone is found as the narrowest slice). Without one, intake falls back to 80 % of the height and the neck bend will look wrong.

### Faces

Faces are 3D ([[Low-Poly Fidelity Plan]] D2 and the ledger: hero figures get expression shape keys on face geometry). To let intake make the keys, model the face as **five separate objects in the body file**:

| Object             | Model                                                                                                                        |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| `eye_l`, `eye_r`   | an eye each (a flattened ball or disc with at least 2 rows of vertices), sitting at least 5 mm proud of the head             |
| `brow_l`, `brow_r` | a brow each: a thin bar with at least 3 vertices along its length, so the inner end can tilt                                 |
| `mouth`            | a closed mouth as a flat shape with at least 3 vertices across and 2 rows, so the corners lift and the lower half drops open |

- `_l` is the figure's **left** (+Y when it looks along +X), which is the viewer's right when it faces the camera.
- Neutral expression; materials do not matter (intake gives eyes, brows and mouth their own flat colours).
- The face parts count toward the body's triangle budget; about 60–120 triangles for all five is plenty. Intake refuses a body whose face parts alone fill the budget.
- Deliver all five parts or none: intake refuses a body with only some of them and names the ones it found.
- `nose` is optional. Deliver it with the five parts, or leave it out and no nose presets are built.
- Intake joins them to the body and builds the `excited`, `wink`, `surprised`, `determined`, `laugh`, `scared` and `cheer` shape keys (neutral is the basis). Strengths scale with the body height.
- Face presets are shape keys named `<feature>_<preset>` (for example `eyes_wide`, `mouth_smirk`, `nose_long`). The first preset of each feature is the modelled face. Eyes and mouth need the five parts; nose presets need `nose`.
- Every shape key is written at value 0.
- **Face as a region** (eyes modelled into the head, no separate objects): intake prints `no face parts` and skips the expression keys, nothing else changes. Faces then need to be cut out later; deliver separate parts if you can.

## Pieces

Hair, hats, glasses, tops, bottoms, shoes, gloves and bags are delivered **on the body they fit**, because Tripo makes each model alone and only the fitted position tells the game where a piece goes.

1. Import `client/public/models/body_base_male.glb` (once it is in the game) into Blender, or any tool that exports glTF.
2. Move and scale the piece onto it: hair on the skull, a top over the torso with its sleeves along the A-pose arms, shoes on the feet.
3. Delete the body and export **only the piece** as `<name>.glb`, keeping Y up (the glTF default).

Intake checks the piece against the body's landmarks, for its kind. Each kind has a height range and a width range:

- Hair and hats sit on the head. Glasses sit on the face.
- Tops span from the hips to the neck. A top may be at most 1.6 times the hand reach, plus a tenth of the height, wide.
- Bottoms, shoes, gloves and bags each have their own range.

A failure names the region the piece should have been in (for example `hat_beanie: spans z 0.96..1.40 m, the hat region is 1.36..1.85 m`).

Intake then weights the piece to the same skeleton as the body. Each vertex takes the weights of the nearest body-surface point, limited to the bones its kind may follow. Face parts follow the head alone.

> [!question] No Blender?
> If fitting by hand is not possible, say so: an automatic fit from each piece's bounding box to the body regions is the next step, but it needs a decision on how garments cropped differently (crop top, long hoodie) are sized.

## What intake does

```sh
npm run art:intake -- tools/art/tripo/models/body_base_male.glb
npm run art:intake -- tools/art/tripo/models/hair_neat.glb
```

Run it outside the Claude Code sandbox (Blender, `basisu`, ImageMagick). Do the bodies first: pieces read `client/public/models/body_base_<male|female>.glb`.

1. Imports the GLB and bakes the node transforms.
2. Bodies: turns to +X, checks the facing, scales to 1.75 / 1.68 m, stands on the floor.
3. Decimates (collapse) to the family budget, less the face parts ([[#Budgets and contract]]). A raw mesh above 60,000 triangles is collapsed to 60,000 first. The raw mesh is kept for the fit checks, which sample 60,000 surface points spread by area.
4. Unwraps the low mesh into the asset's slot of the shared atlas and bakes Tripo's base colour into it (Cycles, Emit pass, selected to active).
5. Renames to the contract; the material is white and untextured, so the atlas is never duplicated into 36 files.
6. Bodies: fits an 18-bone armature and writes rigid-segment weights. Pieces: weights as in [[#Pieces]].
7. Bodies: writes the shape keys at value 0 (expressions, face presets, hand shapes).
8. Pieces fitted on the male body: refits them to the female skeleton as `<name>_f.glb`, marked `fit: auto`. An existing `<name>_f.glb` marked `fit: hand`, or with no marker, is kept, and intake says so.
9. Exports the GLB
10. Renders the atlas

Then `npm run art:check` and commit the GLB, `tools/art/source/character_kit_atlas.png` and the KTX2 files.

| Option                | Meaning                                                                                                   |
| --------------------- | --------------------------------------------------------------------------------------------------------- |
| `--facing AXIS`       | where the figure looks in Blender after import (default `-Y`)                                             |
| `--body male\|female` | the body a piece was fitted on (default `male`). `female` writes only `<name>_f.glb`, marked `fit: hand`. |
| `--height M`          | animals only: height in metres                                                                            |
| `--out DIR`           | public root (default `client/public`)                                                                     |
| `--source DIR`        | atlas PNGs (default `tools/art/source`)                                                                   |

### Messages

| Message                                                   | Fix                                                               |
| --------------------------------------------------------- | ----------------------------------------------------------------- |
| `not in the Tripo Queue`                                  | rename the file, or add the asset to `QUEUE` in `intake_core.py`  |
| `faces backwards after --facing X`                        | pass the real facing                                              |
| `spans z …, the hat region is …`, `… wide`, `centre line` | refit the piece on the body                                       |
| `run intake on body_base_male first`                      | process the body before its pieces                                |
| `_f.glb is hand-fitted: kept`                             | deliver with `--body female` to replace it, or delete it to refit |
| `lacks node` / `lacks material` / `over the … budget`     | the contract is broken; see the tables below                      |

## Texture atlas

One 1,024 px atlas for the character kit (`character_kit`), one for animals (`animals`). Each asset owns a fixed cell, so re-running one never moves another.

| Cell   | Assets                           |
| ------ | -------------------------------- |
| 256 px | the two bodies (animals: 256 px) |
| 160 px | tops, bottoms                    |
| 128 px | hair, hats, shoes, bags          |
| 64 px  | glasses, gloves                  |

`atlas_slots` in `intake_core.py` packs them shelf by shelf (about 81 % of the atlas). The bake extends each cell 4 px (`MARGIN`), so neighbours never bleed. Relief (normal) baking is not part of intake: the character kit ships base colour only.

## Budgets and contract

Budgets live in `tools/art/budgets.json` like every other model ([[Art Direction#Assets pipeline]]). The kit families use wildcard asset names (`hair_*`), so a delivered file is covered without editing the JSON.

| Family              | Files         | Tris per file |
| ------------------- | ------------- | ------------- |
| `character body`    | `body_base_*` | 1,300         |
| `character hair`    | `hair_*`      | 400           |
| `character hat`     | `hat_*`       | 200           |
| `character glasses` | `glasses_*`   | 100           |
| `character top`     | `top_*`       | 450           |
| `character bottom`  | `bottom_*`    | 350           |
| `character shoes`   | `shoes_*`     | 200           |
| `character gloves`  | `gloves_*`    | 150           |
| `character bag`     | `bag_*`       | 150           |

A full hero figure (body, hair, hat, glasses, top, bottom, shoes and one bag) adds up to 3,150, inside the H0 tier of 3,200. Crowd tiers (C1 ≤ 600, C2 ≤ 200) need their own reduced meshes; that is a later step.

Contract of every output (the same names `art:check` demands):

| Part       | Body                                                                                                                                                                 | Piece                                      |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| Root       | `<name>` (empty)                                                                                                                                                     | `<name>` (empty)                           |
| Nodes      | `rig` (armature) with the 18 bones, `body` (the skinned mesh)                                                                                                        | `rig`, `piece`                             |
| Materials  | `skin` (white, UVs into the atlas), `eye`, `brow`, `mouth`, and `nose` when the nose part is delivered                                                               | the kind: `hair`, `hat`, `top`, `shoes`, … |
| Shape keys | `excited`, `wink`, `surprised`, `determined`, `laugh`, `scared`, `cheer`, `fist_l/r`, `thumbs_up_l/r`, `point_l/r`, and the `eyes_*`, `mouth_*` and `nose_*` presets | none                                       |

Bones, parent in brackets: `root`, `hips` (root), `spine` (hips), `chest` (spine), `neck` (chest), `head` (neck); per side `_l` / `_r`: `thigh` (hips), `shin` (thigh), `foot` (shin), `upper_arm` (chest), `forearm` (upper_arm), `hand` (forearm). Weights are rigid per segment (the nearest bone relative to its radius) and blend only at the elbows, knees and the neck. `root` carries no weights.

## Animals

`cat`, `dog`, `fox`, `squirrel`, `horse`, `duck`, `swan`, `pigeon` and `gull` follow the same path with `--height`, facing and origin on the ground (animals have no body check, so the facing is trusted). The output is **staged** in `tools/art/source/animals/<name>.glb` (single mesh, ≤ 400 tris, material `coat`, UVs in the `animals` atlas), not shipped: the client reads `animals.glb` with one mesh per animated part ([[Animals#Model]]), and cutting a Tripo animal into those parts is not defined yet.

## Dry run

```sh
npm run art:intake:dryrun
```

Builds the stand-in bodies, pieces and a cat inside Blender (`intake_standin.py`: no downloads), runs them through intake into `tools/art/tripo/models/_dryrun/` (a custom work directory must be inside `tools/art/tripo/`, because it is deleted first), and refreshes the five fixtures in `tools/art/intake_fixtures/` that `intake.test.ts` loads and runs through the `art:check` rules. It also checks that a hand-fitted `top_tshirt_f.glb` is kept. Unit tests: `python3 tools/art/intake_test.py` (plain Python, part of `npm test`).

## Related

- [[Tripo Queue]]
- [[Tripo Reference Boards]]
- [[Vehicles and Characters]]
- [[Art Direction]]
- [[Cab Customisation]]
