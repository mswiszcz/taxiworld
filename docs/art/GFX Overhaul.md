---
title: GFX Overhaul
tags:
  - art
  - rendering
  - shaders
  - plan
date: 2026-12-10
status: in progress
---

# GFX Overhaul

Audit and shader-first overhaul plan to close the visual gap between the live renderer (`tools/art/captures/2026-12-09T23-56-33-74c058d2/`) and the GDD target frames (`docs/gdd/reference/london-pickup.png`, `ny-downtown-rush.png`, `sf-big-air.png`, `sf-dropoff.png`) and asset boards (`docs/gdd/reference/boards/`).

Related docs: [[Art Direction]], [[GFX Phase 3 Plan]], [[GFX Phase 4 Plan]], [[Graphics Gap]], [[Low-Poly Fidelity Plan]], [[Vehicles and Characters]], [[City and Landmarks]], [[UI and VFX]].

---

## The Harsh Truth

Comparing the latest captures (`pickup-desktop.png`, `corner-desktop.png`, `traffic-desktop.png`, `air-desktop.png`) against the GDD target frames: right now the game sits in the **uncanny SketchUp / PS2-remaster valley**. The WebGL pipeline underneath is genuinely sophisticated, yet the final pixels read **flat, sterile, chalky, and low-energy**.

Five root causes explain almost all of it:

1. **Stock photoreal PBR math (`MeshStandardMaterial`) fighting a stylized warm-cool arcade target — and a lighting rig that kills contrast.** The sun-to-fill ratio is barely **1.35:1** (`SUN 3.5` vs `FILL 2.6` in `client/src/render/stage.ts`), so sunlit asphalt (`luma 0.487`) and shadowed asphalt (`luma 0.385`) barely separate (`metrics.json`). Meanwhile `NeutralToneMapping` + a blunt dark-pixel purple shift turns hero taxi yellow into **acid/olive-lemon** (`#DAC975` / `#93AD73`) instead of warm marigold-amber.
2. **Blatant shadow pipeline bugs.** Building shadows cast giant **~30 cm jagged sawtooth teeth** across the street right beside the cab (`corner-desktop.png`, `pickup-desktop.png`), and in real gameplay (`ownCab.ts`) the **player's own cab never receives building shadows or self-shadows**.
3. **The heaviest shader (`facadeAtlas.ts`) fights the art direction.** It spends ALU on realistic-ish brick grain, noise mottling, parallax, and mip-blurred window tiles (`ATLAS_MIP_BIAS = 1.25`) stretched over giant monotonous 100 m blocks with **zero ground-floor shopfronts, striped awnings, or signage**.
4. **Hero assets (cab + characters) do not match the boards.** The default cab reads like a modern muscle sedan with flat salmon-pink triangle taillights and a **pitch-black open door interior** (`pickup-desktop.png`); the jumping passenger and pedestrians read as thin, pale, bald mannequins instead of chunky, expressive toy heroes.
5. **Zero motion energy and polite framing.** Dry matte roads (`envMapIntensity = 0.18`), stiff high chase camera looking down at empty pavement, tiny dust grit instead of stylized faceted smoke clouds, and bloom thresholded so high (`1.7`) that almost nothing glows.

---

## 1. Shader & Rendering Overhaul

### A. Stylized Warm-Cool Lighting Model

_Files: `client/src/render/stylizedLighting.ts`, `client/src/render/stage.ts`, `client/src/render/toneCurve.ts`_

- **Rebalance key-to-fill ratio:** Set `FILL` (`sky: "#C2DCFF", ground: "#A89486", intensity: 1.95`) and `SUN` (`"#FFE4B5", intensity: 4.1`, ~2.1:1 direct-to-hemisphere ratio) so shaded street canyons stay readable without washing out direct key hits.
- **Move shadow hue-shifting into the lighting shader (`aomap_fragment`):** Replace the blunt heavy global dark-pixel purple tint (`SHADOWS.amount = 0.12 -> 0.04` in `toneCurve.ts`) with a direct-light shadow-ratio tint (`litRatio` from `reflectedLight.directDiffuse / material.diffuseColor`, subtly shifting `indirectDiffuse` by `vec3(0.95, 0.96, 1.05)` at `0.35`) so shaded surfaces stay cool slate-lilac rather than Smurf-blue while sunlit black tyres/trim stay charcoal.
- **Warm terminator ramp:** Boost warm golden-orange saturation in the `NdotL` terminator band (`litRatio ∈ [0.03, 0.72]`, `0.50` weight) so yellow paint, brick, skin, and sandstone warm up along light boundaries instead of going muddy olive.
- **Stylized wrap lighting (`USE_STYLIZED_WRAP`):** Half-Lambert wrap (`(dotNL + 0.32) / 1.32`) for characters and foliage so back-facing facets hold luminous bounce instead of crushing.
- **Hero Fresnel sky-rim (`USE_HERO_RIM`):** Grazing-angle sky rim light (`pow(1 - NdotV, 3.0)`) weighted toward upward-facing facets (`0.22` gain) on cabs, traffic, characters, trees, and hero props for crisp silhouette separation.
- **Yellow-preserving tone curve (`toneCurve.ts`):** Reduce global post `SHADOWS.amount` (`0.12 → 0.04`), bump `CONTRAST` (`1.06 → 1.08`), and apply warm highlight roll-off (`HIGHLIGHTS = { tint: "#FFC470", amount: 0.05 }`) so bright yellows roll toward warm amber-gold instead of pale lemon.

### B. Shadow Pipeline Fixes

_Files: `client/src/render/staticShadow.ts`, `client/src/render/shadowSnap.ts`, `client/src/play/ownCab.ts`, `client/src/render/models/car.ts`, `client/src/render/persona/kit.ts`_

- **Kill the 30 cm sawtooth building shadows:**
  - Tighten local static shadow extents (`LOCAL_STATIC_EXTENT` `80 → 56`, `STATIC_SHADOW_EXTENT.desktop` `120 → 72`, `phone/low` `80 → 56`) for ~2.8× higher texel density near the cab.
  - Upgrade `sampleStaticShadow` from 2×2 `step()` to an **8-tap rotated Vogel-disk PCF** jittered with Interleaved Gradient Noise (`radius = 2.1` texels).
  - Guard `vStaticWorldNormal` against degenerate/unskinned normals on dynamic meshes.
- **Golden-hour sun direction preserved (`shadowSnap.ts`):** Keep `HEAD`'s golden-hour `SUN_DIRECTION` (`(-0.58, 0.34, 0.42)` normalized) so diagonal alley light slashes stay intact across `pickup` and street corridors. (Note: an earlier Dec 9 baseline `74c058d2` used higher `(-0.4, 0.75, 0.4)` before `HEAD` lowered it.)
- **Fix missing shadow receivers:**
  - Call `applySharedStaticShadow(rig.root)` inside `OwnCab.build()` (`ownCab.ts`) and `applySharedStaticShadowMaterial` in `PersonaKit.material()` (`persona/kit.ts`) so the live player cab and driver actually receive building shadows.
  - Enable `object.receiveShadow = true` on cab body/trim/interior meshes in `buildCar` (`car.ts`).

### C. Hero Cab Paint, Taillights, Glass & Open-Door Interior Shaders

_Files: `client/src/render/stage.ts`, `client/src/render/models/car.ts`, `client/src/render/models/cabin.ts`, `client/src/render/models/parts.ts`, `client/src/render/models/tint.ts`_

- **HDR specular PMREM capture (`stage.ts`):** Build a dedicated `PMREMGenerator.fromScene` capture containing the sky sphere, a compact HDR sun lobe (`SphereGeometry(22)`, `Color(3.8, 3.2, 2.2)`) along `SUN_DIRECTION`, and a muted indigo-slate ground hemisphere (`#2d3348`) with `ENVIRONMENT_INTENSITY = 0.19` and `REFLECTION = { paint: 1.15, baked: 0.65, chrome: 1.55, glass: 1.45 }` so glossy paint shows crisp highlights without blowing out the rear decklid.
- **Stylized Clearcoat + Bevel Edge Shader (`car.ts`):** Chain `applyCarPaintShader` on non-matte cab paints (plus `withHeroRim`), adding subtle grazing clearcoat sky reflection (`0.07`) and screen-space bevel edge catches (`fwidth(normal)`, `0.06`) so chamfered body panels pop cleanly without chalky white edges.
- **Segmented Taillight Lens Shader (`car.ts`):** Replace flat pink brake triangles with ribbed optical lens modulation + inner hot core and grazing orange-red Fresnel edge (`BRAKE_IDLE = 1.35`, `BRAKE_GLOW = 3.8`, `SIGN_GLOW = 1.55`, `HEADLIGHT_GLOW = 2.8`).
- **Car Glass Reflection Band (`car.ts`):** Deepen base tint (`#0d192b`) and add a controlled Fresnel rim (`0.38`) + diagonal sky-reflection streak (`0.22`) on windscreens and side panes.
- **Fix Pitch-Black Open Door (`car.ts`, `cabin.ts`):** Clamp vertex `_ao` on `door_l` / `interior` / `cab_interior` to `>= 0.55` and give `CAB_INTERIOR` a subtle warm-slate ambient bounce so swinging the door open never exposes a `#000000` rectangle.
- **Traffic Rim (`tint.ts`):** Add `withHeroRim` to `createTintMaterial` so traffic vehicles pop against shaded streets.

### D. Wet Arcade Roads & Lamp Streaks

_Files: `client/src/render/cityView.ts`, `client/src/render/groundDetail.ts`, `client/src/render/lampHalos.ts`_

- **Wet asphalt puddles & controlled grazing sheen:** Tune `roadMaterial` (`roughness: 0.80`, `envMapIntensity: 0.30`), `WET_PUDDLE_FROM = 0.06`, `WET_PUDDLE_TO = 0.30`, `WET_PUDDLE_DARKEN = 0.18`, `WET_PUDDLE_ROUGHNESS = 0.46`, `WET_ROUGHNESS_FLOOR = 0.18`, and subtle warm-neutral grazing Fresnel sheen (`vec3(0.92, 0.91, 0.88)` at `0.02 + puddle * 0.09`) in `groundDetail.ts` so puddles gleam without turning dry shaded asphalt blue.
- **Stretched lamp road cones (`lampHalos.ts`):** Shape `coneMaterial()` with a warm center core streak + smooth quadratic taper (`0.55` fragment scale) so headlights and taillights streak softly along wet asphalt without neon carpets.

### E. Facade Shader Overhaul (Phase 3)

_Files: `client/src/render/facadeAtlas.ts`, `client/src/render/facades.ts`_

- Kill `ATLAS_MIP_BIAS = 1.25` (set `0.0` / `-0.25`) so window frames stay crisp.
- Replace uniform cyan emissive glass with dark recessed interiors + **cheap 1-layer interior-mapping parallax** (reusing existing `eye` tangent vector) + warm golden lit rooms on ~25% of windows + crisp diagonal sky glint.
- Dial back muddy wall mottle/relief noise, strengthen base occlusion (`0.18 → 0.32`), and add per-townhouse-plot colour variation every 2 bays so long terraces break into vibrant colour blocks.

### F. Height-Attenuated + Sun Mie Fog & Richer Sky

_Files: `client/src/render/fogTint.ts`, `client/src/render/skyShader.ts`_

- **Height-attenuated fog (`fogTint.ts`):** Compute `vFogWorldDelta` / `vFogWorldY` cleanly in `fog_vertex` (without `transformed` so `Points` and `SpriteMaterial` compile cleanly) so low street valleys keep atmospheric depth while tall landmarks rise above the mist.
- **Sun Mie forward scatter:** Blend fog tint toward warm golden-peach (`#FFD8A8`) looking toward `SUN_DIRECTION` (`pow(dot, 4.0)`).
- **Sky punch (`skyShader.ts`):** Deepen zenith (`ZENITH_DEEPEN = 0.28`, `vec3(0.58, 0.80, 1.24)`) and boost warm sun horizon halo (`SUN_HALO_STRENGTH = 0.65`).

### G. Foliage, Grass & Water Shaders (Phase 3)

_Files: `client/src/render/streetLife.ts`, `client/src/render/cityView.ts`, `client/src/render/groundDetail.ts`, `client/src/render/toonWater.ts`_

- Add top-to-bottom crown colour gradient, backlit SSS, and gentle vertex wind sway to trees/bushes.
- Replace unlit `MeshBasicMaterial` on park grass (`cityView.ts`) with a lit + `staticShadow` + wind-sway grass shader, and add park mowing-stripe/patch variation in `groundDetail.ts`.
- Retune `toonWater.ts` to vibrant azure (`#1565C0` → `#2EC4F1`), sample `sampleStaticShadow` onto the water surface, and break up grazing-angle crest tiling.

### H. Character & Crowd Shader (Phase 4)

_Files: `client/src/render/models/people.ts`, `client/src/render/models/crowdMaterial.ts`, `client/src/render/persona/kit.ts`_

- Wired `withVertexAo` onto `crowdMaterial` (with foot-to-waist ground-contact AO and vibrant arcade `TOP_HEX` hues in `people.ts`).
- Applied `withStylizedWrap`, `withHeroRim`, and `applySharedStaticShadowMaterial` on `crowdMaterial.ts` so faces and clothing stay bright and readable in street shade while receiving static shadows.

### I. Post-Processing & VFX Shaders

_Files: `client/src/render/post/postSettings.ts`, `client/src/render/post/bloomPass.ts`, `client/src/render/post/speedBlur.ts`, `client/src/render/post/postChain.ts`, `client/src/render/stage.ts`, `client/src/render/chunks.ts`, `client/src/render/vfx/boostFlame.ts`, `client/src/render/vfx/sparkStreaks.ts`, `client/src/render/markerMaterials.ts`_

- **Bloom tuning (`postSettings.ts`, `bloomPass.ts`):** Lower threshold (`1.7 → 1.28`), tune strength (`0.42`) and radius (`0.34`), and set `smoothWidth = 0.22` for crisp arcade glow on brake lights, roof signs, sparks, boost flames, and pickup rings without fogging passengers.
- **Comic radial speed lines + clean radial CA (`speedBlur.ts`, `postChain.ts`, `stage.ts`):** Upgrade blur to `8` taps (`OutputPass`), fold corner chromatic aberration directly inside the multi-tap blur loop so blurred window bars show zero double-image ghosting, apply subtle cool boost grading (`TINT = [0.90, 0.97, 1.14]`), and draw fine outer-ring radial speed needles (`48.0` rays, `0.28` weight).
- **Stylized poly smoke clouds (`chunks.ts`):** Shade smoke puffs with a top-warm white / bottom-cool lavender hemisphere ramp + soft Fresnel rim (`geometryViewDir`) instead of flat grey-white.
- **Turbulent HDR boost flame (`boostFlame.ts`):** Custom `onBeforeCompile` shader with scrolling flame-lick noise erosion, crisp HDR core (`mix(2.0, 1.0, vFlameY)`), and cyan/cobalt plasma rim (`RIM_RADIUS = 0.26`, `CORE_RADIUS = 0.13`), staying strictly at 2 draw calls (`core` + `rim`) to preserve the `low` profile 8-call VFX budget.
- **Tapered spark wedges (`sparkStreaks.ts`):** Taper `BoxGeometry` instances into diamond/needle wedges so existing `BoxGeometry` instance tests hold while trails streak dynamically.
- **Pickup/Dropoff energy shaders (`markerMaterials.ts`):** Animated Fresnel pulse ring (`breathingMaterial`, `glowStrength(true) = 1.15`) and vertical ribbon column fade (`columnMaterial`, `mix(0.42, 0.92, colRim)`) computed from radial `position.xz` normals so jumping passengers stay clearly visible inside the beam.

---

## 2. What No Shader Can Fix (Geometry, Assets & Composition)

1. **Ground-floor street life & architectural rhythm:** Add instanced 3D striped shop awnings, shopfront signboards, glazed bays, window flower boxes, and façade pilasters via `StreetTrimView`.
2. **Characters & Driver:** Re-proportion the hero driver and pedestrians to chunky stylized proportions (1.3×–1.4× larger heads, chunkier limbs/sneakers, faceted hair silhouettes on every pedestrian, backpacks/sunglasses/bags, expressive dynamic jump poses, visible driver arm/fist-pump through cab glass).
3. **Hero Cab Silhouette & Model Polish (`cabbie` vs `vehicle-taxi-driver.png`):** Rework rear fascia, recessed taillight housings, thicker tyres/arches, door inner trim, and straight checker beltline.
4. **Tree Silhouettes, London Clutter & Bridge Traffic Bug:** Rebuild lollipop icosahedron trees into multi-cluster faceted poly canopies with forked branches + seasonal pink/autumn variants; add iconic kerbside clutter; fix floating bridge traffic in `traffic-desktop.png`.
5. **Chase Camera Framing (`chaseCamera.ts`):** Lower chase height, tighten framing, widen/boost FOV (`68° → 78°`), aim slightly higher so sky + landmarks own the upper 55–65% of the screen, and add subtle drift Dutch roll (`2°–4°`).
6. **Arcade HUD & World Popups:** Heavy slanted italic typography with thick dark stroke/shadow, flame tachometer, comic starburst pickup/dropoff callouts.

---

## 3. Priority Roadmap

- [x] **Overhaul Doc** — Capture harsh-truth audit, full shader spec, non-shader gaps, and phased roadmap.
- [x] **Phase 1 — Lighting, Shadows, Tone Curve & Atmospheric Fog** _(Implemented, GPU-verified & tuned across Rounds 1–3)_
  - Stylized warm-cool lighting, half-Lambert wrap, & hero rim (`stylizedLighting.ts`)
  - Balanced key-to-fill rig + golden-hour `SUN_DIRECTION` (`stage.ts`, `shadowSnap.ts`)
  - Yellow-preserving tone curve (`toneCurve.ts`)
  - Tighter 8-tap IGN Vogel-disk PCF static shadows + `ownCab` / `car` / `PersonaKit` shadow reception (`staticShadow.ts`, `ownCab.ts`, `car.ts`, `persona/kit.ts`)
  - Height-attenuated + Sun Mie fog & richer sky (`fogTint.ts`, `skyShader.ts`)
- [x] **Phase 2 — Hero Cab Look, Wet Roads & Post/VFX Juice** _(Implemented, GPU-verified & tuned across Rounds 1–3)_
  - Compact HDR specular PMREM capture (`stage.ts`)
  - Car paint clearcoat + bevels, optical taillight lens, glass streak, open-door AO fix (`car.ts`, `cabin.ts`, `parts.ts`, `tint.ts`)
  - Controlled wet asphalt puddles & stretched lamp streaks (`cityView.ts`, `groundDetail.ts`, `lampHalos.ts`)
  - Bloom soft-knee + multi-tap radial CA & comic radial speed lines (`postSettings.ts`, `bloomPass.ts`, `speedBlur.ts`, `postChain.ts`)
  - Poly smoke, turbulent boost flame, tapered spark wedges, energy marker rings (`chunks.ts`, `boostFlame.ts`, `sparkStreaks.ts`, `markerMaterials.ts`)
- [x] **Phase 3 — Street Life, Facades & Nature** _(See [[GFX Phase 3 Plan]])_
  - [x] Facade interior-mapping parallax, lower mip bias (`0.85`), lit windows, per-plot townhouse colour variation, cleaner walls & deeper pavement grounding (`facadeAtlas.ts`, `occlusion.ts`) — _Milestone 3A done & GPU-verified (`+0` tris)_
  - [x] Ground-floor chunky 3D shopfront kits (`trim_shop_{cafe,bakery,bistro,pub}` <= 178 tris via `tools/art/street_trims.py` + `streetTrims.ts` / `streetTrimView.ts` with UV arcade signage `CAFE`/`BAKERY`/`BISTRO`/`THE CROWN`, mutually exclusive with `trim_portico`, active across `desktop`/`phone`/`low`), chunky 2-over-2 facade windows (`tools/art/facade_kit.py`), wet-road glare clamp (`groundDetail.ts`), shaded street lighting (`stage.ts`, `stylizedLighting.ts`, `toneCurve.ts`), grounded bridge traffic (`cameraActors.ts`), and 8 clustered low-poly tree GLBs (`146–152` tris near / `96` tris far via `tools/art/trees.py`)
  - [x] Bright cherry-blossom trees + foliage wind sway (`streetLife.ts`, `scatter.ts`), mowed park lawns & lit shadowed swaying park grass (`groundDetail.ts`, `grass.ts`, `cityView.ts`), and vibrant shadowed `toonWater.ts` (`staticShadow.ts`, `CITY_PACK_VERSION = 12`) — _Milestone 3B Option B + Milestone 3C done & GPU-verified (`tools/art/captures/gfx-p3c-r1/`: `corner-desktop` `1,428,751` tris, `pickup-desktop` `1,329,262` tris, `traffic-desktop` `1,389,386` tris, `water-desktop` `1,158,845` tris / `0.79 ms`, `corner-low` `520,660` tris / `0.55 ms`, `water-low` `445,374` tris / `0.43 ms`)_
- [ ] **Phase 4 — Characters, Cab Model Polish, Camera & HUD** _(See [[GFX Phase 4 Plan]])_
  - [x] Milestone 4A: Wire `withVertexAo`, `withStylizedWrap`, `withHeroRim`, and static shadows on `crowdMaterial.ts` with foot-to-waist AO + vibrant clothing in `people.ts`, plus tighter, lower Dutch-rolling arcade chase camera (`framings.ts`, `chaseCamera.ts`) — _Done & GPU-verified (`tools/art/captures/gfx-p4a-r1/`: `corner-desktop` `1,349,416` tris / `198` calls / `1.13 ms`, `corner-low` `494,329` tris / `114` calls / `0.54 ms`, `pickup-desktop` `1,279,734` tris / `200` calls / `0.99 ms`, live drive `68/52/85 mph`, `0` console/WebGL errors)_
  - [x] Milestone 4B: Original sculpted blocky toy-hero modular pedestrians (`tools/art/toy_crowd.py`, `120` randomized `top × bottom × headwear` outfits across `32` modular GLBs, worst-case assembled near `1,128 <= 1,150` tris, `rig_audit` `max_ratio 1.000–1.340 <= 2.200`, vertex colours + Cycles AO, zero Poly Pro mannequins) — _Done & GPU-verified (`tools/art/captures/gfx-p4b-r2/`: `corner-desktop` `1,375,216` tris / `227` calls / `1.13 ms`, `corner-low` `507,318` tris / `122` calls / `0.56 ms`, `pickup-desktop` `1,303,471` tris / `220` calls / `0.99 ms`, `air-desktop` `1,462,551` tris / `1.02 ms`, live drive `91/29/81 mph`, `0` console/WebGL errors)_
  - [ ] Milestone 4C: Chunky `cabbie` rear/taillight/wheel-arch & framed open-door polish (`tools/art/cabs/`), readable hero driver (`cabin.ts`, `persona/pose.ts`), and comic popup polish

---

## 4. Phase 1 & 2 Verification & Tuning Log (AMD Vulkan GPU)

Captures ran on the remote AMD Vulkan stack (`tools/remote/stack.sh`) at `1600×900` (`desktop` profile) plus live driving telemetry in headless Chromium (`agent-browser`), iterating 3 visual-polish rounds against `docs/gdd/reference/`:

| Metric / Visual Check            | Round 1 (Initial)                            | Round 2                                                    | Round 3 (Final)                                                                                     |
| -------------------------------- | -------------------------------------------- | ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `pickup` `medianLuma`            | `0.298` (too dark)                           | `0.475`                                                    | **`0.492`**                                                                                         |
| `traffic` `medianLuma`           | —                                            | `0.523`                                                    | **`0.526`**                                                                                         |
| `air` `medianLuma`               | —                                            | `0.624`                                                    | **`0.627`**                                                                                         |
| `corner` `medianLuma`            | `0.327`                                      | `0.324`                                                    | **`0.290`** _(full street in golden-hour building shadow at `SUN_DIRECTION` `(-0.58, 0.34, 0.42)`)_ |
| Static building shadow edges     | Smooth Vogel-disk PCF (no 30 cm stairs)      | Smooth                                                     | **Smooth; zero stair-stepping; neutral charcoal asphalt with glossy puddles**                       |
| Trunk / glass specular           | Blown-out white decklid glare                | Clean marigold yellow & sculpted panels                    | **Clean (`#E9C662` / `#EFC533`, zero white decklid blow-out)**                                      |
| Taillight road cones             | Giant pink carpet (`* 2.2`)                  | Soft streak (`* 0.80`)                                     | **Subtle red reflections (`* 0.55`)**                                                               |
| Boost VFX (`corner-boost-blur1`) | Blurry cyan blob, purple corners, thick bars | Clean twin flames & thin needles, sharp CA double-ghosting | **Clean twin flames, radial CA inside blur loop (zero double-ghosting)**                            |
| Pickup beam (`pickup-pickup`)    | Over-bloomed neon haze                       | Passenger visible inside ring                              | **Luminous beam with passenger clearly readable**                                                   |
| Live driving telemetry           | `0 mph` (input missed focus)                 | `92 mph` cruise / `43 mph` drift / `80 mph` boost          | **`92 mph` cruise / `43 mph` drift / `82 mph` boost, 0 console/WebGL errors**                       |

Final capture directory: `tools/art/captures/gfx-p12-r3/` (`r3-captures/{base,boost,drift,pickupfx}` and `shots/live-{cruise,drift,boost}.png`).
