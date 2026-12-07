---
title: Vehicles and Characters gap analysis
tags:
  - art
  - production
  - vehicles
  - characters
discipline: Vehicle & Character Art + Animation
baseline: main @ 3d0ca11
date: 2026-12-05
---

# Vehicles and Characters: gap analysis and plan

Scope: player cab and roster, traffic (cars, bus, later cable car and box truck), driver, passengers, customers and crowds, and their poses and animation. This plan builds on [[Production Quality Backlog]] P0-05 to P0-09, P1-09 to P1-11 and P2-02/03. It does not repeat them. Every gap is mapped to one of those IDs.

Evidence used: all 9 references, all 5 current captures, and 3 extra dev-camera captures (scratch, not kept). The extra captures are `pickup-zoom` (pickup preset, fov 20), `corner-crowd` (corner preset, yaw −128, fov 16) and `traffic-zoom` (traffic preset, fov 22). The GLBs were measured from the files: none has UVs, skins or animation clips.

## 1. Look analysis (references)

**Cab** (vehicle-taxi-driver, london-pickup, sf-dropoff, ny-downtown-rush, sf-big-air):

- **Shape:** a three-box sedan at 4.5 × 1.8 × 1.6 m and about 4,800 tris, a little tall and short.
- **Bevels:** big 45° chamfers (≈6–10 cm) on the bonnet, wing crowns, roof rails, boot and bumper corners. Each chamfer catches sky, so the yellow shows 3–4 value bands. The faceted look comes from that banding, not from triangle count.
- **Wheels:** radius about 0.46–0.48 m (from the board side view), fat tyres with a chamfered sidewall, five-spoke silver rims, dark hubs, deep dark wells under flared arches.
- **Lamps:** twin square headlamps with a white-hot core and bloom; large wraparound rear clusters with an inner bright segment that glow even off-brake.
- **Livery:** a two-row checker band along the whole belt line and across the boot lid (sf-dropoff), and an emissive trapezoid roof sign.
- **Glass:** dark navy with diagonal white sheen streaks. Occupants still read through it.
- **Paint:** toy-gloss yellow with hot specular strips on the chamfers.
- **Open door:** a framed door with window and dark inner card.

**Traffic** (same frames, env kits):

- Same finish as the hero. Budgets about 1,980 tris for a car and about 2,620 for a bus (NY kit).
- Strongly distinct silhouettes: hatch, saloon, box truck, glass-band bus.
- London double-decker: rounded roof, two pane rows, cream band, black arches.
- SF cable car: 7.0 × 2.4 × 3.1 m, with riders.

**Characters** (character-driver, vehicle-taxi-driver, london-pickup, storyboard):

- **Proportions:** about 5–5.5 heads at 1.75–1.8 m, with a faceted rounded skull, gloved hands at about 1.3× with a separate thumb, and chunky white-soled sneakers about 0.34 m long.
- **Clothes:** cropped boxy jackets with collars, baggy cuffed cargos, skirts, bags. Each figure has 2–3 colour blocks plus one pattern.
- **Faces:** painted, not modelled: big eyes with highlights, thick brows, open mouths with teeth. Six expressions (neutral, excited, wink, surprised, determined, laugh). Sunglasses on about 40 % of the cast.
- **Hair:** clumped masses that change the head silhouette.
- **Density:** about 3,200 tris for the hero.
- **Poses:** asymmetric, with bent elbows and knees and a clear line of action: thumbs up, point, celebrate, call passenger, lean on taxi, seated drive, a boarding leap (knee drive, torso pitched to the door, fist up), the driver's arm out of the window with thumbs up or fist, and the kerb cheer.
- **On screen:** the driver's head and shoulders sit above the door line at chase distance. The customer stands about cab roof plus a head.

## 2. Current state (what exists, what already matches)

| Area                    | Current (file refs)                                                                                                                                                                                                                                                                                                                                                       | Verdict                                                                                                                                            |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cab model               | `tools/art/cabbie.py` (398 lines): sedan at 4.5 × 1.8 × 1.72 m. Flared arches with dark wells, tapered glasshouse, spoiler, five-spoke wheels (`WHEEL_RADIUS 0.4`, `TYRE_WIDTH 0.28`, `cabbie.py:30-31`), checker (`:286`), roof sign with lettering (`:323`), `door_l` (`:336`). 5,406 tris, 82 KB, no UVs.                                                              | Silhouette and feature set match the board well. Finish, bevel width, lamps, wheels, door and livery coverage fall short.                          |
| Cab materials           | `car.ts:43-99`: paint roughness 0.37 and metalness 0.12 (`:69`); `CAB_GLASS` 16 % opacity, `#0d1820` (`:81`); headlight emissive 2.4 (`:48`); brake 0.6 idle and 3 braking; billboard halos (`HALO_HEAD`, `HALO_TAIL`); reverse cubes.                                                                                                                                    | Lamp logic exists. Glass reads as absent in `pickup-zoom`: you see straight into the cabin and no sheen.                                           |
| Cab rig                 | `buildCar` (`car.ts:408`): wheels spin, front wheels steer, `steering_wheel` turns, `celebrate()` fist pump (`carMotion.ts` `armRaise`, 1.3 s), `swingDoor()` (1.2 s). Body lean through `suspension.ts` `CAB_BODY`. Ground tilt, cabin furnishing (`cabin.ts`).                                                                                                          | Mechanics are good; keep them.                                                                                                                     |
| Remote cabs             | Baked per car × driver × tier; glass instanced (`takeGlass`).                                                                                                                                                                                                                                                                                                             | Driver gestures cannot play on rivals.                                                                                                             |
| Traffic                 | `vehicles.py` `Shape` variants: 1,384–1,628 tris (sedan, hatchback, van, estate, compact 1,456, blackcab 1,628, bus 1,120), baked by `bakeTinted` (`tint.ts:35`). Emissive is folded into vertex colour at ×0.5 (`tint.ts:55`). Wheels are baked and never spin.                                                                                                          | Silhouettes are generic and the bus is a box (`traffic-zoom`). Lamps don't glow or brake. About half the board budget is unused.                   |
| Player figure           | `PersonaFigure` (`render/persona/figure.ts`) on the character kit: body, 18 bones, one piece per slot, face parts with presets at full detail. The seated block of `characters.py` is gone. See [[Persona#Detail levels]].                                                                                                                                                |
| Pedestrians             | `characters.py:150`: 6 `Look`s, 388–508 tris, 2.06 m tall (`PASSENGER_HEIGHT`, `passengers.ts`). 0.4 m cube heads, slab hair, column legs, cube hands, 0.09 m slab shoes. Shirt tinted per instance.                                                                                                                                                                      | The faceless "Minecraft box" read (`corner-crowd`). About 18 % too tall against the 1.75 m board figure.                                           |
| Crowd rig and draw      | `people.ts` splits legs by triangle position. `figures.ts`: 5 instance layers per variant (body, two arms, legs, whole), so 30 layers and 6 shadow casters. Joints only at shoulder and hip (`FigurePose` = lift, armLeft, armRight, stride; `crowdMood.ts:29`). Near ≤ 45 m (`crowd.ts:66`), far = still whole figure, 160 people within 100 m (`worldView.ts:150-151`). | Systems (moods, walkers, dodges, cheer, hail, leap) are rich; keep them. The pose vocabulary is limited by having no elbows, knees, head or spine. |
| Passengers and boarding | `riderMotion.ts` arc and door side; `passengers.ts` seated figure (legs squashed to the hip, scale 0.8); `Riders` handoff.                                                                                                                                                                                                                                                | Timing and logic exist. The pose is a rigid star jump (`current-pickup`).                                                                          |
| Pipeline                | Blender scripts, `turntable.py`, `board_render.py`. Tripo boards for the whole kit already generated in `tools/art/tripo/out/` (bodies, 8 hair, 4 hats, 3 glasses, 7 tops, 5 bottoms, 4 shoes, bags, gloves, `face_features`, 10 vehicles).                                                                                                                               | Inputs are ready; nothing has been processed into game assets yet.                                                                                 |
| Quality profiles        | `quality.ts` has no character or crowd knobs. The crowd limit and LOD distances are the same on desktop, phone and low.                                                                                                                                                                                                                                                   | Needs per-profile tiers.                                                                                                                           |

## 3. Gap list

Impact and effort: H/M/L impact on the look; effort S (≤1 day), M (2–4 days), L (1–2 weeks), XL (>2 weeks).

| ID    | Gap                                                                                                                                                                                                                                                                                                                              | Evidence                                         | Impact  | Effort | Build/Tune           | Backlog      |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ | ------- | ------ | -------------------- | ------------ |
| VC-01 | Pedestrians have no faces that read: 3 cm geometry eyes, slit mouth, no brows, no expressions.                                                                                                                                                                                                                                   | corner-crowd, current-pickup vs character-driver | H       | M      | build                | P0-07, P1-11 |
| VC-02 | Cube heads and slab hair; no rounded faceted skull or hair-mass silhouettes.                                                                                                                                                                                                                                                     | corner-crowd                                     | H       | M      | build                | P0-07        |
| VC-03 | Proportions: figures 2.06 m against 1.75 m; head 1:5 but cubic; no neck or shoulder line; cube hands; 9 cm slab shoes; column legs.                                                                                                                                                                                              | corner-crowd, current-corner                     | H       | M      | build                | P0-07/09     |
| VC-04 | Clothing silhouettes: one torso box plus sleeve-coloured arm. No collars, jacket hems, cuffs, baggy trousers, skirts with flare or backpacks with depth.                                                                                                                                                                         | corner-crowd vs character-driver                 | H       | L      | build                | P1-11        |
| VC-05 | Variety: 6 variants, only the shirt is tinted. No hair, skin or outfit recombination.                                                                                                                                                                                                                                            | current-corner, traffic-zoom                     | M       | M      | build                | P0-09        |
| VC-06 | No skeleton: joints only at shoulder and hip, so no elbows, knees, head, spine or hand shapes. Every hero key pose is impossible. Partly addressed for the driver only: the persona figure has the 18-bone rig posed in code (seated, fist pump, shift-end head turn on the neck and head bones); there is no animation set yet. | current-pickup leap                              | H       | L      | build                | P0-08        |
| VC-07 | Driver is a 500-tri seated block, invisible at chase distance (red hat only); head too low and small.                                                                                                                                                                                                                            | pickup-zoom, current-traffic vs ny-downtown-rush | H       | M      | build                | P0-07        |
| VC-08 | Driver gesture vocabulary: only a fist pump on tips (`armRaise`). No arm resting out of the window while driving, no thumbs up on pickup, no fist on air, no hands on the wheel.                                                                                                                                                 | london-pickup, ny-downtown-rush, sf-big-air      | H       | M      | build                | P0-08        |
| VC-09 | Boarding leap is a rigid star (arms up, legs split) with no body pitch, knee drive, anticipation or seat landing.                                                                                                                                                                                                                | current-pickup vs london-pickup                  | H       | M      | build/tune           | P0-08        |
| VC-10 | Hail, cheer and scatter are arm-angle only: no hand-to-mouth call, no open-mouth face swap, no jump squash.                                                                                                                                                                                                                      | current captures vs sf-dropoff                   | M       | M      | tune (after VC-06)   | P0-08        |
| VC-11 | Seated passenger is a squashed standing mesh with no expression or reaction in the back seat.                                                                                                                                                                                                                                    | storyboard frame 4                               | M       | S      | build                | P0-08        |
| VC-12 | Cab bevels too narrow (0.01–0.04 m). Edges read as hard boxes; no light banding on bonnet, roof or boot. **Done 2026-12-06** (track K, T1): `CHAMFER` 0.07 m on the body masses in `cabbie.py`.                                                                                                                                  | pickup-zoom vs board 3/4 rear                    | H       | M      | tune                 | P0-05        |
| VC-13 | Rear lamps are flat pink rectangles with a grey reverse cube. No wraparound cluster, inner bright segment or housing. **Done 2026-12-06** (track K, T1): housing, outer `light_brake`, inner `light_tail_core`, reverse cell and wraparound side lamps.                                                                          | pickup-zoom vs board REAR                        | H       | S      | tune                 | P0-05        |
| VC-14 | Headlamps 16 × 14 cm with no square twin cluster or bezel; indicator too small. **Done 2026-12-06** (track K, T1): twin 0.17 m square lamps with chrome bezels, amber indicators.                                                                                                                                                | board FRONT (cab front not in any capture)       | M       | S      | tune                 | P0-05        |
| VC-15 | Wheels and tyres slightly small and thin (r 0.40, w 0.28 against about r 0.46, w 0.32); no sidewall chamfer; hub not dark. **Done 2026-12-06** (track K, T1): `WHEEL_RADIUS` 0.45, `TYRE_WIDTH` 0.32, sidewall chamfer.                                                                                                          | pickup-zoom vs board WHEELS                      | M       | S      | tune                 | P0-05        |
| VC-16 | Checker coverage: rear quarter and door only. The board runs a two-row band along the full length and across the boot lid. **Done 2026-12-06** (track K, T9): two-row band along the belt and across the boot lid, drawn as a livery texture.                                                                                    | pickup-zoom vs sf-dropoff                        | M       | S      | tune                 | P0-05        |
| VC-17 | Glass reads as absent: 16 % opacity, no sheen. The interior shows as an open tub. Still open 2026-12-06: track K left the glass and the door pane alone.                                                                                                                                                                         | pickup-zoom                                      | H       | S      | tune                 | P0-05, P0-02 |
| VC-18 | Open door is a flat paint slab: no window frame, glass or inner card. Still open 2026-12-06: no door frame, glass or inner card yet.                                                                                                                                                                                             | pickup-zoom vs london-pickup                     | M       | S      | build                | P0-05/06     |
| VC-19 | Wing mirrors are trim nubs (`cabbie.py:274`); the board has a large mirror head on a stalk. **Done 2026-12-06** (track K, T1): `mirrors_0` is a head on a stalk.                                                                                                                                                                 | board vs pickup-zoom                             | L       | S      | tune                 | P0-05        |
| VC-20 | No authored UVs or neutral atlas on the cab (client projects UVs, `car.ts:281`); no panel-line, grille or lamp texture detail. **Partly done 2026-12-06** (track K, T9): authored atlas and decal UVs (`unwrap` in `cabbie.py`); panel-line, grille and lamp texture detail still open.                                          | board DETAILS                                    | M       | M      | build                | P0-05        |
| VC-21 | Paint response: the board's hot chamfer highlights are missing. Docs disagree on the paint values (Graphics Gap: roughness 0.18 and metalness 0.2; `car.ts:69` and Art Direction: 0.37 and 0.12).                                                                                                                                | pickup-zoom                                      | M       | S      | tune (with Lighting) | P0-02        |
| VC-22 | Traffic lamps don't emit (folded into vertex colour ×0.5, `tint.ts:55`) and don't react to braking. **Done** (T7): `glow` is a vertex attribute written by `bakeTinted` (`render/models/tint.ts`), and `TrafficBrakes` (`render/trafficBrake.ts`) sets the brake flag per car.                                                   | traffic-zoom (blue sedan rear)                   | M       | S      | build                | P1-10        |
| VC-23 | Traffic cars at 1.4–1.6k tris lack chamfers, lamp clusters and wheel chunk; models share one generic profile. **Done 2026-12-07** (traffic roster, T8): each car has its own `Car` spec in `TRAFFIC` (`tools/art/vehicles.py`), 2,004–2,152 tris with chamfers, lamp clusters and wheel nodes.                                   | traffic-zoom, current-traffic                    | M       | L      | build                | P1-09        |
| VC-24 | Bus is a 1,120-tri box: black window bands, no panes, roof radius, cream band or readable wheels. **Done 2026-12-07** (traffic roster, T8): 2,424 tris with a rounded roof, panes, cream band, emissive blind and wheel wells. The open rear platform is not modelled.                                                           | traffic-zoom vs london-pickup                    | H       | M      | build                | P1-09        |
| VC-25 | Traffic wheels never spin (baked) and front wheels never steer, so close traffic looks like it slides. **Done 2026-12-07** (traffic roster, T8): within 40 m (25 m on low) one instanced layer spins and steers the wheels of up to 24 cars, and their baked wheels are hidden.                                                  | current-traffic                                  | L       | M      | build                | P1-10        |
| VC-26 | Remote rival cabs cannot show driver gestures (baked).                                                                                                                                                                                                                                                                           | —                                                | L       | M      | build                | P1-14        |
| VC-27 | No crowd LOD or quality knobs per profile (`quality.ts` has none; the 160-person limit and 45 m near distance are fixed).                                                                                                                                                                                                        | code                                             | M       | S      | build                | P0-09, P0-21 |
| VC-28 | Draw-call cost: 5 layers per variant across 6 variants, so 30 draws plus shadows for 6 looks. Adding variety on this scheme multiplies calls.                                                                                                                                                                                    | Client.md Busy scene                             | M       | M      | build                | P0-09        |
| VC-29 | Character texture path: no UVs on characters, no character atlas, no face decal layer, and no KTX2 for characters (`tools/art/ktx2.sh` exists).                                                                                                                                                                                  | GLB scan                                         | H       | M      | build                | P0-07        |
| VC-30 | Tri budgets: no hero character budget. `DRIVER_BUDGET 900` (`characters.py:19`) disagrees with the docs' "—" and the 500 shipped. No far-crowd budget.                                                                                                                                                                           | code, docs                                       | L       | S      | tune (docs)          | P1-20        |
| VC-31 | SF cable car and NY box truck are missing (P2 cities).                                                                                                                                                                                                                                                                           | env-sf, env-ny                                   | L (now) | M each | build                | P2-02/03     |
| VC-32 | Optional original cab livery (flash decals) and cosmetic decal slots: decals need UVs.                                                                                                                                                                                                                                           | board                                            | L       | S      | build (after VC-20)  | P1-09        |

## 4. Implementation tasks (ordered)

The order follows the three P0 photo targets: cab at the corner shop, boarding at Westminster, traffic on the bridge. Characters are the biggest gap with the longest lead, so T2 starts alongside T1.

### T1. Cab finish pass (VC-12 to VC-19, VC-21). Tune, about 4 days

**Status, done 2026-12-06 (track K):** chamfers, wheels, rear cluster, front lamps, checker band, mirrors and the parts split ([[Cab Customisation]]). **Open:** the door frame, glass pane and inner card (VC-18), the glass sheen (VC-17) and the paint values (VC-21).

- **What:** edit `tools/art/cabbie.py` and keep the node contract.
  - Chamfer the body masses at 0.06–0.08 m (side profile, bonnet, boot, roof `:206`).
  - Wheels: `WHEEL_RADIUS` 0.45 and `TYRE_WIDTH` 0.32, with a sidewall chamfer and a dark hub. Re-check `ARCH`/`FLARE` and `cabMounts.ts` `WHEEL_RADIUS`; axles are read from the nodes.
  - Rear cluster: a `trim` housing, outer `light_brake`, an always-on inner `light_tail_core`, and a white reverse cell. This replaces the client reverse cubes (`car.ts:513`).
  - Front: twin 0.18 m square lamps with chrome bezels, and amber indicators.
  - Checker: a full-length two-row band plus the boot lid.
  - `door_l`: frame, `glass` pane and `interior` card.
  - Mirrors: a head on a stalk.
- **Glass** (`car.ts:81`): add a fresnel sheen and a diagonal-streak gradient (64² texture). Opacity 0.16 face-on, about 0.35 at grazing angles.
- **Paint:** set the values with Lighting (P0-02) and fix the doc drift.
- **Budget:** ≤ 6,000 tris (now 5,406). Remove hidden underside and interior faces to make room.
- **Accept:**
  - `pickup` preset (fov 20) and `corner`: four value bands on the boot and roof, tails glowing while idle, glass visible with the passenger readable through it, a framed open door.
  - `board_render.py` side by side with `tools/art/tripo/out/cabbie/board.png`.
- **Low:** the same geometry; the halo sprites carry the glow without bloom.
- **Deps:** Lighting (paint and environment), Tech Art (P0-06: pivots, mounts, collision extents stay 4.5 × 1.8).

### T2. Character pipeline spike (VC-06, VC-29, VC-30). Build, about 5 days

- **What:** one figure end to end, in a new `tools/art/character_kit.py`.
  1. Clean up the Tripo `body_base_male` (input in `tools/art/tripo/out/`) to 1.75 m: head about 0.33 m, hands 1.3×, feet 1.2×.
  2. Decimate. Unwrap onto a 1024² **character atlas** with a **face UV island** on the head.
  3. Script an 18-bone armature: root, hips, spine, chest, neck, head, and per side upper arm, forearm, hand, thigh, shin, foot.
  4. Weight rigid per segment, blending only at elbows, knees and the neck. This suits faceted shapes and avoids candy-wrapping.
  5. Mitten hand with a separate thumb. Fist, thumbs-up and point as shape keys.
  6. Export glTF with skin and actions through `common.py` `export()` budget checks.
- **Tiers to adopt** (record them in [[Art Direction]] and [[Vehicles and Characters]]):

| Tier             | Who                                                           | Tris                                   | Rig and animation                                               | Textures                                            | Draws                      |
| ---------------- | ------------------------------------------------------------- | -------------------------------------- | --------------------------------------------------------------- | --------------------------------------------------- | -------------------------- |
| H0 hero          | own driver, active fare (leap and seat), garage, HUD portrait | ≤ 3,200; LOD1 ≤ 1,600 on phone and low | `SkinnedMesh`, 18 bones, `AnimationMixer`, hand and face swaps  | atlas 1024² (512² phone, 256² low), face sheet 512² | 1 + 1 shadow each          |
| H1 rival drivers | remote cabs                                                   | ≤ 1,600                                | 3–4 baked morph poses                                           | shared atlas                                        | instanced per look         |
| C1 near crowd    | ≤ 45 m desktop, 30 m phone, 20 m low                          | ≤ 600 assembled                        | pose morph targets via `InstancedMesh.setMorphAt` (three 0.187) | shared atlas, face cell per instance                | 1 + 1 shadow per variant   |
| C2 far crowd     | to 100 m desktop, 70 m phone, 50 m low                        | ≤ 200                                  | 2 frozen poses (idle, cheer)                                    | atlas mip, blank face                               | 1 per variant, blob shadow |

- **Accept:**
  - The turntable matches `character-driver.png` views.
  - Thumbs up shows no elbow collapse.
  - Hero cost is measured in `window.__taxiworld.stats()`.
- **Deps:** Tech Art (morph-instancing and shadow spike), Rendering (KTX2 via `tools/art/ktx2.sh`).

### T3. Face decals (VC-01). Build, about 3 days, after T2

- **Sheet:** cut `tools/art/tripo/out/face_features/board.png` into a 512² sheet, 8 × 8 cells of 64². Each cell is a whole expression: neutral, excited, wink, surprised, determined, laugh, scared, cheer, plus a blank C2 cell. Sunglasses stay geometry.
- **Shader:** `tintMaterial` (`tint.ts:19`) offsets the face island UV by a per-instance `InstancedBufferAttribute`. Heroes use a uniform driven by clip face tracks.
- **Accept:** `corner-crowd` (fov 16) shows brows and eyes on every face. On phone at 20 m the eyes read as two marks.

### T4. Character kit production (VC-02 to VC-05). Build, about 3 weeks, after T2 and T3 sign-off

- **Pieces:** fit the generated Tripo pieces to `body_base_*`: 8 hair, 4 hats, 3 glasses, 7 tops (one of them the jacket that five skins share) with collars, hems and cuffs, 5 bottoms, 4 shoes, bags and gloves.
- **C1 piece budgets:** body 300, hair 80, top 100, bottom 70, shoes 30, accessory 20. H0 gets about 5×.
- **Presets:** assemble them in a script table, like `LOOKS` (`characters.py:98`): the `driver` board, 4 `driver_outfit_*` boards, 6 `ped_*` boards, and 6–10 crowd mixes.
- **Tints:** the existing `tint` attribute covers the top. Add a second mask for trousers.
- **Jackets:** the five jackets are one model with a painted skin each ([[Model Delivery#Painted skins]]); no garment boards are needed for the carried-over tops.
- **Accept:**
  - The player figure, hailing fare and bystander are identifiable at a glance in the pickup preset and on phone.
  - A 64 px black silhouette test separates at least 8 mixes.
- **Low:** 6 variants, C2 beyond 20 m, no crowd shadows.

### T5. Crowd renderer migration (VC-27, VC-28). Build, about 1 week, with Tech Art

- **Renderer:** replace the 5-layer split (`figures.ts`, `people.ts` `splitLegs` and `pedestrianParts`, removed entirely) with one `InstancedMesh` per variant carrying pose morph targets baked from the T6 rig: idle, walk contact L and R, walk pass, hail, call, cheer, leap, scatter, chat.
- **Poses:** `figurePose` (`crowdMood.ts:384`) keeps its moods and outputs weights. Stride becomes an L/R contact blend; lift stays a transform.
- **Quality profile:** add `crowd: { near, far, limit, variants }` to `QualityProfile` (`quality.ts`), feeding `crowdLod` (`crowd.ts:97`) and `Walkers` (`worldView.ts:264`). Limits: 160 desktop, 100 phone, 60 low.
- **Budget:** about 12 variants come to about 36 draws (C1, C1 shadow, C2). Today it is 30 layers plus 6 casters, so this doubles variety at the same cost.
- **Accept:**
  - The busy scene stays ≤ today's 141–155 calls.
  - The stride still matches ground speed.
  - `crowdMood.test.ts` and `walkers.test.ts` are adapted and green.
- **Fallback:** vertex animation textures ([[Graphics Gap]] step 4). No new dependency either way.

### T6. Hero animation set (VC-06, VC-08 to VC-11). Build, about 1.5 weeks, after T2

Blender actions on the T2 rig, played by an `AnimationMixer` on H0 only. Each clip has a face track.

| Clip                      | Trigger          | Notes                                                                                                  |
| ------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------ |
| `drive_idle`              | default          | hands on the wheel; blend 3 baked steer poses using the existing `STEERING_TURN`                       |
| `drive_arm_out`           | cruising         | forearm on the sill, hand out of the window                                                            |
| `thumbs_up`               | pickup           | new beat                                                                                               |
| `fist_out`                | tip and air      | replaces `armRaise` (`carMotion.ts`)                                                                   |
| `celebrate_seat`          | drop-off         | —                                                                                                      |
| `hail`, `call`            | waiting fare     | —                                                                                                      |
| `run_to_cab`              | pickup           | —                                                                                                      |
| `leap_board`, `leap_exit` | pickup, drop-off | 0.08 s anticipation squat; knee drive; torso pitched along the `riderArc` tangent; seat-contact squash |
| `seated_ride`             | carrying         | with `excited` and `scared` additive reactions                                                         |
| `cheer`                   | kerb             | —                                                                                                      |

- **Code:**
  - `PersonaFigure` (`render/persona/figure.ts`) poses in code (`pose.ts`). It has no `play(gesture)` yet.
  - `CarRig.celebrate()` raises the figure's arm (`fist_r`, with `cheer` at full detail); add a pickup hook for `thumbs_up`.
  - The own cab's seated passenger becomes H0, replacing `seatedGeometry` (`passengers.ts`). Rivals use a C1 seated pose.
- **Driver visibility:** the head and shoulders clear the belt by ≥ 0.25 m (now about 0.15 m). Re-check the cockpit camera (`EYE_ABOVE_SEAT`, `cabMounts.ts`).
- **Accept:**
  - The pickup preset reads like london-pickup: thumbs up and leap, feet on the sill, no clipping through the door.
  - No snapping at slowed playback (0.15 s crossfades).
  - In the chase view at 60 km/h, the arm and face are visible.
- **Phone and low:** LOD1 mesh. The mixer runs at 30 Hz beyond 25 m.
- **Deps:** Gameplay hooks, Camera (P0-03 staging), Audio barks synced to expressions.

### T7. Traffic emissive and brake (VC-22). Build, about 1 day, anytime

**Status, done:** `glow` and braking, see VC-22.

- **What:** in `bakeTinted`, write a `glow` attribute for `light_*` and `sign_*` instead of folding emissive into colour (`tint.ts:55`). `tintMaterial` adds `emissive = vColor * glow`. Add a per-instance brake attribute from the traffic simulation.
- **Accept:** in `traffic-zoom` the sedan's tails glow and flare when it slows.
- **Low:** emissive without bloom.

### T8. Traffic roster rebuild (VC-23 to VC-25). Build, about 2.5 weeks, after T1

**Status, done 2026-12-07 (traffic roster):** seven shapes and the double-decker in `vehicles.py`, the vehicle atlas at 512² and 256² (KTX2), and the instanced wheel layer. In the traffic preset on the homelab GPU, bus, saloon and hatchback are told apart at 64 px in greyscale, and near wheels are seen turning in a live drive. **Open:** front-wheel steer is covered by unit tests but was not clearly seen in a capture, nothing has run on a real phone, and the bus's open rear platform is not modelled. See [[Vehicles and Characters#Traffic]].

- **Models:** rebuild the 7 `vehicles.py` shapes against their boards using T1's chamfer, lamp and wheel functions. Cars get 2,000–2,400 tris. The double-decker gets ≤ 2,900: pane rows, rounded roof, cream band, emissive blind, readable arches.
- **Atlas:** a shared 512² vehicle atlas on UV0 (the P1-09 vehicle atlas; the tint path needs to accept a map).
- **Wheels:** wheels within 40 m are drawn from one instanced wheel layer that spins and steers. Beyond 40 m they stay baked.
- **Accept:**
  - Bus, saloon and hatch are distinct at 64 px in greyscale in the traffic preset.
  - Near wheels turn.
  - The busy-scene triangle count grows by ≤ 40k.
- **Low:** wheel layer within 25 m only.

### T9. Cab atlas and decals (VC-20, VC-32). Build, about 4 days, after T1

**Status, done 2026-12-06 (track K):** the checker is a livery texture, not geometry, with decal UVs and a decal livery for cosmetics. **Open:** panel-line, grille and lens detail, the 512²/256² KTX2 tiers.

- **What:** unwrap the cab onto a 1024² neutral atlas: panel lines, grille, lenses, and a checker texture that replaces checker geometry (saves about 600 tris). Paint and decal masks go in its channels. Add an optional original livery slot for cosmetics.
- **Accept:** own and remote cabs show identical detail, and paint swaps keep the panel lines.
- **Profiles:** 512² on phone, 256² on low, KTX2.

### T10. Rival driver gestures (VC-26). About 3 days, after T5 and T6

- **What:** stop baking drivers into remote cab geometry. Draw them as H1 instanced morph figures on the lean matrix, as `SeatedPassengers` does.
- **Accept:** a staged rival's fist is visible in the traffic preset.

### T11. P2 vehicles (VC-31). About 1 week each, at the start of P2-02/03

- SF cable car (≤ 3,000 tris, riders in a C1 `ride_hang` pose).
- NY box truck and NY city bus.
- Start only after London P0 passes.

### T12. Documentation (with each task)

- Update [[Vehicles and Characters]]: contract, tiers, clips, morph names, face sheet.
- Update [[Art Direction]] budgets and [[Client]] (Busy scene, Models).
- Resolve the drift: paint values, `DRIVER_BUDGET`, Tripo vs Blender for the cab, "Hackney Classic" vs the sedan model.

## 5. Risks and open questions

1. **Cab route: Tripo or Blender?** [[Tripo Queue]] says the cab goes to Tripo (decided 2026-12-03). [[Tripo Reference Boards]] says hard-surface stays in Blender, and the current Blender cab already matches the board silhouette.
   - **Recommendation:** keep `cabbie.py` as the source (named nodes, door hinge, open cabin, collision fit) and use Tripo output only as a texture and proportion reference. A Tripo mesh means redoing the node split, the cabin and the door for every revision.
   - **Decision needed.**
2. **"Hackney Classic" vs sedan.** The roster name and P0-05 say Hackney, but the model and the board are a three-box sedan. The Hackney silhouette lives on the `blackcab` traffic model. Which one is the London hero?
3. **Instanced morph and shadows on phones.** `setMorphAt` relies on a morph texture. Shadow-pass support and WebGL2 texture limits on older iOS need a 1-day spike before T5. VAT is the fallback; no new dependency either way.
4. **Hero skinned cost.** Two to four `SkinnedMesh` at 3.2k tris is cheap on GPU, but the `AnimationMixer` CPU cost and the shader variant warm-up (P1-19) need measuring on a phone. Remote players' drivers stay instanced (T10).
5. **Pedestrian height change** (2.06 m to about 1.75–1.8 m). This touches `PASSENGER_HEIGHT`, `PASSENGER_HIP` and `PASSENGER_SHOULDER` (`passengers.ts`), `SHOULDER_HEIGHT` (`people.ts`), dodge footprints and pickup ring scale, and it changes the perceived scale of the cab. Confirm it with Level and Camera.
6. **Face readability vs style.** Big painted eyes at phone distance can turn noisy at mip levels. Plan an expression-free "blob face" cell for C2 and for the low profile.
7. **The 36-piece kit is large.** Approve the T2 single figure and 6 crowd mixes for P0. Defer the rest of the kit to P1-11.
8. **Optional livery** (flash decals): this is a design choice. Original work only, with no brand text.
