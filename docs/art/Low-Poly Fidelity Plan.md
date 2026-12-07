---
title: Low-Poly Fidelity Plan
tags:
  - art
  - production
  - plan
status: proposed
updated: 2026-12-07
baseline: main @ 3d0ca11
---

# Low-Poly Fidelity Plan

This plan covers what it takes to make the live build look like the reference frames and model boards in `docs/gdd/reference/`. It merges five discipline reports, written from the same reference images and the same baseline captures:

| Discipline                      | Report                                     | Gap IDs     |
| ------------------------------- | ------------------------------------------ | ----------- |
| Art direction                   | [[Fidelity Gap - Art Direction]]           | `AD-01…24`  |
| Environment                     | [[Fidelity Gap - Environment]]             | `ENV-01…26` |
| Vehicles, characters, animation | [[Fidelity Gap - Vehicles and Characters]] | `VC-01…32`  |
| Rendering                       | [[Fidelity Gap - Rendering]]               | `GFX-01…21` |
| VFX and tech art                | [[Fidelity Gap - VFX and Tech Art]]        | `VFX-01…27` |

Each item below cites those IDs. The file refs, values, budgets and acceptance criteria live in the reports. This note covers what to do, in what order, and what must be decided first. It builds on the [[Production Quality Backlog]] (`P0-xx` / `P1-xx`) and does not replace it. It extends the in-flight `feat/mobile-london-facades` plan ([[2026-12-05-mobile-london-facades]]) and does not fork it.

## Verdict

The build is closer than it looks. The sky, the trees, the Elizabeth Tower silhouette, the pastel palette, flat shading and the cab's feature set already match. Many systems the frames need are already built: crowds with moods, boarding arcs, markers, ribbon, hit words and camera moments. Measured on the baseline captures, the gap falls into five root causes, in order of impact:

1. **Light and value.** The shaded road is near-black navy (L ≈ 0.20, references 0.36–0.47 lilac-grey), and nothing reaches white (p95 0.63 against 0.86–0.89). Three things cause it: dark road albedo, a weak near-white fill, and the Neutral tone-map toe. The grade is too mild (saturation 1.04), and paint reflects the sky at only 0.26, because `scene.environmentIntensity` overrides the material's `envMapIntensity` while `envMap` is null. This is cheap to fix: constants and shader chunks, with no assets.
2. **Surface language.** The references are texture-light: colour blocks with detail in the silhouette. The build adds soot, mottle, drips and brick normals (stucco reads olive `#8B8963` against `#D9AD79`). Its storefronts are high-frequency painted art that shimmers. Long frontages repeat one bay, one colour and one window row for 60–120 m.
3. **Characters.** They are 2.06 m faceless "Minecraft boxes" with joints only at the shoulder and hip. The driver is invisible at chase distance. The references use faceted chunky toys with painted faces, a full skeleton and expressive poses. This is the largest asset gap and the one with the longest lead time.
4. **Hero framing and finish.** The Close chase camera shows the cab at 31 % of frame height, from straight behind. The references show it at 42–52 %, in rear three-quarter view. The cab lacks wide bevels, proud tyres, wraparound lamps and dark glass.
5. **Motion and dressing.** No capture shows smoke, sparks, flames or trails. The current smoke is soft sprites; the references use faceted clumps. Pavements show 3–6 people against 15–30 in the references. Trees line only 35 % of major roads. There are no traffic lights, railings, café sets or roof clutter.

Baseline evidence: `fidelity/baseline/2026-12-05-{corner,pickup,traffic,drive-start,chase-close-now,chase-close-proposed}.jpg`, captured from the dev camera presets at 1600×900 on the desktop profile.

## Decisions to lock before production

These gate everything below. Each one is cheap to decide and expensive to reverse once assets exist. Recommendations come from the discipline leads.

| #   | Decision                                                                                                                                        | Recommendation                                                                                                                                         | Blocks           |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| D1  | **Surface language:** a clean, texture-light "sunny postcard", or keep the weathered London of the wall-layers run                              | Clean. Weathering only at wall feet and under sills, ≤ 15 % darkening. Brick normals fade out by 20 m.                                                 | Phases 1 and 3   |
| D2  | **Character style:** faceted toy with painted face decals and an 18-bone rig, or the current box figures                                        | Faceted toy. Hero ≤ 3.2k tris, near crowd ≤ 600, far crowd ≤ 200                                                                                       | Phase 2          |
| D3  | **Close chase framing:** retune to 6.5–7 m back, 2.0–2.3 m up, FOV 54–62, roll ≤ 3° (cab 38–42 % of frame height)                               | Retune. This is readability, not cinema, and it amends the backlog's "drop the cinematic gameplay camera" line. Larger dutch angles stay capture-only. | Phase 1          |
| D4  | **Hero cab:** keep `cabbie.py` (Blender) as the source, with Tripo as reference only? Is the London hero the sedan or the Hackney (`blackcab`)? | Keep Blender (node contract, door, cabin). Producer to pick the silhouette.                                                                            | Phase 2          |
| D5  | **Toy scale:** compress the storey from 3.5 m to about 3.0 m? A 4 m to 3 m bay change is XL and collides with the façades work.                 | Storey height only, decided before the ledges and plot splits land                                                                                     | Phase 3          |
| D6  | **Pedestrian height:** 2.06 m to 1.75–1.8 m                                                                                                     | Yes, together with D2. This touches passenger, dodge and ring constants.                                                                               | Phase 2          |
| D7  | **Model budget:** 2,097,152 bytes ([[Vehicles and Characters]]) or 3,932,160 bytes ([[Art Direction]]) in total                                 | One number in `tools/art/budgets.json`                                                                                                                 | Phase 0          |
| D8  | **Render options to delete:** the phone `light` post level (the grade moves into the tone curve), and GTAO if baked AO matches it               | Delete both, per "replace, don't deprecate"                                                                                                            | Phase 1, Phase 5 |
| D9  | **Low-profile shadows:** a static baked sun map only (soft, about 1.2 m texels), or add a small dynamic map near the cab                        | Static only                                                                                                                                            | Phase 5          |
| D10 | **Fixed sun:** no day/night cycle planned? (Static shadows and baked AO assume this.)                                                           | Confirm fixed midday                                                                                                                                   | Phase 5          |
| D11 | **New street furniture:** smashable, solid or visual only (traffic lights, rails, café sets)                                                    | Smashable or visual, keeping Crazy Taxi flow                                                                                                           | Phase 3          |
| D12 | **Nitro colour and drop-off column:** reference blue vs the current orange Turbo Tea. Keep the tall drop-off column?                            | Design call. Keep the column for navigation.                                                                                                           | Phase 4          |
| D13 | **CI and capture storage:** add a CI workflow (none exists; this is new external surface)? Where do capture sets live?                          | CI yes, running `npm test` plus `art:check`. Captures outside git, with only the scorecard tables in docs                                              | Phase 0          |
| D14 | **Test devices** for the phone and low budgets (one iPhone, one mid-range Android, one ≤ 3 GB device)                                           | Name them now. No phone number in this plan has been measured on a device.                                                                             | Phases 1–5 gates |

## Phased plan

Each phase ends with a scorecard review: three presets plus a 30 s Close-chase clip, on the desktop, phone and low profiles, scored with the [[Fidelity Gap - Art Direction#Look scorecard]]. A capture passes at ≥ 24/30 with no criterion at 0. Do not start a phase's asset batches before the previous phase's light and budget gates pass.

### Phase 0 · Measure (enabler, about 1 week, parallel)

Without measurement, every later review is taste. The capture tool cannot stage effects today, and no budget is enforced: `common.py` only prints `OVER BUDGET`.

- [x] **0.1 Look metrics in the dev camera.** `window.__camera.look()` returns median and p95 luma, dark and bright shares, saturation share, and the cab's screen box (AD-03; [[Fidelity Gap - Art Direction#7. Implementation tasks (ordered)]] T2).
- [x] **0.2 Colour probes and GPU pass timers.** Fixed probe boxes per preset. Add `EXT_disjoint_timer_query_webgl2` timings to `__taxiworld.stats()`. Record the baseline per profile in [[Improvement Loop]] (GFX-17; Rendering T1).
- [x] **0.3 Effect staging.** `&fx=drift|boost|landing|pickup|dropoff|coins|route`, an `air` preset, and seeded RNG so captures can be reproduced pixel for pixel (VFX-01, VFX-26; VFX T1).
- [x] **0.4 Asset budget and contract checker.** `tools/art/budgets.json` and `tools/art/check.ts`. They check tris, file size, required nodes (`wheel_*`, `steer_*`, `door_l`, `fx_*`), material names and KTX2 headers. Export fails when over budget, and `npm test` runs the check (VFX-22…24; VFX T2; needs D7).
- [x] **0.5 Scorecard tooling.** A capture matrix script and a reference | before | after contact sheet with pixel diffs, using pngjs, which is already a dependency (VFX-25; VFX T3; needs D13).
- [ ] **0.6 Lock D1–D14** and rewrite [[Art Direction]] as the style bible. It holds the master palette, the value script, the scorecard, and one shared palette source (JSON in `shared/`, read by the client and `tools/art/common.py`). Fix the doc drift in [[Graphics Gap]] step 2 and [[UI and VFX#Lighting and post]] (AD-01, AD-02, AD-24, GFX-21).

### Phase 1 · Light, value and framing (about 1.5 weeks; biggest win per hour)

All constants and shader chunks, zero assets, zero phone cost or a phone saving. Approve this light before judging any later art batch. This is P0-02.

- [x] **1.1 Daylight rig.**
  - Sun about `#FFD9A8` at 3.4; hemisphere `#9FC4FF`/`#C9A988` at 1.8; environment 0.45; exposure about 1.1.
  - Road albedo to lilac-grey (major about `#77727C`). Asphalt pack strength 0.34 to 0.22.
  - Pavement warmer and lighter; kerb with a dark riser and a light top.
  - Targets: lit road L 0.40–0.47, shaded road ≥ 0.26 and blue-violet, sunlit stone about L 0.70.
  - (GFX-01, 02, 15; AD-07…09; ENV-10, 12; Rendering T2.)
- [x] **1.2 Grade inside the tone curve.**
  - A `CustomToneMapping` chunk: Neutral, then saturation about 1.18, contrast 1.06, and a split-tone with cool shadows and warm highlights.
  - It applies identically on all profiles, so low finally gets a grade.
  - The vignette moves to CSS.
  - Delete the phone `light` composer (D8), which saves about 35 MB and a full-screen pass.
  - (GFX-03, 04; AD-22; Rendering T3.)
- [x] **1.3 Real reflections.** Assign the PMREM sky as `material.envMap` on paint (1.0), chrome (1.3), glass (1.4) and water. Glass opacity 0.16 to 0.5, dark navy with a fresnel sheen (GFX-05; AD-15, 23; VC-17; Rendering T4).
- [x] **1.4 Aerial perspective.** A lavender-cyan shift from 150 to 650 m in `fogTint.ts`. Leave `FOG_NEAR` alone (GFX-06; AD-20; Rendering T5).
- [x] **1.5 De-grime (D1).** In `facadeAtlas.ts`:
  - `WEATHERING.soot` 0.6 to about 0.2, `base` 0.175 to about 0.06;
  - `MOTTLE.strength` 0.35 to about 0.15;
  - `DRIPS.weight` 1.6 to about 0.6;
  - brick normals fade out by 20 m.

  Flat roofs about 10 % lighter. Awning share 0.48 to 0.75. Brightness floor on wall ads. (ENV-01, 06, 09, 24; AD-10; GFX-12.)

- [ ] **1.6 Shimmer.** _Partial:_ the mip biases, the relief fade and phone anisotropy 8 are in, but storefront flicker did not drop on a real GPU (see [[Phase 1 Review#Storefront shimmer]]).
  - Shopfront mip bias ×1.6 and façade ×1.25.
  - Derivative-based fade of normal strength.
  - Phone ground anisotropy 4 to 8.
  - No new AA pass: MSAA already covers edges. TAA and SMAA do not fix texture shimmer.
  - (GFX-10, 11, 19; Rendering T6.)
- [ ] **1.7 Close chase framing (D3).** _Partial:_ roll and the countdown ending behind the cab are in; the closer framing is not, by decision (no closer framing for now).
  - `CHASE_FRAMINGS.close` at about 6.5–7 m / 2.0–2.3 m, look-ahead 8; FOV 54/62; yaw rate about 3.
  - Roll ≤ 3° from the lateral acceleration `suspension.ts` already computes. Off under reduced motion.
  - The countdown ends on the Close framing instead of the 24 m overhead shot. The connecting screen shows the cab.
  - Check `CameraBoom` in narrow streets, and touch-zone coverage on phone.
  - (AD-04…06; P0-15 playtest.)
- [x] **1.8 Daylight glow.** Bloom threshold 2.4 to 1.7 and strength 0.45 on desktop. Lamp halos move to one instanced additive layer for every cab and car within 120 m, so phone and low glow without bloom (GFX-09; Rendering T7).
- [x] **1.9 Route ribbon contrast.** Solid chevrons with a dark outline and a bright core. No brown mixing on asphalt (VFX-15; AD-21).

**Gate:** scorecard rows 1–4 and 10 score 3 on the corner and pickup presets on all three profiles, and phone pass count = 1.

**Review:** [[Phase 1 Review]]. The gate is met on real-GPU captures (corner 9 → 17 of 21, pickup 11 → 18 of 21), and phone renders one pass. The visual pass raised the sun to about 53°. Awaiting the user's sign-off and the Poco M7 / OnePlus 15R test.

### Phase 2 · Hero cab, driver and fare (about 5–6 weeks; start the character spike on day 1 of phase 1)

This is P0-05…P0-08. Characters have the longest lead time, so the spike runs in parallel with Phase 1.

- [ ] **2.1 Cab finish pass** (`cabbie.py`, node contract kept, ≤ 6k tris). _Partial:_ chamfers, proud wheels with a dark hub, wraparound tail clusters with a reverse cell, twin headlamps and the two-row checker are in, on the slot-split placeholder cab (5,402 tris). Not done: the door frame, glass and inner card; wrap-around bumpers. The `fx_*` anchors shipped with 4.2. The final mesh is the Tripo cab ([[Phase 2 Review#Waiting on your Tripo models]]).
  - 6–8 cm chamfers on every mass, so paint shows 3–4 value bands.
  - Wheels r 0.45 / w 0.32 with sidewall chamfer, dark hub, standing proud of the body.
  - Wraparound rear clusters with an always-on inner core and a white reverse cell, replacing the client reverse cubes.
  - Twin square headlamps with bezels.
  - Two-row checker along the full belt and boot.
  - Door with frame, glass and inner card; mirrors on stalks; dark underside.
  - Add `fx_*` anchor nodes (VFX-06).
  - (VC-12…19, 21; AD-14; vehicles T1.)
- [ ] **2.2 Character pipeline spike.** _Waiting on the Tripo bodies._ The intake pipeline and the skeleton and shape-key contract are ready ([[Model Delivery]]). One figure end to end:
  - Tripo `body_base` cleaned to 1.75 m;
  - 1024² atlas with a face island;
  - 18-bone armature with rigid-segment weights;
  - mitten hands with shape keys;
  - glTF with skin and actions, passing `art:check`.

  Adopt the tiers: H0 hero ≤ 3.2k (skinned), H1 rival ≤ 1.6k, C1 near crowd ≤ 600 (instanced morph poses), C2 far crowd ≤ 200 (frozen poses). (VC-06, 29, 30; vehicles T2; D2, D6.)

  Crowd tiers (decided 2026-12-06, [[2026-12-06-crowd-figures-design]]): C1 and C2 are not kit figures. The crowd is six whole dressed Tripo figures (`ped_*`), each with four colour zones (skin, hair, top, bottom) that the game recolours per person. Intake makes both tiers from one model and stages them ([[Model Delivery#Crowd figures]]); waiting on the six Tripo figures. The layered kit is for players.

- [ ] **2.3 Spike: instanced morph targets and shadows on phones.** _Test page built; waiting on the user's phone run:_ [[Client#Crowd test page]] renders morph, vertex-animation-texture and frozen-pose crowds of 60, 100 and 160 on the stand-in body, and [[Phase 2 Review#How to run the phone test]] says how to run it. Test `InstancedMesh.setMorphAt` on real iOS and Android before committing the crowd path. Vertex animation textures are the fallback; neither needs a dependency (vehicles risk 3).
- [ ] **2.4 Face decals.** _Superseded by 3D faces (ledger decision): expression shape keys for hero figures, baked variants for crowds; waiting on the Tripo bodies._ A 512² sheet of 8×8 expression cells (neutral, excited, wink, surprised, determined, laugh, scared, cheer, plus a blank C2 cell). The cell is chosen per instance by a UV offset. Sunglasses stay geometry (VC-01; vehicles T3).
- [ ] **2.5 Hero animation set** on an `AnimationMixer`, H0 only. _Approved; waiting on the rigged Tripo hero body._ Each clip carries a face track. Clips:
  - `drive_idle` with steer blend, `drive_arm_out`, `thumbs_up` (pickup), `fist_out` (replaces `armRaise`), `celebrate_seat`;
  - `hail`, `call`, `run_to_cab`;
  - `leap_board` / `leap_exit` with anticipation, knee drive, torso pitch along the `riderArc` and seat squash;
  - `seated_ride` with excited and scared additive layers, and `cheer`.

  The driver's head and shoulders clear the belt line by ≥ 0.25 m. (VC-06…11; vehicles T6; P0-08.)

- [x] **2.6 Vertex AO bake.** (Done: traffic, props, trees, animals, pedestrians, the cab with every part variant, and the driver; GTAO deleted. Checked on a real GPU, 2026-12-06.) A Cycles AO bake into an `ao` vertex attribute for the cab, characters, traffic, props and trees. A `USE_VERTEX_AO` patch in `aomap_fragment` makes it work on every profile (GFX-08; Rendering T8). Then A/B test GTAO and delete it if the bake matches (D8).
- [x] **2.7 Traffic lamps emit and brake.** Write a `glow` attribute instead of folding emissive into vertex colour at ×0.5, and add a per-instance brake flag (VC-22; vehicles T7).

**Gate:** the pickup preset reads like `london-pickup`: thumbs up, leap with feet to the sill, no clipping. Driver, hailing fare and bystander are told apart at 48 px tall on phone. Scorecard rows 6–7 score 3.

**Review:** [[Phase 2 Review]]. Vertex AO, soft contact shadows under cars, the traffic lamps, the cab yellow (more orange, so the shade reads amber), the first half of the finish pass, modular customisation with garage try-on, the London black cab and the model intake pipeline are in. Desktop GPU time halves (about 24 → 12 ms on the second measurement) with GTAO gone. The gate is not met: it needs the characters from the Tripo models. Pickup's darks tip to 10.6–10.8 % (row 3 drops to 2). Awaiting the user's sign-off.

### Phase 3 · A street worth driving (about 5–7 weeks; London reference route first)

This is P0-10…P0-13 and P1-01…P1-06. Rule: building additions merge into the 256 m chunks, and props go into the existing two scatter `BatchedMesh`es. No new draw call per kind. Gate the dense items (3.6–3.8) on the P0-21 performance trace (D14), and land LODs before densities.

- [x] **3.1 Storey ledges and stepped cornices.** A new procedural `ledge` piece: 0.12 m string courses on every exposed storey line, a ground-band shelf, and a 2-step cornice. Phone and low get fewer lines. Measured on London: ledges 223k tris on desktop (phone 128k, low 67k) and the cornice +70k on every profile, about +290k on desktop, merged, 0 calls; the first 60–90k estimate undercounted stretches (about 26k line spans, not 10k). Accepted: fidelity first, optimisation in Phase 5 (ENV-03, 25; environment T2; needs D5).
  - Done 2026-12-06 ([[City and Landmarks#Buildings]]). Checker: I4, I9 and I10 fell in every city and profile. Plots (per-stretch line sets and cornice steps) are left to 3.2.
- [ ] **3.2 Plot subdivision of long frontages.** Exposed stretches over 24 m split into 8–16 m plots. Each plot rolls its own cornice step and roof break, with full-height pilasters at the joints; the building keeps one wall colour and window row (user decision, 2026-12-07). Civic buildings vary per storey band instead. Reuse the façades-plan Phase 4 rhythm rules. Target: ≤ 5 identical bays in frame, ≥ 3 building colours per street view (ENV-02, 22; AD-12; environment T3).
  - Partial 2026-12-06 ([[City and Landmarks#Buildings]], measure in [[Client#Façade rhythm measure]]). London close-chase frames (desktop, every 30 m on major roads), counted only where at least 4 bays are in view (962 frames; 227 before and 228 after left out): identical-bay run median 7 → 5, p90 12 → 10, frames with ≤ 5 identical bays 26.2 % → 63.3 %; building colours median 3 → 4, frames with ≥ 3 colours 54.2 % → 76.6 % (before: `8d3d14d1`; after: the plots merged with `feat/fidelity-phase3` at `93527650`). The target is not met in every frame. What misses: glass, office and civic fronts, which get storey bands but no plots (the longest runs left, up to 22 bays, are glass towers), and street stretches of 24 m or less, which stay one plot. London building triangles +53.7k desktop (1,169,973 → 1,223,697 on the merged map), +49.8k phone and low; 0 calls, no new material or texture. Checker: I10 fell by 1 in Covent Garden on every profile; nothing rose. Open: tint-only plots on glass, office and civic fronts would raise frames with ≤ 5 identical bays to about 74 % and frames with ≥ 3 colours to about 80 % (measured on a trial build); that is a look decision for the user.
- [ ] **3.3 Bold storefront signs. Dropped by user decision: the current shops are kept.**
  - Dropped by user decision, 2026-12-06. Three bold samples (Roundabout Records, Steam Street, Lime House) were compared with the current art at full size, 192 px and about 20 m chase size; the user chose to keep the current shops. The samples and the proposed brief stay on the unmerged branch `p3-signs` (`4e88f60`). Measured on the way: a 4 m sign is about 232 × 61 px at 20 m on 1080p, held as 192 × 48 texels in the atlas.
- [ ] **3.4 Upper-floor depth kit.** Bay windows, balconies, 3D window frames and canted corners, each ≤ 150 tris. Driven by the façades-plan Phase 2 detail cells, with a baked far row (ENV-04, 23; environment T5).
  - Status: not ticked, partial, reduced under the visibility rule of 3.9. Measured first from the close-chase camera at the 1,190 London major-road poses of `npm run density`, every 4 m bay × storey of a wall, with building prisms as occluders. Seen cells by height band: ground 22.3 %, first floor 23.8 %, second 22.9 %, third 18.6 %, higher 12.4 %, all at a median of 95–112 m, where 0.4 m of depth is about 4 px at 1080p. Within 30 m only the first (7.2 % of its cells) and second floor (4.2 %) show, at 20–22 px for 0.4 m; the third floor enters the frame beyond about 40 m. A median frame has 5 upper-floor cells within 30 m, 28 at 30–60 m and 113 beyond. 65.7 % of frames see the upper floors mostly at a glancing angle (silhouette), 34.3 % mostly face-on (shading only). Brick, stucco and townhouse walls hold 75 % of the cells where depth reads. Built: canted bay windows (10 tris) over the first and second floor of townhouse, brick and stucco plots and stucco balconies (20 tris) on the first floor, one feature per plot (no three alike plots in a row), on walls fronting any road within 12 m (the ledges' frontage rule, distance only), with the bay faces in the wall colour and the caps and balcony slabs and rails in trim, string courses running over each bay; desktop both, phone bay windows, low none. Not built: 3D window frames (the atlas parallax already draws window relief near the camera) and canted corners (a footprint change for a corner seen in a minority of frames). No detail cells and no baked far row: the pieces are static quads in the building chunks (lead decision). London building triangles: desktop 1,226,526 → 1,260,636, phone 1,001,788 → 1,027,578, low unchanged (2,579 bay windows, 416 balconies); checker counts unchanged on 4 cities × 3 profiles. The `window_box` prop of 3.7 was dropped (about 2 px at the first floor's median distance). See [[City and Landmarks#Buildings]].
- [x] **3.5 Street markings and decal atlas.** Done on `p3-markings`. Partial: LOOK RIGHT and the zig-zags are only laid at zebra arms, and London's data has few perpendicular four-way major junctions, so box hatching lands on 8 junctions (32 tiles). No separate road-stud or chevron decals.
  - Thicker centre and double-yellow lines; longer dashes.
  - Zebras on 80 % of eligible junctions, on roads at least 9 m long.
  - A 512² ground-decal atlas: arrows, LOOK RIGHT, zig-zags, manholes, gullies, tactile pads, box hatching.
  - (ENV-11, 13; environment T7.)
- [x] **3.6 Junction and kerbside furniture.** Original traffic lights at every major junction, guard rails at zebras, street name plates, banner poles, bike racks. The prop atlas stays one 1024 page, with no 2048 page and no second page (ENV-14; environment T8; needs D11).
  - Done on `p3-furniture`, with partials. Five new scatter props (`traffic_light`, `guard_rail`, `street_sign`, `banner_pole`, `bike_rack`) plus three signal lamp glows, all smashable (D11), in the existing two `BatchedMesh`es (0 new calls). The atlas stays one 1024 page: the new cells cost the existing props about 3 % of texel density, so there is no 2048 page and no second page.
  - Signals cycle on the client only (decoration). Name plates carry generic lettering (two word bars and a district tag, no real name) because no text path reaches the prop atlas; real street names are a separate follow-up. Wall-mounted plates are not built (they need façade mounting code). Hydrants and newspaper boxes are left for NY and SF. See [[Client#Street life LOD]].
- [x] **3.7 Vegetation.**
  - Tree LOWs rebuilt at 320–420 tris with two-tone bakes and 5–6 m canopies, plus a 90-tri far LOD.
  - New props: autumn tree, bush, hedge, window box, flower planter.
  - Lined-street share 0.35 to 0.6 on major roads. Raised to 1.0 (every major road) for 3.10 by user decision, 2026-12-06, and put back to 0.6 (keep 0.75) after the user's playtest the same day; minor roads stay at 0.43.
  - Per-instance scale and hue; lime-top and blossom accents.
  - (ENV-15, 16; AD-18; environment T9.)
  - Status: done, partial: `window_box` was modelled but never placed. Plan 3.4 dropped it under the visibility rule (0.2 m deep, about 2 px at the first floor's median 97 m, and the building material cannot use its prop-atlas cell); its model and atlas cell are removed. See [[Client#Street life LOD]] and [[City and Landmarks#Prop atlas]].
- [x] **3.8 Block dressing clusters.** Café sets, parasols, A-boards, crates and flower carts by shop trade. Plaza clusters; embankment rhythm of lamp and bench (no bin: bins are server smashables). Keep 2 m walking lines and hail kerbs clear (ENV-17; AD-17; environment T10).
  - Status: done except two acceptance targets. In the pickup frame 7 of 18 shops (39 %) were dressed before the review fixes, because the pavement in front of the nearest shops is 2 to 2.25 m deep and keeps its 2 m walking line. `trafalgar` is not in the city data, so the bare-area check ran on all 122 London plazas: 1 keeps a 25 × 25 m window with no prop (2 before). Hail kerbs are kept clear by the walking-line strip, not by customer positions. See [[Client#Block dressing]].
- [x] **3.9 Roof clutter. Reduced to dormers on street-visible mansard slopes and chimneys on phone.** No flat-roof clutter, no louvres, no pots (ENV-08; environment T4).
  - Status: done, reduced by user decision on 2026-12-06 ("do not clutter the roofs, this is useless if people cannot see them, we have to keep in mind where we distribute"). Measured first from the close-chase camera at the 1,190 London major-road poses of `npm run density`, with building-prism occlusion. A pitched or mansard slope faces the camera in 80.7 % of frames (≥ 500 px in 58.5 %; median 727 px, p90 4,331 px of 1.44 M; mansards are 81 % of those pixels). A chimney is against the sky in 60.8 % of frames, but at a median of 140 m, where a 0.5 m pot is about 3 px; one comes within 60 m in only 6.1 %. Built: the dormer row on street-facing mansard slopes with eaves up to 35 m (the measured maximum, and 3.2 m + 1.85 × 17 m for the mansard pitch), on desktop and phone; chimneys on phone (one stack in five). Dropped: AC units, huts, vents, aerials, louvres and pots; `louvres.ts`, `pots.ts` and `models/chimneyPot.ts` were removed. London triangles: desktop 1,225,821 → 1,226,851 (+1,030), phone 989,487 → 1,003,167 (+13,680), low unchanged. Checker counts unchanged on all 4 cities × 3 profiles. See [[City and Landmarks#Buildings]].
  - **Principle for later tasks:** detail goes only where the chase camera sees it. Measure the share of frames and the pixels from the density poses before spending triangles.
- [ ] **3.10 Pedestrian density per Close-chase frame on major roads:** ≥ 8 people, ≥ 2 trees, ≥ 1 vehicle and one accent prop in ≥ 70 % of frames (AD-17; P1-07).
  - Status: not ticked, 70 % for all four is not reached. Measured with `npm run density` on London's major roads ([[Improvement Loop#Phase 3 density]]). People, trees and traffic were reduced after the user's playtest on 2026-12-06 ("too dense, hard to move around"): major-road pavement weight 1.5 to 1.2, major roads back to 60 % tree-lined, and traffic by road class (one car per 75 m of lane on major roads, 225 m on minor roads). On desktop, people are in 83.0 % of frames (was 78.7 % before Phase 3), 2 trees in 57.9 % (was 60.6 %), a vehicle in 60.4 % (was 43.3 %) and an accent prop in 83.4 %. All four together: 28.8 % (was 23.0 %). Phone 21.8 % and low 12.4 % (trees 45.1 % and 32.9 %). Further steps would be more cars or a wider tree or crowd bias; no parked cars (user decision).
- [ ] **3.11 Open-sky value balance.** Lower sunlit roofs and far pavements beyond about 60 m, so the air and traffic presets stop being overbright (air median 0.59–0.65 with 13–15 % above 0.85, target ≤ 9 %) while corner and pickup keep their highlight target. Do this with the roof work (3.9). Decided after Phase 1 sign-off ([[Phase 1 Review#Your call: open-sky presets]]).
  - Status: not done (lead decision, 2026-12-07). Measured on the `air` preset (desktop, `2c70d7e5`, 12.0 % of pixels above 0.85): about 8.8 points are sky and clouds and only about 2.2 are geometry beyond 60 m, so roof and pavement albedo cannot reach 9 %. A trial albedo drop past 60 m (roofs −15 %, pavements −12 %) moved air only to 11.9 % and traffic not at all, while darkening every non-upright facade face (awning, ledge and cornice tops, soffits), so it was reverted. The remaining lever is sky and cloud brightness, a look decision left to the user. Traffic stays at 8.5–9.1 % (desktop, phone, low).

**Gate:** scorecard rows 5, 8 and 9 score 3. A 30 s Whitehall drive shows signals, a rail, a name plate and dressed shops. The P0-21 frame-time trace stays within budget on the D14 devices.

**Review:** [[Review Pack|Phase 3 Review Pack]] (2026-12-07, at `b0dff421`). The gate is not met: row 8 is 3 everywhere, but row 5 misses on corner and air and row 9 on traffic and air; no Whitehall drive was recorded (stills show a signal, rails, a blank plate and dressed shops); no frame-time trace or device exists. Re-measured on the head, 3.10's all-four share is 24.8 % on desktop (19.4 % phone, 11.4 % low). Awaiting the user's sign-off.

### Phase 4 · Motion and arcade effects (about 3 weeks; can overlap phase 3)

This is P0-04, P0-14 and P0-18. Global VFX budget: ≤ 14 / 10 / 8 draw calls and ≤ 12k / 6k / 3k live tris on desktop / phone / low. No effect casts shadows.

- [x] **4.1 Faceted smoke.** `ChunkPool` puff profile: lit flat-shaded icosahedron clumps with buoyancy and drag, fading by scale, not alpha, so there's no sorting. Tyre smoke, landing dust, debris puffs and the pickup ring all move onto it. Delete `puffTexture` and those `SoftPoints` uses (VFX-02, 03; AD-16; VFX T4).
  - _Shipped, deviates:_ one 80-triangle round puff (32-triangle octahedron on low) varied by rotation and squash replaces four 20-triangle variants, which read as boulders; 80 % self-lit so facets barely show; buoyancy 2.2 instead of 0.6, which left the wake on the road; density floor `max(vfx, 0.6)`. See [[UI and VFX#Smoke]].
- [x] **4.2 Model-driven effect anchors.** `fx_*` nodes replace the hard-coded `REAR_AXLE`/`TAIL_BACK` constants, which are wrong on 2 of 3 cabs (VFX-06; VFX T5).
  - _Shipped, deviates:_ six `fx_*` empties per cab plus `fx_exhaust_<variant>_l/r` per exhaust part, in the procedural Blender builds; flames follow the equipped exhaust and a single-pipe cab draws one flame; the double-decker scales its anchors with the body, covered by tests only (no capture stages it). Icecream was rebuilt because its AO bake is random. See [[Vehicles and Characters#Effect anchors]].
- [x] **4.3 Boost flame cone and drift sparks.** Nested additive and opaque cones that read without bloom, plus a velocity-stretched spark streak pool (VFX-04, 05; VFX T6; needs D12).
  - _Shipped, deviates:_ the flame is 1.0–2.2 m long (spec 0.6–1.4 m did not read at chase distance) with a white-to-blue gradient in the opaque core and a gradient rim, not a flat `#2FB8FF`; blue is D12 (reference blue), so only nitro is blue and warm sparks stay warm. A dash adds a 0.2 s pop. See [[UI and VFX#VFX]].
- [x] **4.4 Trails and speed lines.** Tapered, gradient, ground-hugging trails, earned only on boost, dash or air. Remote cabs get ribbons, not dots. CSS speed lines become thin white streaks (VFX-07…09; VFX T7).
  - _Shipped:_ 8 ribbons in one opaque mesh (2 local, 6 remote within 60 m, one each); earned on boost, more than 0.35 s in the air or above 80 % of top speed; the old dot trails are gone. Speed lines turn blue on boost and fade with the boost grade.
- [x] **4.5 Desktop radial speed blur.** Folded into the output pass: 6 taps, centre 40 % untouched, only above 70 % of top speed. Off on phone, on low and under reduced motion (GFX-13; Rendering T11).
  - _Shipped, deviates:_ reach 6 % of the distance to the centre with per-pixel tap jitter (a fixed six-tap blur at 12 % ghosted the window rows); while boost is on the blur has a floor so boosting reads differently from being fast.
  - _Added, boost colour shift:_ a reference video sells speed by contrast, so boost also shifts colour. Desktop: a second `OutputPass` uniform beside the blur lifts saturation by up to 50 % and tints blue, weighted to the frame edge (centre 40 % untouched). Phone and low: no shader work; `ui/boostTint.ts` drives a second background layer of the existing `.game-vignette` through `--grade`. No extra pass or draw call on any profile; HUD colours unchanged; off under reduced motion. See [[UI and VFX#Lighting and post]].
- [x] **4.6 Collectibles.** Bevelled lathe coins with an embossed face; hoops with bulbs. Glints need a new star sprite: the unused `sparkleTexture` was deleted in 0.4 (VFX-10, 11, 27; VFX T8).
  - _Shipped, deviates:_ the hoop is a visual-only radius of 2.42 m framing the 1.6 m coin ring (shared gameplay data untouched), so it sinks about 0.9 m into a ramp lip or deck; glints are opaque cut-out stars (no sorting, no bloom needed), not additive. Open: the bulbs bloom hard on desktop, judge in the [[Phase 4 Review]].
- [x] **4.7 Objective markers.**
  - A chunky bevelled customer pin replaces the 0.45 m cone.
  - The pickup ring gets light shafts and glints.
  - The drop-off gets a checkered post fence and a gold ground glow, and keeps its column (VFX-12…14; VFX T9).
  - _Shipped, deviates:_ the pin faces the camera (about 170 triangles, one call). The pickup ring is one call, the drop-off four (was six). The column fades with camera distance and is hidden inside the zone, so it never tints the view from inside; the fence panels have no collision.
- [x] ~~**4.8 3D chevron turn signs** at route turns over 35°, pooled at 3 (VFX-16; VFX T10).~~
  - _Removed 2026-12-07 at the user's request:_ the module, its sign helpers, the dev `route` stage's signs and their tests are deleted. The route ribbon, guide arrow and minimap line stay.
- [x] **4.9 Effect director.** An `FxBudget` that applies priority (delivery > pickup > boost > drift > ambient), distance LOD and a screen-coverage cap (VFX-21; VFX T11).
  - _Shipped, deviates:_ `FxDirector` reserves a fixed cost per cosmetic pool and revokes by priority (four rounds: arbitrating live cost ratcheted). Gameplay objects (coins, route, markers, plates) are never shed, and skid marks are world decals; both are measured and reported on a second line, so the 14 / 10 / 8 calls and 12k / 6k / 3k triangles bind the cosmetic effects only. Distance LOD exists for remote boost ribbons only; the coverage cap is on smoke. See [[UI and VFX#Effect budget]] and the budget table in the [[Phase 4 Review]].
  - _Added, synchronised boost onset:_ on the frame a dash, boost or nitro starts, the flame pops, the camera kicks, the speed lines show and the colour shift starts together (about 0.2 s in, about 1 s out), with no shake or kick under reduced motion. One trigger, `CabFx.onset`, and a test that fails if any cue slips a frame. See [[UI and VFX#Boost onset]] and [[Game Feel#Boost onset kick]].
- [x] **4.10 Secondary beats.** Landing shockwave and chunks, water splash, cheer pops, and world-anchored PICK UP / DROP-OFF plates if UX (P0-18) moves them into the world (VFX-17…20; VFX T12).
  - _Shipped, all four:_ shock ring (one call, shared with the splash), landing chunks in the shared rock pool, splash through `SplashWatch`, cheer pops as star sprites, and the plates, which replace the HUD pickup callout; the drop-off rating stamp and breakdown stay in the HUD. The cheer stars sit at `FIGURE_HEIGHT` + 0.4 m, above the taller crowd heads ([[Phase 4 Review]]).

**Gate:** `fx=drift|boost|air|pickup` captures read like `sf-dropoff`, `ny-downtown-rush` and `london-pickup` on all profiles. A real-GPU live clip is required for sign-off, because SwiftShader cannot play a live shift.

_Status:_ the stills, scorecard and budget table are in [[Phase 4 Review]]. The live clip and the device checks listed there are not done, so the gate is open.

### Phase 5 · Scale it: performance and production kits (about 6–8 weeks)

This is P0-09, P0-21, P1-09…P1-11 and P1-19.

- [ ] **5.1 Static baked sun shadow map.** One render at load over the city bounds: 2048² on desktop and phone, 1024² on low. It blends in past the dynamic box and is low's only shadow (GFX-07; Rendering T9; D9, D10).
- [x] **5.2 Cullable ground.** Split roads, markings and terrain (about 490k tris that are never culled) into the 256 m chunk grid. Target −40 % chase-view tris (GFX-16; Rendering T10). Done in Phase 1: terrain, roads, markings, areas, contact shading, grass, banks, paving and bridges are `BatchedMesh`es with one culled instance per chunk and draw tier; chase-view triangles −36 to −60 % on every profile, draw calls unchanged (see [[Client#Performance]]).
- [ ] **5.3 Crowd renderer migration.**
  - Done early (2026-12-06, [[2026-12-06-crowd-swap-design]]): the game draws the six crowd figures of [[Model Delivery#Crowd figures]] from `client/public/models/`, with four zone colours per instance. `pedestrians.glb` and `splitLegs` are gone.
  - Done (2026-12-07): one `InstancedMesh` per figure file, skinned in the vertex shader from a bone texture, playing clips authored in Blender ([[Vehicles and Characters#Drawing]], [[Model Delivery#Crowd clips]]). This replaces the baked pose morphs planned here. `cutFigure`, `pedestrianParts` and the 6-layer split are deleted. Six figures come to 12 draws plus 6 shadow draws.
  - Still open:
  - Add `crowd: {near, far, limit, variants}` to `QualityProfile`, with limits 160 / 100 / 60.
  - About 12 variants (24 draws).
  - (VC-27, 28; vehicles T5.)
- [ ] **5.4 Character kit production.** 8 hair, 4 hats, 3 glasses, 7 tops, 5 bottoms, 4 shoes and accessories, with a second tint mask. The kit is for players (driver, rivals, editor, badge). For P0: the driver; the remaining pieces go to P1-11. The "6 crowd mixes" are no longer kit mixes: they are the six whole crowd figures of [[2026-12-06-crowd-figures-design]] (VC-02…05; vehicles T4).
- [x] **5.5 Traffic roster rebuild.**
  - 7 shapes at 2.0–2.4k tris with the cab's chamfer, lamp and wheel functions.
  - A double-decker ≤ 2.9k with pane rows.
  - A shared 512² vehicle atlas.
  - Spinning, steering instanced wheels within 40 m.
  - Done: cars 2,004–2,152 tris and the bus 2,424; one vehicle atlas at 512² (256² on low); one instanced wheel layer for the 24 nearest cars, within 40 m (25 m on low), one draw call in total. Busy-scene triangles grew by 7.1k on desktop and 3.1k on low (limit 40k). Not yet run on a real phone. See [[Vehicles and Characters#Traffic]].
  - (VC-23…25; vehicles T8.)
- [ ] **5.6 Cab atlas and decals.** A 1024² neutral atlas with paint and decal masks, and checker as texture (saves about 600 tris). An optional original livery slot (VC-20, 32; vehicles T9).
- [ ] **5.7 Rival driver gestures.** Remote drivers become H1 instanced figures, no longer baked into the remote cab geometry (VC-26; vehicles T10).
- [ ] **5.8 Texture residency.** Façade and shopfront canvases baked offline to KTX2. Adaptive DPR on phone (GFX-18; Rendering T13).

**Gate:** the [[Fidelity Gap - Rendering#Proposed budgets (to confirm on devices in P0-21)]] hold on the D14 devices:

| Profile | Draw calls | Tris    | Full-screen passes | Texture memory | Frame target          |
| ------- | ---------- | ------- | ------------------ | -------------- | --------------------- |
| desktop | ≤ 220      | ≤ 1.2 M | ≤ 3                | ≤ 64 MB        | 60 fps, p95 ≤ 16.7 ms |
| phone   | ≤ 140      | ≤ 600 k | 0                  | ≤ 40 MB        | 30 fps, p95 ≤ 33 ms   |
| low     | ≤ 110      | ≤ 400 k | 0                  | ≤ 24 MB        | 30 fps                |

### Phase 6 · Distance, water and landmarks (about 3–4 weeks)

This is P1-04 and P1-08.

- [ ] **6.1 Skyline.** Far towers as clean bands with hashed crowns. Outskirt height and colour variety. 2–3 stylised towers on the City bearing (ENV-20; environment T12).
- [x] **6.2 Waterfront.** River-wall parapet and coping, embankment lamps every 18 m, piers. Water colour moves to saturated blue `#3FA9F5` → `#1D7FD8` with a brighter crest. Physics must agree on the parapet (ENV-18, 19; environment T11). Done: the parapet, coping, face band, caps and bridge-mouth gaps; lamps every 18 m on desktop (30 m on phone, 51 m on low); piers (3 on desktop, 2 on phone, 2 on low) as viewing jetties at promenade level, because the Thames wall is about 21 m tall, each with a moored `boat_sail`; the water colour; and physics agrees because the parapet is drawn on the river side of the shore collider. The far bank's coping and lamps are only 2 to 4 px across the tall wall (measured in the run).
- [x] **6.3 Landmarks.** Done: the tower, the Eye, the thicker pinnacles, 11 palace turrets on the river front and three viewpoints fed to fare routes. Elizabeth Tower is 4,130 triangles and the Eye 3,352, against 15,000 each. The viewpoints measure 22 %, 42 % and 37 % of frame height at the Close framing on desktop and phone ([[Phase 6 Review]]).
  - Elizabeth Tower: panel-grid shaft, chunkier belfry, clock bezel.
  - Parliament: turrets every 30–40 m, pinnacles twice as thick.
  - Eye: rim and spokes ×2–2.5 thicker.
  - Each ≤ 15k tris.
  - Plus 3 gameplay viewpoints where a landmark fills ≥ 8 % of frame height, fed to fare routes.
  - (ENV-21; AD-19; environment T13.)

**Review:** [[Phase 6 Review]]. Items 6.2 and 6.3 are done, as marked above. Awaiting your judgement on the captures and the open points in the review.

### Later (P2, after London passes P1)

- SF kit: painted ladies with bays, stoops and garages; grade-aware kerbs; cable-car rails and the cable car; pier; palms. NY kit: fire escapes, water towers, hydrants, subway entrance, box truck, NY bus. (ENV-26, VC-31.)
- NY glossy road as a per-city ground preset: low roughness plus an explicit sky envMap, with stretched light quads under tail lights. No SSR or planar reflections (GFX-14).
- Not building: DOF and tilt-shift (GFX-20), SMAA/TAA, SSR, planar reflections, `MeshPhysicalMaterial` clearcoat.

## Workstreams and critical path

| Workstream               | Owner                       | Phases                           | Starts                                                       |
| ------------------------ | --------------------------- | -------------------------------- | ------------------------------------------------------------ |
| Measurement and pipeline | Tech art                    | 0.1–0.5, 2.6 bake, 4.9           | day 1                                                        |
| Lighting and post        | Rendering                   | 0.2, phase 1, 4.5, 5.1, 5.2, 5.8 | day 1                                                        |
| Style bible and reviews  | Art director                | 0.6, every gate                  | day 1                                                        |
| Cab and traffic          | Vehicle art                 | 2.1, 2.7, 5.5, 5.6               | after 1.1–1.3 (judge under the new light)                    |
| Characters and animation | Character art and animation | 2.2–2.5, 5.3, 5.4, 5.7           | day 1 (spike)                                                |
| Buildings and streets    | Environment art             | 1.5, phase 3, phase 6            | 1.5 on day 1; phase 3 after the façades-plan Phase 2/4 merge |
| Effects and markers      | VFX                         | 1.9, phase 4                     | after 0.3                                                    |

Critical path: **D1–D3 → Phase 1 light → cab and character approval in the same daylight → street kit → scale**. Characters (2.2 → 2.3 → 2.5 → 5.3/5.4) are the longest chain at about 8–10 weeks, so they start immediately. Rough total with parallel teams: about 14–18 weeks to London P1 quality. That is an estimate, not a commitment.

## Risks

- **The light changes everything at once.** Approve Phase 1 before judging any asset batch, or batches get tuned against the wrong light.
- **Triangle growth.** Phase 3 adds an estimated 0.6–0.9M desktop tris on a frame of about 0.8M, and no phone frame time has ever been measured. LODs, the 3.6–3.8 gate and Phase 5.2 culling exist for this.
- **D1 partly reverts shipped work** (wall layers, facade parallax), and the sunk cost grows with every new texture pack.
- **Overlap with in-flight façade work.** Items 3.1, 3.2 and 3.4 must reuse the façades-plan detail cells and rhythm rules. The façades-plan owner reviews them before work starts.
- **AI references overstate density and effects.** The scorecard caps clutter (rows 5 and 8). The backlog's "reduce on screen" rules still apply. Opaque smoke must not hide traffic: keep it short-lived, with a near-camera fade.
- **No CI.** `art:check` only protects local `npm test` runs until D13 is decided.
- **The metrics are proxies.** The central-crop statistics still include some HUD. Cab screen % was estimated by eye until 0.1 makes it exact.

## Related

- [[Production Quality Backlog]], [[Graphics Gap]], [[Art Direction]], [[London 3D Art Brief]]
- [[Vehicles and Characters]], [[City and Landmarks]], [[Textures]], [[UI and VFX]], [[Game Feel]], [[Client]]
