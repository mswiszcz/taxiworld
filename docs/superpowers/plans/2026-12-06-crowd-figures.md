# Crowd Figures Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `npm run art:intake -- ped_<name>.glb` turns a whole dressed Tripo figure into a rigged 600-triangle crowd figure and a 200-triangle far figure with four recolourable zones, staged for the later crowd switch.

**Architecture:** A new intake kind `ped` reuses the body path (stand, landmarks, 18-bone skeleton, `segment_weights`) without face parts or shape keys. A pure rule in `intake_core.py` sorts each face into a colour zone; `intake.py` bakes the figure into a new `crowd` atlas, makes the zones neutral in the texture and writes one material per zone. Nothing in `client/` changes.

**Tech Stack:** Python 3 (`intake_core.py`, unittest), Blender 5.2.1 headless (`intake.py`, `/Applications/Blender.app/Contents/MacOS/Blender`), vitest (`tools/art/*.test.ts`), `tools/art/budgets.json`.

**Spec:** `docs/superpowers/specs/2026-12-06-crowd-figures-design.md`

## Global Constraints

- Six figures: `ped_cap_man`, `ped_casual_man`, `ped_casual_woman`, `ped_glasses_man`, `ped_purple_hair_woman`, `ped_yellow_woman`.
- Near figure ≤ 600 tris, far figure ≤ 200 tris, both from the same Tripo model.
- Heights: 1.75 m for `*_man`, 1.68 m for `*_woman`. Frame: metres, Z up, +X forward, feet on z = 0.
- Zones: `skin`, `hair`, `top`, `bottom`. Everything else is `detail` and is never recoloured.
- No face parts, no shape keys. Faces stay painted in the texture.
- One `crowd` atlas, 1,024 px, one fixed 320 px cell per figure.
- Output is staged in `tools/art/source/crowd/`, like animals. Nothing is written under `client/public/`.
- The persona kit must not change: every existing test in `tools/art/intake_test.py`, `tools/art/*.test.ts` and `client/src/render/persona` stays green, and no shipped GLB or `character_kit` file is rewritten.
- Repo rules: no code comments beyond the existing docstring style, `rg` not grep, `trash` not rm, temp files in `$TMPDIR`, npm with `npm_config_cache=$TMPDIR/npm-cache`, never `.env` in a shell command.

## Review Focus

- A sleeveless or short-legged outfit (bare arms, shorts): bare limbs are `skin`, not `top` or `bottom`. Test in Task 1.
- Top and bottom in the same colour: each still gets its own zone by region. Test in Task 1.
- A layered top (open shirt over a white T-shirt, a backpack): only the dominant colour of the region is the zone, the rest is `detail`. Test in Task 1.
- A bald figure or one whose head is all hat: a missing `hair` zone is allowed and intake still passes. Test in Task 1 and the contract in Task 2.
- A skirt that bridges the legs: the crotch landmark falls back and intake still rigs the figure instead of failing. Test in Task 2 on a stand-in variant.

---

### Task 1: Pure rules for the `ped` kind and colour zones

**Files:**

- Modify: `tools/art/intake_core.py`
- Test: `tools/art/intake_test.py`

**Interfaces:**

- Produces:
  - `KINDS["ped"] = Kind("ped_", "detail", "figure", "crowd", 320)`, `QUEUE["ped"]` with the six names, `FAMILY_OF_KIND["ped"] = "crowd figure"`. `PIECE_KINDS` excludes `ped`.
  - `body_height(name)` returns `FEMALE_HEIGHT` for names ending in `female` or `woman`.
  - `atlas_slots("crowd")` gives six non-overlapping 320 px cells inside 1,024 px.
  - `ZONES = ("skin", "hair", "top", "bottom")`, `DETAIL = "detail"`, `ZONE_NEUTRAL = 0.8`, `FAR_SUFFIX = "_far"`.
  - `colour_zones(faces, landmarks, height) -> list[str]`: `faces` is a list of `(centroid_xyz, rgb)` with rgb in 0..1 linear; `landmarks` is what the body path already computes (it carries `neck_top`, the hip joints and the ankle height; use its existing field names). Returns one of `ZONES` or `DETAIL` per face.
  - `neutral(rgb, zone_median) -> rgb`: the grey with the colour's luminance scaled so a texel equal to `zone_median` becomes `ZONE_NEUTRAL`, clamped to 1.
  - `zone_colours(faces, zones) -> dict[str, str]`: the median colour of each zone that has faces, as `#rrggbb`.

Rule for `colour_zones` (the tests pin it):

1. The skin reference is the median colour of the faces on the front of the head between `neck_top` and the eye line (`EYE_LINE` of the head height).
2. A face within `SKIN_TOLERANCE = 0.12` (RGB distance) of the reference is `skin`, wherever it is.
3. The other faces are grouped by region: head (above `neck_top`), upper (from the hip joints up to `neck_top`, arms included), lower (from the ankle up to the hip joints), feet (below the ankle).
4. In head, upper and lower, the region's dominant non-skin colour (the largest group of faces within `ZONE_TOLERANCE = 0.15` of each other, by area when areas are given, else by count) becomes `hair`, `top` and `bottom`; every other face there is `detail`. Feet are always `detail`.

- [ ] **Step 1: Write the failing tests** in `intake_test.py`, class `CrowdFigureRules`, building faces by hand on a 1.75 m figure:
  - `test_a_ped_is_a_known_kind`: `kind_of("ped_cap_man") == "ped"`, `"ped" not in PIECE_KINDS`, `kind_of("ped_unknown")` raises.
  - `test_women_get_the_female_height`: `ped_casual_woman` → 1.68, `ped_cap_man` → 1.75, `body_base_female` → 1.68.
  - `test_crowd_cells_fit_the_atlas`: six slots, each 320 px, inside 0..1024, no two overlapping.
  - `test_zones_follow_region_and_colour`: head faces brown, torso orange, legs blue, face and hands skin, feet red → `hair`, `top`, `bottom`, `skin`, `detail`.
  - `test_bare_arms_and_legs_are_skin`: skin-coloured faces on the forearms and shins → `skin`.
  - `test_same_colour_top_and_bottom_keep_their_zones`.
  - `test_a_layered_top_tints_only_its_main_colour`: 70 % orange and 30 % white torso faces → orange `top`, white `detail`.
  - `test_a_bald_head_has_no_hair_zone`: no `hair` in the result and `zone_colours` has no `hair` key.
  - `test_neutral_keeps_shading`: `neutral(m, m)` is `(0.8, 0.8, 0.8)`; a texel half as bright gives 0.4; a brighter one clamps at 1.
- [ ] **Step 2: Run** `python3 tools/art/intake_test.py CrowdFigureRules` — expected: errors on the missing names.
- [ ] **Step 3: Implement** the names and functions above in `intake_core.py`.
- [ ] **Step 4: Run** `python3 tools/art/intake_test.py` — expected: `OK`, every earlier test still passing.
- [ ] **Step 5: Commit** `Add crowd figure rules to intake`.

### Task 2: The Blender path, stand-in, budgets and checks

**Files:**

- Modify: `tools/art/intake.py`, `tools/art/intake_standin.py`, `tools/art/intake_dryrun.sh`, `tools/art/budgets.json`
- Modify if needed for the staged folder: `tools/art/budget.ts`, `tools/art/intake_kit.py` (it must skip `ped`)
- Test: `tools/art/intake.test.ts`, `tools/art/budget.test.ts`

**Interfaces:**

- Consumes: everything Task 1 produces.
- Produces, per figure, in `tools/art/source/crowd/`:
  - `ped_<name>.glb`: node `rig` with the 18 bones, skinned mesh `figure`, ≤ 600 tris.
  - `ped_<name>_far.glb`: the same rig, mesh `figure`, ≤ 200 tris.
  - Materials named by zone (`skin`, `top`, `bottom`, `hair` when present, `detail` when present), all white, UVs in the figure's `crowd` cell. Both files share the cell and the same bake.
  - `asset.extras.zones`: the `zone_colours` dict, in both files.
  - `tools/art/source/crowd_atlas.png` (lossless). No KTX2 until the client reads it.
- Budgets: family `crowd figure far` (`assets: ["ped_*_far.glb"]`, `trisPerRoot: 200`) listed before `crowd figure` (`assets: ["ped_*.glb"]`, `trisPerRoot: 600`); both with `nodes: ["figure", "hips"]` and `materials: ["skin", "top", "bottom"]`.

Behaviour of `intake.py` for `kind == "ped"`:

- Stand the figure exactly as a body (height, facing check, feet on the ground). Do not split loose shells and do not look for face parts.
- Decimate twice from the same high mesh: 600 and 200.
- Classify the near mesh's faces with `colour_zones` after the bake, sampling each face's colour from the baked cell; classify the far mesh the same way.
- Replace the texels of each zone's faces in the atlas cell with `neutral(texel, zone median)`; `detail` texels stay as baked.
- Skin with `segment_weights` as a body. No shape keys.
- Refuse, with a message naming the figure, when `skin`, `top` or `bottom` has no faces.

- [ ] **Step 1: Stand-in.** In `intake_standin.py` add two dressed figures built from the existing stand-in body with coloured regions: `ped_casual_man` (brown hair cap, orange top with a white panel, blue legs, red feet, bare forearms) and `ped_casual_woman` (hair, pink top, a grey skirt joining the thighs, bare shins). Add both to `intake_dryrun.sh`.
- [ ] **Step 2: Write the failing tests** in `tools/art/intake.test.ts`, reading the dry-run fixtures the way the existing tests do:
  - `ped_casual_man.glb` has mesh `figure`, the 18 bones, at most 600 tris, materials `skin`, `hair`, `top`, `bottom`, `detail`, no morph targets.
  - `ped_casual_man_far.glb` has at most 200 tris and the same bone names.
  - `asset.extras.zones.top` is orange (red channel highest, blue lowest) and `bottom` is blue.
  - `ped_casual_woman.glb` (the skirt) exists and has every vertex weighted (weights sum to 1).
  - In `budget.test.ts`: `ped_casual_man_far.glb` resolves to `crowd figure far` and `ped_casual_man.glb` to `crowd figure`.
- [ ] **Step 3: Run** `npm_config_cache=$TMPDIR/npm-cache npx vitest run tools/art` — expected: the new tests fail on missing fixtures.
- [ ] **Step 4: Implement** the `ped` branch in `intake.py`, the budgets, and make `intake_kit.py` and `art:check` treat the staged crowd folder as they treat staged animals.
- [ ] **Step 5: Run** `tools/art/intake_dryrun.sh`, then `npx vitest run tools/art`, `python3 tools/art/intake_test.py`, `npm run art:check`, `npx vitest run --project client client/src/render/persona`, `npm run typecheck`, `npm run lint` — expected: all pass; `git status` shows no change under `client/public/`.
- [ ] **Step 6: Render a check sheet** of both stand-in figures (near and far, front and side, zones tinted in four loud colours) to `$TMPDIR` and report the path, so the orchestrator can look at it.
- [ ] **Step 7: Commit** `Take whole crowd figures through intake`.

### Task 3: Docs

**Files:**

- Modify: `docs/art/Tripo Queue.md`, `docs/art/Model Delivery.md`, `docs/art/Low-Poly Fidelity Plan.md`, `docs/art/Vehicles and Characters.md`

- [ ] **Step 1:** `Tripo Queue`: add a "Crowd figures (6)" section (names, 600 / 200 tris, whole dressed figure, empty hands, same pose as the bodies); say the six `ped_*` boards are now Tripo inputs, not only assembly references; the character kit stays for players.
- [ ] **Step 2:** `Model Delivery`: a "Crowd figures" section (what to deliver, what intake does, zones and how they are found, the refusal message, where the files are staged, the `crowd` atlas cell), and the two budget rows.
- [ ] **Step 3:** `Low-Poly Fidelity Plan` 2.2, 5.3 and 5.4 and `Vehicles and Characters`: the crowd is six whole figures with four colour zones; the kit is for players. Link the spec. State that the game still draws `pedestrians.glb` until 5.3.
- [ ] **Step 4: Run** `npm run lint` — expected: pass.
- [ ] **Step 5: Commit** `Document the crowd figure path`.
