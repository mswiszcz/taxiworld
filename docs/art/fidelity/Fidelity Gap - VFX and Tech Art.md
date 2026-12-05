---
title: VFX and Tech Art Gap — reference low-poly fidelity
tags:
  - art
  - vfx
  - tech-art
  - production
date: 2026-12-05
author: VFX + Technical Artist
status: proposed
---

# VFX and Tech Art Gap

Scope: in-world effects, gameplay markers and route guidance, plus the asset pipeline and the capture/scorecard workflow. This builds on [[Production Quality Backlog]] P0-03, P0-04, P0-06, P0-18, P0-21, P1-06, P1-12, P1-15, P1-20. It does not repeat them. Source baseline: `main` at `3d0ca11`.

> [!info] Evidence
> I looked at all five reference frames, the taxi, NY and SF boards, and five current captures (`current-corner`, `current-pickup`, `current-traffic`, `current-drive-start`, `current-drive-moving`). I also tried one extra live capture: a headless guest shift with drift input. After about 20 s it was still on the loading screen, because SwiftShader is too slow. **None of the current captures shows any effect, marker, ribbon or coin.** The dev camera tableaux (`client/src/dev/cameraActors.ts:22-48`) stage cabs, traffic and a boarding passenger, but not `CabEffects`, markers, `RouteRibbon` or `CoinView`. Every current-state statement below about effects therefore comes from reading the code, not from a capture. That is gap VFX-01.

## 1. Look analysis (references)

**Smoke and dust: faceted solids, not sprites.** In `london-pickup`, `ny-downtown-rush` and especially `sf-dropoff`, tyre smoke is made of chunky polyhedral clumps. They look like icospheres of 0.4–1.2 m with 20–80 faces, flat-shaded and lit by the scene: a warm white sunlit top, a cool grey underside, and a hard silhouette. They hug the ground and trail behind the rear wheels in a dense wake. They read as **opaque solids**, not translucent blobs. Landing dust and crash smoke in the storyboard (frames 7–8) use the same language.

**Sparks are drawn shapes.** Orange and yellow zig-zag "lightning" bolts come off the rear tyre contact (`london-pickup`, storyboard). They are streaks stretched along their velocity, not round dots.

**Boost reads as a flame shape.** `sf-dropoff` shows a cone of blue nitro flame from twin pipes, with a pale cyan core and a darker rim. It reads as a solid shape even without bloom.

**Light trails are long and colourful.** In `ny-downtown-rush` and `sf-big-air`, ribbons in red, orange, magenta and cyan run from the tail lights. They hug the ground (or follow the flight arc), widen and fade toward the camera, and are clearly speed- or stunt-earned. Speed lines are thin white radial streaks at the screen edges (`sf-dropoff`, `sf-big-air`).

**Collectibles are thick and bevelled.** Coins are about 1 m across with a fat bevelled rim and an embossed star, and they spin. They appear in lines along the lane and in arcs along the jump trajectory. Gold hoops are chunky tori studded with bulbs (`ny-downtown-rush`, `sf-big-air`, and the SF board coin prop). Four-point star glints sit on the coins and rings.

**Objective markers stand up out of the ground.**

- Pickup: a lime ground ring with vertical light shafts, plus-shaped sparkles, and a bold 3D arrow over the fare (`london-pickup`).
- NY board "mission props": a glowing gold map pin with a taxi icon over a glowing ground disc, and a checkered gold arch with bulbs.
- Drop-off (`sf-dropoff`): a gold glowing ground ring fenced by yellow/black checkered posts, plus a world-anchored "DROP-OFF! +N" popup with a pointer.

**Route guidance lives on and over the road.** Stacked glowing yellow chevrons are painted in the lane (`ny-downtown-rush`). Floating 3D yellow/black chevron signs sit over the lanes at turns (storyboard; SF board wayfinding `>>>`).

**Words are world-anchored.** "+100 PICK UP!" and "CRAZY DROP-OFF!" use starburst plates, a dark outline and lime or yellow fill.

**Value and colour rules.**

- Effects are the most saturated and brightest items in frame, but they keep their shape at small size.
- Glow is a halo around a solid core, never only a soft blur.
- Smoke is neutral warm grey, so it does not compete with the taxi yellow.
- The FX palette is one neon yellow (SF board "FX/Neon: Boost/Markers"), lime for pickup, gold for money, cyan/blue for nitro, and red/orange for heat.

**Density.** Each frame has one hero effect cluster at the cab, with one or two supporting world cues (ring, coins, chevrons). There is never a wall of particles.

## 2. Current state (what exists, what already matches)

| System                  | Today                                                                                                                                                                                                                                        | Matches reference?                                                                                                               |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Effect rules            | `CabFxTracker` (`render/vfx/cabFx.ts:23-33`): smoke over 8 m/s while drifting or handbraking, streak ramp from 72 to 98 % of top speed, landing after ≥ 0.35 s of air, dash boost for 0.6 s                                                  | Logic is good. Keep it.                                                                                                          |
| Tyre smoke              | `SoftPoints` sprites, normal blend, unlit (`render/vfx/softPoints.ts:88-110`), round radial-gradient puff texture (`render/vfx/sprites.ts:17`), size 0.55 growing 1.7×, life 0.7–1.1 s, capacity 320 × `vfx` (`cabEffects.ts:55-61, 98-111`) | **No.** Soft, round, translucent and unlit. Wrong shape language.                                                                |
| Landing and debris dust | the same `SoftPoints` ring (`cabEffects.ts:242, 289-309`)                                                                                                                                                                                    | No (same issue)                                                                                                                  |
| Prop shatter            | `ChunkPool` (`render/chunks.ts:51-63`): **an instanced, flat-shaded, lit dodecahedron pool** with gravity, bounce and shrink, warmed up at load                                                                                              | **Yes.** This is the reference shape language. It is the engine to reuse for faceted smoke.                                      |
| Skid marks              | 600-segment quad ring buffer, 0.28 m wide (`vfx/skidMarks.ts:3`)                                                                                                                                                                             | Mostly. Tune the darkness and the fade.                                                                                          |
| Drift sparks            | none (drift emits only smoke)                                                                                                                                                                                                                | Missing                                                                                                                          |
| Boost flame             | additive round `Particles` dots, 90/s from one centre point (`cabEffects.ts:113-128`), shared `PointsMaterial` size 0.9 (`render/particles.ts:45`)                                                                                           | No. No cone shape, and it relies on desktop bloom.                                                                               |
| Speed streaks           | `SpeedTrails`: 2 camera-facing additive ribbons, 16 points, 0.12 m wide, ≤ 7 m, cyan or orange (`vfx/speedTrails.ts:14-17`); cosmetic tint via `setTrailColor`                                                                               | Partly. Too thin, single colour, no taper.                                                                                       |
| Remote cab trails       | point particles for gold/royal tiers and cosmetic trails (`render/worldView.ts:138-147, 495-530`)                                                                                                                                            | No (dots, not ribbons)                                                                                                           |
| Speed lines             | CSS `repeating-conic-gradient` overlay `.hud-speedlines` (`styles.css:1994-2015`), hidden under reduced motion                                                                                                                               | Close. Tune to thin white streaks.                                                                                               |
| Coins                   | instanced 18-segment cylinder, r 0.62, thickness 0.14, "£" canvas face, emissive rim 2.2, spin and bob; hoop = torus tube 0.08 (`render/coinView.ts:15-19, 47-80`)                                                                           | Partly. Thin, no bevel or emboss, hoop too thin, no glints.                                                                      |
| Collect                 | sprite flip, 9 sparks, DOM "+£0.20" popup (`ui/popups.ts:22-25`)                                                                                                                                                                             | OK. Tune.                                                                                                                        |
| Pickup ring             | lime `RingGeometry` + additive open cylinder halo 1.6 m (`render/markers.ts:328-379`)                                                                                                                                                        | Partly. No light shafts or sparkles.                                                                                             |
| Customer marker         | a 4-sided inverted cone, r 0.45, 3 m above the fare (`render/models/people.ts:131-135`, `worldView.ts:663`)                                                                                                                                  | No. Not chunky, no pin or arrow read.                                                                                            |
| Drop-off                | pulsing double ring, 60 m glowing column, checkered flag, slanted label sprite (`markers.ts:212-326`)                                                                                                                                        | Partly. No checkered fence or gold ground glow. Column and flag are original and good for navigation.                            |
| Guide arrow             | bevelled glossy green extrusion, off by default (`markers.ts:101-210`)                                                                                                                                                                       | Yes (style). Keep it.                                                                                                            |
| Route ribbon            | 3.2 m draped band, animated chevrons in the shader, yellow when hunting and green when carrying, fades 110–150 m (`render/routeRibbon.ts:8-16, 65-84`)                                                                                       | Partly. The chevrons exist, but they are low contrast: alpha band with no outline and no bloom-level emissive. No 3D turn signs. |
| Hit words               | `ComicWords`: canvas sprites with starburst plates, limits and warm-up (`vfx/comicWords.ts:28-36`)                                                                                                                                           | **Yes.** Tune only.                                                                                                              |
| Callouts and popups     | DOM `CalloutQueue` priorities 1–2 (`ui/callouts.ts:12-33`), `WorldPopups` max 14                                                                                                                                                             | Pickup/drop-off words are screen DOM, not world-anchored like the reference. P0-18 owns this.                                    |
| Camera moments          | swoop, punch-in, FOV kick and shake (`render/cameraMoments.ts`, `chaseCamera.ts`)                                                                                                                                                            | Yes                                                                                                                              |
| Water splash            | toast only (`play/match.ts:692-693`)                                                                                                                                                                                                         | Missing                                                                                                                          |
| Quality scaling         | `vfx` 1 / 0.6 / 0.35, post full / light / off (`render/quality.ts:34, 48, 62`). Bloom on desktop only, threshold 2.4                                                                                                                         | Phone and low have no glow, so effects must read without bloom.                                                                  |
| Effect anchors          | hard-coded `REAR_AXLE 1.25`, `TRACK_HALF 0.78`, `TAIL_BACK 2.25`, `EXHAUST_HEIGHT 0.45` (`cabEffects.ts:11-16`), shared by cabbie (4.5 m), roadster (4.2 m) and hatch (3.9 m)                                                                | No. Wrong on two of three cabs, and they will break with the P0-05 cab.                                                          |

**Pipeline today.**

- Blender scripts export GLBs through `tools/art/common.py:173-200`. It prints `OVER BUDGET` but **never fails**. It exports without UVs or normals (`export_texcoords=False`) except on the atlas paths.
- There is no CI at all (no `.github/`).
- Model budgets disagree: [[Art Direction]] says ≤ 3 MB of models in total, [[Vehicles and Characters#Budgets]] says 1.5 MB for six GLBs. Current `client/public/models/*.glb` totals 1.9 MB.
- GLBs can already be parsed in vitest (`render/landmarkSolids.test.ts:4-15`, `GLTFLoader.parseAsync`), so a budget check needs no new dependency.
- `pngjs` 7.0.0 is already a root devDependency, so image diffs need no new dependency either.
- `board_render.py` and `turntable.py` render model boards.
- Dev camera presets exist (`dev/cameraParams.ts:6-10`) and are used by `citycheck` (`render/buildings/checkCity.ts:132`).
- `window.__taxiworld.stats()` reports calls, triangles and particles in dev ([[Client#Busy scene]]).

**Dead code.** `sparkleTexture` (`vfx/sprites.ts:60`) is exported and unused. Use it in VFX-11, or remove it.

## 3. Gap list

| ID     | Gap                                                                                                                                 | Evidence                                                                | Impact               | Effort       | Build/Tune        |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- | -------------------- | ------------ | ----------------- |
| VFX-01 | The capture tool cannot stage effects, markers, ribbon or coins, and runs are not reproducible (`Math.random` everywhere)           | all `current-*`; failed live capture                                    | H (blocks measuring) | M            | Build             |
| VFX-02 | Tyre smoke is soft unlit sprites, not faceted lit clumps                                                                            | `sf-dropoff`, `london-pickup`, `ny-downtown-rush` vs `cabEffects.ts:98` | H                    | M            | Build             |
| VFX-03 | Landing dust, debris puff and pickup puff ring use the same soft sprites                                                            | storyboard f7–8                                                         | M                    | S (after 02) | Tune              |
| VFX-04 | No drift or scrape sparks (stretched bolts)                                                                                         | `london-pickup`, storyboard                                             | M                    | S            | Build             |
| VFX-05 | Boost exhaust is dots, not a flame cone, and invisible without bloom                                                                | `sf-dropoff`                                                            | H                    | S            | Build             |
| VFX-06 | Effect anchors are hard-coded for one body; no `fx_*` nodes in the model contract                                                   | `cabEffects.ts:11-16`, [[Vehicles and Characters#Files and nodes]]      | M (correctness)      | S            | Build             |
| VFX-07 | Speed trails are thin, single colour, untapered; no airborne trail                                                                  | `ny-downtown-rush`, `sf-big-air`                                        | M                    | M            | Tune              |
| VFX-08 | Remote cab trails are dots, not ribbons                                                                                             | `ny-downtown-rush` (other cars)                                         | L                    | M            | Tune              |
| VFX-09 | The speed-line overlay is a yellow conic wash, not thin white streaks                                                               | `sf-dropoff`, `sf-big-air`                                              | L                    | S            | Tune              |
| VFX-10 | Coins are thin with no bevel or emboss; hoops are thin with no bulbs                                                                | `ny-downtown-rush`, SF board coin                                       | M                    | S            | Tune              |
| VFX-11 | No star glints on coins, rings or pickup                                                                                            | `london-pickup`, `ny-downtown-rush`                                     | L                    | S            | Build             |
| VFX-12 | The customer marker is a tiny cone, not a bold pin or arrow                                                                         | `london-pickup`, NY board pin                                           | H                    | S            | Tune              |
| VFX-13 | The pickup ring lacks light shafts and sparkle                                                                                      | `london-pickup`                                                         | M                    | S            | Tune              |
| VFX-14 | Drop-off has no checkered post fence or gold ground glow                                                                            | `sf-dropoff`, NY board arch                                             | M                    | M            | Build             |
| VFX-15 | Ribbon chevrons are low contrast (no outline, sub-bloom), so the route does not read like painted arrows                            | `ny-downtown-rush`                                                      | H                    | S            | Tune              |
| VFX-16 | No 3D chevron signs at route turns                                                                                                  | storyboard, SF board                                                    | M                    | M            | Build             |
| VFX-17 | Landing impact is only a dust ring and THUMP; no ground shockwave or chunk spray                                                    | storyboard                                                              | L                    | S            | Tune              |
| VFX-18 | No water splash effect                                                                                                              | `play/match.ts:692`                                                     | M (P1-08)            | M            | Build             |
| VFX-19 | Crowd cheer has no small burst over cheering pedestrians                                                                            | `sf-big-air`, `sf-dropoff`                                              | L                    | S            | Build             |
| VFX-20 | Pickup and drop-off words are screen DOM, not world-anchored burst plates                                                           | `london-pickup`, `sf-dropoff`                                           | M                    | S            | Tune (with P0-18) |
| VFX-21 | No effect priority and budget manager (concurrent cap, distance LOD, screen-coverage cap)                                           | P0-18, P1-12                                                            | M                    | M            | Build             |
| VFX-22 | Asset budgets are not enforced: export only prints them, there is no CI, and the doc budgets conflict                               | `common.py:173-177`, no `.github/`                                      | H (pipeline)         | M            | Build             |
| VFX-23 | No node and material contract validator (wheel, steer, door, `fx_*`, `paint*`, `light_brake`, `glass`) for Blender and Tripo output | P0-06, [[Tripo Queue#After Tripo, for every asset (mobile rule)]]       | M                    | S            | Build             |
| VFX-24 | No texture budget check (KTX2 size, power of two, mips, format per profile)                                                         | [[Graphics Gap]] step 1                                                 | M                    | S            | Build             |
| VFX-25 | No before/after diff or scorecard; judging is ad hoc                                                                                | [[Graphics Gap#How to judge progress]]                                  | H (process)          | M            | Build             |
| VFX-26 | VFX cost is not reported per profile (calls, tris, live instances) in captures                                                      | P0-21                                                                   | M                    | S            | Build             |
| VFX-27 | `sparkleTexture` is dead code                                                                                                       | `vfx/sprites.ts:60`                                                     | L                    | S            | Tune              |

## 4. Implementation tasks (ordered)

Global VFX budget, enforced by VFX-21:

| Profile | Draw calls                 | Live triangles |
| ------- | -------------------------- | -------------- |
| desktop | ≤ 14 (excluding hit words) | ≤ 12k          |
| phone   | ≤ 10                       | ≤ 6k           |
| low     | ≤ 8                        | ≤ 3k           |

- No effect casts shadows, except shatter chunks on desktop as today.
- Every new material is compiled in `Stage.warm`, with a zero-scale primer like `ChunkPool` ([[Client#Effects warm-up]]).

### T1 · Effect-staging capture presets (VFX-01, VFX-26). P0-03 enabler

**What:**

- Add `&fx=` to the dev camera: `drift | boost | landing | pickup | dropoff | coins | route`.
- `cameraActors.ts` instantiates the production `CabEffects`, `Particles`, `ChunkPool`, `PickupRing`, `DestinationBeacon`, `RouteRibbon` and `CoinView`. It feeds a scripted `CabFx` stream (for example 1.2 s of drift at 18 m/s), steps at a fixed dt of 1/60, then freezes.
- Make randomness injectable: one seeded `rng` (mulberry32) passed to `CabEffects`, `ChunkPool` and `SoftPoints` emitters, with `Math.random` as the gameplay default. Captures become pixel-reproducible.
- Expose `window.__camera.stats` with `{calls, triangles, fxInstances}`.
- Add a 4th preset, `air`, on a ramp coin site (SF big-air analogue in London).

**Files:** `client/src/dev/cameraActors.ts`, `dev/cameraParams.ts` (+ tests), `render/vfx/cabEffects.ts`, `render/chunks.ts`, `docs/architecture/Client.md#Dev camera`.

**Acceptance:** `?shot=corner&fx=drift` shows smoke and skids behind the parked-pose cab, identically across two loads (diff ≤ 0.5 % of pixels).

**Low profile:** the same URLs with `&profile=low`.

**Depends on:** nothing. Do this first.

### T2 · Asset budget and contract checker (VFX-22, VFX-23, VFX-24, VFX-27). P1-20

**What:**

- `tools/art/budgets.json` becomes the single source for budgets per root, per file and in total. Reconcile 1.5 vs 3 MB with the producer.
- `tools/art/check.ts` loads every GLB with `GLTFLoader.parseAsync`, as `landmarkSolids.test.ts` already does, and checks:
  - triangles per root
  - file size, and total size against the budget
  - required nodes per family: vehicles `wheel_*`, `steer_*`, `door_l`, `driver_seat`, and the new `fx_*`
  - required material names
  - no stray UV sets or normals where the export forbids them
- It also parses KTX2 headers (pixel width at offset 20, level count at offset 40) and checks power-of-two size, mips and the per-profile maximum.
- `common.export` exits non-zero when over budget.
- Wire it as `npm run art:check` and run it from the tools vitest project, so `npm test` fails on regressions.
- Flag to the producer: there is no CI.
- Delete `sparkleTexture` unless T8 uses it.

**Files:** `tools/art/common.py`, new `tools/art/check.ts`, `package.json` scripts, [[Art Direction#Assets pipeline]], [[Vehicles and Characters#Budgets]].

**Acceptance:** adding a 7k-triangle cab makes `npm test` fail with a named root and budget.

**Depends on:** Vehicle art (P0-05) agreeing on the `fx_*` names.

### T3 · Reproducible scorecard (VFX-25). P0-01 and P0-03

**What:**

- `tools/art/capture.sh` drives the host `agent-browser` (a machine tool, not a repo dependency) over the matrix of shot × fx × profile, desktop at 1600 × 900, and writes `docs/art/captures/<date>-<sha>/`.
- `tools/art/diff.ts` (pngjs) produces:
  - per-pixel RMSE and changed-pixel % against the previous capture
  - a 3-up contact sheet: reference | before | after
- [[Scorecard]] note per milestone: rubric scores 1–5 for silhouette, value separation, material response, effect readability and route readability, scored against the named reference, plus the `__camera.stats` costs.

**Acceptance:** one command reproduces the full set, and the scorecard shows the deltas.

**Note:** keep the PNGs out of git (gitignore) or in LFS. That is a producer decision.

### T4 · Faceted smoke (VFX-02, VFX-03). P0-04

**What:**

- Generalise `ChunkPool` with a `puff` shape and a smoke behaviour profile: no gravity, buoyancy +0.6 m/s², drag 1.8, scale curve 0.3 → 1.0 → 0, life 0.7–1.2 s.
- Use `IcosahedronGeometry(0.5, 0)` (20 tris) with per-vertex jitter baked once into 4 variants, each in a separate instanced mesh or chosen via a morph-free index.
- Opaque `MeshLambertMaterial` with `flatShading` and an instance colour. The material is lit, so the sun top and cool hemisphere underside come free.
- Fade by **scale-out, not alpha**: no sorting, depth writes, cheap fill on phone. Optional `alphaHash` dither for the last 20 % on desktop only.
- Move tyre smoke, landing dust, debris puff and the pickup puff ring onto it, then delete those `SoftPoints` uses and `puffTexture`.
- Colours: smoke `#EEEAE4`, dust `#E8DCC2`. Keep the exposure under the bloom threshold.

**Budget (desktop / phone / low):**

| Profile | Capacity | Triangles | Draw calls |
| ------- | -------- | --------- | ---------- |
| desktop | 220      | 4.4k      | 1          |
| phone   | 130      | 2.6k      | 1          |
| low     | 70       | 1.4k      | 1          |

**Acceptance:** `?shot=corner&fx=drift` shows a ground-hugging wake of distinct faceted clumps with lit tops, side by side with `sf-dropoff`. It still reads on `profile=low`.

**Phone:** spawn fewer, larger clumps (size × 1.3).

**Depends on:** T1. Lighting (P0-02) for the smoke value.

### T5 · Effect anchors from the model (VFX-06). P0-06

**What:**

- Add empty nodes `fx_exhaust_l/r`, `fx_tail_l/r` and `fx_wheel_rl/rr` (contact point) to `cabbie.py` and `vehicles.py`, and to the Tripo cab contract.
- `CabMounts` reads them. `CabEffects` takes the anchors per car instead of the constants at `cabEffects.ts:11-16`. Keep a fallback derived from the wheel nodes.

**Acceptance:** roadster and hatch smoke starts at their own rear tyres in `fx=drift` captures.

**Depends on:** Vehicle art; T2 validates it.

### T6 · Boost flame cone and drift sparks (VFX-04, VFX-05)

**Flame cone:**

- Per exhaust anchor, two nested open cones: core `#E8FFFF` and rim `#2FB8FF`. That is nitro blue for Turbo Tea; dash keeps orange `#FF8A00` and white. The colour choice needs design sign-off.
- About 32 tris each, `MeshBasicMaterial` with additive blending on the rim and opaque on the core, so it reads with no bloom.
- Flicker: length 0.6–1.4 m driven by a noise of time, scaled by the boost envelope from `CabFxTracker`.
- Keep the spark dots as secondary only.

**Drift sparks:**

- A `StreakPool`: one `LineSegments` or thin quad batch with velocity-stretched segments (length = v × 0.04 s), colours `#FFF3B0` → `#FF8A00`, emitted at the wheel anchors while `skidding` and speed > 14 m/s, and on wall or kerb scrape events.
- Capacity 120 × `vfx`, 1 draw call.

**Acceptance:** `fx=boost` shows the cone from the pipes on desktop and low. `fx=drift` shows bolts at the tyres.

**Reduced motion:** the flame stays, at lower sparks density.

### T7 · Trails and speed lines (VFX-07, VFX-08, VFX-09)

**What:**

- `SpeedTrails`: 24 points, tapered width 0.35 → 0, ground-hugging when grounded (y = tail height lerped toward 0.15 m), length up to 10 m only on boost, dash or airborne > 0.35 s. Normal fast driving tops out at 5 m.
- Colours come from a gradient stop list. The cosmetic `trail` id maps to a 2–3 stop gradient (the `trailCyan` and `trailMagenta` cosmetics).
- This keeps the backlog rule: earned, never a permanent glowing tail.
- Remote cabs within 60 m get ribbons from the same mesh, up to 6 ribbons in one draw call. Their particle trails in `worldView.ts:495-530` are removed.
- CSS speed lines: thin white streaks with a radial mask (`styles.css:1994`). Boost keeps an orange tint.

**Acceptance:** `fx=air` shows a two-colour arc trail. Normal cruising shows no trail.

### T8 · Collectible finish (VFX-10, VFX-11)

**What:**

- Coin: `LatheGeometry` profile with a bevelled rim, thickness 0.22 m, 16 segments, about 96 tris, plus an embossed star or "£" via a normal-mapped canvas face (no new texture file). That gives a faceted rim highlight.
- Hoop: tube 0.16 with 12 bulb instances (emissive spheres, 8 tris each).
- Glints: four-point star sprites (`sparkleTexture`) on about 1 in 6 coins at random phase, additive, 1 extra draw call.
- Keep the instancing, so draw calls are unchanged plus 1.

**Acceptance:** `fx=coins` matches the `ny-downtown-rush` coin silhouette at 20 m.

**Depends on:** Props (P1-06 `coin` entry). Agree whether the coin is code or a GLB. I recommend code, because it is instanced and needs no atlas.

### T9 · Objective markers (VFX-12, VFX-13, VFX-14)

**Customer marker:** replace the cone (`people.ts:131-135`) with a chunky bevelled pin or arrow, about 120 tris: an extruded rounded pin with a dark backing like `GuideArrow`, in the fare colour, with a white taxi glyph.

**Pickup ring (`markers.ts:328`):**

- 6 vertical additive light-shaft quads (gradient alpha, slow rise)
- star glints rising from the ring

**Drop-off:**

- a ring of 16 checkered posts (yellow/black, one instanced box with a checker canvas, ~200 tris)
- a gold ground disc glow (additive decal under `GROUND_LAYERS`)
- keep the column and flag for long-range navigation
- optional checkered arch over the stop when the stop is on a road. That uses the prop team's `pickup_arch` model; placement rules are needed so it never blocks traffic.

**Acceptance:** in a `fx=pickup` capture, the fare is identifiable at 60 m on phone without the minimap.

**Depends on:** UI (fare colour plus a shape not reliant on colour, P1-15), Props (`pickup_arch`, `pickup_marker`), level design (arch placement).

### T10 · Route guidance (VFX-15, VFX-16). P0-14 and P1-15

**Ribbon shader (`routeRibbon.ts:65-84`):**

- chevrons as solid arrowheads with a 12 % dark outline (`#1B1B1F`)
- the core at 2.6× colour on desktop, which crosses the bloom threshold of 2.4
- a flat bright core on phone and low
- the glow band reduced so the asphalt stays visible

**Turn signs:**

- Where the route path turns more than 35° within 40 m of the cab, place a floating 3D chevron sign (`>>>` yellow/black, the SF board style) at the outside of the turn, 3.5 m high.
- Pooled at 3 instances, one instanced mesh, ~60 tris, chevrons on a canvas texture.
- Placement is pure logic in `game/`, with tests.

**Acceptance:** a `fx=route` capture reads like `ny-downtown-rush`: arrows legible at 40 m in greyscale.

**Reduced motion:** the chevron scroll is already off (`motion` uniform).

### T11 · Effect director (VFX-21). P0-18 and P1-12

**What:** a pure `FxBudget` in `render/vfx/` that grants emission per category against the profile budget table, with:

- priority: delivery > pickup > boost > drift > ambient
- distance LOD for remote effects
- a screen-coverage cap for near-camera clumps, using `nearFade`

Unit-test the arbitration.

**Acceptance:** the drop-off burst during a drift never exceeds the budget in `__camera.stats`.

### T12 · Secondary beats (VFX-17, VFX-18, VFX-19, VFX-20)

**Landing:**

- an expanding flat ring decal (additive, 0.3 s)
- 6–10 faceted chunks from `ChunkPool` in the road colour

**Splash:**

- white faceted puffs (T4 pool, tinted `#DFF3FF`) plus a ring decal at the water surface
- the camera keeps the existing toast

**Cheer:** small star or "!" sprite pops over pedestrians in `cheer` mood within 25 m, max 8.

**Words:** provide a world-anchored burst plate sprite (the `ComicWords` atlas path) for "PICK UP!" and "DROP-OFF!" if UX moves them into the world.

**Depends on:** UX (P0-18) decides DOM vs world. Audio (P0-19) lines up the cues.

## 5. Risks and open questions

1. **Opaque smoke vs readability.** Solid clumps can hide traffic behind a drifting cab, and the backlog already warns about effects stealing focus. I propose scale-out and short life, plus `nearFade` on the camera side. Is a 1.2 s maximum life acceptable to design?
2. **Bloom-dependent glow.** Phone and low have no bloom. Every effect is specified to read from shape and colour first. Approve "bloom is a desktop bonus" as a rule.
3. **Nitro colour.** The reference uses blue nitro, but Turbo Tea is orange today. This is a design and brand decision.
4. **Drop-off column.** The reference has no tall column, but it helps navigation. I recommend keeping it, and confirming with UX/navigation (P1-15).
5. **Budget conflict.** Models total 3 MB ([[Art Direction]]) or 1.5 MB ([[Vehicles and Characters]])? T2 needs one number.
6. **No CI.** `art:check` only protects `npm test` runs. Does the producer want a CI workflow? That is a new external surface, so it needs approval.
7. **Capture storage.** Should PNG sets go in git, LFS, or stay outside the repo?
8. **Headless limits.** SwiftShader can't play a live shift, so the effect captures (T1) are staged, not live. P0-03 requires that the art "can be found in ordinary gameplay": T1 uses the production classes, but a real-GPU live clip is still needed for sign-off (P0-21 devices).
9. **Point-size caps.** `gl_PointSize` is capped per GPU, at 64 px on some mobile GPUs, so near `SoftPoints` puffs clip today. T4 removes that risk for smoke. Confetti and coin pops stay on points: acceptable at their size.
10. **Pickup arch** in tight London streets can obstruct the camera or traffic. Level design must own placement, or keep it drop-off-only on wide stops.
