# Ledger: street fixes after Phase 3 and 4

User request (2026-12-07), eight items against `main` `0c52cc1e`. Integration branch `feat/street-fixes` (worktree `.claude/worktrees/street-fixes`).

## Decisions

User (2026-12-07):

1. A building has one wall colour and one window type, also when it is split into plots.
2. The yellow chevron turn signs are removed.
3. Pedestrians vary: slower, faster, some run. They never pass through each other; a group counts as one body.
4. Some plots or wall panels came out unreasonably narrow (screenshot `small-plots.png`).
5. Skirts on the female crowd figures have broken meshes: regenerate those models.
6. Several new prop models (benches and others) have bad textures: improve them.
7. The destination popup never moves when it is off camera. It stays pinned to its place.
8. Crowd figures get random faces.

Lead calls (2026-12-07):

- **One look per building** covers wall colour, wall jitter, window row and roof colour. (`Plot.course` in the code is the per-plot cornice step, which is structure and stays per plot.) The civic attic row that swapped the top storey's windows goes too. Plots keep their structure: roof break, cornice step, bay or balcony feature, pilasters. Shopfronts are not windows and stay.
- **Turn signs are deleted**, not hidden: module, sign helpers, tests, dev stage. Route ribbon, guide arrow, minimap line stay.
- **Pinned popup** means both the beacon's DROP-OFF label and the PICK UP / DROP-OFF plates sit at their world anchor. No clamp to the frame, no behind-camera fallback position. Off camera they are simply not in view. The plate's bob stays.
- **Skirts**: the user asked for regeneration, so Tripo is used without the Blender-fix check first.
- **Faces**: fixed behaviour, free internals. At least 8 distinct faces, picked per crowd member from its hashed look, stable for that member, visible on the near layer only.
- **Docs last**, by one docs worker on the final integration SHA.

## Pitfalls (every brief)

- Before changing a signature or deleting a symbol, `rg` the whole repo for it, tests, dev pages and docs included. Every hit is in the fence or the done check.
- After any atlas bake, every cell holds baked texels and not the fill colour: `npm run art:check`.
- Any placement rule keyed on area or road kind is checked against `shared/data/school.json` (plazas and service roads only).
- Never pin whole-city prop counts or exact defect counts in a test. Assert the rule on a small synthetic city; ratchets of maxima are fine.
- Judge by driving: a visual fix is verified from the chase camera in a running game, not from stats.
- No geometry or art on surfaces the chase camera never sees.
- 3D art is judged from full-size strips: front, back, side.
- Browser and capture work runs on the homelab box: `docs/superpowers/ledger/briefs/remote-browser.md`. One stack per worker, always taken down before reporting.
- No per-frame allocation in draw paths. No new dependencies. No comments in code. No tests for constants.
- Each worker keeps scratch files in its own folder `$TMPDIR/<task id>/`.

## Tasks

| #   | Task                                                                | Tier  | Branch         | Status                                                              | Verified SHA | Next action                                                                                                                                                      |
| --- | ------------------------------------------------------------------- | ----- | -------------- | ------------------------------------------------------------------- | ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T1  | Buildings: one look per building; no sliver plots (items 1, 4)      | opus  | `sf/buildings` | merged                                                              | `48dbaf44`   | T8 fix list: move `COLOUR_GAP` and `colourDistance` to the dev page that alone uses them; measure dormers on eaves under 3.4 m                                   |
| T2  | Remove turn signs (item 2)                                          | haiku | `sf/signs`     | merged                                                              | `7d85c440`   | none                                                                                                                                                             |
| T3  | Walkers: pace variety, run clip, no intersections (item 3)          | opus  | `sf/walkers`   | merged                                                              | `3fbea72f`   | runner not yet seen in game: T7 checks it; two groups-of-three tests do not go red without avoidance: T8 fix list                                                |
| T4  | Crowd art: regenerate skirt figures, then random faces (items 5, 8) | opus  | `sf/crowd-art` | merged                                                              | `79f526b8`   | T7                                                                                                                                                               | Visual pass on the merged branch | opus |     | first pass done at `2a1c3220`: 2 defects, several targets unchecked |     | second pass after `sf/buildings-fix2`, `sf/faces-fix` and `sf/props` merge: walkers strip, pick-up plate off screen, lesson beacon, bay band shade, face line-up |
| T5  | Prop textures (item 6)                                              | opus  | `sf/props`     | merged `e3791cd1`; follow-up round running                          | `e3791cd1`   | barrel hoop artefacts; ETC1S vs UASTC numbers                                                                                                                    |
| T6  | Pin the destination label and plates (item 7)                       | haiku | `sf/popup`     | merged                                                              | `968f65a8`   | none                                                                                                                                                             |
| T7  | Visual pass on the merged branch                                    | opus  |                | first pass done at `2a1c3220`: 2 defects, several targets unchecked |              | second pass after `sf/buildings-fix2`, `sf/faces-fix` and `sf/props` merge: walkers strip, pick-up plate off screen, lesson beacon, bay band shade, face line-up |
| T8  | Review of the merged range                                          | opus  |                | waits for T1–T6                                                     |              |                                                                                                                                                                  |
| T9  | Docs                                                                | haiku |                | waits for T8 fixes                                                  |              |                                                                                                                                                                  |
| T10 | Gate, merge to `main`                                               | lead  |                |                                                                     |              |                                                                                                                                                                  |

## Measured numbers

(filled at merge from worker reports)

### T1 buildings (`48dbaf44`)

- Cause of the slivers: `wallSpan` gave every wall at least one 4 m bay, so a 1–3 m facet on a curve or chamfer squeezed a whole window in, and 6–6.8 m walls got two 3 m bays. Not plots.
- Windowed walls squeezed past 15 %, before → after: London 7,100 of 18,781 → 0; Soho 2,654 → 0; Covent Garden 1,951 → 0; Westminster 1,462 → 0; school 0 → 0.
- Rule: `MIN_BAY_METRES = 3.4` (85 % of `BAY_METRES`); `wallSpan` uses min(round(L/4), floor(L/3.4)) bays, at least 1; walls under 3.4 m are plain, with no shops and no bay windows. Plain street frontage in London: 3.07 of 71.5 km, 1,654 walls.
- Plots: 765 London plots were under 8 m (narrowest 0.06 m), all from the rule that made a short chain beside an earlier slice one plot of any width. Rule removed; plots are 8–16 m.
- One look: wall colour, jitter, window row and roof colour are the building's. `Plot` is `{course, spans, seed}`. The civic attic window swap is gone. Bay window faces take the wall colour and wall material; bay top caps, balcony slabs and rails, surrounds, ledges, pilasters and cornices stay trim.
- Kept: per-plot cornice step roll; civic, office and glass ground storey 12 % darker and top storey 6 % lighter (same colour, shaded).
- Check baseline: new invariant I12 (squeezed windows) at 0 everywhere; I2 and I10 fell, none rose.

### T1 buildings, review fixes (`7cc9a54e`)

- Rule: a window bay is 85–115 % of `BAY_METRES`. Where no whole number of bays fits, bays keep natural width and the leftover is plain wall split evenly between the two ends. Invariant I13 (bay wider than 115 %) is 0 in every city and profile; I12 stays 0.
- Walls stretched before → after: London 4,233 → 0; Soho 1,750 → 0; Covent Garden 1,197 → 0; Westminster 418 → 0; school 0.
- Dormers squeezed / stretched before → after: London 57 / 208 → 0; Soho 30 / 79 → 0; Covent Garden 32 / 64 → 0; Westminster 3 / 8 → 0. No dormer where one does not fit at 85–115 %.
- London plain frontage: 6.27 of 71.5 km (3.07 km whole plain walls under 3.4 m, 3.20 km end strips on 1,951 walls).
- Shops need clearance to the shelf's full depth (`SHOP_MAX_PROJECTION + SHELF_LIP`).
- Bay faces take the shade of the wall band they sit on. The colour helpers live in `client/src/dev/density/bays.ts`.

### T1 buildings, visual fixes (`16832fe2`)

- Replaces "plain under 3.4 m". A window keeps natural size; only the plain margin beside it shrinks.
- Cropped bay: a facet shorter than a bay and not part of a run gets one window with the bay texture cropped evenly from both sides (UV crop, scale 1.0). Minimum facet = opening + 2 × 0.25 m: sash and arched 2.48 m (opening 1.98 m), classical 2.50 m (2.00 m). Gothic (off-centre lancets), glass and office (3.88 m openings) rows cannot crop. No shop and no bay window on a cropped bay.
- Folded run (`frontage.ts`): consecutive open facets of one building whose joints turn less than `MAX_FOLD_TURN` = 46° are laid out as one wall along the arc, u continuous across joints. An opening folds over at most one joint; otherwise the layout shifts by up to half a bay, or that bay is plain. A facet joins a run only if every stretch faces street or nothing with more than 1 m clearance (exposure now probes 0.5 m and 1 m in front). Bay pieces within 5 cm of a joint snap to it. No shop and no bay window on a folded run.
- London street frontage 71.51 km: plain 6.27 → 4.96 km with cropped bays (448 facets) before folding; Soho 2.69 → 2.17 km; Covent Garden 2.03 → 1.60 km; Westminster 0.74 → 0.50 km.
- Checks: I12 and I13 stay 0. I14 (blank run over 8 m, measured along arcs that turn under 46°): London 32, Soho 16, Covent Garden 6, Westminster 11, school 0, same on all profiles. I2 counts a cut only inside the window opening: London desktop 7,469 → 3,013.
- b2051 and b2058 (the blank curved frontages) are fully windowed; b866 reads as a rounded corner block.

### T1 second review fixes (`80f69c03`)

- London building build path, best of 6 on the Mac: main `0c52cc1e` 3.14 s; before this fix 3.57 s; after 3.35 s (+0.21 s over main). `exposeCity` 1.35 → about 1.0 s. The facing probe runs lazily, only for open edges in street-or-nothing stretches; the frontage is computed once per slice and passed to walls, plinth, plots, projections and shop layout.
- Shops read the shared frontage: London shop bays 7,292 → 7,297.
- I14 turn uses signed directions, so a spike splits an arc: London I14 32 → 31.
- `edgeLayout(ring, i)` replaces eight repeated `bayLayout(Math.hypot(…))` calls.

### T3 walkers (`3fbea72f`)

- Pace bands, singles: stroll 25 %, walk 35 %, brisk 30 %, run 10 %. Groups of 2 or 3: stroll 45 %, walk 55 %, never brisk or run. Leashed units stay put.
- Speeds in m/s: stroll 0.7–0.9, walk 1.15–1.45, brisk 1.65–1.95, run 3.2–4.0, with a ±6 % slow wobble per unit.
- Clips added to `crowd_anims.glb`: `stroll` 1.15 s, `brisk` 0.73 s, `run` 0.67 s, 16 keys each, looping, rows after `walk`. File 37,940 → 53,268 bytes.
- Stride per cycle at street size (`GAIT_STRIDE`): stroll 0.92 m, walk 1.15 m, brisk 1.32 m, run 2.415 m. Clip picked from smoothed speed: under 1 m/s stroll, under 1.55 walk, under 2.6 brisk, else run.
- Discs: body radius 0.345 m; group radius (n−1)/2 × 0.84 + 0.345 (0.345 / 0.765 / 1.185 m for 1 / 2 / 3); 0.1 m gap. Neighbour buckets: 8 m cells, 1024 slots.
- Steering: overtake on the left, keep right head-on, sidestep at 0.8 m/s or more; a blocked unit follows at a gap and turns back after 3 s stuck. Crossers go kerb to kerb and turn back after 3 s stuck, so crossings at busy corners are rarer.
- `Walkers.update`, about 155 people in 80 units, local Mac: 0.0016 ms → about 0.032 ms per frame.

### T3 walkers, review fixes (`0f726ee3`)

- Gait: `nextGait(current, held, speed)` moves up at the threshold, down only below threshold − 0.15 m/s, holds a gait at least 0.5 s, and reads the unit's target speed. Busy crossroads, 142 units: gait changes per unit per minute 16.5 → 1.8, flips 3.1 → 0, the same at 30, 60 and 144 Hz.
- Spawns: once a crowd exists, a spot is admitted only when it lay outside the radius at the previous recull position. The first recull and a recull that keeps no walkers (teleport) fill the whole radius.
- A frame longer than `MAX_FRAME` = 0.1 s advances the crowd by 0.1 s. Neighbour reach adds `MAX_STEP` ≈ 0.56 m (no test reaches this; the bucket query is private).
- Crossers: `arrive()` alone picks the nearest walkable far-side band.
- Overlap tests measure member bodies from `place()`, at least `FIGURE_WIDTH × FIGURE_SCALE` apart.

### T4 crowd art (`79f526b8`)

- Regenerated: `ped_casual_woman` only. Its pleated skirt tore at the hem and showed slivers down the legs. `ped_purple_hair_woman` and `ped_yellow_woman` wear shorts and were whole. Tripo HD v3.1, 2 generations (the second with `delight`). Near 599 → 600 triangles, far 200 → 200. New prompt: knee-length A-line skirt, one closed shell.
- Bridge rule in `people.ts`: a two-sided component is split by colour zone, so a garment hangs between the thighs and bare legs keep their bones. The other five figures have no two-sided component.
- Crowd crotch (as of `7ad1b4b4`): only a skirt hem (a found crotch below 0.36 of the height) falls back to 0.42 of the height; every other crowd figure keeps its found crotch. `CROTCH_FALLBACK` 0.46 stays for bodies. Found values: cap, casual and glasses men 0.38; purple hair woman 0.41; yellow woman 0.42; casual woman 0.30 (hem).
- Faces: 16 faces plus 4 facial hair styles (moustache, beard, goatee, stubble; male figures only, 45 % of looks). 64 px cells in the face band of the crowd atlas (rows 0–255 as of `7ad1b4b4`: `bandEnd` 256 in `crowdFaces.ts`). No new texture, no new draw call.
- `crowd-1024.ktx2` 124,574 → 135,823 B; `crowd-512.ktx2` 50,111 → 54,481 B.
- Face pick: `crowdFace(variant, look)` = mulberry32(look + 0x51ed27); the same look gives the same face on any figure. Sent per instance as `faceLook` (face + 16 × (facial hair + 1)); `NO_FACE` (-1) for customers and the far layer.
- Mapping: per-vertex `faceMap` in rest head space, front half of the head, width = skin extent, height = 1.1 × width from the chin. Dark texels composite as ink over the skin tint, light ones mix toward white (0.08 dead zone).
- `npm run art:faces` redraws the faces and re-encodes both KTX2 files; `art:check` checks every face cell (35 after the bold row was added: 16 + 16 + 3).
- Walkers' baked sunglasses on `cap_man` and `casual_man` are replaced by the random face; customers keep the baked look. At 10–15 m a head is 12–15 px, so faces read as eye and mouth marks.

### T4 faces, visual fix (`b0272e6b`)

- Cause of the misplaced eye: the face rectangle spanned every front-half skin vertex, so on a narrow wedge-shaped face one eye landed on a 55–70° side facet; the figure's own Tripo eye patches and atlas paint on side facets also showed.
- Face rectangle now: centred on the head bone, half-width = the front-facing (≤ 50°) visible skin reach at eye height, stopping at hair, shrunk until both eye centres sit on facets within 35° of forward. Widths 9.6–26 cm. Other head skin renders as plain skin.
- Dropped: freckles, blush, stubble. Glasses frames bolder. 16 faces, 3 facial hair cells (moustache, beard, goatee).
- A second, bold row (solid eyes, thick mouth, sunglasses) blends in as the face goes from 36 to 18 px wide (about 4.5 → 9 m on desktop). No extra texture or draw call.
- `crowd-1024.ktx2` 135,823 → 139,548 B; `crowd-512.ktx2` 54,481 → 56,158 B.

### T4 second review fixes (`7ad1b4b4`) and face widening (`07cae0c7`)

- `ped_casual_woman` face front widened 9.6 → 15.2 cm by the intake step `pressed_face` (`PRESSED_FACES` in `intake_core.py`); a re-intake of the raw GLB is byte-identical.
- Face layout constants live in `client/src/render/models/crowdFaces.ts`. `art:check` fails any `ped_*` UV (near or far) in atlas rows 0–255, the face band.

### T4 skirt in every clip (`060f78cd`)

- The leg bridge rule in `people.ts` (`skinnedFigure`) now handles a bridged garment that reaches below the hips (only `ped_casual_woman`): below the hip joint every skirt vertex follows the thighs by side and depth, so the front panel lifts with the leading thigh; split copies of a vertex share one skin. No GLB changed; the other five figures give identical skin data.
- `skirt.test.ts` poses every sampled frame of all 11 clips through the game's bone texture. Worst leg outside the skirt: run 111 → 0 mm, leap 110 → 0 mm. Worst edge stretch: run 4.15 → 1.45, leap 5.70 → 1.35, sit 6.20 → 1.36. Seams up to 419 mm → 0.
- Faces: no face uses crossed or angry-looking marks: face 8 lost its brows, face 13's brows are flat; brows stay at least 2 px clear of closed eyes.

### T5 prop textures (`e3791cd1`)

- Causes: the bake cage followed smoothed normals and started inside neighbouring parts, and the margin pass filled missed texels from other islands (orange smears on bench ends, colour bleed on cafe_set, crate_stack, barrel, flower_cart, a_board and sign-like props); earlier weights of 0.1–0.4 gave props tiny cells; undersides and flat glass took texels nobody sees.
- Fixes: close-fitting props bake through a tight cage on a hard-edged copy with no margin fill; atlas area follows on-screen importance (faces seen only from below 0.25 of the share, glass 0.6); the bench low model has real slats (152 triangles); street_sign has a plate with generic lettering; post_box has a plate and cipher.
- Cell side at 1024, before → after: bench 134 → 277; cafe_set 59 → 192; crate_stack 55 → 157; barrel 36 → 122; a_board 52 → 162; flower_cart 122 → 263; street_sign 56 → 95; post_box 100 → 133; bin 84 → 112; bollard 51 → 67; parasol 52 → 92; traffic_light 106 → 125; bus_stop 410 → 261; phone_box 278 → 248; tree_round 273 → 205; far trees 77–105 → 57–80.
- Texels per metre on the median face at 1024: bench 37 → 80; cafe_set 12 → 77; crate_stack 15 → 70; barrel 16 → 67; a_board 24 → 81; flower_cart 17 → 56; street_sign 27 → 47; parasol 9 → 26; trees 17 → 11–14; far trees 7 → 5.
- New floor in `art:check`: 20 texels/m, 8 for trees, 4 for far LODs.
- Atlas stays 1024, ETC1S. KTX2 sizes: 1024 182,634 → 178,721 B; 512 74,845 → 72,243 B; 256 26,050 → 25,110 B. No new draw call or material.

## Worker runs

| #   | Tier   | Kind   | Task                                                     | Wall time                                             | Outcome                       | Notes                                                                                                                                                                                                                                                                                                                                          |
| --- | ------ | ------ | -------------------------------------------------------- | ----------------------------------------------------- | ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | haiku  | recon  | buildings, plots                                         | 1.5 min                                               | accurate                      |                                                                                                                                                                                                                                                                                                                                                |
| 2   | haiku  | recon  | turn signs, destination marker                           | 1 min                                                 | accurate                      |                                                                                                                                                                                                                                                                                                                                                |
| 3   | haiku  | recon  | crowd system and models                                  | 2 min                                                 | accurate                      |                                                                                                                                                                                                                                                                                                                                                |
| 4   | haiku  | recon  | prop textures                                            | 1 min                                                 | accurate                      |                                                                                                                                                                                                                                                                                                                                                |
| 5   | haiku  | impl   | T2 remove turn signs                                     | 6 min                                                 | clean                         | reported the unformatted ledger (lead miss) and two leftover exports                                                                                                                                                                                                                                                                           |
| 6   | haiku  | impl   | T6 pin label and plates                                  | 8 min                                                 | clean                         | both mutation checks reported                                                                                                                                                                                                                                                                                                                  |
| 7   | opus   | impl   | T3 walkers                                               | 31 min                                                | clean                         | no runner caught in the in-game strip; flagged two of its own tests as weak                                                                                                                                                                                                                                                                    |
| 8   | opus   | impl   | T1 buildings                                             | 25 min + 4 min fix                                    | fixed                         | lead found a cream bay body on a brick terrace (brief gap: "one colour" did not name projecting wall pieces)                                                                                                                                                                                                                                   |
| 9   | opus   | impl   | T4 crowd art (skirt regeneration, faces)                 | 62 min                                                | clean                         | one test-only edit outside the fence, declared; found and fixed a leg-freeze from the one-shell skirt on its own                                                                                                                                                                                                                               |
| 10  | opus   | review | merged range T1, T2, T3, T6                              | 14 min                                                | S1/S2/S3 0/4/5, all confirmed | corrected the walkers worker on which tests were weak                                                                                                                                                                                                                                                                                          |
| 11  | opus   | impl   | T3 review fixes, two rounds                              | 9 min + 4 min                                         | fixed                         | first round left a spawn hole at high speed (worker miss; found by the Sonnet verifier)                                                                                                                                                                                                                                                        |
| 12  | sonnet | verify | T3 review fixes                                          | 2 min                                                 | accurate                      | 1 S2, 1 S3, two untested paths named                                                                                                                                                                                                                                                                                                           |
| 13  | opus   | impl   | T1 review fixes                                          | 22 min                                                | clean                         | found and fixed a shop clearance defect its own change exposed; the stretch itself came from the lead accepting the first rule without asking what happens to walls between whole bay counts (brief gap)                                                                                                                                       |
| 14  | opus   | visual | first visual pass                                        | 14 min                                                | partial                       | found blank curved frontages (S2, lead rule gap: "plain under 3.4 m" never checked on a frontage of only short facets) and misplaced, smudgy faces (S3); walkers, pick-up plate and lesson beacon unchecked because it drove by injected keys (brief gap: no staging method named)                                                             |
| 15  | opus   | impl   | T5 prop textures                                         | 130 min                                               | clean so far                  | lead saw ragged barrel hoops in the after strip; follow-up sent. Long run: four full bakes                                                                                                                                                                                                                                                     |
| 16  | opus   | impl   | T4 faces visual fix                                      | 25 min work, then stalled 50 min on a background gate | fixed                         | stalled waiting on a background full-suite run it was never asked for (worker miss); woken by the lead after a disk check                                                                                                                                                                                                                      |
| 17  | opus   | impl   | T4 face widening for ped_casual_woman                    | 20 min                                                | clean                         | 9.6 → 15.2 cm, intake step `pressed_face`, re-intake byte-identical                                                                                                                                                                                                                                                                            |
| 18  | opus   | impl   | T1 visual fixes, three rounds (crop, fold 25°, fold 46°) | 18 + 22 + 14 min                                      | fixed                         | lead gave a 25° fold limit without measuring the real joints (26–55°): one wasted round (brief gap); worker measured, shot the 46° variant and asked                                                                                                                                                                                           |
| 19  | opus   | impl   | T3 slow walker tests                                     | 12 min                                                | clean                         | jaywalk test 848 → 215 ms alone; all mutants still red                                                                                                                                                                                                                                                                                         |
| 20  | opus   | review | second review, d2dd0d1f..0303e479                        | 9 min                                                 | S1/S2/S3 0/3/6                | timed city load itself; found a hip clamp the lead had accepted without asking what it does to the other five figures                                                                                                                                                                                                                          |
| 21  | opus   | impl   | T4 second review fixes                                   | 12 min                                                | clean                         | re-ran the intake on all six raw models to prove byte-identical output                                                                                                                                                                                                                                                                         |
| 22  | opus   | impl   | T1 second review fixes                                   | 14 min                                                | clean                         | geometry hash proved item 1 byte-identical                                                                                                                                                                                                                                                                                                     |
| 23  | lead   | merge  | main into feat/street-fixes at `b8b604e8`                | 3 min                                                 | clean                         | one modify/delete conflict: main removed `embankment_lamp.glb`; deletion taken. The props worker must re-bake on this base                                                                                                                                                                                                                     |
| 24  | opus   | visual | second visual pass, staged                               | 31 min                                                | partial                       | found the skirt torn open by the thigh in the run clip (S2: T4 was verified before the run clip existed, and its "long stride" pose was not a run; seam between T3 and T4) and a face with crossed-out eyes (S3); props, lesson beacon, promenade and close passing still unchecked                                                            |
| 25  | opus   | impl   | T4 skirt in all clips, face marks                        | 16 min                                                | clean                         | numeric test over all 11 clips; fix in the bridge rule, no model change                                                                                                                                                                                                                                                                        |
| 26  | haiku  | docs   | crowd, faces, props notes                                | 6 min                                                 | clean                         | corrected the ledger (35 face cells, not 20); one looks-wrong line was not a defect (teleport refill is implicit in the entered-radius rule)                                                                                                                                                                                                   |
| 27  | haiku  | docs   | architecture, UI and plan notes                          | 6 min                                                 | clean                         | three looks-wrong lines were ledger wording, not code defects; ledger corrected                                                                                                                                                                                                                                                                |
| 28  | haiku  | docs   | building notes                                           | 7 min                                                 | clean                         | removed numbers it could not re-verify and said which                                                                                                                                                                                                                                                                                          |
| 29  | opus   | visual | third pass, part A                                       | 20 min                                                | partial                       | skirt fix confirmed in game; overtake, 15 m/s spawn distance (92–98 m) and different faces on copies pass; lesson beacon and wall targets not reached a third time (brief gap: too many targets per pass; they now go alone, located by script)                                                                                                |
| 30  | opus   | visual | third pass, part B                                       | 6 min                                                 | clean                         | lesson beacon, plain end strips and cropped chamfers pass; London has no civic or office bay window (`FEATURES` gives them to townhouse, brick and stucco only). Two S3 on the school beacon, both in code this branch did not touch (`lessonMarkers.ts`): label reads DROP-OFF twice; a blank white flag beside the beacon. Left for the user |
| 31  | opus   | impl   | T5 barrel, reproducible bake, guard                      | 55 min                                                | clean                         | found that Blender reorders faces of UV spheres between processes; two full bakes now byte-identical over 162 outputs; `art:check` fails a model from another bake                                                                                                                                                                             |
| 32  | lead   | merge  | main `376265a7` into the branch                          | 2 min                                                 | clean                         | no conflicts                                                                                                                                                                                                                                                                                                                                   |

## Closed

Closed 2026-12-07. All tasks merged; full gate passed on `b015a6e3` (the merge with main `a2a9c190`). Squash-merged to main at the user's request. Open for the user: city packs baked before this change serve the old buildings until `npm run citybake` is re-run.

## Follow-ups (2026-12-07)

Both items the close left open are done.

- **Prop atlas encoding.** The desktop 1024 atlas is UASTC (`ktx2.sh color-uastc`); 512 and 256 stay ETC1S. Branch `sf2-props` at `a315c392`, after the prop surface commit `0b06dc7c`. Details in [[Textures#Prop atlas surfaces]] and [[Textures#KTX2 encoding]].
- **Prop surfaces.** Eight Codex tiles (`wood_grain`, `barrel_staves`, `cast_iron`, `painted_steel`, `canvas`, `cast_stone`, `bark`, `chalkboard`) are projected into the baked colour of each prop role, in `prop_atlas.py` (`SURFACES`, `PROP_SURFACES`). Same layout and UVs. Commit `0b06dc7c`.
- **School beacon label.** The lesson beacon read DROP-OFF twice. `lessonMarkers.ts` now passes `SCHOOL_NAME = "Driving School"` to `dropoffLabel`, so the label reads DROP-OFF / DRIVING SCHOOL. Commit `354b5a9e`.
- **School beacon flag.** The blank white flag was the chequered flag on the shared `DestinationBeacon`, so it hit every beacon. `markerGeometry.ts` assumed four vertices per box face, but the cloth box has six width segments. `frontVertices()` now reads the box groups 4 and 5 through the index buffer. Commit `0598d994`, with the merge `b9843975`.
