---
title: GFX Phase 3 Plan
tags:
  - art
  - rendering
  - plan
date: 2026-12-10
status: done
---

# GFX Phase 3 Plan — Street Life, Facades & Nature

Phase 1 and Phase 2 fixed the lighting mood, smooth shadows, glossy cab paint, wet asphalt puddles, and arcade boost/drift effects. Looking at the city right now against our concept frames ([london-pickup.png](file:///Users/mswiszcz/Labs/Taxiworld/docs/gdd/reference/london-pickup.png) and [ny-downtown-rush.png](file:///Users/mswiszcz/Labs/Taxiworld/docs/gdd/reference/ny-downtown-rush.png)), **the hero car and effects already feel right — the world around them still feels flat and sleepy.**

Phase 3 focuses purely on bringing the surrounding London streets, parks, and Thames riverfront up to the same lively storybook standard.

Related docs: [[GFX Overhaul]], [[Art Direction]], [[City and Landmarks]], [[Low-Poly Fidelity Plan]].

---

## Why Phase 3 Matters

When you drive through Westminster today, four things immediately give away that the backdrop is still an early pass:

- **Uniform building blocks:** Long blocks share one flat wall tone, blurry close-up window frames, and empty blue panes that look painted on rather than built in 3D.
- **Bare ground floors:** Streets meet the pavement as plain flat walls, missing the colourful striped awnings, shop signs, and glowing storefronts that make `ny-downtown-rush.png` feel full of life.
- **Lollipop trees & flat lawns:** Park and street trees read as single bright-green spheres on sticks over flat green park carpets.
- **Muted Thames riverfront:** The river looks flat teal and ignores shadows from Westminster Bridge and nearby landmarks.

---

## What Changes for the Player

### 1. Crisp, Lively Building Facades

- **Sharp window frames up close:** Remove the distance blur bias on building details so sills, muntins, and stone trims stay crisp right beside the cab.
- **Windows with rooms inside:** Replace flat blue glass with dark recessed interiors, subtle sky reflections, and a sense of depth as you drive past — plus **warm golden lit rooms** scattered across roughly one in four windows so streets feel inhabited even in shaded canyons.
- **Distinct London townhouses instead of giant slabs:** Break long terraces into changing brick, stone, cream stucco, and subtle pastel plot tones every couple of bays so a single 100-metre block reads like a lively row of neighbouring buildings.
- **Cleaner walls & stronger grounding:** Dial back muddy surface noise so the stylized wall colours sing, and deepen the soft contact shadow where buildings meet the pavement.

### 2. Ground-Floor Street Life & Shopfronts

- **Colourful 3D striped awnings:** Project crisp striped shop awnings (red-and-cream, bottle green, navy, warm mustard) over commercial street fronts to break up straight silhouettes and cast playful shadows across the sidewalk.
- **Inviting shopfront windows & bold signage:** Put warm, softly lit shop displays and readable horizontal signboards (parody London cafes, bakeries, pubs, and bookshops) at cab eye level behind passing pedestrians.
- **Small kerbside colour pops:** Add subtle window flower boxes and cafe-front trim while keeping pavements uncluttered around waiting passengers and pickup rings so gameplay sightlines stay crystal clear.

### 3. Sculptural Trees & Street Foliage

- **Layered, leafy tree silhouettes:** Replace single-ball lollipop crowns with multi-cluster faceted canopies and visible forked trunks/branches so trees look chunky and handcrafted from every angle.
- **Warm-lit tops & gentle breeze:** Give canopies a natural light-to-shade gradient from sunlit top leaves down into cool undersides, plus a soft idle sway so parks and boulevards feel alive.
- **Seasonal accent trees:** Sprinkle occasional cherry-blossom pink and golden-amber trees into parks and plazas to echo the joyful colour accents in `ny-downtown-rush.png`.

### 4. Sun-Dappled Parks & Living Grass

- **Shaded, swaying park grass:** Let grass tufts catch real sunlight, tree/building shadows, and a light breeze instead of staying uniformly bright regardless of shadow.
- **Groomed park lawns:** Add subtle mowing stripes and gentle colour shifts across big grass areas so parks read like real London greens rather than flat green slabs.

### 5. Sparkling, Shadowed Thames Water

- **Vibrant sunlit azure river:** Lift the Thames palette from dark muted teal to rich arcade blue-turquoise with crisp white shoreline foam hugging embankments, stairs, and bridge piers.
- **Bridges & buildings cast shadows onto water:** Anchor the river into the city lighting so bridge arches and riverside buildings cast real shadows across the water.
- **Cleaner distant water reflections:** Smooth out repetitive tiling waves when looking far down the Thames from bridges.

---

## Before vs After Feel

| Area               | Today                                                        | After Phase 3                                                                                  |
| ------------------ | ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| **Building walls** | Long flat slabs, soft blurred window frames, dead blue panes | Crisp trim, varied townhouse tones, warm lit windows with interior depth                       |
| **Ground floors**  | Empty beige/red walls meeting concrete pavement              | Striped 3D awnings, bold shop signs, glowing eye-level storefronts                             |
| **Trees & parks**  | Single-sphere green lollipops over flat unshaded grass       | Sculptural clustered canopies with forked trunks, blossom/autumn accents, shaded swaying lawns |
| **Riverfront**     | Dark flat teal strip unaffected by bridge shadows            | Vibrant sunlit azure water with shoreline foam and cast shadows                                |

---

## Keeping Triangle Count Flat for Poki Players

For Poki (`low` Chromebooks and mid-range `phone` tiers), scene triangle counts and draw calls cannot creep up. Almost all of Phase 3 delivers its look with **+0 extra triangles**:

- **Zero-triangle upgrades:** Facades, lit windows, townhouse plot colour variation, park lawn mowing stripes, sunlit grass, shadowed Thames water, and cherry-blossom/autumn tree tints run on existing meshes (`+0 tris`, `+0 draw calls`).
- **Trees stay lighter overall:** Replacing smooth single-sphere crowns (`546` tris) with 4–5 chunkier faceted blobs on forked trunks (`tools/art/trees.py`) cuts near trees to **146–152 tris** (`96` tris far LOD, **−72% tris**), freeing triangle budget for 3D street-level shopfronts across all tiers including Poki `low`.
- **Chunky instanced 3D shopfront kits (Option B):** Flat 2D shader shopfronts and floating strip awnings were replaced by 4 true Blender `bmesh` 3D shopfront GLBs (`trim_shop_{cafe,bakery,bistro,pub}`, **168–178 tris** each) placed via `StreetTrimView` (`streetTrims.ts`) cleanly along streets and open pedestrian/plaza frontages with mutual exclusion against `trim_portico`. Disabling `trim_modillions` and `balcony_corbel` plus the `-72%` tree reduction keeps `desktop` net-negative in triangles and keeps Poki `low` (`30 m` reach) nearly flat.

| Phase 3 Change                            | `low` (Poki Chromebooks / budget phones)              | `phone` (mid mobile)              | `desktop` (PC / Mac)                                     | Triangle Impact                                 |
| ----------------------------------------- | ----------------------------------------------------- | --------------------------------- | -------------------------------------------------------- | ----------------------------------------------- |
| Crisp walls, townhouse colours, lit rooms | Full colour/trim + warm lit panes (no depth parallax) | Full + room depth                 | Full + room depth                                        | **+0 tris**                                     |
| Ground-floor 3D shopfronts & awnings      | Chunky 3D shopfront kits (`30 m` reach)               | Chunky 3D shopfront kits (`38 m`) | Chunky 3D shopfront kits (`62 m`), no modillions/corbels | **~flat (`low`)**, **net-negative (`desktop`)** |
| Clustered trees + blossom/autumn tints    | `146–152` tri clustered mesh + `96` tri far LOD       | Same                              | Same + gentle wind sway                                  | **−72% tris per near tree**                     |
| Park grass + lawn mowing stripes          | Lit mowing stripes on ground                          | + shaded grass tufts              | + shaded swaying grass tufts                             | **+0 tris**                                     |
| Vibrant shadowed Thames water             | Bright azure + cleaner waves                          | + static bridge shadows           | + static bridge shadows                                  | **+0 tris**                                     |

---

## Suggested Order of Work (3 Milestones)

1. **Milestone 3A — Facades & Windows** _(Done & GPU-verified, `+0` tris / `+0` draw calls)_
   - Sharpened window trim (`ATLAS_MIP_BIAS 1.25 -> 0.85`), added 1-layer interior room depth (`desktop`/`phone`) + scattered warm golden lit panes with per-pane variation, added 2-bay townhouse plot colour rhythm + 1st-floor string course, cleaned up wall surface noise, and deepened pavement grounding (`WALL_OCCLUSION`).
   - Verified on remote AMD Vulkan GPU (`tools/art/captures/gfx-p3a-r1/`): zero triangle/call increase across `desktop` (`1,306,380` `corner`, `1,221,462` `pickup`) and Poki `low` (`447,036` `corner`, `489,217` `pickup`), `92 mph` cruise / `45 mph` drift / `81 mph` boost live drive with 0 console/WebGL errors.
2. **Milestone 3B — Chunky 3D Shopfronts, Re-baked Windows & Clustered Trees (Option B + Polish)** _(Done & GPU-verified, net-negative `desktop` triangles)_
   - Removed flat procedural shader shopfronts (`facadeAtlas.ts`) and floating 3D `shopAwnings.ts`; bumped `CITY_PACK_VERSION = 11` -> `12` (`shared/src/cityPack.ts`).
   - Updated `.agents/skills/3d-asset-pipeline/` (`SKILL.md` and `references/blender-authoring.md`) and added a `"shop trim"` family (`trisPerRoot: 180`) in `tools/art/budgets.json`.
   - Authored 4 chunky low-poly 3D shopfront GLBs in `tools/art/street_trims.py` (`trim_shop_cafe` 166 tris, `trim_shop_bakery` 174 tris, `trim_shop_bistro` 172 tris, `trim_shop_pub` 178 tris) with Cycles vertex `_ao`, flush ground plinths & compact sills, warm shaded awning undersides (`#5E524B`), glazed doorways, warm backlit windows, welded 5-stripe awnings, and UV-mapped fascia signboards (`keep_uvs=True`) driven by `createShopSignTexture()` (`CAFE`, `BAKERY`, `BISTRO`, `THE CROWN` with `flipY = false`) in `streetTrimView.ts`.
   - Wired `SHOP_PIECES` & `shopfronts()` into `client/src/render/buildings/decor/streetTrims.ts` (mutually exclusive with `trim_portico` via `taken` spans, supporting street and open pedestrian/plaza frontages `contact.kind` `"street"`/`"nothing"` with `clearance > 1`, plus `ATLAS_ROWS.mansion`), shadow casting in `streetTrimView.ts`, doorway keep-outs in `streetPlacement.ts`, and `cityQuality.ts` reach (`desktop` `62 m`, `phone` `38 m`, Poki `low` `30 m`, with `trim_modillions: 0` & `balcony_corbel: 0`).
   - Fixed shaded street-canyon lighting (`stage.ts` `FILL` intensity `2.25`, softened shadow shift in `stylizedLighting.ts`, `SHADOWS.amount = 0.02` in `toneCurve.ts`), strengthened townhouse plot hue/value variety (`facadeAtlas.ts`), fixed floating dev-camera bridge traffic (`cameraActors.ts` `placedTraffic(..., shot === "traffic")`, `worldView.ts`), and clamped wet-road specular glare (`groundDetail.ts`).
   - Re-authored `tools/art/trees.py` for all 8 clustered tree GLBs (`tree_{round,small,autumn}` 152 tris, `tree_tall` 146 tris, `_far` LODs 96 tris; down ~72% from 546 tris) and re-baked chunky 2-over-2 windows in `tools/art/facade_kit.py` (`client/public/textures/facade/`).
3. **Milestone 3C — Living Parks, Cherry-Blossom Trees & Shadowed Thames** _(Done & GPU-verified, `+0` tris)_
   - Brightened cherry-blossom palette (`#E44A94` / `#FF7DBC` / `#FFC2E2` in `tools/art/trees.py`), increased blossom tree frequency in `scatter.ts` (`0.58 -> 0.52`), and added `withStylizedWrap` + foliage wind sway (`uFoliageTime`) in `streetLife.ts` + `cityView.ts`.
   - Added park lawn mowing stripes & patches (`groundDetail.ts`), upward `normal` + `sway` tip attributes (`grass.ts`), and upgraded park grass (`cityView.ts`) from unlit `MeshBasicMaterial` to lit `MeshStandardMaterial` with `withStylizedWrap`, vertex wind sway (`grassTime`), and `staticShadow.apply(...)`.
   - Refactored `STATIC_SHADOW_SAMPLE_GLSL` & `bindStaticShadowUniforms` in `staticShadow.ts` and upgraded `toonWater.ts` (`WATER_LOOK` azure `#1564B8` / `#28C4EB`, domain-warped distant waves, static bridge/building shadows).
   - Verified on remote AMD Vulkan GPU (`tools/art/captures/gfx-p3c-r1/`): `corner-desktop` `1,428,751` tris (`211` calls, `2.11 ms` scene GPU, `medianLuma 0.315`), `corner-low` `520,660` tris (`0.55 ms`), `pickup-desktop` `1,329,262` tris (`1.01 ms`, `medianLuma 0.565`), `pickup-low` `558,002` tris (`0.49 ms`), `traffic-desktop` `1,389,386` tris (`1.04 ms`, bridge traffic grounded), `air-desktop` `1,492,899` tris (`1.06 ms`), `water-desktop` `1,158,845` tris (`0.79 ms`, Westminster Bridge shadowed river), `water-low` `445,374` tris (`0.43 ms`), 0 console/WebGL errors.

### How We Verify Each Milestone

- Run targeted render tests, typecheck, and client build after changes.
- Capture before/after GPU screenshots on our standard views (`corner`, `pickup`, `traffic`, `air`) plus a Thames bridge/park angle and live driving session, keeping frame cost lightweight on low-end/mobile profiles.

---

## What Stays Out of Scope (Saved for Phase 4)

To keep Phase 3 focused and clean, character and framing updates stay in **Phase 4** ([[GFX Overhaul]]):

- Chunky toy-hero proportions and hair/accessory silhouettes for pedestrians, passengers, and the visible cab driver.
- Cab rear fascia silhouette polish (recessed taillights, arches, thicker tyres).
- Lower, wider, faster chase camera framing with subtle drift tilt and arcade HUD polish.
