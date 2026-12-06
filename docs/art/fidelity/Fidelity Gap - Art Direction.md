---
title: Art Director gap analysis — reference low-poly fidelity
tags:
  - art
  - production
  - research
date: 2026-12-05
role: art-director
---

# Art Director gap analysis

Scope: the overall look of the game. That covers the style bible, shape language, value and colour scripting, lighting mood, camera framing, screen readability and consistency between disciplines. This note builds on [[Production Quality Backlog]] (P0/P1 IDs), [[Art Direction]], [[Graphics Gap]] and [[London 3D Art Brief]]. Gap IDs use the prefix `AD-`.

Evidence: I looked at all 14 images in `docs/gdd/reference/` and `baseline/`. I also made two extra dev-camera captures on the `corner` preset (desktop profile, 1600×900, kept as `baseline/2026-12-05-chase-close-now.jpg` and `baseline/2026-12-05-chase-close-proposed.jpg`):

- **chase-close-now**: the camera placed exactly where the shipped Close chase camera would sit: 9 m behind, 3.2 m up, FOV 50°, looking 10 m ahead (`client/src/render/chaseCamera.ts:30`).
- **chase-close-proposed**: the camera 6.5 m behind, 2.0 m up, FOV 55°.

Image statistics come from a scratch script (not kept). It measures the central 80 % of the width below the top 12 %, which leaves out most HUD.

## 1. Look analysis (references)

**Shape language.** Everything is built from a few big planes with chamfered edges. Bevels are wide, about 5–10 % of an object's smallest dimension, and each one catches a bright edge highlight. Objects are toy-proportioned:

- cab: tall glasshouse, wheels proud of the body, flared arches, oversized lamps and sign;
- people: big heads and hands, chunky shoes;
- trees: 6–12 faceted lobes.

Detail lives in the silhouette and in colour blocks: awnings, fire escapes, signs, checker stripes. There is almost no surface texture. Even the tyre smoke in `sf-dropoff` and `london-pickup` is faceted low-poly puffs. The boards state the poly density:

| Asset        | Tris       |
| ------------ | ---------- |
| hero cab     | about 4.8k |
| hero driver  | about 3.2k |
| NY building  | about 1.2k |
| traffic taxi | about 2k   |
| bus          | about 2.6k |
| tree         | about 620  |

**Scale.** Both kits agree:

- human 1.75–1.8 m;
- taxi 4.2–4.5 × 1.8 × 1.6 m;
- lamp 4.5 m;
- three-storey building about 8 m;
- tree about 5 m.

The current cab is 4.5 × 1.8 × 1.72 m (`tools/art/cabbie.py`, [[Vehicles and Characters]]), which is on scale.

**Value.** The frames are high-key:

- median luma 0.46–0.53, p95 0.86–0.89;
- 5.6–8.6 % of pixels are near-white highlights (sunlit stone, clouds, lamp cores, chrome);
- the darkest values (under 0.15, 3.6–10.5 %) are reserved for tyres, wheel wells, the window interior and crevices;
- asphalt is a **mid-value warm lilac-grey**, never near black: sunlit road `#877295` (L 0.47) in `london-pickup` and `#7D6F78` (L 0.45) in `sf-dropoff`;
- shadows are cool lilac or blue and stay readable.

**Colour.** About 34–36 % of pixels have saturation above 0.5, and that saturation is spread across the frame: pink blossom, red bus, awnings, lime foliage, cyan sky (`#2EA6FC`, `#49AEFD`). Sunlit stone is warm sandstone (`#D9AD79`, L 0.70). Taxi yellow covers 3.6–8.5 % of the frame and is the single strongest focal hue. The NY kit board names a primary set (`#FFD12A`, `#FF3B57`, `#00C2FF`, `#6A3BFF`) over warm secondaries and blue-grey neutrals (`#2E2E3A` … `#EDEDED`).

**Light.** Warm late-morning sun from the side or behind the camera, plus strong sky fill. Shadows are soft-edged and coloured, not dark. Paint shows broad sky reflections across the bevels. Lamps and headlights glow with a small bloom.

**Composition and camera.** Every gameplay frame follows the same pattern:

- **Cab size:** the cab fills 36–46 % of frame width and 42–52 % of frame height.
- **Angle:** a rear three-quarter view seen from 1.2–2.5 m height, so one side with the checker stripe shows.
- **Lens:** a wide 55–70° lens.
- **Roll:** a 3–8° dutch roll in `london-pickup`, `sf-dropoff` and storyboard panel 5.
- **Depth:** three readable layers: foreground (kerb, people, leaves), mid street, and a hero landmark on the skyline.
- **Motion:** speed streaks, smoke and a slight radial blur sell the motion.

## 2. Current state (what the build does)

| Area         | Now                                                                                                                                | Ref                                                        |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| Light        | Sun `#FFE8CD` 3.15 at about 38°, hemisphere `#EEF1F7`/`#B7AEA2` 1.6, environment 0.26, Neutral tone mapping, exposure 1            | `client/src/render/stage.ts:30-41`, `shadowSnap.ts:3`      |
| Grade        | saturation 1.04, contrast 1.02, vignette 0.09; bloom threshold 2.4 (desktop); phone gets the grade only; `low` gets no post at all | `render/post/postSettings.ts:32-33`, `render/quality.ts`   |
| Sky          | painted panorama, horizon `#A8D1FD`, zenith `#1463E6`                                                                              | `render/sky.ts`, `render/environment.ts:25`                |
| Road         | base `#626366`/`#696A6D` multiplied by the ground pack's asphalt texture                                                           | `render/cityGeometry.ts:178-195`, `render/groundDetail.ts` |
| Walls        | brick, stucco and stone packs with normal maps, mottle (0.35), soot (0.6, darken 0.55), base grime 0.175 and window drips          | `render/facadeAtlas.ts:47-69`                              |
| Shops        | 36 illustrated ImageGen storefronts, recessed                                                                                      | [[London Storefront Artwork]]                              |
| Chase camera | Close 9 m / 3.2 m, FOV 50→56°, yaw rate 4, no roll in chase views                                                                  | `render/chaseCamera.ts:8-17,30`                            |
| Intro        | swoop from 24 m overhead                                                                                                           | `game/ceremony.ts:39`                                      |
| Cab          | Blender procedural, 5406 tris (budget 6000); flares, five-spoke wheels, spoiler, checker                                           | `tools/art/cabbie.py`                                      |
| People       | six box `Look`s, 388–508 tris, posed arm pivots, no faces at play distance                                                         | `tools/art/characters.py`, `render/figures.ts`             |

**Already on target (keep, at most tune):**

- the painted cumulus sky in `current-traffic`: sky patch `#1A86F5`, 22 % sky-blue pixels, which matches `sf-big-air`;
- the Elizabeth Tower silhouette and clock faces;
- faceted lobed trees (`current-drive-start`);
- black lamp posts with glowing heads, kerb bevels and bold yellow centre lines;
- the pastel terrace palette in `current-drive-start`;
- the cab's checker stripe and TAXI sign;
- `current-traffic` overall: median luma 0.49, p95 0.84. It is the only capture inside the reference value band, because sky fills a third of the frame.

**Documentation drift (fix in passing):** [[Graphics Gap]] step 2 still describes sun `#FFE0B8` 3.4, fill 1.2 and grade 1.1/1.1, but the code and [[Art Direction]] use 3.15, 1.6 and 1.04/1.02.

### Measured comparison

| Metric (central crop)        | References                   | corner                          | pickup           | traffic          | drive-start | drive-moving               |
| ---------------------------- | ---------------------------- | ------------------------------- | ---------------- | ---------------- | ----------- | -------------------------- |
| median luma                  | 0.46–0.53                    | 0.26                            | 0.39             | 0.49             | 0.31        | 0.23                       |
| p95 luma                     | 0.86–0.89                    | 0.63                            | 0.63             | 0.84             | 0.75        | 0.77                       |
| pixels L > 0.85              | 5.6–8.6 %                    | 0.0 %                           | 0.1 %            | 3.8 %            | 1.5 %       | 0.6 %                      |
| pixels sat > 0.5             | 34–36 %                      | 12.6 %                          | 24.3 %           | 29.7 %           | 33.2 %      | 23.9 %                     |
| taxi-yellow pixels           | 3.6–8.5 %                    | 0.9 %                           | 1.0 %            | 2.8 %            | 0 (no cab)  | 2.1 %                      |
| asphalt patch                | L 0.36–0.47, lilac `#877295` | L 0.20, navy `#2C334C`          | L 0.22 `#323950` | L 0.34 `#5B565C` | L 0.33      | —                          |
| sunlit cream wall            | `#D9AD79` L 0.70             | `#8B8963` L 0.53 (olive, grimy) | —                | —                | —           | —                          |
| cab height / width on screen | 42–52 % / 36–46 %            | 22 % / 20 %                     | 23 % / 21 %      | 24 % / 22 %      | —           | about 10 % wide (top-down) |

In the dev-camera capture of the real Close chase camera, the cab is **31 % of frame height and 16 % of frame width**, seen dead behind as a square box. With 6.5 m / 2.0 m / 55° it becomes **40 % / 23 %**. The kerbs, the road ahead and both pavements stay in frame.

## 3. The ten biggest differences (by visual impact)

1. **The cab is small, centred and seen square from behind.** Every reference sells a rear three-quarter hero cab at 40–50 % of frame height with roll. We show a box back at 22–31 %. (Current chase capture vs `london-pickup`, `ny-downtown-rush`, `sf-dropoff`.)
2. **The value structure is inverted.** A near-black navy road (L 0.20) fills the lower 40 % of most frames, and nothing reaches white. The references are high-key with a mid-value lilac road. (`current-corner`, `current-pickup`, `current-drive-moving`.)
3. **The characters are Minecraft boxes.** The references show faceted chunky toys with painted faces, hair silhouettes, big hands and shoes, and full-body gestures. Box heads have no readable expression at play distance. (`current-corner` trio and `current-pickup` jumper vs `character-driver` and `london-pickup`.)
4. **Surfaces are photo-ish and grimy, not texture-light.** Soot, mottle, drips and brick normals turn cream stucco olive (`#8B8963`). The ImageGen storefronts are high-frequency noise that shimmers. The references use clean colour blocks with edge highlights. (`current-corner` walls, `current-pickup` shops.)
5. **Architecture is a long, uniform slab.** We have an identical window bay repeated more than 15 times along a single extruded wall. The references use chunky modular buildings with varied heights, colours per building, deep frames, fire escapes, awnings and projecting signs. (`current-corner` vs `env-ny-downtown-kit`.)
6. **Cab finish.** Our tyres sit tucked under the body with small tail lamps, a flat rear face and an open light-grey cabin. The board has proud tyres, wide red lamp bars, a dark underside, bevel highlights and sky reflections. (`chase-close-now` vs `vehicle-taxi-driver` rear and 3/4-rear views.)
7. **Motion energy.** No captured frame has tyre smoke, speed lines or blur. In the references, faceted smoke and streaks take up 10–20 % of the frame. (All captures vs `sf-dropoff`, `ny-downtown-rush`.)
8. **Street density.** Our pavements are empty planes with 3–6 people per frame. The references pack 15–30 people, trees every few metres, vendor carts and traffic in frame. (`current-corner` vs `ny-downtown-rush`.)
9. **Saturation is badly spread.** The colour sits in the sky and the wall paint. We have no pink or lime accents, red only on rare buses, and the foliage is a single mid green. Saturated pixels cover 12–30 % of the frame, against 34–36 % in the references. (All captures.)
10. **Composition depth.** Terraces close the view. Landmarks are small or off-axis, and the haze has no colour. The references always stack foreground, mid street and a skyline hero. (`current-corner` and `current-pickup` vs `london-pickup`; the closest we get is `current-traffic`.)

## 4. Gap list

Each row gives the gap, the image that shows it, its impact on the look (Imp, H/M/L), its effort (Eff, S/M/L/XL) and whether it is a build or a tune.

| ID    | Gap                                                                                                                | Evidence                                             | Imp | Eff | Type               |
| ----- | ------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------- | --- | --- | ------------------ |
| AD-01 | No locked style bible: the texture-light vs photo-ish and box vs faceted-toy questions are undecided               | [[Graphics Gap]] "too grimy… judgement call"; boards | H   | S   | build (doc)        |
| AD-02 | No numeric look targets or scorecard; reviews rely on taste                                                        | —                                                    | H   | S   | build (doc)        |
| AD-03 | No in-engine look-metric readout (luma, saturation, cab screen %)                                                  | —                                                    | M   | M   | build              |
| AD-04 | Close chase framing: cab 31 % height and 16 % width, straight behind                                               | chase-close-now                                      | H   | S   | tune               |
| AD-05 | No chase roll or three-quarter reveal in turns (yaw rate 4)                                                        | `london-pickup`, `sf-dropoff`                        | M   | S   | tune               |
| AD-06 | Intro and countdown overhead frame shows a tiny cab from the top; the first frame at load shows a wall with no cab | current-drive-moving, current-drive-start            | M   | S   | tune               |
| AD-07 | Asphalt value and hue: navy-black L 0.20 against lilac-grey L 0.40–0.47                                            | corner, pickup                                       | H   | S   | tune               |
| AD-08 | Shadow fill colour is neutral or blue and too dark; the references use lilac fill                                  | corner pavements and road                            | H   | S   | tune               |
| AD-09 | No highlight band: p95 at 0.63–0.77, no whites on sunlit faces or bevels                                           | stats table                                          | H   | M   | tune               |
| AD-10 | Wall weathering and mottle too strong for the arcade look; stucco reads olive                                      | current-corner                                       | H   | S   | tune               |
| AD-11 | Storefront artwork is high-frequency painted detail that shimmers and fights the silhouette                        | current-pickup                                       | H   | M   | tune or rebuild    |
| AD-12 | Facade rhythm: long identical bay runs and one colour per slab                                                     | current-corner, chase-close-now                      | H   | L   | build (with P0-11) |
| AD-13 | Box-figure characters, no faces (style lock + prototype)                                                           | corner trio vs `character-driver`                    | H   | XL  | build (P0-07/09)   |
| AD-14 | Cab rear-quarter silhouette: tucked tyres, small lamps, flat rear, light cabin through the rear glass              | chase-close-now vs `vehicle-taxi-driver`             | H   | M   | tune (P0-05)       |
| AD-15 | Paint reads matte yellow with no sky streak across the bevels                                                      | traffic, corner                                      | M   | S   | tune               |
| AD-16 | No faceted smoke or speed streaks in the language of the references                                                | `sf-dropoff`, `ny-downtown-rush`                     | M   | M   | build (P0-04)      |
| AD-17 | Pavement density: too few people, trees and props in frame                                                         | corner vs `ny-downtown-rush`                         | M   | M   | tune (P1-07)       |
| AD-18 | Accent palette missing: blossom, lime highlight foliage, awning reds, varied traffic colours                       | all                                                  | M   | S   | tune               |
| AD-19 | Landmark framing from gameplay routes (Elizabeth Tower small down Whitehall, Eye blocked)                          | [[Graphics Gap#Visual pass (2026-12-03)]]            | M   | M   | tune (P0-10)       |
| AD-20 | Atmosphere: haze is not used to push the skyline back; skyline buildings keep near contrast                        | corner, pickup                                       | L   | S   | tune               |
| AD-21 | Route ribbon dims to brown-orange on the dark road and reads as a stain                                            | current-pickup (`routeRibbon.ts:15,81`)              | L   | S   | tune               |
| AD-22 | Low profile has no post, so its sky and grade drift paler and flatter than desktop                                 | [[Graphics Gap]] open item                           | M   | S   | tune               |
| AD-23 | Interior and cabin read light grey through the rear glass; the references show dark glass with a visible driver    | chase-close-now vs `ny-downtown-rush`                | M   | S   | tune               |
| AD-24 | Cross-discipline consistency: no single palette file shared by Blender scripts, shaders and UI                     | `tools/art/common.py`, `cityGeometry.ts`, CSS        | M   | M   | build              |

## 5. Decisions the producer must lock (before any asset batch)

| #   | Decision                       | Options                                                                                                                                                                                                                         | AD recommendation                                                                                                                                                                                                             |
| --- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | Surface language               | (a) **texture-light faceted**: flat colour blocks, baked contact AO, bevel edge highlight, with brick and stone normals only within about 20 m and grime at roughly a quarter of today's; (b) keep the current photo-ish layers | **(a)**. It matches every board. It also saves phone fill rate (three fewer texel reads on walls, see [[Graphics Gap#Wall layers (2026-12-03)]]).                                                                             |
| D2  | Character style                | (a) faceted chunky toy with painted face decals (board); (b) the current Minecraft box                                                                                                                                          | **(a)**. Hero driver ≤ 3.0k tris and active fare ≤ 2.5k (the board says 3.2k, so this is a quantified hero exception per [[London 3D Art Brief]]). Crowd stays ≤ 600 with a face decal on a shared atlas.                     |
| D3  | Gameplay chase framing         | (a) retune Close to 38–42 % cab height with roll ≤ 3°; (b) keep 9 m / 3.2 m                                                                                                                                                     | **(a)**, justified by readability: cab state, door, driver and passenger must read on phone. This amends the backlog line "Drop the cinematic gameplay-camera requirement". Lens and dutch values above 3° stay capture-only. |
| D4  | Asphalt                        | stylised mid-value lilac-grey vs realistic dark                                                                                                                                                                                 | stylised, lit L 0.40–0.47                                                                                                                                                                                                     |
| D5  | Grime budget                   | per D1                                                                                                                                                                                                                          | a clean "sunny postcard" city: weathering only at wall feet and under sills, max 15 % darkening                                                                                                                               |
| D6  | Livery accents                 | checker only, or add original pink and cyan accent flashes (the board's "Rush Pink" and "Turbo Cyan"; sample the hex values from the board)                                                                                     | checker plus an optional cosmetic accent, without lettering or the board logo                                                                                                                                                 |
| D7  | Characters' faces at crowd LOD | decal faces at all LODs, or faces only within 25 m                                                                                                                                                                              | faces only within 25 m; beyond that, head colour blocks                                                                                                                                                                       |

## 6. Style targets and look scorecard

### Master palette (lit sRGB values; shadows derive from the lilac fill)

| Role                                   | Hex                                                                                        |
| -------------------------------------- | ------------------------------------------------------------------------------------------ |
| Taxi                                   | `#FFC21A`, shade `#E39A00`, checker `#1B1B1F`/`#F5F5F5`, tail lamp `#FF2A2A`               |
| Sky                                    | zenith `#1E86F0`, mid `#2EA6FC`, horizon `#A8D1FD`, cloud `#FFFFFF`, cloud shade `#C8D4F0` |
| Asphalt                                | lit `#8A7F8C`, shade `#5A5470`, lanes `#F5F5F5`/`#FFD23F`                                  |
| Pavement                               | lit `#D2CBBE`, shade `#9690A8`                                                             |
| Stone / stucco                         | sandstone `#D9AD79`, cream `#F1DDB0`, Portland `#ECE6D6`, shade `#9A8AA6`                  |
| Townhouse pastels                      | keep [[Art Direction#Palette]]                                                             |
| Brick                                  | `#C8553D`                                                                                  |
| Foliage                                | `#2E9E45` base, `#4CBB4A` mid, lime top `#8BD448`, blossom `#F29BB4`                       |
| Accents                                | bus `#E2231A`, awning red `#FF3B57`, cyan `#00C2FF`, violet `#6A3BFF`                      |
| Darkest (rubber, wells, crevices only) | `#1B1B1F`                                                                                  |

### Look scorecard

The scorecard is scored on HUD-free 1600×900 captures of the three P0 presets and the Close chase view. A capture passes at ≥ 24/30 with no criterion at 0. Metrics are measured on the central crop used above.

| #   | Criterion         | 3 (target)                                                                                                                      | 1 (fail line)                |
| --- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| 1   | Key               | median L 0.42–0.55                                                                                                              | < 0.32                       |
| 2   | Highlights        | p95 ≥ 0.82 and 3–9 % of pixels > 0.85                                                                                           | p95 < 0.72                   |
| 3   | Darks reserved    | 3–10 % of pixels < 0.15, all on rubber, wells, glass or crevices                                                                | dark pixels on road or walls |
| 4   | Road value        | lit L 0.38–0.48, shade 0.26–0.34, hue lilac-neutral                                                                             | lit < 0.30 or navy           |
| 5   | Saturation spread | 30–40 % of pixels with sat > 0.5, at least 3 accent hues outside the sky                                                        | < 22 %                       |
| 6   | Hero cab          | gameplay Close: 36–42 % height, ≥ 22 % width; photo presets 45–55 % height; cab-vs-road ΔL ≥ 0.25 in greyscale                  | < 28 % height                |
| 7   | Silhouettes       | thresholded to black, the cab reads at 64 px wide and a person reads at 48 px tall (driver, fare and bystander distinguishable) | blobs                        |
| 8   | Surface calm      | no high-contrast detail with a period under 4 px beyond 10 m; no visible grime on hero facades                                  | shimmer or noise visible     |
| 9   | Rhythm            | ≤ 5 identical consecutive bays in frame; ≥ 3 building colours in a street view                                                  | > 10 identical bays          |
| 10  | Depth             | foreground, mid and skyline layers present; far buildings ΔL ≤ 0.15 to the horizon colour                                       | single wall layer            |

## 7. Implementation tasks (ordered)

**T1 · Lock style and targets (AD-01, 02, 24).**

- **What:** take D1–D7 to the producer, then rewrite [[Art Direction]] as the style bible: palette, value script, scorecard and the silhouette-before-detail rule. Fix the [[Graphics Gap]] drift. Add one shared palette source: a JSON file in `shared/` read by the client and by `tools/art/common.py`, so Blender, shaders and UI agree.
- **Pipeline:** docs plus one small module.
- **Acceptance:** every later task cites a scorecard row.
- **Depends on:** producer. Gates every task below.

**T2 · Look metrics in the dev camera (AD-03).**

- **What:** add `window.__camera.look()`. It reads the frame with `readPixels` and returns median and p95 luma, the dark and bright shares, the saturation share, and the cab's screen box (from a second render of the cab layer only).
- **Files:** `client/src/dev/` only. No dependency: it is plain WebGL readback.
- **Acceptance:** `?shot=corner` prints the numbers in the table above (±0.02).
- **Mobile:** run with `&profile=phone|low`.
- **Depends on:** tech art. Agent-native, so subagents can score their own captures.

**T3 · Value script retune (AD-07, 08, 09, 20, 22). Extends P0-02.**

- **Road and pavement:** lift the asphalt to the lilac-grey range. Change `ROAD_COLORS` (`cityGeometry.ts:178-182`) and/or cap the ground pack's asphalt darkening in `groundDetail.ts`, and lift the pavement shade.
- **Shadow fill:** tint the fill lilac. `FILL.ground` goes to about `#A898B0` with intensity raised until shade L ≥ 0.26; `FILL.sky` goes slightly cooler (`stage.ts:41`).
- **Sun:** raise the sun to about 3.4–3.6, or exposure to about 1.1, until sunlit stone reaches L 0.70 (`stage.ts:30,40`).
- **Grade:** saturation 1.08–1.12 and contrast 1.0. The goal is to raise key, not contrast (`postSettings.ts:32`).
- **Haze:** a slight colour shift toward the horizon colour starting at about 120 m for skyline layering. Check the `fogTint.ts` haze walls.
- **Budget:** none per frame (uniforms).
- **Acceptance:** scorecard rows 1–4 and 10 score 3 on corner and pickup, and traffic stays at 3.
- **Low:** low has no grade pass, so tune the material colours to pass without it. Low may score 2 on row 5.
- **Depends on:** rendering. Do this before any material approval.

**T4 · De-grime and calm surfaces (AD-10, 11). Extends P1-03.**

- **Weathering:** in `facadeAtlas.ts:47-69`, set `WEATHERING.soot` 0.6 → ≤ 0.2, `base` 0.175 → about 0.06, `MOTTLE.strength` 0.35 → about 0.12, and `DRIPS.weight` 1.6 → about 0.6. Keep the foot grime.
- **Normals:** fade brick normals by 20 m.
- **Storefronts:** re-author the storefront packs as colour-blocked fronts: one fascia colour, a 3–5 colour illustration, large shapes, legible at 30 m. Use the same identities ([[London Storefront Artwork]]) and the image generator with a "flat vector low-poly sign, max 5 colours" brief.
- **Budget:** fewer texture reads on phone if D1 removes the wall-relief pack beyond 20 m.
- **Acceptance:** row 8 scores 3, and sunlit cream measures ≥ L 0.65 at hue 30–45°.
- **Depends on:** environment and texture art.

**T5 · Gameplay camera framing (AD-04, 05, 06). Needs D3.**

- **Close framing:** `CHASE_FRAMINGS.close` (`chaseCamera.ts:30`) to `{ distance: 6.5–7, height: 2.0–2.3, lookAhead: 8, lookHeight: 1 }` and `BASE_FOV`/`MAX_FOV` (lines 8–9) to 54/62.
- **Three-quarter reveal:** while steering, lower `YAW_RATE` (line 17) toward about 3 so turns reveal the side.
- **Roll:** add a chase roll of ≤ 3° from lateral acceleration (`suspension.ts` already computes it). Turn it off with reduced motion.
- **Far and Further:** unchanged.
- **Intro:** end the countdown on the Close framing instead of the 24 m overhead (`ceremony.ts:39`), and keep the cab in frame while connecting.
- **Acceptance:**
  - row 6 scores 3 in a live drive;
  - the horizon sits 30–40 % from the top of the frame and road ahead is visible past 60 m at 30 m/s;
  - `CameraBoom` still clears walls in narrow streets.
- **Phone:** same framing; check that the touch zones don't cover the cab.
- **Depends on:** game design and game feel ([[Game Feel]]). Playtest against hop and drift readability.

**T6 · Cab silhouette and finish (AD-14, 15, 23). Art-director targets for P0-05.**

- **Wheels:** tyres stand ≥ 5 cm proud of the body sides, are ≥ 0.70 m in diameter, and sit in dark wells.
- **Tail lamps:** bars ≥ 18 % of the rear face area, emissive.
- **Bevels:** ≥ 4 cm on every exposed edge, with a bright edge highlight.
- **Underside:** dark.
- **Glass:** tinted dark (L ≤ 0.25), with the driver readable through it.
- **Paint:** shows one broad sky streak across the roof and boot in the corner preset. Raise `ENVIRONMENT_INTENSITY` (`stage.ts:35`) only for car paint, through the material's `envMapIntensity`.
- **Budget:** ≤ 6k tris; the board is 4.8k.
- **Acceptance:** row 7 scores 3; a greyscale cab-vs-road ΔL ≥ 0.25 in sun and in shade.
- **Depends on:** vehicle art and tech art (P0-06).

**T7 · Character style prototype (AD-13). Needs D2. Gates P0-07 and P0-09.**

- **What:** one faceted toy pedestrian and one hero head, built in Blender script or as Tripo ([[Tripo Queue]]) with retopology.
- **Proportions:** head about 1/5 of height, hands 1.3×, shoes 1.4×, shoulder line wider than hips.
- **Faces:** a face decal atlas (eyes, brows, mouth) with 6 expressions, 256² per face set on phone.
- **Budgets:** crowd ≤ 600 tris, hero ≤ 3k, one character atlas.
- **Acceptance:** at 48 px tall a viewer tells driver, hailing fare and bystander apart (row 7). Faces read within 25 m on phone.
- **Depends on:** character art, animation and the vertex-animation-texture crowd path ([[Graphics Gap]] step 4).

**T8 · Street rhythm and accents (AD-12, 17, 18). Rules for P0-10, P0-11 and P1-07.**

- **Facades:**
  - change the bay template every ≤ 5 bays;
  - no two neighbouring buildings share a colour;
  - storey heights vary by at least ±1 storey along a block face;
  - frames stand ≥ 15 cm deep and cornices cast shadow.
- **Density per Close-chase frame on major roads (in ≥ 70 % of frames):**
  - ≥ 8 people;
  - ≥ 2 trees, including one with a lime top or blossom;
  - ≥ 1 non-player vehicle;
  - one accent prop such as an awning, cart or bus stop.
- **Foliage palette:** add the lime top and blossom variants to the prop atlas tree slots.
- **Budget:** trees ≤ 420 tris with a ≤ 90-tri far LOD (Phase 3.7), within the batched-mesh draw counts.
- **Acceptance:** rows 5 and 9 score 3.
- **Depends on:** environment art and level design.

**T9 · Motion energy (AD-16). Art direction for P0-04.**

- **Smoke:** faceted puffs (icosphere-like chunks, white to lilac shade).
- **Speed streaks:** screen-edge only, above 70 % of top speed.
- **Exclusions:** no glow trails on the road. Respect reduced motion. Use the VFX scale per profile (1, 0.6, 0.35).
- **Acceptance:** the drift and dash frames read like `sf-dropoff` without covering the cab silhouette.
- **Depends on:** VFX.

**T10 · Landmark framing (AD-19, P0-10).**

- **What:** pick 3 gameplay viewpoints where Elizabeth Tower or the Eye occupies ≥ 8 % of frame height at Close framing. Feed them to level design as fare routes.
- **Acceptance:** row 10 scores 3 on those routes.

**T11 · Small fixes.**

- **AD-21:** draw the ribbon at the full taxi-yellow value with an outline, so it never mixes to brown on asphalt.
- **AD-22:** give low its own material-level saturation and sky colour so it passes rows 1 and 5 without post.

**Review cadence.** Score the three presets plus a 30 s Close-chase clip after each task, on desktop, phone and low. Attach the scorecards to [[Improvement Loop]].

## 8. Risks and open questions

- **D3 conflicts with the backlog's "Drop the cinematic gameplay-camera requirement".** I argue the Close retune is readability work, not cinema. The producer must confirm, and driving design must sign off on visibility ahead.
- **Lifting the road value can flatten cab and lane contrast.** Lane paint must stay ΔL ≥ 0.3 from asphalt. Check this on BC3 and ETC2 formats, where channel bleed is known.
- **D1 partly reverts shipped work:** the wall layers and facade parallax. Pick it now, before more texture packs are made, or that sunk cost grows.
- **Hero-character tri exception (3k):** the cost needs measuring on a real mid-range phone (P0-21) before the kit is commissioned.
- **AI references overstate density and effects.** Rows 5 and 8 cap clutter, and the backlog's "reduce on screen" list still applies.
- **The metrics are proxies.** The central-crop statistics include residual HUD, and the cab screen % here was estimated by eye. T2 must make them exact before they become gates.
- **Open questions:**
  - Should SF and NY share London's palette file with per-city overrides, or get separate bibles?
  - Is a 3–8° dutch roll acceptable in photo mode only?
