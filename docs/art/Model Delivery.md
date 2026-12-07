---
title: Model Delivery
tags:
  - art
  - tools
date: 2026-12-07
---

# Model Delivery

How to hand over [[Tripo Queue|Tripo]] models so they drop into the game with one command each. Everything below is checked by `tools/art/intake.py` (Blender, headless); a delivery that breaks a rule fails with a message that says which one. The rules themselves are pure Python in `tools/art/intake_core.py`, with unit tests.

> [!info] Scope
> Character bodies and the kit pieces (hair, beards, hats, glasses, tops, bottoms, shoes, gloves) go through intake. Whole [[#Crowd figures|crowd figures]] (`ped_*`) go through intake too and ship under `client/public/`. Animals are staged ([[#Animals]]). The player cab does **not** go through intake: its cutting into swappable parts is specified in [[Cab Customisation]]; `intake.py` refuses the name `cabbie`. Cab effect anchors (`fx_*` empties) come from the vehicle scripts: [[Vehicles and Characters#Effect anchors]].

## Checklist (per file)

1. **Format:** one `.glb` (glTF binary) with the texture embedded. Base colour only matters; no lighting or shadows painted into it.
2. **Name:** exactly the [[Tripo Queue]] name, lower case: `body_base_male.glb`, `hair_neat.glb`, `top_tshirt.glb`. A name that is not in the queue is refused.
3. **Drop folder:** `tools/art/tripo/models/<name>.glb`.
4. **One piece per file.** A kit piece is only that piece: no body, no head, no stand.
5. **Bodies:** A-pose, upright, feet flat, [[#Faces|face parts]] (two eyes, two brows, a mouth) as raised geometry of their own, not only painted. Tripo's disconnected shells are enough; separate named objects also work.
6. **Pieces:** already sitting on the base body ([[#Pieces]]).
7. **Triangles to request:** set Tripo's face limit to about 5,000–10,000 per file. More is fine (intake subsamples), fewer loses detail the decimation cannot invent.
8. **Texture:** Tripo's 1,024 or 2,048 px base colour is plenty. Design for colour blocks, not fine print: the game cell is 64–256 px ([[#Texture atlas]]).
9. **Skin and tints:** bodies are bald, one neutral light skin tone, plain bodysuit (skin is tinted in game). Each piece is drawn in one main colour so it can be tinted.

## Where the files live

`tools/art/tripo/models/` is **git-ignored** (rule added to `.gitignore`).

- Tripo exports are large (a textured model is several MB, 36 of them are hundreds of MB) and every revision would stay in history for ever.
- What the game needs is small and is committed: `client/public/models/<name>.glb`, the lossless atlas `tools/art/source/character_kit_atlas.png` and `client/public/textures/character_kit-{1024,512,256}.ktx2`, and for the jackets the skin sheet `tools/art/source/character_jackets.png` with its stamp and `client/public/textures/character_jackets-{1024,512,256}.ktx2` ([[#Painted skins]]).
- Tripo is not deterministic, so **keep your own copy of the sources** (cloud drive, zip). Intake re-runs from them; the atlas PNG already holds every earlier bake, so redoing one asset never disturbs the others.

## Scale, origin and facing

| What          | Rule                                                                                                                                                                                                                                                                                                                                                                                                              |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Body scale    | Any. Intake scales it to **1.75 m** (`body_base_male`) or **1.68 m** (`body_base_female`), visual size only: gameplay ranges are unchanged ([[Vehicles and Characters]]).                                                                                                                                                                                                                                         |
| Body origin   | Any. Intake stands it on `z = 0`, centred on the body axis.                                                                                                                                                                                                                                                                                                                                                       |
| Body facing   | Tripo's default: the front looks along +X, in glTF and in Blender (measured on the delivered `body_base_male` and `body_base_female`). Intake checks that the toes lie ahead of the shins by at least 1 % of the height and fails otherwise, also for a figure standing sideways; then pass `--facing=+X\|-X\|+Y\|-Y` with the direction the face looks to in Blender. The game contract is **+X forward**, Z up. |
| Piece frame   | The frame of the exported body: metres, +X forward, Z up (glTF +Y up), feet on the floor. No scale or origin is fixed up for pieces.                                                                                                                                                                                                                                                                              |
| Female pieces | Pieces fit `body_base_male` by default. Intake refits each one to the female body by itself ([[#Female fit]]); a piece fitted by hand on the female body is delivered with `--body female`.                                                                                                                                                                                                                       |

## Bodies

- **A-pose:** arms about 35° from vertical, palms toward the thighs, thumbs forward, a visible gap between the legs from the feet up to the crotch, feet hip-width apart, head level, neutral relaxed face. The skeleton is fitted from slices of the mesh, so the gap between the legs and the arm angle are what it finds the crotch and the hands with.
- **Proportions:** toy scale, head about 0.33 m (a fifth of the height), hands 1.3×, feet 1.2× ([[Fidelity Gap - Vehicles and Characters#T2. Character pipeline spike (VC-06, VC-29, VC-30). Build, about 5 days|T2]]).
- **Hands:** mittens with a **separate thumb on the front (+X) side**. Intake derives `fist_*`, `thumbs_up_*` and `point_*` shape keys from them.
- **Neck:** a visible narrowing between head and shoulders (the neck bone is found as the narrowest run of slices, side to side and front to back, so it ends under the chin). Without one, intake falls back to 80 % of the height and the neck bend will look wrong.

### Faces

Faces are 3D ([[Low-Poly Fidelity Plan]] D2 and the ledger: hero figures get expression shape keys on face geometry). Intake needs five face parts: `eye_l`, `eye_r`, `brow_l`, `brow_r` and `mouth`. It finds them in one of two ways.

**1. Tripo's shells (automatic).** A Tripo body is one mesh object, but Tripo models the eyes, brows and mouth as shells that are not connected to the skin. Intake welds the UV seams, splits the mesh into its disconnected shells and names the ones that match (`face_shells` in `intake_core.py`). Nothing has to be renamed or cut by hand. A shell is a candidate when it is on the head (above the neck), wholly in front of the body axis, and smaller than 6 % of the body height in every direction. Among the candidates:

| Part               | A shell counts when                                                                                                                                                               |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `brow_l`, `brow_r` | it is one of a mirror pair (one shell each side of the centre line, same height and size within 1 % of the body height) and at least twice as wide as tall; the highest such pair |
| `eye_l`, `eye_r`   | it is one of a mirror pair that is not such a bar; the highest pair below the brows                                                                                               |
| `mouth`            | it crosses the centre line, is wider than tall and lies below the eyes; the widest one                                                                                            |

Every other shell stays part of the body: a nose (crosses the centre line but is taller than wide), ears (behind the body axis), a shell with no mirror twin. A feature that is only painted in the texture, or fused into the skin, is not found. The run prints which parts it took: `face parts from loose shells: eye_l, eye_r, brow_l, brow_r, mouth`.

**2. Named objects (alternative).** When the file has objects named after the parts, intake uses those and does not look at shells:

| Object             | Model                                                                                                                        |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| `eye_l`, `eye_r`   | an eye each (a flattened ball or disc with at least 2 rows of vertices), sitting at least 5 mm proud of the head             |
| `brow_l`, `brow_r` | a brow each: a thin bar with at least 3 vertices along its length, so the inner end can tilt                                 |
| `mouth`            | a closed mouth as a flat shape with at least 3 vertices across and 2 rows, so the corners lift and the lower half drops open |

Both ways:

- `_l` is the figure's **left** (+Y when it looks along +X), which is the viewer's right when it faces the camera.
- Neutral expression; materials do not matter (intake gives eyes, brows and mouth their own flat colours: one `eye`, one `brow` and one `mouth` material).
- The mouth is rebuilt, not decimated: a level bar of 22 triangles, mirrored about the centre line, as wide as the delivered mouth and as thick, as high and as far forward as it is at its middle (`mouth_bar` in `intake_core.py`). Decimated, Tripo's mouth came out as a crooked lump. The bar has two inner columns so a smile can curve. Its colour is the fixed dark red of the `mouth` material, like every body.
- Intake reduces each part to at most 24 triangles (120 for all five, 144 with a [[#Nose and face presets|nose]]), so Tripo's dense shells (130–200 vertices each) are fine as delivered. The parts count toward the body's triangle budget, and the skin gets the rest. Intake refuses a body whose face parts alone fill the budget.
- All five parts or none: intake refuses a body with only some of them and names the ones it found, for example `body_base_male has eye_l, eye_r, brow_l, brow_r; needs all of eye_l, eye_r, brow_l, brow_r, mouth or none`. A mouth that is only painted on gives exactly this message; intake does not invent the missing part, so regenerate the model with a raised mouth.
- Intake joins the parts to the body, where they are weighted to `head` like the rest of the head, and builds the `excited`, `wink`, `surprised`, `determined`, `laugh`, `scared` and `cheer` shape keys (neutral is the basis, every key starts at 0). Strengths scale with the body height.
- The skin under a part is baked without the part, so the head has no hole where an eye was. Tripo paints a part's dark colour onto the skin beneath it; intake replaces that with the plain skin colour found around the part (the faces within 1 % of the body height of the part take the median colour of the next ring of faces), so no smudge shows when an eye closes.
- **No face parts at all** (no named objects and no matching shells, for example a face that is only painted): intake prints `face parts from loose shells: none` and `no face parts`, then its own art check refuses the body (`lacks material "eye"`, `"brow"`, `"mouth"`: the contract of a body) and nothing is written. A body cannot ship without face geometry.

### Nose and face presets

The player picks an eye, a mouth and a nose shape in the persona editor. Each choice is a shape key on the body named `<feature>_<preset>`; the first preset of a feature is the basis and has no key. Intake builds them from the face parts (`FACE_PRESETS` in `intake_core.py`), and they add up with the expression keys.

| Feature | Keys                                                                | Needs               |
| ------- | ------------------------------------------------------------------- | ------------------- |
| `eyes`  | `eyes_wide`, `eyes_narrow`, `eyes_sleepy`, `eyes_sharp`, `eyes_big` | the five face parts |
| `mouth` | `mouth_wide`, `mouth_small`, `mouth_full`, `mouth_smirk`            | the five face parts |
| `nose`  | `nose_long`, `nose_broad`, `nose_pointed`, `nose_flat`              | a `nose` part       |

The **nose** is an optional sixth part and only a named object: an object called `nose` in the body file. Intake does not pick a nose out of Tripo's shells, so the nose of a raw Tripo body stays part of the skin and the body ships without `nose_*` keys (the run prints `has no nose part: no nose presets`). A named `nose` gets its own `nose` material and is weighted to `head` like the other parts.

## Pieces

Hair, beards, hats, glasses, tops, bottoms, shoes and gloves are delivered **on the body they fit**, because Tripo makes each model alone and only the fitted position tells the game where a piece goes.

1. Import `client/public/models/body_base_male.glb` (once it is in the game) into Blender, or any tool that exports glTF.
2. Move and scale the piece onto it: hair on the skull, a top over the torso with its sleeves along the A-pose arms, shoes on the feet.
3. Delete the body and export **only the piece** as `<name>.glb`, keeping Y up (the glTF default).

Intake checks the piece against the body's landmarks and fails with the region it should have been in (for example `hat_beanie: spans z 0.96..1.40 m, the hat region is 1.36..1.85 m`). It then weights the piece to the same skeleton as the body, so the pieces animate with it.

### Tintable pieces

The player recolours hair and clothes, so intake splits every piece into the colour that is tinted and the rest (`piece_zones` in `intake_core.py`, `tinted` in `intake.py`). Nothing has to be prepared in the model.

- **The tinted colour** is the colour that covers the most surface. Its faces keep the material named after the kind (`hair`, `beard`, `hat`, `glasses`, `top`, `bottom`, `shoes`, `gloves`). In the atlas they are baked as a neutral grey that keeps the shading (the zone's median colour becomes 0.8), so the game multiplies a clean tint over them.
- **Everything else** keeps its baked colours and gets the material `detail`: a shirt under a blazer, buttons, a print, the reflective bands of a hi-vis vest. The game does not tint it.
- **Only one colour is tinted, with its shades.** A grey hoodie under a hi-vis vest tints the hoodie; the vest stays as painted. A darker or lighter shade of the tinted colour's hue is tinted with it, because the grey keeps its brightness: the navy brim of a blue cap turns a darker shade of the player's colour. Shades count only between clear colours (both at least half-way from grey, hues within 0.15), so black, grey and white are never shades of one another and white lenses stay `detail` on a black frame.
- **Zones are per triangle.** A pattern drawn inside the tinted colour's triangles (the checker panel of `hat_cap_checker`, which the hat's dome does not cut along) turns grey with them and keeps only its light and dark; a triangle that is mostly pattern stays `detail`.
- **Hair and beards** are tinted whole, highlights included (their colour tolerance is twice as wide, 0.3). Only a clearly different colour, a band or a clip, stays `detail`. A beard has its own material, `beard`, so the game gives it a colour of its own.
- **Glasses** tint the colour that reaches furthest, which is the frame with its temples; lenses of another colour stay `detail`. Glasses of one colour are tinted whole.
- A piece of one colour has only its kind material, also when it arrives low-poly in flat materials already named after its kind (fitted gloves, glasses, hats). A piece never has more than these two materials, and the triangle budgets are unchanged. `detail` is allowed in `budgets.json` families, never required.
- The file names the colour the tinted zone had: `asset.extras.zones = {"top": "#152051"}`. It sits beside the `fit` marker, also on the automatic `_f` refit. The run prints it: `intake: tinted top #152051`.
- The painted jacket `top_jacket` is the exception: it has no zones and nothing baked. All of it is the tinted `top` material and its texture is a painted skin ([[#Painted skins]]).

Before decimating, intake welds the vertices Tripo splits along UV seams, and unwraps a piece like a crowd figure (89° and 3 px between islands). Without the weld a real piece fell apart into hundreds of UV islands that packed to nothing, and nothing was baked. A few wire-thin meshes (`glasses_rimmed`) do not collapse to the budget once welded; intake says so and decimates them with the split seams.

What is checked (`regions` and `fit_problems` in `intake_core.py`, sizes as shares of the body height):

| Check         | Rule                                                                                                                                                                                                                                                                                                               |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Height        | inside the region of the kind. Hats may rise 10 % above the top of the head (a beanie); hair 15 % (spikes, a topknot) and may hang 22 % below the top of the neck (long hair, a ponytail); glasses 6 %. A beard stays below the top of the head and may hang 16 % below the top of the neck (a beard to the chest) |
| Width         | inside the region of the kind: hair up to 38 % wide; a beard 2 % to 25 % (a moustache to a full beard); a top up to the span between the hand tips plus 10 %, as sleeves follow the A-pose arms to the wrists                                                                                                      |
| Side to side  | centred on the body within 5 %                                                                                                                                                                                                                                                                                     |
| Front to back | centred on the body axis within 20 %                                                                                                                                                                                                                                                                               |
| Hat front     | no lower than 42 % of the head (from the top of the neck to the top of the head). The eyes of the real 1.75 m body sit at 51 %, so a peak may come down over the eyes a little, as a cap's does                                                                                                                    |

### Female fit

A piece is fitted once, on `body_base_male`. Intake then also writes `<name>_f.glb`: every vertex is moved from the male skeleton to the female one (scaled along each bone it is weighted to by the length ratio and across it by the radius ratio) and the piece is rigged to the female skeleton. Both bodies must be in `client/public/models/` first. A poor fit after the move is printed as a warning, not refused.

Each `_f` file records how it was made in `asset.extras.fit`:

| `fit`  | Made by                         | A later male delivery of the piece                      |
| ------ | ------------------------------- | ------------------------------------------------------- |
| `auto` | the automatic refit             | replaces it                                             |
| `hand` | a delivery with `--body female` | keeps it and prints `<name>_f.glb is hand-fitted: kept` |

A file without the marker counts as hand-fitted. `--body female` writes only `<name>_f.glb`. To go back to the automatic fit, delete the `_f` file and run the male piece again.

Beards are male only (`MALE_ONLY` in `intake_core.py`): a beard is delivered on `body_base_male`, intake writes no `_f` file for it, and `--body female` is refused (`a beard is made for the male body only; there is no female beard`). `art:fit` refuses `--kind-body female` for a beard the same way.

> [!warning] A new body moves every piece
> The `_f` files are rigged to the skeleton fitted from the current `body_base_female.glb` (and the male pieces from `body_base_male.glb`). After replacing a body, run intake again for every piece, or the pieces keep the old body's proportions.

> [!question] No Blender?
> Deliver the raw piece as Tripo made it and run the [[#Automatic fit]]: it puts the piece on the body and writes the file intake expects. Fit by hand only a piece the automatic fit rejects or that looks wrong on the sheet.

### Automatic fit

```sh
npm run art:fit:propose -- tools/art/tripo/models/hair_neat.glb --body <body_base_male.glb>
npm run art:fit:nudge -- hair_neat --up 3
npm run art:fit -- tools/art/tripo/models/hair_neat.glb --body <body_base_female.glb> --kind-body female --out tools/art/tripo/models/_fitted/female
npm run art:fit:sheet -- tools/art/tripo/models/_fitted/female --body <body_base_female.glb> --out fit-sheet-female.png
npm run art:intake -- tools/art/tripo/models/_fitted/female/hair_neat.glb
```

A piece is placed once. Its placement is data in `tools/art/placements.json`, and any body is reached through **anchors** on that body, so placing one piece again moves nothing else. The solver (the rules below) only proposes a placement, on the reference body `body_base_male`; after that the entry is the truth, and a correction to it is an edit to that entry.

`tools/art/fit.py` has three commands. Each takes the raw Tripo piece (any size, centred anywhere, Y up) by path; the asset name is the file name and must be in the [[Tripo Queue]]. A body is an intake output with a mesh `body` and eye parts in material `eye`; `--kind-body male|female` (default `male`) names it, and the run refuses a body whose height is more than 2% off.

- **apply** (`art:fit`) reads the piece's entry, carries the raw piece onto the body through the body's anchors, runs the entry's steps and exports `<out>/<name>.glb`. It never runs the solver. It refuses, naming the piece, when there is no entry (`no placement saved: run art:fit:propose`) or when the raw file's hash is not the entry's (`raw model changed: run art:fit:propose`). The result is checked against the region of its kind, as intake checks it: a piece outside writes `<out>/_rejected/<name>.glb` for the sheet only, prints the region it missed, and exits non-zero.
- **propose** (`art:fit:propose`) runs the solver on the reference body only and writes the entry. It refuses to overwrite a saved entry without `--replace`; with it the placement and hash are replaced and the entry's steps are kept, since they were chosen for the piece. It also saves the reference body's anchors in the file. A beard has no solver rule: propose refuses it (`no solver rule for beard: write the placement by hand`) and its entry is written by hand ([[#Placements]]).
- **nudge** (`art:fit:nudge -- <name>`) edits one entry: `--up`, `--forward`, `--left` in millimetres on the reference body (converted to the anchor's units with the saved reference anchors, so the same nudge moves a smaller body less), `--scale` in percent, `--turn` and `--tilt` in degrees about the anchor's up and left axes through the raw piece's centre. Moves go the body's way on every part; a turn on a right-side anchor, a mirror of the left one, is mirrored, so a pair of shoes turns toes out together. It does not need Blender's scene or a body.

The rules live in `tools/art/fit_core.py` (pure Python, tested by `python3 tools/art/fit_test.py`, part of `npm test`). Landmarks, regions, kinds and facing turns come from `intake_core`. Nothing in `fit.py` or `fit_core.py` names a piece: whatever is specific to one piece is in its entry.

`tools/art/fit_sheet.py` renders two cells per fitted piece on the grey body, front three-quarter and back three-quarter, and a third straight from the side for hair, beards, hats and glasses; the camera at the piece's height, evenly lit, piece in its texture, smooth-shaded (fitted files carry no normals) except hats and glasses, which are built at their triangle budget ([[#Built for the budget]]) and shown flat, rejected pieces labelled `REJECTED` in red. Each cell frames the piece and what it sits on: head and shoulders for hair, beards, hats and glasses, the left hand for gloves, the lower legs for shoes, the whole figure otherwise. The sheet is what the fit is judged by.

#### Anchors

`fit_core.anchors(body)` gives each anchor an origin, three orthonormal axes (forward, left, up) and a size along each, from that body's landmarks, bones and measured head, trunk and feet. A point in anchor units is carried to another body by putting it at the same units on that body's anchor: a map with a scale per axis and no shear.

| Anchor             | Used by            | Origin                                                                                                                                                                 | Sizes (forward, left, up)                                                                                                                             | Scale    |
| ------------------ | ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| `skull`            | hair, hats, beards | the top of the eyes, middle of the cranium's deepest slab                                                                                                              | the cranium's depth and width (from the forehead line, 2.5% of the height over the eye centres, up, so no ear counts), the top of the eyes to the top | per axis |
| `eyes`             | glasses            | the midpoint of the eye centres, on the face before them (the foremost brow or cheek within a frame 90% of the head wide and 5% of the height tall, the nose left out) | the head's width at eye height, ears left out                                                                                                         | uniform  |
| `torso`            | tops               | the waist on the centre line                                                                                                                                           | the chest's depth, the shoulder joints' span, waist to neck base                                                                                      | per axis |
| `pelvis`           | bottoms            | the floor under the waist                                                                                                                                              | the waist's depth and width, floor to waist                                                                                                           | per axis |
| `foot_l`, `foot_r` | shoes              | the heel on the floor, in the middle of the foot                                                                                                                       | the foot's length, width and toe height                                                                                                               | per axis |

A right-side anchor's left axis points right, so it is the mirror of the left one, and a shoe placed on `foot_l` lands the same way on `foot_r`. Uniform or per axis follows the two base bodies (female over male, forward / left / up): the skull 0.93 / 1.06 / 1.08, the torso 0.82 / 0.86 / 0.96, the pelvis 0.93 / 1.04 / 0.93, the feet 0.80 / 0.90 / 0.95 (7% to 20% apart), so these scale per axis. The skull's up size runs from the top of the eyes, not their centres: the female eyes are 66 mm tall against the male's 40, so a hat rim placed by the centres came down over them. Glasses keep their shape (uniform by the head's width, 1.05).

#### Placements

`tools/art/placements.json` holds `reference` (the reference body's anchors, for nudge) and `pieces`, one entry per piece:

- `raw`: the first 12 hex digits of the raw GLB's sha256, so a regenerated model cannot reuse an old placement;
- `facing`: the turn the raw piece gets first, a key of `intake_core.FACING_TURN` ([[#Facing]]);
- `parts`: where the turned raw piece goes, each `anchor`, `scale` (along the raw piece's own axes; negative mirrors), `rotation` (degrees about the anchor's x, y and z, in that order) and `offset` (anchor units). A shoe pair has two, `side` 1 taking the raw points left of `split` (turned raw y) onto `foot_l` and `side` -1 the rest onto `foot_r`; a single shoe has two whole copies, the second mirrored onto the other foot (its faces turned);
- `steps`: the ordered repairs and shaping, each `{"step": name}` plus its parameters where they differ from the step's defaults;
- `built: true` for a piece made from the body instead of a raw shape (the raw lends only its colour): the gloves and the buzz cut.

A beard's entry is written by hand, since propose has no rule for it: `raw` from `shasum -a 256` of the raw GLB, `facing`, one part on `skull` and no steps. `art:fit:nudge` and the sheet then correct it like any other entry.

propose writes the kind's steps: hair `scalp`, hats `dome` (with `"brim": true` when the placed hat reaches 8% of the height ahead of the forehead), glasses `glasses`, tops `sleeves` and `push`, bottoms `legs` and `push`, gloves `hands`; shoes none. Steps for one piece are added by hand: `hair_bob` has `lining`, `closed_back`, `scalp`; `hair_buzz` is built, `scalp` with `"lower": 0.15, "offset": 0.005`; `hat_beanie`'s dome has `"cuff": true`, `hat_cap_checker`'s `"panel": true`; `top_hivis` has `lining` with `"sleeves": true` (Tripo painted vest yellow on the hoodie sleeve's side that hung against the vest, which the turned and pushed sleeve shows); `hair_long_wavy` has `push` with `"below": "neck_top"` (its rigid locks hang through the shoulders); `top_jacket` has `push` with `"hands": false`, `"layer": 0.012` and `"buckle": 0.02`, and then `smooth` (its sleeves are thinner than the toy forearms and hands: pushed clear of them the cuffs crumpled and flared, and each sleeve came out lumpy).

| Step          | Does                                                                                                                          | Parameters (default)                                                                                                                                                                                                                                                                                                  |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `scalp`       | a scalp under the hair ([[#Built for the budget]]); on a built piece the scalp alone                                          | `lower` (0), `offset` (0.003)                                                                                                                                                                                                                                                                                         |
| `lining`      | faces far off the piece's colour recoloured ([[#Repairs]]); with `sleeves`, only the sleeves' faces, against their own colour | `sleeves` (false)                                                                                                                                                                                                                                                                                                     |
| `closed_back` | a patch over an open back ([[#Repairs]])                                                                                      |                                                                                                                                                                                                                                                                                                                       |
| `dome`        | a hat rebuilt low-poly ([[#Built for the budget]])                                                                            | `brim`, `cuff`, `panel` (all false)                                                                                                                                                                                                                                                                                   |
| `glasses`     | glasses rebuilt low-poly ([[#Built for the budget]])                                                                          |                                                                                                                                                                                                                                                                                                                       |
| `sleeves`     | sleeves laid onto this body's arms ([[#Per kind]])                                                                            |                                                                                                                                                                                                                                                                                                                       |
| `legs`        | trouser legs moved onto this body's legs ([[#Per kind]])                                                                      |                                                                                                                                                                                                                                                                                                                       |
| `push`        | refined and pushed clear of the skin ([[#Penetration]])                                                                       | `below` (none): a landmark height, only what lies below it moves; `hands` (true): false keeps the hands and the last quarter of the forearms from pushing; `layer` (0): extra room over the skin, a share of the height, everywhere but on the arms; `buckle` (0): more room on top of that on the front of the belly |
| `hem`         | a top's hem let down: the trunk below the middle between hips and shoulders stretched downward, arms kept; before `push`      | `drop` (share of the height; `top_jacket` 0.024, 4 cm, so the hem covers the belt)                                                                                                                                                                                                                                    |
| `smooth`      | the surface relaxed, each vertex halfway to the middle of its neighbours, open rims kept ([[#Penetration]])                   | `rounds` (4)                                                                                                                                                                                                                                                                                                          |
| `hands`       | gloves cut from this body's hands ([[#Per kind]])                                                                             |                                                                                                                                                                                                                                                                                                                       |

#### What depends on the body

- **Rigid kinds** (hair, beards, hats, glasses, shoes) are placed by the anchor only: no solve per body, no push, no edge splitting, no deformation. Their steps may read the body: the dome's rays from the middle of the head and the brim's floor, the glasses' arms to this body's ears, the closed back's rays, the scalp. Hair needs no push over the skull: the scalp under it is hair-coloured, so a raw shell that dips into the skull shows nothing. Long hair whose rigid locks hang through the shoulders is the one exception: its entry pushes only what lies below the top of the neck.
- **Tops and bottoms** are placed by the anchor, then shaped for the body by their steps: sleeves to the arms, legs to the legs, and the local push. The shaping is measured on the placed raw piece's own surface samples.
- **Gloves and the buzz cut** are built from the body.

#### Facing

The mirror plane of the piece gives its left-right axis (a tie keeps Y, Tripo's own). The sign along the other axis comes from a cue per kind; a cue that leads by 4% of the depth or less counts as none.

| Kind    | Front cue                                                    |
| ------- | ------------------------------------------------------------ |
| hair    | the lower half hangs behind the face opening                 |
| hat     | the rim reaches further from the crown at the front (a peak) |
| top     | the neckline on the centre line dips at the front            |
| shoes   | the collar is behind the toes                                |
| glasses | the frame is at the front, the arms behind                   |

Bottoms have no reliable cue, and a cue too weak to decide counts as none: the delivered facing (+X) is trusted and the run prints `no cue: delivered facing`.

#### Per kind

The solver, which only propose runs, on the reference body. Its result becomes the entry's parts; sleeves, legs and gloves run again on every body as steps.

- **Hair and hats.** The head opening is found from the inner surface (faces turned toward the axis of the cap over the skull, nearest wall only; the axis is the middle of the widest slab side to side in the piece's upper half, over the run front to back where that slab is at least half its widest, so a topknot or a ponytail arching behind never moves it), so spikes, curls, a brim or a ponytail never change the scale. Hair's opening is fitted to the cranium width above the eyes (the ears do not count) plus 3%. A hat's opening is fitted snugly to the forehead (the head 2.5% of the body height above the eye centres), so the band cannot slide down past the brows: side to side and in height by its width, front to back by its depth (never less), centred on it. Hair scales uniformly and its opening's back meets the back of the head. The piece is then lowered onto the head until what lies over the opening touches it, and grows (by 10% steps, up to twice the first guess) until it sits on the crown instead of its rim. Nothing lifts it afterwards: a cap band rests where the head is as wide as its opening, and the region check reports what it reports.
- **Shells.** Hair made of its outer surface only (no inner surface in the top 30% of the piece, as an afro or spiky hair) has nothing to measure: its opening is taken as 75% of its width and depth around the crown, and its top surface, lowered by the remaining quarter of the width split over both sides, rests on the head.
- **Glasses.** The frame front (the frame within 12% of its width behind its foremost point) is scaled to 90% of the skull's width at eye height (the ears left out; the ears are the head's points below the forehead line that stick out sideways past the forehead), unless that makes it taller than 5% of the body height; the height limit never shrinks it below 80% of the skull's width. It is centred on the eyes side to side and in height, and the back of the front stands 0.1% of the body height ahead of the face behind the lenses: the foremost brow, eye or cheek within the front's width and height, the nose (1% of the height either side of the centre line) left out. The frame is turned only about the vertical axis, so the lens plane stays upright. Glasses are rigid: they are never refined or pushed (a push bent the lenses and twisted the heart frame); they are rebuilt ([[#Built for the budget]]). The seat of the rebuilt front on the face (below) is measured once, by propose, and folded into the saved offset.
- **Tops.** The torso (the lower quartile of the slab widths between 5% and 45% of the garment's height, where the sleeves hang clear) is fitted to the body's trunk width plus 3%; front to back to the chest depth (never less). The garment's shoulders sit on the body's shoulders, so the hem lands where the garment's own proportions put it: a crop top ends above the waist, a hoodie below it.
- **Sleeves.** In each slab the torso is the garment's own run out from the centre line, kept between the body's trunk and 2.5% of the body height beyond it; what lies further out is sleeve, fading in across 2% of the body height. A sleeve more than 5° off the A-pose arm angle turns rigidly onto the arm about the shoulder joint. A long sleeve (its cuff more than a quarter of the forearm past the elbow) is then stretched along the arm, cross-section kept, so the cuff meets the wrist; a short sleeve keeps its length, even where a shorter upper arm puts its cuff at the elbow (the open shirt on the female body). Last, each sleeve is moved front to back and across the arm axis so its middle over the upper arm (20% to 80% of the way to the elbow) meets the middle of the body's arm there, measured again after each move, four times.
- **Bottoms.** The waistband (its top 5%) is fitted to the body's waist, the narrowest trunk slab above the hips, plus 3%; front to back never less than the waist's depth. Trousers, whose hem would land below the knee, are stretched or shrunk in height only so the hem meets the ankle; shorts and the skirt keep their own length. Where the garment has two separate legs, each leg is then moved onto the body's leg (matched at the knee, or just above the hem of shorts), the move fading in from nothing at the crotch; the skirt (one tube) is left as it is.
- **Shoes.** A pair (a nearly empty middle side to side) is split; each shoe goes on its foot, soles on the floor, 12% longer than the foot and centred on it along the length. It is then made tall and wide enough to hold the foot, not just its bounds, since a sole says nothing of a shoe that narrows at its waist: over the foot's front half, in 10 slices, the shoe's top clears the foot's top by 0.3% of the height; on a 10 by 10 grid over the foot's length and height, in every cell the shoe and the foot share, the shoe reaches 0.3% of the height past the foot on both sides, at the narrowest width that does, shifted sideways to the middle of the room left. Height and width are never under 85% of the length scale. A single shoe goes on the left foot and is mirrored.
- **Gloves.** Not fitted (the entry is `built`, step `hands`): the raw Tripo glove gives only its colour (the median of its texture). Each glove is cut from the body's own hand, so it fits both bodies exactly. Faces whose corners are all weighted at least half to one hand and its forearm are kept; they are cut across the hand (the line from the hand bone's head at the wrist to the landmarks' fingertip) at 15% of its length up the forearm and 70% down the hand, the first finger joints. After the cuts every face lies wholly on one side of each plane, so a face stays when its centre lies between them, and the glove ends in two straight edges, one across the wrist and one across the knuckles. The body is welded along its UV seams first so the shell stays closed. The faces are pushed out along their normals by 0.4% of the body height, the cuff and finger openings closed, and given the material `gloves` in that flat colour.
- **Beards.** No solver rule. The entry is written by hand on the `skull` anchor ([[#Placements]]), which carries it like hair; it has no steps and is never refined or pushed. Beards are fitted on the male body only ([[#Female fit]]).

#### Repairs

Some Tripo pieces are broken in a way no fit mends, and they are repaired in Blender by steps in their entry rather than regenerated. `hair_bob` arrives with the inside of its side curtains painted teal, which shows round the face; step `lining`: faces whose colour lies more than 0.15 (linear RGB) from the piece's median face colour get that median colour, flat. Its shell is also open at the back: Tripo built a second face opening there, under a second fringe (left and right are symmetric); step `closed_back`: rays from the head's vertical axis at the forehead's middle go out backwards in 11 directions (every 15° between the ears), every 1% of the body height from the hair's lowest point behind that axis to its top; where a ray finds no hair between two heights that do, a patch in the hair's median colour, flat, spans the gap at the distance interpolated between those hits, 0.2% of the height further in, so its edges tuck under the hair around it. `hair_buzz`'s shell is not used at all: it (a fringe ledge and a strap at the back) reads as a helmet, so its entry is `built` and the buzz cut is the scalp alone (below), with `lower` 0.15 (its hairline 15% of the eyes-to-top distance lower on the forehead) and `offset` 0.005 (0.5% of the height off the skin), in the raw cut's median colour.

#### Built for the budget

Intake decimates a piece to its family's triangle budget in `tools/art/budgets.json`. Hats and glasses lose their shape that way, so the fit builds them already at the budget from simple shapes, and the run fails if one comes out over it. The run prints the triangle count.

- **Hats.** A dome of 16 columns and 4 rings over the crown: each column starts at the crown's lowest point in its direction and climbs to the top in rings set on the crown's outermost surface, along rays from the middle of the head at forehead height. A hat that reaches 8% of the body height ahead of the forehead has a brim (a baseball cap's peak; a beanie's cuff and a flat cap's short peak stay part of the dome). The brim is one convex slab 0.8% of the height thick, level at the bottom of the raw brim's root (its faces up to 1.5% of the height ahead of the forehead), never below 2 mm over the hat line; the dome's 7 front rim points (67.5° either side of straight ahead) move to that height and are the brim's back edge, and no ring point of those columns stays below it, and its front edge is a half-ellipse through the two end rim points and the raw brim's foremost point, sloping down as far as the raw brim's tip. It is the crown's median colour, or the raw brim's when the two lie more than 0.1 (linear RGB) apart. The raw crown's colours, the checker panel included, are baked onto the dome into a 512 px texture that starts in the crown's median colour, so an opening in the raw hat (a cap's strap hole) bakes as hat, not black; the raw brim and the hat's inside (faces turned toward the middle of the head) are left out of the bake, and so, when the brim has its own colour, are faces no more than 1.5% of the height behind the forehead's front nearer the brim's colour than the crown's (a curved brim's root rising up the crown). After the bake every texel more than 0.12 (sRGB) from that median colour is set to it (the brim's root, a darker lining, spots); with `panel` (`hat_cap_checker`) texels within 0.12 of the grey axis are kept as the checker. Its panel's lower edge is then cut straight: the panel's texels are grouped in 16 sectors round the vertical axis, and below the highest of the lowest texels of the sectors holding at least 5% of the panel they become crown, and the 4 margin texels round each UV island are grown again from the island's cleaned edge. With `cuff` (`hat_beanie`) the hat gets a folded cuff: its rim copied 0.6% of the height outward, a wall up 30% of the way from the rim to the top, and a lip back to the dome, on a dome of 14 columns and 3 rings. 144 triangles; 184 with a brim, 182 with a cuff.
- **Glasses.** A flat frame front with the silhouette of the raw front, two flat lenses 1 mm ahead of it, and two straight arms, in flat colours. The raw front is sampled by rays from ahead on a 1 mm grid; a hit on a face whose colour lies more than 0.1 (linear RGB) from the arms' median colour is lens, and the empty cells the frame encloses are lens too (pale grey-blue when the raw has no lens faces). The front's outline keeps 32 corners, each lens's 12, dropping each time the corner that turns least (by the area of its triangle with its neighbours). propose seats the front on the reference body: the middle of its two lenses (of its two halves, when it has no lens of its own) on the middle of the body's eyes, 0.1% of the body height ahead of the face behind it, found on the body's own surface by rays from ahead across the front's box (the nose left out); the move is saved in the entry's offset, and apply does not measure it again. On another body the front is where the `eyes` anchor carries it. Each arm runs straight from the front's side, a quarter of the front's height over the eyes, back to rest on top of the ear (the ear's middle front to back, half the arm's height over the ear's top), its far end just far enough out that the whole arm clears the head beside it, ears left out, by 0.1% of the body height plus half its own thickness (`fit_core.temple_reach`; ending at the forehead's side put it inside the temples), its section the raw arm's height in its middle third, between 0.12% and 0.45% of the body height. The run prints the frame's width over the skull's, its gap to the face and how far the lens centres are off the eye centres, measured on the body it ran on. Up to 70 triangles.
- **Hair** keeps its own geometry (intake decimates it) and gets a **scalp**, so no bare head shows wherever the raw hair is open; Tripo's short cuts (`hair_buzz`, `hair_neat`, `hair_tousled`) are front-facing shells whose back rim ends high on the skull. The scalp is the body's own skin faces weighted to the head, welded along its UV seams, cut along the hairline and moved out 0.3% of the body height along their normals, in the material `scalp` in the hair's median colour (step `scalp`; `lower` lowers the hairline by that share of the eyes-to-top distance, `offset` replaces the 0.3%). The hairline runs 45% of the way from the eye centres to the top of the head over the forehead and the ears, back to the back of the ears; from there it slopes down over 2% of the body height to the nape, 30% of the way from the top of the neck to the eyes.

#### Penetration

Skin pokes through where the piece passes under a body sample's skin (a ray going inward meets the piece within 4% of the body height) and nothing of the piece covers it (a ray going outward meets nothing). A sole under a foot covers the foot and does not count.

Tops and bottoms are pushed (step `push`), and long hair below the neck where its entry says so (`"below": "neck_top"`): what lies above that landmark height neither moves nor counts. The push is local. Each vertex of the piece closer to the skin than 0.6% of the body height, or under it, needs to move out to that clearance, at most 6% of the height. The need spreads to every vertex within 3% of the height, fading to nothing at that distance, and each vertex takes the largest need that reaches it, so the move blends into the cloth around it. A vertex further out than the needy one (an outer shell over its lining) takes at least the need less its height above that vertex beyond the 0.6% clearance, fading along the skin (the distance less the difference in depth): it stays outside the lining, so the lining never comes out through it (the grey smudges on `top_crop_star`'s chest on the female body), while a layer standing well off it, such as a hood or a collar, moves no more than the plain fade. Vertices move along the body's normal averaged over the skin within 3% of the height. For hair and hats nothing ahead of the front of the forehead (2.5% of the height above the eye centres) moves or counts: a thin brim would tear and a fringe would lift into a visor. Tripo's meshes are decimated, with faces wider than a shoulder whose corners clear the skin while the flat face cuts through it, so before each push every edge longer than 1.5% of the height is split (up to four times, UVs interpolated). Refining and pushing repeat up to three times, each round measured afresh, because a move stretches faces and the averaged normal is off the needed direction where the skin curves sharply. The run prints the poke, the largest push and the worst left, with how many skin samples still show through.

`"layer"` on the push keeps room for a garment worn under the piece: the skin counts as that share of the height further out (0.012 is about 2 cm), except on the arms (`fit_core.on_arm`: beyond the plane through the shoulder that halves the angle between the upper arm and the trunk). The jacket needs it: fitted to the skin alone, its hem sat under the waistband of the trousers, worst on the female body, and the chest showed through after smoothing. `"buckle"` adds to it where the skin faces ahead in the lower half of the trunk (`fit_core.on_belly`): a belt buckle stands proud of the trousers (16 mm past the jacket's front hem on the female body), and with 0.02 the hem passes in front of it.

Two options exist for a thin sleeve. With `"hands": false` on the push, a vertex whose nearest skin lies past a line a quarter of the forearm above the wrist (`fit_core.wrists`) needs no move, so the cuff keeps its round opening and the hand comes out of it. The step `smooth` after the push then relaxes the surface (`rounds` times, each inner vertex halfway to the middle of its neighbours; the hem, the cuffs and the neckline stay), which evens out the lumps left where each vertex was pushed by its own need. Smoothing pulls the cloth in a little, so the run's `worst left` line is read after it.

## What intake does

```sh
npm run art:intake -- tools/art/tripo/models/body_base_male.glb
npm run art:intake -- tools/art/tripo/models/hair_neat.glb
```

Run it outside the Claude Code sandbox (Blender, `basisu`, ImageMagick). Do the bodies first: pieces read `client/public/models/body_base_<male|female>.glb`.

1. Imports the GLB and bakes the node transforms.
2. Bodies: turns to +X, checks the facing, scales to 1.75 / 1.68 m, stands on the floor. Then finds the [[#Faces|face parts]] (named objects, or else the body's loose shells) and reduces each to at most 24 triangles.
3. Decimates (collapse) the rest to what the face parts leave of the family budget ([[#Budgets and contract]]).
4. Unwraps the low mesh into the asset's slot of the shared atlas and bakes Tripo's base colour into it (Cycles, Emit pass, selected to active). The painted jacket gets projected UVs instead and nothing is baked ([[#Painted skins]]).
5. Renames to the contract; the material is white and untextured, so the atlas is never duplicated into 36 files.
6. Bodies and pieces: fits an 18-bone armature, rigid-segment weights. A piece takes the weights of the nearest point of the body it was fitted on.
7. Bodies: shape keys. Pieces fitted on the male body: the [[#Female fit|female refit]] `<name>_f.glb`. Pieces are exported with packed vertex data (`quantized`, as for crowd figures), so a piece binds to the body by bone name with its own bind matrices.
8. Exports the GLB into a `.staging-*` directory next to its destination and runs `node tools/art/check.ts --family <family>` on it (the same rules as `art:check`, so `node` must be on `PATH`); a violation exits non-zero and writes nothing.
9. Renders the atlas PNG and its KTX2 encodings into the same staging directory, then moves the GLB, PNG and KTX2 files into place together, so a failed encode never leaves a new GLB next to an old atlas.

> [!warning] `npm run art:kit:standin` rebuilds the bodies
> It builds the stand-in for **every** queue asset, both bodies included, runs them all through intake into `client/public` and deletes every `_f` file first, hand-fitted or not. Do not run it once a real Tripo body or piece is in the game: it overwrites them with stand-ins.

Then `npm run art:check` and commit the GLB, `tools/art/source/character_kit_atlas.png` and the KTX2 files.

| Option                | Meaning                                                                                                                      |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `--facing=AXIS`       | where the figure looks in Blender after import (default `+X`). Write it with `=`: `--facing -Y` is read as an unknown option |
| `--body male\|female` | the body a piece was fitted on (default `male`)                                                                              |
| `--height M`          | animals only: height in metres                                                                                               |
| `--out DIR`           | public root (default `client/public`)                                                                                        |
| `--source DIR`        | atlas PNGs (default `tools/art/source`)                                                                                      |

### Messages

| Message                                                     | Fix                                                              |
| ----------------------------------------------------------- | ---------------------------------------------------------------- |
| `not in the Tripo Queue`                                    | rename the file, or add the asset to `QUEUE` in `intake_core.py` |
| `top_jacket.glb is missing; run intake on top_jacket first` | `art:skins` reads the shipped jacket: deliver it first           |
| `does not face forward after --facing=X`                    | pass the real facing                                             |
| `has eye_l, …; needs all of … or none`                      | a face part is missing (painted or fused); regenerate the model  |
| `spans z …, the hat region is …`, `… wide`, `centre line`   | refit the piece on the body                                      |
| `run intake on body_base_male first`                        | process the body before its pieces                               |
| `no faces in the bottom zone; a crowd figure needs …`       | a [[#Colour zones\|colour zone]] was not found; see there        |
| `lacks node` / `lacks material` / `over the … budget`       | the contract is broken; see the tables below                     |

## Texture atlas

One 1,024 px atlas for the character kit (`character_kit`), one for the crowd figures (`crowd`) and one for animals (`animals`). Each asset owns a fixed cell, so re-running one never moves another.

| Cell   | Assets                              |
| ------ | ----------------------------------- |
| 320 px | a crowd figure (`crowd` atlas)      |
| 256 px | the two bodies                      |
| 160 px | tops (not `top_jacket`), bottoms    |
| 128 px | hair, hats, shoes (animals: 256 px) |
| 64 px  | glasses, gloves, beards             |

`atlas_slots` in `intake_core.py` packs them (the six crowd cells fill 59 % of their atlas). `top_jacket` has no cell: its texture is the skin sheet ([[#Painted skins]]). Cells are 6 px padded and the bake extends 4 px, so neighbours never bleed. Relief (normal) baking is not part of intake: the character kit ships base colour only.

## Painted skins

The five jackets (blazer, bomber, crop jacket, tweed jacket, varsity) are one model, `top_jacket`, a plain waist-length jacket with a low band collar, and one painted **skin** each. The game picks the skin by the worn piece and draws it in the item's colour and, where the skin marks it, in the item's second colour ([[Persona#Kit files]]). A new jacket is a new painting, not a new model.

`shared/src/skins.json` is the single source for both sides: the `model`, the `sheet` name, its number of `rows` and the `pieces`, in row order. `intake_core.py` reads it (`SKINS`, `PAINTED`) and so does `shared/src/persona.ts`.

**The model.** `top_jacket` is fitted and delivered like any top (450 triangles, both bodies). Intake gives it no atlas cell and bakes nothing (`projected` in `intake.py`):

- Every face takes the front view or the back view: the sign of its normal along the body's forward axis, after three rounds of averaging with the faces it shares an edge with (`skin_sides`). Decided face by face, the seam between the two views zigzagged under the arms and along the sleeves; averaged, it is one line round the silhouette.
- A corner's UV is where a camera straight ahead of that view sees it (`skin_uv`): the front view fills the left half of the row and the back view the right half, mirrored as it looks from behind. The model's bounds sit 6 texels inside each half. The UVs span one whole row, 0 to 1 both ways; the game narrows the texture to the row.
- All faces are the tinted `top` material. The file carries no `zones` marker.
- The female file uses the same rule on the female fit, so one painting serves both bodies.

**The sheet.** `tools/art/source/character_jackets.png` is 1,024 × 2,048 px, an ordinary RGB picture made to be edited by hand:

- **Layout:** 6 rows of 341 px, one jacket each, in the order of `pieces` in `skins.json` (blazer, bomber, crop jacket, tweed jacket, varsity; the sixth row is free). In a row the left half (512 px) is the front view and the right half the back view, as seen from behind.
- **Colour rule:** a **grey** texel is cloth in the item's main colour. A **red** texel (green and blue below red; pure red shades) is cloth in the item's second colour. The **brightness (the red channel) is the shade** of both: 204 of 255 is plain cloth, darker is a line, a trim or a shadow. A half-red texel is half of each colour, so a soft edge between the two blends.
- The dark grey `#2e2e2e` is the unbaked fill of a free row.

The game does not read this file. It reads `client/public/textures/character_jackets-{1024,512,256}.ktx2` (the number is the width; the height is twice that), encoded from it by `packSkins` in `tools/art/skinSheet.ts`: the shade goes to the red and blue channels and the share of the second colour to green, stored so that the sampler's sRGB decoding returns the share. Both channels survive ETC1S at all three tiers: the shade keeps its lines, and the share shows faint ghosts of dark details only where the shade is near black, which the product hides.

**Marking sleeves** (`npm run art:skins -- sleeves top_oxford`, Blender, outside the sandbox). The step rewrites which texels of the piece's row are second colour and keeps every shade: the sleeves become second colour, everything else main. It does not read the paint. The boundary comes from the arm joints of the shipped `top_jacket.glb` (`sleeve_share` in `intake_core.py`), flattened onto the plane both views look at, so it is three straight lines per arm and the same lines in the front and the back view:

- the **shoulder seam**: up through a point 29 % of the way down the upper arm (`ARMHOLE_OUT`), leaning out by 0.25 (`SEAM_LEAN`), which follows the varsity's painted piping and keeps the piping on the body's side;
- the **gap under the arm**: from that point down along the line that halves the angle between the upper arm and the trunk, so the flanks, also the wider female ones, stay main colour;
- the **cuff**: across the forearm 78 % of the way from the elbow to the wrist (`CUFF_FROM`), the top of the painted cuff rib.

The edge blends over 1.5 texels. The lines also cover the texels past the male outline that the female body reads. The varsity row was marked this way; run the step again after repainting or re-baking that row, since a bake reads the marks from the paintings. (Before this step the varsity sleeves were marked from the tone of the painting and flooded outward, which left notches at the shoulder seam and the cuffs.)

**Editing the sheet by hand:**

1. Open `tools/art/source/character_jackets.png` in any image editor and paint in the piece's row: greys for the main colour, pure reds for the second colour, darker for lines.
2. Keep bold details away from the left and right outline of the trunk and the long edges of the sleeves: faces edge-on to both views stretch whatever lies there.
3. Run `npm run art:skins -- encode` (outside the sandbox). It encodes the three KTX2 files from the PNG as it lies on disk and writes `tools/art/source/character_jackets.stamp.json`, the hashes of the PNG and of the three textures.
4. Commit the PNG, the three KTX2 files and the stamp together.

`npm run art:check` compares the stamp with the files: a sheet edited without an encode, or a texture replaced on its own, fails with `run art:skins -- encode`.

**Painting a skin** (`tools/art/skins.py`, Blender, run outside the sandbox):

```sh
npm run art:skins -- refs <dir>
npm run art:skins -- bake top_bomber <front.png> <back.png>
npm run art:skins -- sleeves top_oxford
npm run art:skins -- encode
```

1. `refs` renders the shipped `top_jacket.glb`, plain grey on white, from straight ahead (`front.png`) and from straight behind (`back.png`), framed exactly as a half row reads it.
2. An image model repaints each view as the jacket (Codex; the front first, then the back with the finished front attached so the two match). The brief: greys only, the main cloth one even light grey, every detail clearly darker and bold enough to survive 256 px, the outline unchanged, the background pure white, the design mirrored left to right. A detail on one sleeve only lands on the wrong arm in one of the views.
3. `bake` writes the two paintings into the piece's row and then runs the same encode as `encode`:
   - **Seated on the model:** the painting's subject (everything darker than 0.9 against the white background) is cut out by its bounds and resized onto the bounds of the model in that view, so a repaint the image model shifted or rescaled a little still lands on the model.
   - **Shade and second colour:** the shade is the brightest channel of the painting. A texel counts as second colour by how far its green and blue fall below its red: below a quarter it is all main colour, above three quarters all second, so the faint tints of an image model's greys mark nothing. A painting may mark second-colour areas in pure red; sleeves are better marked by the `sleeves` step below.
   - **Neutral:** the shade is scaled so its median over the model is 0.8, like a baked piece's tinted zone, so an olive bomber and an olive T-shirt are the same olive.
   - **Trimmed and flooded:** only texels that are both on the model and on the painting's subject count as painted, less a rim of 4 texels where the outline blends into the white background. Every other texel takes the mean of its filled neighbours, ring by ring out from the painting. So the background never bleeds onto an edge, and what lies just past the painted cloth continues the cloth and the band next to it: a flank edge-on to the view, and the hem of the female fit, which reads a little below the painted hem because one painting serves both bodies. (Filling along the row instead put the dark cuffs under the female hem as a second band.) For the second colour's share, the main colour first grows 24 texels past the cloth on its own: between a trunk in the main colour and a sleeve in the second, the flank of the wider body reads well into the gap and belongs to the trunk.

The paintings themselves are not committed: like the atlas, the sheet PNG holds every earlier bake, and baking one piece changes only its row.

> [!warning] After changing the model
> The skins are painted on the outline of the shipped `top_jacket.glb`. After a new raw model, a changed placement or a changed step, render `refs` again and look at every skin on the figure: a shifted hem or cuff needs the skins repainted. A small change of width does not: the bake seats each painting on the new outline and floods what it does not cover.

> [!info] The hem was let down once without repainting
> The jacket first ended at the top of the belt, so the belt and buckle of the jeans showed under it in the game (the evidence renders drew the jeans in one flat colour and hid it). The `hem` step lowers the hem by 4 cm. The skins were not repainted for it: a one-off script moved the paint of every row of the sheet down with the hem, each texel taking the paint its point had on the old model, and the varsity's `sleeves` were marked again. Skins painted from now on are painted on `refs` of the longer model and need nothing of the kind.

> [!info] Limits of a shade and two colours
> A texel is a shade times a mix of two colours, so nothing is lighter than the item's colours and a skin has no third colour: lines, lapels and trims are darker shades. Faces that run edge-on to both views (under the arms, the sides of the trunk and sleeves) show the cloth at the outline stretched sideways: plain cloth and level bands carry on, a slanted detail there smears.

`npm run art:check` fails when the stamp does not match the sheet and its textures, when a listed piece's front or back holds only the unbaked fill colour, or when the UVs of `top_jacket.glb` or `top_jacket_f.glb` leave the row (`checkSkins` in `check.ts`).

## Budgets and contract

Budgets live in `tools/art/budgets.json` like every other model ([[Art Direction#Assets pipeline]]). The kit families use wildcard asset names (`hair_*`), so a delivered file is covered without editing the JSON.

| Family              | Files         | Tris per file |
| ------------------- | ------------- | ------------- |
| `character body`    | `body_base_*` | 1,300         |
| `character hair`    | `hair_*`      | 320           |
| `character hat`     | `hat_*`       | 200           |
| `character glasses` | `glasses_*`   | 100           |
| `character top`     | `top_*`       | 450           |
| `character bottom`  | `bottom_*`    | 350           |
| `character shoes`   | `shoes_*`     | 200           |
| `character gloves`  | `gloves_*`    | 150           |
| `character beard`   | `beard_*`     | 150           |
| `crowd figure far`  | `ped_*_far`   | 200           |
| `crowd figure`      | `ped_*`       | 600           |

A full hero figure (body, hair, beard, hat, glasses, top, bottom and shoes) adds up to 3,070, inside the H0 tier of 3,200. The crowd does not wear the kit: its tiers (C1 ≤ 600, C2 ≤ 200) are the two meshes of a [[#Crowd figures|crowd figure]]. In `budgets.json` the far family is listed before the near one, because `ped_*.glb` also matches a `_far` file and the first match wins.

Contract of every output (the same names `art:check` demands):

| Part       | Body                                                                                                                                                             | Piece                                      |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| Root       | `<name>` (empty)                                                                                                                                                 | `<name>` (empty)                           |
| Nodes      | `rig` (armature) with the 18 bones, `body` (the skinned mesh)                                                                                                    | `rig`, `piece`                             |
| Materials  | `skin` (white, UVs into the atlas), `eye`, `brow`, `mouth`, and `nose` when the body has one                                                                     | the kind: `hair`, `hat`, `top`, `shoes`, … |
| Shape keys | `excited`, `wink`, `surprised`, `determined`, `laugh`, `scared`, `cheer`, `fist_l/r`, `thumbs_up_l/r`, `point_l/r`, the [[#Nose and face presets\|face presets]] | none                                       |

Bones, parent in brackets: `root`, `hips` (root), `spine` (hips), `chest` (spine), `neck` (chest), `head` (neck); per side `_l` / `_r`: `thigh` (hips), `shin` (thigh), `foot` (shin), `upper_arm` (chest), `forearm` (upper_arm), `hand` (forearm). Weights are rigid per segment and blend only at the elbows, the knees and the base of the neck (chest to neck). `segment_weights` in `intake_core.py` works in two steps:

1. **Which part of the figure.** The figure is cut into the torso (`hips`, `spine`, `chest`, `neck`) and five limbs: the head, two arms, two legs. A limb owns every point on its side of a plane through its first joint, the plane that halves the angle between the limb and the torso. That is: above the top of the neck for the head, below the hip joints for the legs, and outside the bisector of the armpit for an A-posed arm (so the shoulder cap goes with the arm and the flank stays on the torso). A limb owns only what lies within 2.2 radii of its bones; past the elbow or the knee it also owns what is nearer to the lower bones' surface than to the torso's, on either side of the plane, so the palm of an arm that hangs close to the body stays with the hand. The neck is fitted as the run of slices that is narrowest side to side and, among those, front to back. The tip of a chin is no wider than the neck but sticks out in front of it, so the neck ends under the chin and the whole jaw, underside included, turns with the head.
2. **Which bone.** Only the bones of the owning part compete. In a limb the nearest bone wins, so a point takes the bone it lies along (a sleeve beside the wrist stays on the forearm); in the torso the nearest bone relative to its radius wins. A hand hanging beside the hip lies below the hip joints and outside the armpit plane; there the arm and leg bones compete and the hand bone is nearest.

The cut comes first because the torso radii are wide. Without it the chest took the chin and the back of the upper arms, and they tore off when the head or an arm moved. Shoulders, hips and the top of the neck have no blend: the head, an arm or a leg moves as one rigid piece from its joint, with a hard crease there.

`root` carries no weights.

## Animals

`cat`, `dog`, `fox`, `squirrel`, `horse`, `duck`, `swan`, `pigeon` and `gull` follow the same path with `--height`, facing and origin on the ground (animals have no body check, so the facing is trusted). The output is **staged** in `tools/art/source/animals/<name>.glb` (single mesh, ≤ 400 tris, material `coat`, UVs in the `animals` atlas), not shipped: the client reads `animals.glb` with one mesh per animated part ([[Animals#Model]]), and cutting a Tripo animal into those parts is not defined yet.

## Crowd figures

Pedestrians and customers are six whole dressed figures, recoloured per person ([[2026-12-06-crowd-figures-design]]). The kit above is for players only.

**Deliver:** one `.glb` per figure, named `ped_cap_man`, `ped_casual_man`, `ped_casual_woman`, `ped_glasses_man`, `ped_purple_hair_woman` or `ped_yellow_woman`, in `tools/art/tripo/models/`.

- The whole figure in one file: clothes, hair, hat and glasses included, hands empty.
- The pose of the [[#Bodies|bodies]]: arms about 35° from vertical, legs apart, feet flat, facing +X. Scale and origin do not matter.
- The face is painted in the texture. Intake does not look for face parts and builds no shape keys. Walkers draw a random face over the painted one ([[#Crowd faces]]).
- Skin, hair, the top and the bottom each in one plain colour, without painted light or shadow.
- Garments are closed shells. A skirt is one solid piece with a plain hem: an open or layered skirt tears at the hem when the legs swing. The prompt of each figure is in `tools/art/tripo/assets.tsv`.

```sh
npm run art:intake -- tools/art/tripo/models/ped_casual_man.glb
```

What intake does with it:

1. Stands the figure exactly like a body: facing check, 1.75 m for a `*_man` and 1.68 m for a `*_woman`, feet on `z = 0`. `--facing` works as for bodies.
2. Decimates the same model twice: the near figure (≤ 600 tris) and the far figure (≤ 200 tris). Tripo builds a figure from 12 to 41 loose shells with split vertices, so intake welds them first and models only the shells big enough to survive: at least 0.4 % of the surface for the near figure, 2 % for the far one (`main_shells`). Laces, buttons, eyes, brows and thin glasses are left out of the geometry and reach the figure through the bake. A small shell with nothing behind it (an earring) is lost.
3. Unwraps both into the figure's 320 px cell of the `crowd` atlas and bakes Tripo's colour once for both, from the whole model. The cell is not shared evenly (`texel_scales`): the far figure gets 15 % of it (`FAR_SHARE`), because it is only drawn past 45 m, and the front of the near head gets three times the texel density of the body (`FACE_TEXELS`), so eyes and glasses still read in the 512 px atlas. Every island is first brought to the same density. Two things keep one part from being painted with another's colour: a chart that smart projection folded over itself (an arm landing on the trunk) is cut where it overlaps (`unfolded`), and the bake cage stops halfway to the next part of the figure (`clear_cage`), so a forearm beside the hip is not baked with the hip.
4. Sorts every face into a [[#Colour zones|colour zone]] and turns the zones grey in the atlas. Then every texel that no face covers takes the colour of the nearest covered one (`flooded`), so the cell has no unbaked texel left to bleed into an island when the atlas is shrunk.
5. Fits the 18-bone skeleton and the rigid weights of a body to both meshes. Long hair hides the neck, so a dressed figure's neck is found at the throat: the run of slices where the front of the centre line lies furthest back between chest and chin (`throat`); the shoulders sit under it. A limb owns only what lies within 2.2 radii of its bones, so hair or a backpack beside an arm stays with the trunk, and a hand hanging close to the hip stays with the arm. The far figure keeps the skeleton; whether it ships in frozen poses is decided with [[Low-Poly Fidelity Plan]] step 2.3.
6. Packs the vertex data (`quantized` in `intake_core.py`): positions as normalized 16-bit integers and UVs as normalized unsigned 16-bit integers under `KHR_mesh_quantization` (declared as required; three.js `GLTFLoader` reads it), skin weights as normalized bytes. The transform that puts the positions back is folded into the inverse bind matrices, so the file only works skinned. Kit pieces are packed the same way; the two bodies are not, because they carry shape keys.
7. Runs the `art:check` rules on both files and writes them.

**Output**, read by the game ([[Vehicles and Characters#Drawing]]). `npm run art:check` checks the files with the other shipped models.

| File                                      | Holds                                                         |
| ----------------------------------------- | ------------------------------------------------------------- |
| `client/public/models/ped_<name>.glb`     | root `ped_<name>`, `rig` with the 18 bones, mesh `figure`     |
| `client/public/models/ped_<name>_far.glb` | root `ped_<name>_far`, the same rig, mesh `figure`            |
| `tools/art/source/crowd_atlas.png`        | the lossless atlas, 1,024 px                                  |
| `client/public/textures/crowd-1024.ktx2`  | the atlas for the desktop profile, encoded like the kit atlas |
| `client/public/textures/crowd-512.ktx2`   | the atlas for the phone and low profiles                      |

### Colour zones

A figure has four zones the game recolours per person: `skin`, `hair`, `top` and `bottom`. Everything else is `detail` and keeps its baked colour: shoes, a bag, glasses, a second layer of clothing. `colour_zones` in `intake_core.py` finds them on the baked mesh from the colour of each face (the median of its texels) and where the face lies:

Two colours are compared by hue first: the distance is the turn between their hues plus 0.7 of their difference in lightness (`colour_distance`). A shaded fold or the darker ribbing of a jacket stays with its garment, while black, grey and white stay apart.

1. **Skin reference:** the main colour of the face (the front of the head between the top of the neck and the eye line) taken together with the hands, so sunglasses do not outweigh the skin around them.
2. **Skin:** every face within 0.12 of that reference, wherever it is. Bare arms and bare legs are therefore skin, not top or bottom. On the face the limit is 0.3: a jaw in the shadow of the chin is still skin, and nothing else there has a skin hue.
3. **Hair:** the main colour of the head outside the face. A cap that covers more of the head than the hair does becomes the `hair` zone, and the hair under it is `detail`.
4. **Bottom:** the main colour of the legs down to the shoes together with the front of the trunk below the chest, which is most of a pair of high shorts. The colour of the arms and the chest is left out, so a long shirt does not win.
5. **Top:** the main colour of the arms and the front of the trunk, leaving out the colours of hair and bottom. A backpack covers the back, so the back does not count.
6. **Every other face** joins the zone of its own region if it has that zone's colour (within 0.15), or the neighbouring zone near the line between them: a waistband above the hip joints is `bottom`, a hem below them is `top`, long hair on the shoulders and down the back is `hair`, trouser ends on the shoes are `bottom`. A collar standing up to 4 % of the height above the top of the neck is `top`. Between the shoulders and the top of the neck hair is tried before top, so the ends of hair in the top's own colour stay `hair`. On the face only a fringe above the brow line (52 % of the way from the neck to the crown) can be `hair`; glasses and brows below it never are. The rest is `detail`.
7. **Hem faces:** a low-poly face on a hem holds two colours, the sleeve and the arm, so its own colour is no zone's. It is asked again texel by texel (`texel_vote`): when at least 60 % of its texels have the colour of skin or of a zone its region may join, it joins the zone most of them have. Without this rule such a face stayed `detail` and showed as a speck of the old colour on a recoloured person.
8. **Cuffs:** a face on an arm that is still `detail` joins `top` when it is within 0.22 of the top's colour. A turned-up sleeve end is a lighter shade of its shirt, and a fare colour has to cover it. The trunk keeps the 0.15 limit, so a second layer there stays `detail`.

"Main colour" is the largest group of faces within 0.15 of one another, counted by area. So a top and a bottom of the same colour are still two zones, and of an open shirt over a white T-shirt only the bigger one is tinted. Zones are per triangle: a small print on a garment (a star on a crop top) sits inside `top` triangles, turns grey with them and survives only as a lighter or darker mark.

- **In the texture:** the texels of a zone become grey. A texel of the zone's median colour becomes 0.8 and lighter and darker texels scale with their brightness, so painted folds stay while the instance colour reads true. `detail` texels stay as baked. A texel with the colour of another zone is the far side of a hem or a hairline, so it becomes plain 0.8 and the whole face takes its zone's colour (`neutral_texel`). Without this the neck of `ped_cap_man` kept brown stripes of his hair. Skin on the face is the exception (`marked_faces`): the marks there are brows, pupils and glasses, and they keep their shade.
- **In the file:** each zone is its own white material named `skin`, `hair`, `top`, `bottom` or `detail`, which the game turns into a per-vertex zone ([[Vehicles and Characters#Drawing]]). The colours the zones had before are in `asset.extras.zones` of both files, for example `{"skin": "#f7ede5", "hair": "#89613f", "top": "#f3aa59", "bottom": "#5989e7"}`.
- **Hair may be missing:** a bald head or one under a hat has no `hair` zone, and the file has no `hair` material.
- **Skin, top and bottom must exist.** Otherwise intake refuses the figure and names it: `ped_casual_man: no faces in the bottom zone; a crowd figure needs skin, top and bottom, see docs/art/Model Delivery.md`. The usual causes are a garment with a pattern and no main colour, or a face too dark or too small to give a skin reference. A `_far` name in the message means only the far mesh lost the zone.
- **Skirts and long coats** bridge the legs, so the slice that finds the crotch finds the hem instead. A crotch found below 36 % of the height is a hem: it falls back to 42 % (`CROWD_CROTCH`, `crowd_landmarks`), which keeps the hip joints, the leg bones and the `bottom` region in place and lets a seated passenger's hips meet the cab seat. Every other figure keeps its found crotch. A figure with no crotch found uses 46 % (`CROTCH_FALLBACK`).

> [!warning] Over the size call
> Near files are 29 to 33 KB and far files 17 to 19 KB: 298 KB for the twelve, against the 250 KB the design called for. The atlas is 140 KB at 1,024 px and 56 KB at 512 px (the lossless 1,024 px source is 309 KB); a player downloads one of the two, so the figures add 438 KB on desktop and 354 KB on phone and low. About 8.5 KB of each file is JSON (the 18 bones, five materials, 26 accessors). A near figure has 780 to 1,010 vertices for 600 triangles, because every UV island and zone border splits them.

### Crowd faces

Walkers draw a random face on the front of the head. Customers and jumpers keep the figure's own painted face, and so does the far figure. The faces sit in the top of the `crowd` atlas, in the face band.

- **Atlas:** 64 px cells in rows 0–255 of the 1,024 px atlas (`CROWD_FACES` in `client/src/render/models/crowdFaces.ts`). Row 0 holds 16 faces, row 64 their bold versions, and row 128 the facial hair styles (moustache, beard, goatee). `art:check` fails any `ped_*` UV in rows 0–255, near or far.
- **Drawing:** `npm run art:faces` (`tools/art/crowd_faces.ts`) redraws the band and re-encodes `crowd-1024.ktx2` and `crowd-512.ktx2`. `art:check` fails a face cell that still holds the fill colour.
- **Pick:** `crowdFace(variant, look)` seeds from the member's look and picks one of the 16 faces. Male figures get a facial hair style for 45 % of looks. The same member keeps the same face. The GPU gets `faceLook` = face + 16 × (facial hair + 1), and `NO_FACE` (−1) for customers, jumpers and the far layer.
- **Placement:** `faceMap` (`render/models/people.ts`) gives each vertex of the near figure its place in the face rectangle. The rectangle is centred on the head bone. Its width is the skin that faces forward at eye height, and it shrinks until both eye centres sit on surfaces within 35° of forward. Its height is 1.1 × its width. Other head skin renders as plain skin.
- **Shading:** the fine face is drawn at normal distance. As the face gets smaller, between 36 and 18 px wide, it blends into the bold version (solid eyes, thicker mouth, sunglasses) so it reads as eye and mouth marks.
- **Pressed face:** `ped_casual_woman` is the only figure in `PRESSED_FACES` (`tools/art/intake_core.py`). Its `pressed_face` intake step flattens the front of the narrow head so the face rectangle fits.

## Crowd clips

The crowd's animation is one Blender Python script, `tools/art/crowd_anims.py`. It is the source of truth: change a pose there and run

```sh
npm run art:crowd-anims
```

It writes `client/public/models/crowd_anims.glb`: the 18-bone skeleton with no mesh, and eleven clips. `stroll`, `brisk` and `run` are the gaits of [[Vehicles and Characters#Pace]]; their strides are `GAIT_STRIDE` in `client/src/render/crowdMotion.ts`.

| Clip      | Length | Keys | Loop | What                                               |
| --------- | ------ | ---- | ---- | -------------------------------------------------- |
| `idle`    | 4.0 s  | 12   | yes  | breathing, weight shift                            |
| `walk`    | 1.0 s  | 16   | yes  | one full cycle over exactly 1 m, feet do not slide |
| `stroll`  | 1.15 s | 16   | yes  | relaxed walk, 0.8 m a cycle at the art size        |
| `brisk`   | 0.73 s | 16   | yes  | quick walk, 1.15 m a cycle                         |
| `run`     | 0.67 s | 16   | yes  | run, 2.1 m a cycle                                 |
| `chat`    | 4.8 s  | 24   | yes  | hand gesture, nod                                  |
| `hail`    | 1.6 s  | 20   | yes  | arm waving overhead, one hop                       |
| `cheer`   | 1.05 s | 12   | yes  | both arms pumping, hopping                         |
| `leap`    | 0.5 s  | 10   | no   | crouch, arms up, knees tucked                      |
| `recover` | 0.6 s  | 8    | no   | landing, arms out, standing up                     |
| `sit`     | 1.0 s  | 1    | no   | seated passenger                                   |

- Poses are written as turns about the figure's own axes (forward, left, up), each relative to the parent, so they do not depend on bone rolls and fit all six figures. Planted feet are solved with two-bone IK from where the foot must be on the ground.
- The skeleton in the file stands at the reference landmarks (`CANON`), with every bone unrotated at rest. The game fits the clips to each figure's own joints ([[Vehicles and Characters#Drawing]]).
- The file is written by hand, not by Blender's exporter: one time track per clip, rotations as 16-bit normalised quaternions, a translation track for the hips only, and no track for a bone that stays within 1.5° of rest. It is 53.3 KB (13.2 KB gzipped). The budget family is `crowd animation` in `budgets.json`.
- To look at the clips, add `--strips <ped file> <folder>` after the output folder: it renders eight frames of every clip, from the side and from the front, on that figure with the game's own retarget.

## Street props and the prop atlas

Street props are modelled in detail, then reduced to low silhouettes that share one texture atlas. `tools/art/city_props.py` builds each detailed model (`HIGH`). `tools/art/prop_atlas.py` builds the low model (`LOW`) and bakes the detail into the atlas. [[City and Landmarks#Prop atlas]] describes the layout in full.

- **Command:** `npm run art:props` runs both scripts in Blender. It writes the props to `client/public/models/`, the lossless atlas to `tools/art/source/props_atlas.png` with its cell layout in `props_atlas.json`, and `props_atlas-{1024,512,256}.ktx2` to `client/public/textures/`.
- **Bake:** props in `TIGHT_BAKE` (bench, traffic light, guard rail, street sign, banner pole, bike rack, café set, parasol, A-board, crate stack, barrel, flower cart) bake through a tight cage on a hard-edged copy, with no margin fill. A ray therefore never reaches another part, and texels it misses keep their own colour. Other props bake through a wide cage first, then a closer one, and the margin fills the texels that were missed.
- **Cell size:** each prop gets a square region sized by its surface, weighted by its texel density. A face that points down and sits below 2.6 m gets a quarter of the density, because the chase camera only sees it from below. Flat glass gets 0.6, so texels go to faces the player sees. Cell sizes change with every bake, so they are not listed here.
- **Density floor:** `art:check` fails a prop whose median face (by area) has fewer than 20 texels per metre at 1,024 px. Trees need 8 and far LODs (`_far`) need 4 (`TEXEL_FLOORS` in `tools/art/atlasCells.ts`).
- **Unbaked texels:** `art:check` fails a prop whose cell is blank, whose UVs leave the cell, or where more than 10 % of its triangle corners sample the fill colour.
- **Details:** the bench low model has real slats. The street sign carries a plate with generic lettering, and the post box has a plate and a cipher.

## Dry run

```sh
npm run art:intake:dryrun
```

Builds the mannequins (with their face parts as named objects), the kit pieces, two dressed crowd figures (`ped_casual_man`, and `ped_casual_woman` in a skirt) and a cat inside Blender (`intake_standin.py`: no downloads), runs every path of intake into `tools/art/tripo/models/_dryrun/` (a custom work directory must be inside `tools/art/tripo/`, because it is deleted first), and refreshes the fixtures in `tools/art/intake_fixtures/` that `intake.test.ts` loads and runs through the `art:check` rules. Unit tests: `python3 tools/art/intake_test.py` (plain Python, part of `npm test`).

## Related

- [[Tripo Queue]]
- [[Tripo Reference Boards]]
- [[Vehicles and Characters]]
- [[Art Direction]]
- [[Cab Customisation]]
