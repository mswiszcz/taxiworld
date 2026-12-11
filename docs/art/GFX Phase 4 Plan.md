---
title: GFX Phase 4 Plan
tags:
  - art
  - rendering
  - characters
  - vehicles
  - camera
  - plan
date: 2026-12-10
status: in progress
---

# GFX Phase 4 Plan — Hero Cab, Characters & Arcade Framing

Phases 1–3 upgraded the world lighting, static shadows, shopfronts, trees, parks, and Thames riverfront. Comparing our latest captures ([pickup-desktop.png](file:///Users/mswiszcz/Labs/Taxiworld/tools/art/captures/gfx-p3c-r1/base/base/pickup-desktop.png), [corner-desktop.png](file:///Users/mswiszcz/Labs/Taxiworld/tools/art/captures/gfx-p3c-r1/base/base/corner-desktop.png), [live-cruise.png](file:///Users/mswiszcz/Labs/Taxiworld/tools/art/captures/gfx-p3c-r1/shots/shots/live-cruise.png)) against the GDD concept frames ([london-pickup.png](file:///Users/mswiszcz/Labs/Taxiworld/docs/gdd/reference/london-pickup.png), [ny-downtown-rush.png](file:///Users/mswiszcz/Labs/Taxiworld/docs/gdd/reference/ny-downtown-rush.png), [sf-big-air.png](file:///Users/mswiszcz/Labs/Taxiworld/docs/gdd/reference/sf-big-air.png), [sf-dropoff.png](file:///Users/mswiszcz/Labs/Taxiworld/docs/gdd/reference/sf-dropoff.png)) and asset boards ([vehicle-taxi-driver.png](file:///Users/mswiszcz/Labs/Taxiworld/docs/gdd/reference/boards/vehicle-taxi-driver.png), [character-driver.png](file:///Users/mswiszcz/Labs/Taxiworld/docs/gdd/reference/boards/character-driver.png)), the **hero subject right in the center of the frame** is now the main remaining gap.

Related docs: [[GFX Overhaul]], [[Art Direction]], [[GFX Phase 3 Plan]], [[Vehicles and Characters]], [[Low-Poly Fidelity Plan]], [[UI and VFX]].

---

## Why Phase 4 Matters

Three things still separate live gameplay from our key art:

1. **Jumping fares & pedestrians read as thin mannequins:** Crowd characters (`ped_*.glb`) look tall and slender with small bare heads, receive no building shadows or hero sky rim (`crowdMaterial.ts`), and lack bold hair, accessory, and jump silhouettes ([london-pickup.png](file:///Users/mswiszcz/Labs/Taxiworld/docs/gdd/reference/london-pickup.png)).
2. **Default hero cab (`cabbie`) feels flat at rear & door-open views:** Compared to [vehicle-taxi-driver.png](file:///Users/mswiszcz/Labs/Taxiworld/docs/gdd/reference/boards/vehicle-taxi-driver.png), `cabbie` has thin flush taillights, a narrow rear bumper/stance, a **pitch-black interior slab when swinging the rear door open** (`pickup-desktop.png`), and a driver barely legible through the cabin glass.
3. **Polite, high chase camera framing:** The default camera (`CHASE_FRAMINGS.close` at `height: 3.2`, `distance: 9`, `BASE_FOV: 50°`) looks downward at empty road instead of putting the taxi large and low while letting landmarks and sky own the upper 60% of the screen like [ny-downtown-rush.png](file:///Users/mswiszcz/Labs/Taxiworld/docs/gdd/reference/ny-downtown-rush.png) and [sf-dropoff.png](file:///Users/mswiszcz/Labs/Taxiworld/docs/gdd/reference/sf-dropoff.png).

---

## Keeping Poki Triangle Budget Flat

Every milestone in Phase 4 holds scene triangles flat (`+0` to neutral) on `low`, `phone`, and `desktop`:

| Phase 4 Change                                      | `low` (Poki Chromebooks / budget phones)      | `phone` (mid mobile)             | `desktop` (PC / Mac)             | Triangle Impact |
| --------------------------------------------------- | --------------------------------------------- | -------------------------------- | -------------------------------- | --------------- |
| Dynamic arcade chase camera & framing               | Lower/closer hero framing, `3°–4°` roll       | Same                             | Same                             | **+0 tris**     |
| Crowd shader (`wrap`, `heroRim`, `ao`, shadows)     | Wrap + rim lighting on existing crowd meshes  | + static building shadows        | + static building shadows        | **+0 tris**     |
| Chunky toy-hero crowd proportions (`pack_crowd.py`) | Re-proportioned meshes inside existing budget | Same                             | Same                             | **+0 tris**     |
| Hero `cabbie` door inner frame, taillights & driver | Re-proportioned geometry inside cab budget    | + expressive driver reaction arm | + expressive driver reaction arm | **neutral**     |

---

## Suggested Order of Work (3 Milestones)

### 1. Milestone 4A — Dynamic Arcade Camera & Crowd Lighting Quick-Win _(Done & GPU-verified — `tools/art/captures/gfx-p4a-r1/`, `+0` tris, zero Blender)_

- **Light & ground every pedestrian and jumping passenger (`client/src/render/models/people.ts`, `client/src/render/models/crowdMaterial.ts`):**
  - Updated `TOP_HEX` in [people.ts](file:///Users/mswiszcz/Labs/Taxiworld/client/src/render/models/people.ts) to vibrant arcade hues (`#F06449`, `#3B9AE8`, `#F06292`, `#34B872`, `#F5C73B`, `#9B6CE8`, `#E03E42`, `#F2F4F8`, `#1FB8B0`, `#49628A`, `#FF852B`), and added the `"ao"` vertex attribute reading baked `_ao` when present or foot-to-waist ground-contact AO (`0.78 + 0.22 * clamp(y / 0.65, 0, 1)`).
  - Wired `withVertexAo` ([vertexAo.ts](file:///Users/mswiszcz/Labs/Taxiworld/client/src/render/vertexAo.ts)), `withStylizedWrap` + `withHeroRim` ([stylizedLighting.ts](file:///Users/mswiszcz/Labs/Taxiworld/client/src/render/stylizedLighting.ts)), and `applySharedStaticShadowMaterial` ([staticShadow.ts](file:///Users/mswiszcz/Labs/Taxiworld/client/src/render/staticShadow.ts)) onto `crowdMaterial` so figures stop floating brightly in street shade and pick up sky rim separation cleanly.
- **Hero-first chase framing (`client/src/game/framings.ts`, `client/src/render/chaseCamera.ts`):**
  - Tuned `CHASE_FRAMINGS.close` ([framings.ts](file:///Users/mswiszcz/Labs/Taxiworld/client/src/game/framings.ts)) to closer, lower arcade framing (`distance: 7.6`, `lag: 1.1`, `height: 2.65`, `airHeight: 1.9`, `lookAhead: 12`, `lookHeight: 1.35`) and widened [chaseCamera.ts](file:///Users/mswiszcz/Labs/Taxiworld/client/src/render/chaseCamera.ts) dynamics (`BASE_FOV: 56`, `MAX_FOV: 64`, `KICK_FOV: 11`, `ROLL_PER_ACCEL: 0.005`, exported `MAX_ROLL: 4°`) so the taxi reads large in the lower third while Big Ben, shopfronts, and sky command the upper screen.
  - Kept reduced-motion (`prefers-reduced-motion: reduce`) guards and existing boom collision tests green.
- **Verified AMD Vulkan GPU captures (`tools/art/captures/gfx-p4a-r1/`):**
  - `corner-desktop`: `1,349,416` tris / `198` calls / `1.13 ms` scene GPU (down from `1,428,751` tris); `corner-low`: `494,329` tris / `114` calls / `0.54 ms` scene GPU (down from `520,660` tris).
  - `pickup-desktop`: `1,279,734` tris / `200` calls / `0.99 ms` scene GPU (down from `1,329,262` tris); `pickup-low`: `536,395` tris / `117` calls / `0.48 ms` scene GPU (down from `558,002` tris).
  - `traffic-desktop`: `1,376,548` tris / `196` calls / `1.03 ms` scene GPU; `traffic-low`: `524,854` tris / `122` calls / `0.44 ms` scene GPU.
  - `air-desktop`: `1,448,416` tris / `195` calls / `1.03 ms` scene GPU; `air-low`: `517,998` tris / `111` calls / `0.40 ms` scene GPU.
  - Live First Shift drive (`live-cruise.png` 68 mph, `live-drift.png` 52 mph, `live-boost.png` 84–85 mph): `0` console/WebGL errors.

### 2. Milestone 4B — Blocky Toy-Hero Modular Pedestrians _(Done & GPU-verified — `tools/art/captures/gfx-p4b-r2/`, sculpted original `bpy`/`bmesh` from scratch)_

- **Original blocky toy-hero modular parts (`tools/art/toy_crowd.py` + `npm run art:crowd`):**
  - Replaced all 24 legacy Poly Pro crowd GLBs (`ped_*_{man,woman}*.glb`) with 16 original sculpted low-poly `bmesh` modular parts × 2 LODs (`32` GLBs: `ped_body`, 5 tops `ped_top_{tee,jacket,backpack,hoodie,tank}`, 4 bottoms `ped_bottom_{jeans,shorts,skirt,cargos}`, and 6 headwear/hair styles `ped_head_{spiky,cap,bob,beanie,parted,bun}`) sharing the 18-bone `TOY_CANON` skeleton (`hips = 0.78`, `upper_arm = 1.215`), Cycles vertex AO (`_ao`), and linear glTF `COLOR_0` vertex colours.
  - Iterated across 3 local Blender full-body + two-half portrait/shoe close-up rounds (`toy_crowd_sheet_p2_r{1..3}.png`, `toy_crowd_closeup_p2_r{1..3}.png`) and `inspect_model.py` diagnostics against Nano Banana orthographic turnaround and wardrobe kit sheets (`ped_hero_turnaround.jpg`, `ped_modular_kit_sheet.jpg`): 5-ring tapered-jaw head, catchlight eyes, arched brows, warm smile, 6-sided sculpted limbs/arms, 4-ring V-tapered athletic torsos, open bomber jacket panels clearing tucked inner tee, watertight sloped sneaker/boot lofts on 8-sided chamfered midsoles, stepped knit beanie cuff, domed cap, and A-line bob. Near parts range `84–356` tris (worst-case assembled near pedestrian `1,128 <= 1,150` tris, ~`1,000` tris avg); `art:rig-audit` passes at `max_ratio 1.000–1.340 <= 2.200`, `art:check`, and `art:audit`.
- **Client modular randomization & rendering (`library.ts`, `crowdMaterial.ts`, `crowdRig.ts`, `people.ts`, `figures.ts`, `passengers.ts`, `eventCrowd.ts`, `crowdMotion.ts`):**
  - Enabled `vertexColors: true` without texture atlas dependency on `crowdMaterial.ts`, baked the shared single skeleton in `crowdRig.ts`, added `HEADWEAR_HEX` and `PEDESTRIAN_VARIANTS = 120` (`5 tops × 4 bottoms × 6 headwear`) in `people.ts`, and batched all 4 modular parts cleanly in `Figures`, `SeatedPassengers`, `passengerFigure`, and `EventCrowd` (mapping `variant = 2` to `ped_top_backpack + ped_bottom_jeans + ped_head_spiky` for the `pickup` showcase).
- **Verified AMD Vulkan GPU captures (`tools/art/captures/gfx-p4b-r2/`):**
  - `corner-desktop`: `1,375,216` tris / `227` calls / `1.13 ms` scene GPU; `corner-low`: `507,318` tris / `122` calls / `0.56 ms` scene GPU (still below Phase 3 `1,428,751` / `520,660` baselines).
  - `pickup-desktop`: `1,303,471` tris / `220` calls / `0.99 ms` scene GPU; `pickup-low`: `551,970` tris / `124` calls / `0.49 ms` scene GPU.
  - `traffic-desktop`: `1,394,170` tris / `204` calls / `1.04 ms` scene GPU; `traffic-low`: `533,893` tris / `128` calls / `0.45 ms` scene GPU.
  - `air-desktop`: `1,462,551` tris / `215` calls / `1.02 ms` scene GPU; `air-low`: `535,749` tris / `117` calls / `0.40 ms` scene GPU.
  - Live First Shift drive (`live-cruise.png` 91 mph, `live-drift.png` 29 mph, `live-boost.png` 81 mph): `0` console/WebGL errors.
- **Milestone 4B follow-up — Crafted Toy Arcade (Target A) 3D modular faces, tapered V-jaw, bangs, glasses & beard _(Done & GPU-verified — `tools/art/captures/ped-faces-3d-r2/`)_:**
  - Locked **Crafted Toy Arcade (Target A)** in `docs/art/Art Direction.md` and `.agents/skills/3d-asset-pipeline/SKILL.md`: tapered V-jaw heads (`height:width ≈ 1.3`), sculpted 3D polygon expression overlays (`ped_face_{grin,smirk,excited,impatient,surprised,laugh}` + `_far`), no 2D face decals, no white square pixel-dot eyes, swept hair bangs under headwear, structural variety (`ped_head_beard` + hollow open-framed glasses on `ped_head_parted`), and Target B (`character-driver.png`) reserved for close-up hero driver UI/garage views.
  - Rebuilt `46` crowd GLBs (`ped_body` + `6` faces + `5` tops + `4` bottoms + `7` headwears × `2` LODs; `PEDESTRIAN_VARIANTS = 140`) in [toy_crowd.py](file:///Users/mswiszcz/Labs/Taxiworld/tools/art/toy_crowd.py) and wired `CROWD_FACES`, `PASSENGER_FACE`, mood-reactive crowd expressions (`worldView.ts`), and `ped_head_beard` (`library.ts`, `people.ts`, `figures.ts`, `passengers.ts`, `eventCrowd.ts`).
  - **Verified AMD Vulkan GPU captures (`tools/art/captures/ped-faces-3d-r2/`):** `corner-desktop`: `1,376,588` tris / `239` calls / `1.14 ms`; `corner-low`: `508,742` tris / `129` calls / `0.55 ms`; `pickup-desktop`: `1,306,009` tris / `233` calls / `1.00 ms`; `pickup-low`: `554,424` tris / `131` calls / `0.49 ms`; `traffic-desktop`: `1,394,530` tris / `210` calls / `1.04 ms`; `air-desktop`: `1,470,605` tris / `236` calls / `1.04 ms`; `LIVE_ERRORS: 0`.

### 3. Milestone 4C — Hero Cab (`cabbie`) Silhouette, Open Door & Expressive Driver _(neutral tris)_

- **Milestone 4C — Crafted Toy Low-Poly 12-Cab Sculpting Overhaul v2 _(Done — all 12 GLBs sculpted in multi-station 3D `bpy`/`bmesh`)_:**
  - Replaced the flat 2D slab extruder with a true 3D multi-station sculpting engine (`tools/art/cabs/sculpt.py`, `tools/art/cabs/sculpt_cabs.py`) and reworked the 3-wheel `tools/art/cabs/tuktuk.py` directly against `docs/gdd/reference/boards/cabs/*.png`: continuous plan-view nose/tail taper, aerodynamic fascia lean, tucked rockers, 45° upper shoulder tumblehome, crowned hoods and bevelled dome roofs, outward-wound arched fenders with opaque wheelhouses, chamfered-corner gasketed glass panes, sculpted hinged `+Y` `door_l`, curved wraparound bumpers, and bespoke archetype fascias (arched Hackney grille on `cabbie`, sealed wedge nose + cyan EV accents + C-hook rear lightbar on `ecar`, rally fogs + flares on `hatch`, quad muscle mask + bonnet scoop on `roadster`, 80s 4-slat grille + deck wing on `cruiser`, angled-trapezoid dark sports rollbar on `cabrio`, pediment Pantheon grille + hood ornament + champagne bumpers on `limo`, lifted 7-slot grille + A-frame bullbar + skid plate + 4-spotlight bed rollbar on `pickup`, cream roof/rails + 6 milk crates on `float`, open step-through footwell on `cart`, clean high-roof transit panel van with twin rear barn windows on `icecream`, and charcoal curved faceted soft-top canopy + jutting yellow front mudguard on 3-wheel `tuktuk`).
  - Reduced every cab well below budget (`3,460–5,748` default tris / `5,708–8,124` heaviest-kit tris, `299–347 KB` per GLB vs `6,500 / 8,500` caps) with zero red backfaces in Blender `art:inspect` Panel 5, zero `art:audit` / `art:check` issues, `188/188` `intake_test.py`, and `569/569` cab/art Vitest assertions (`car.test.ts`, `cabin.test.ts`, `showroomShots.test.ts`, `cabSize.test.ts`, `cabEffects.anchors.test.ts`, `meshAudit.test.ts`, `check.test.ts`).

---

### How We Verify Each Milestone

- Follow `.agents/skills/3d-asset-pipeline/SKILL.md` for all cab and character GLB changes (`art:check`, `art:audit`, `art:rig-audit`, `art:inspect`, `art:inspect:game`).
- Run `npm run typecheck`, `npm run build -w client`, and targeted Vitest suites (`chaseCamera`, `crowdMaterial`, `crowdRig`, `car`, `cabin`, `figure`, `rivals`, `worldView`, `tools/art/check.test.ts`).
- Capture before/after AMD Vulkan GPU screenshots on `corner`, `pickup`, `traffic`, `air` (`desktop` & `low`) plus live driving + boost/drift states, holding triangle counts at or below Phase 3 baselines with `0` console/WebGL errors.
