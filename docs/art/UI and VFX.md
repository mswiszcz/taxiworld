---
title: UI and VFX
tags:
  - art
  - ui
  - vfx
  - client
---

# UI and VFX

How the client turns [[Art Direction]] pillar 5 ("loud arcade UI") and the reference HUDs into code: type, the UI kit, HUD layout, post-processing, effects and camera. Module wiring lives in [[Client]].

## Typography

| Use                     | Font                                                                                                    |
| ----------------------- | ------------------------------------------------------------------------------------------------------- |
| Display (HUD, headings) | **Lilita One** (SIL OFL 1.1), self-hosted at `client/public/fonts/lilita-one-latin.woff2`, latin subset |
| Body (hints, tables)    | system UI stack                                                                                         |

The licence ships next to the font as `client/public/fonts/OFL-LilitaOne.txt`. Lilita One has no italic: slant comes from synthetic oblique (`font-style: italic`) or from skewed panels.

> [!tip] Outlined text
> Add the `ink` class to any display text: a dark `-webkit-text-stroke` painted under the fill (`paint-order: stroke fill`) plus a hard drop shadow. `--stroke` sets the outline width per element (default `0.16em`).

## UI kit (`client/src/styles.css`)

| Token / piece | Value                                                                                                         |
| ------------- | ------------------------------------------------------------------------------------------------------------- |
| Colours       | `--taxi #FFC21A`, `--orange #FF8A00`, `--purple #5B2BC2`, `--go #3BE37A`, `--stop #FF4D5E`, outline `#1B1B1F` |
| Panels        | dark purple gradient, 3 px outline, hard bottom shadow, `skewX(-10deg)` (`--slant`)                           |
| Buttons       | chunky with a 4 px "lip" shadow that presses in; primary = yellow gradient                                    |
| Choice cards  | car silhouette or driver portrait + name; selected = yellow with glow                                         |
| Background    | blue → purple gradient (storyboard world-select mood)                                                         |

## HUD layout

```mermaid
flowchart TB
  subgraph Desktop
    TL[Shift clock, earned, rank and wallet] --- TC[Objective and current fare timer] --- TR[Live board and mission]
    L[Tip stack and combo: slanted purple panels, centred on the left]
    BL[Round minimap] --- BC[Held item and toasts] --- BR[Speedometer and nitro]
  end
```

| Element        | Behaviour                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Driver badge   | The persona badge picture (`personaBadge`, [[Persona#Badge]]), not a live figure. Sits beside the shift clock. The current fare time and rating sit inside the objective chip                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Time / Earned  | shift clock (red pulse under 10 s) and shift earnings in pounds                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Objective chip | `objective()` in `game/objective.ts`: "Find a fare · N waiting nearby · see the minimap", "Take your fare to <landmark>" with a passenger avatar in the fare colour and the passenger's name above the title (`nameFromSeed(customerId)` in `shared/src/names.ts`, derived on the client, no protocol field), "Off shift". While carrying, the detail line reads "Hurry!" and the distance moves to the drop-off label                                                                                                                                                                                                  |
| Tip stack      | `TipStack` (`game/tipStack.ts`): up to 4 panels, 2.4 s each, a repeat of the newest tip updates it in place (bump animation). Shortcut tips show the shortcut's name in place of the label. Air tips add the measured air time ("AIR TIME 1.6 s")                                                                                                                                                                                                                                                                                                                                                                       |
| COMBO ×N       | `ComboMeter`, in the left column under the tip stack (hidden off shift; type scales with the smaller of width and height): shown while the last tip's combo > 1 and less than 3 s old ([[Game Rules#Combo]]); cleared on a fare's last dropoff, fare failure, splash and being poached (a group's middle drop-offs keep it)                                                                                                                                                                                                                                                                                             |
| Fare meter     | `hud-fare` in `ui/hud.ts`: time bar, rating, and a kind chip (`passengerLabel`, hidden for regular) with a readout beside it (`fareReadout`): calm bonus (Nervous), sightseeing money (Tourist), drop-offs left (Group: "N more stops", "1 more stop", "Last stop"), or the kind's pitch for the other kinds. The meter carries the kind in `data-passenger` for its colour                                                                                                                                                                                                                                             |
| Bursts         | big text anchored above your cab (projected each frame): parcel and poach shouts                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Callouts       | storyboard-style "PICK UP!" and "DROP-OFF COMPLETE!" with a counting breakdown, plus the shift-start countdown ([[Game Feel]])                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Speedometer    | SVG dial (`ui/speedometer.ts`): 270° sweep, scale = car top speed × 1.25 rounded up to 20 mph (`game/dial.ts`), blue/yellow/red bands, live arc, needle, flame while boosting                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Minimap        | round, heading-up and tilted 50° on small (600 m) and medium (1000 m), with the N badge riding the rim; north-up on full and see-through, which show the whole city (no N badge on see-through; `M` cycles them on keyboard, not touch, [[Navigation#Minimap]]): shortcut dashes (gold, dashed), route line (yellow on black) through the bridge waypoint to the drop-off point, checkered flag (pinned to the rim when off the map, `game/minimapRoute.ts`), customers as outlined fare-colour dots, landmark glyphs (○ not stamped, ● stamped, ★ gold; names on full and see-through), red player arrow, no crown pin |
| Speed lines    | conic overlay whose opacity follows `speedLines` (top speed, dash, Turbo Tea); orange during boost                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Results card   | "Shift complete!", staged count-up of money, fares and poaches, licence grade slam with ray burst and flash, rank ([[Game Feel#Results card]])                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |

The landing screen's "Your cab name" field starts with a random `randomCabName()` (adjective + first name, 3–16 letters, digits or underscores) unless a name was saved; the 🎲 button (aria-label "Random name") re-rolls it, and the player can still type their own.

### Pause menu

One `.panel.modal-card.menu-card` (max 600 px wide, 90 % of the screen tall) over the dimmed game: "PAUSED" in the display face, the muted subtitle, the tab pills (`.tab`, yellow when selected), a scrolling inset panel (`.menu-panel`, fixed 360 px basis so switching tabs does not resize the card), then Resume (yellow primary) and the exit button (Back to garage in a match, Leave lesson in the Driving School) side by side (stacked when narrow), then the credits. How to play uses yellow display-face section heads over short bullet lists; Settings uses pill radio groups (`.menu-option`, yellow when checked, white focus ring). The modal sits above every HUD layer (`z-index: 3`).

### Touch layout

Same constraints as [[Client#Mobile layout]]: nothing under the thumbs. Minimap top-right next to pause. The live board starts collapsed below pause. Speed and nitro sit side by side near the bottom centre between the stick and buttons. The objective and fare timer sit between the shift meter and the map. Mission sits under the shift meter, the tip and combo column sits top-left beneath it, with two tips at most, and attribution sits below the stick hint.

## Lighting and post

| Setting    | Value                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tone map   | `CustomToneMapping` from `render/toneCurve.ts`: Neutral, then the grade (see below); exposure 1.1, sRGB output                                                                                                                                                                                                                                                                                                                                                                                |
| Sun        | `#FFE0B8`, intensity 3.0, about 53° elevation from the south-west (`SUN_DIRECTION`), PCF shadows radius 2, box ±90 m on desktop and ±70 m on phone, centred 25 m ahead of the focus point along the camera heading (`Stage.focus`), snapped to shadow texels (`shadowSnap.ts`) so edges do not crawl; low has no shadow map                                                                                                                                                                   |
| Hemisphere | sky `#DCD6E2` (pale lilac), ground `#BFA07F` (warm), 2.75; sky environment 0.12 from the painted sky (`Stage.setSky`). Shade stays lifted and turns blue-violet through the curve's split-tone; a saturated blue fill would be crushed to navy by Neutral's toe, which subtracts an offset set by the darkest channel. The environment stays low for the same reason: the painted sky is saturated blue, and at 0.25 it pushed shaded asphalt to `#454571` instead of the palette's `#5A5470` |
| Sky / fog  | painted panorama on a camera-following sphere, drawn last at the far plane (see [[City and Landmarks#Sky, water and distance]]); background and linear fog in `#8CD6FE` from 300 m (phone and low have no output pass and three fogs after tone mapping, so `horizonFog` runs the colour through the same curve in TypeScript); lit surfaces shift towards lavender-cyan from 150 to 650 m first ([[City and Landmarks#Sky, water and distance]])                                             |

Post chain (`render/post/`), picked by the quality profile's `post` level through `postSettings()`:

| Level  | Profile    | Passes                                                                                              |
| ------ | ---------- | --------------------------------------------------------------------------------------------------- |
| `full` | desktop    | Render (half-float, 4× MSAA) → `BloomPass` (0.45, r 0.35, threshold 1.7, ceiling 16) → `OutputPass` |
| `off`  | phone, low | direct render, canvas MSAA on                                                                       |

Bloom starts above the broad daylight values (threshold 1.7 on the linear scene, before exposure) and catches emissive lamps, beacons, effects and specular glints. Audited on corner, pickup and traffic at strength 3: only the cab's lamps and lantern glass bloom, never sunlit paint, stone or pavement (the brightest sunlit wall is about 1.4).

### Lamp halos

`LampHalos` (`render/lampHalos.ts`) draws a soft additive halo on every head and tail lamp of the own cab, rival cabs and traffic in one instanced draw call, so phone and low glow without bloom. `carLamps(model)` finds the lamps by material name (`light_head`, `light_brake`) and pairs them across the car just outside the lamp face, in the model's own frame; `WorldView` caches them per cab model and traffic variant and pushes the body matrix of each car every frame: the own cab's halos use the world matrix of its rig's body frame (`CarRig.body`, through `CabPose.frame`), so they follow ground tilt, roll, pitch and heave like the lamps; rival cabs use `leaning()` (the garage preview pushes its turntable cab). Traffic lamps follow the same flag as the lit geometry (see [[#Traffic lamps and brake lights]]). Each instance carries the lamp position, its facing axis times the halo size, and its colour times strength (head `#fff1c4` 0.38 × 0.85 m, tail `#ff2a2a` 0.22 × 0.45 m; a braking cab's tails go to 0.6 and grow 1.15×, small enough to stay on the lamp: at 0.72 and 1.35× the additive red spilled over blue paint and read magenta; `CabPose.braking`). The vertex shader billboards the quad and fades it as before: 0 when the lamp is seen edge-on (facing · to-eye ≤ 0.05), full at 0.65, and out between 100 and 120 m from the camera. `LampHalos.begin(eye)` takes the camera position (`WorldViewFrame.eye`), and `push` skips lamps more than 120 m away, where the fade is zero anyway. Where the frame renders straight to the screen (phone, low, the garage), the halo is tone-mapped on its own and added in display space, which made it about twice as hot as on desktop, where it is added to the linear scene before the tone curve. The fragment shader therefore scales the colour by 0.35 when three defines `TONE_MAPPING` (direct rendering only), and phone and desktop halos match. `end()` uploads only the first `count` instances of the matrix and colour buffers (`addUpdateRange`). The mesh is never frustum-culled and starts visible so `Stage.warm` compiles it.

`BloomPass` extends three's `UnrealBloomPass` and patches its high-pass shader (`sanitisedHighPass`): a NaN texel becomes black and every texel is capped at 16 before the threshold. Without the cap, a few broken pixels flood the whole frame. Three's derivative `flatShading` gives degenerate normals on far sliver triangles, and in one desktop view 8 such pixels on the flat-shaded perimeter hoarding reached about 32 000. The bloom mips spread them into a white blob over the middle of the screen (rooftop survey §13). `render/flatNormals.ts` now fixes the source (see [[Client]], "Tone mapping and facade shading"), and the cap stays as a backstop. In that view, with the hoarding smooth-shaded, no pixel went above 2, so the cap sits well clear of real glow. If three changes the shader and the patch cannot find its anchor, `sanitisedHighPass` throws at start-up instead of silently dropping the guard.

There is no screen-space occlusion pass. GTAO was deleted in Phase 2 (decision D8) after an A/B on a real GPU (Apple M3 Pro, headed Chrome for Testing, ANGLE Metal, 1600 × 900): the baked [[Art Direction#Assets pipeline|vertex AO]] covers traffic, the player cars (the hero cab and every part variant, roadster and hatch from their `_AO`, on the own rig and in the remote cab batches), the driver, props, trees, animals and figures; ground, kerbs and wall bases already carry baked AO ([[City and Landmarks]]). With GTAO on or off the frames differ by 1.5–1.8 % RMSE, mostly a grainy halo under cars and at kerb feet. Summed pass time on desktop fell from about 19.4 ms to 11.4 ms (GTAO about 4.1–4.9 ms, plus cheaper bloom and output without the depth-texture resolve).

### Traffic lamps and brake lights

`bakeTinted` (`render/models/tint.ts`) no longer folds emission into the vertex colour. It writes a two-float `glow` attribute per vertex: `x` is the steady emission as a multiple of the lamp colour (`emissiveIntensity × max(emissive) / max(colour)`), `y` is a boost that only `light_brake` carries (3.4). `tintMaterial` adds `totalEmissiveRadiance += vColor.rgb * (glow.x + glow.y * brake)`, with `brake` a per-instance float. That is still one material for every traffic car, figure and passenger; geometry without a `brake` attribute reads 0.

`InstanceLayer` takes `braking: true` and then keeps a dynamic `InstancedBufferAttribute` named `brake` on the layer's geometry (0 or 1 per instance, copied when the layer grows); `pushMatrix(matrix, color, braking)` sets it. `WorldView.drawTraffic` feeds `TrafficBrakes` (`render/trafficBrake.ts`) with the velocity it already tracks per car (`trackTraffic`, position change per frame of the interpolated snapshot pose) and passes the result to both the layer and `LampHalos.push(…, braking)`, so tail lamp and halo flare together.

`TrafficBrakes` smooths acceleration over 0.3 s and lights the lamps once the car decelerates faster than 1 m/s² (server traffic brakes at up to 7 m/s², accelerates at 2.5). It holds them while the car stands (below 0.6 m/s) and while it keeps slowing (above 0.3 m/s²), and releases when it pulls away. A parked car that never moved stays dark; an id that leaves the snapshot is forgotten.

### Grade in the tone curve

The grade lives in the tone curve, so every profile gets the same one from one function and no profile pays a pass for it. `render/toneCurve.ts` patches three's `CustomToneMapping` stub in `ShaderChunk.tonemapping_pars_fragment` (it throws at load if the stub is gone) and `Stage` sets `renderer.toneMapping = CustomToneMapping`. The curve runs three's Neutral (with exposure), then in gamma-2.2 space:

| Step       | Value                                                                   |
| ---------- | ----------------------------------------------------------------------- |
| Saturation | 1.18 around Rec. 709 luma                                               |
| Contrast   | 1.06 around 0.5                                                         |
| Shadows    | 8 % × (1 − luma)² towards `#5C6BFF` at the same luma (cool blue-violet) |
| Highlights | 6 % × luma² towards `#FFC98A` at the same luma (warm)                   |

Phone and low render straight to the canvas, so every material applies the curve per fragment. Desktop renders into the half-float target and three's own `OutputPass` applies `CUSTOM_TONE_MAPPING` once. `gradedToneMapped` is the TypeScript mirror for colours three never tone-maps (the background clear colour and the fog colour on direct profiles). Measured: the horizon `#8CD6FE` shows as `#7CD1FF` through the desktop composer and as `#7CD1FF` from the mirror on low.

The vignette is a CSS overlay (`.game-vignette` over the game canvas, `.camera-vignette` in the dev camera): black at 9 % from 36 to 84 % of the viewport height out from the centre. It is a full-screen alpha layer for the browser compositor: no shader or render pass in the game, but not free. `__camera.look()` does not see it.

### Baked depth cues (every profile)

| Cue                      | How                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Wall foot                | facade shader darkens building walls and plinths over the bottom 2.4 m above the ground at each vertex (per-vertex `pavement` attribute; depth 0.42, smoothstep, `WALL_OCCLUSION`)                                                                                                                                                                                                                                                                                                                                     |
| Ground at building bases | one merged transparent skirt mesh around every footprint, 1.6 m wide, alpha from `contactOcclusion` (`groundOcclusion.ts`), under roads                                                                                                                                                                                                                                                                                                                                                                                |
| Contact shadows          | `ContactShadows`: one instanced quad under every cab, traffic car (the bus included) and pedestrian within 80 m, drawn in one call after the road markings and before the route ribbon (`GROUND_LAYERS.contact`). The shader draws an elliptical smooth falloff sized to the footprint (×1.4, full strength out to 0.6 of the radius), so a soft rim shows around the sills. It lies on the ground slope and shrinks and fades with height (gone above 6 m); strength fades out from 60 to 80 m. Same on every profile |

### Surface detail

`groundDetail.ts` loads the ground surface pack (asphalt, paving slabs, plaza stone blocks and foliage, one channel each; [[Textures#Surface packs]]). Terrain and road ribbons carry a `surface` weight attribute; the shader multiplies the vertex colour by the matching channel sampled in world space (4 m tile) plus broad asphalt wear patches (37 m, from the foliage channel). Walls and roofs sample the walls and roofs packs in `facadeMaterial`; see [[City and Landmarks#Buildings]]. The facade atlas is drawn at the profile's tile size with mipmaps and anisotropy; wall UVs snap to whole 4 m bays so windows are never cut at corners; glass panes get per-window tone, curtains, blinds and a fake sky reflection with Fresnel.

> [!info] Cost (headless Chrome, SwiftShader, 1280×720, DPR 1)
> Plain render ~132–156 ms, `full` without MSAA ~174 ms (+32 %), `full` with 4× MSAA ~390 ms. Software GL exaggerates MSAA; on a GPU the bloom mips and the extra full-screen passes are the real cost (+14 draw calls). Phones render straight to a 4× MSAA canvas: on tile-based mobile GPUs that resolves on-tile, with no half-float target (about 35 MB at 585 × 1266), resolve blit or full-screen pass. When the desktop chain runs, the canvas itself has no antialiasing. No phone cost has been measured on a device.

### Sky environment

`Stage.setSky` renders the painted sky once into the scene's environment map (`PMREMGenerator.fromScene`, 256), so car paint and glass reflect it. The environment intensity is 0.12 (`scene.environmentIntensity`). Three uses that value for every material whose `envMap` is null and ignores the material's own `envMapIntensity` (`WebGLRenderer`), so reflective materials set the same PMREM texture as their `envMap`: `reflectSky(material, intensity)` in `models/parts.ts` registers them and `Stage.setSky` hands them the texture (`setSkyReflection`; null again when the sky is disposed, so the garage falls back to its own environment). Same texture, same shader variant, same draw calls. Intensities: car paint and gold paint 1.0; rival cabs, traffic, pedestrians and passengers 0.4 (`REFLECTION.baked` on `bakedMaterial`, its per-atlas `WorldView` clones and `tintMaterial`). Their lamps are baked into the vertex colour above 1.0, so at 1.0 the sky fill pushed traffic head lamps into a bloom glare blob; at 0.4 only the lamp cores glow, chrome 1.3 (the `CHROME` trim and the GLB `chrome` material), cab glass 1.4, water 1.0 (`cityView.ts`). The intensity also scales the sky's diffuse fill on those materials, which lifts the cab off the road. Car paint is roughness 0.37, metalness 0.12 (`models/car.ts`). The garage preview renders the gradient from `render/environment.ts` (`applySkyEnvironment`) at 0.6. The background and fog use the panorama's horizon colour, `#8CD6FE` (`PANORAMA_HORIZON` in `sky.ts`).

## VFX

All per-cab effects are for **your** cab only and live in `render/vfx/`. `CabFxTracker` (`cabFx.ts`, pure) turns the predicted car state into emission rules each frame; `CabEffects` (glue) draws them. Counts scale with the quality profile's `vfx` (desktop 1, phone 0.6, low 0.35).

| Effect         | Trigger (`CabFxTracker`)                                                | Drawn by                                                                                                     |
| -------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Tyre smoke     | on the ground, drifting or handbrake, over 8 m/s; rate grows with speed | `ChunkPool` puff profile ([[#Smoke]])                                                                        |
| Skid marks     | same as smoke                                                           | `SkidMarks`: 600-segment ring buffer of dark quads at both rear wheels                                       |
| Exhaust flame  | `boost` = Turbo Tea or 0.6 s after a dash                               | additive `Particles` (shared with `WorldView`)                                                               |
| Dash burst     | dash cooldown jumps up                                                  | flame burst + FOV kick + shake                                                                               |
| Speed streaks  | ramp from 72 % to 98 % of top speed, full on Turbo Tea, brief on dash   | `SpeedTrails`: two camera-facing additive ribbons from the tail lights, max 7 m, cyan (orange when boosting) |
| Landing dust   | landing after ≥ 0.35 s in the air, size by air time                     | ring of pale dust clumps + camera kick                                                                       |
| Pickup sparkle | `pickup` event                                                          | additive sparkle burst + ring of puffs                                                                       |
| Dropoff coins  | `dropoff` event                                                         | `SoftPoints` with a "£" coin texture under gravity + flame sparks + confetti (`SoftPoints`, scaled by `vfx`) |
| Smash          | a prop breaks                                                           | brighter debris colours + dust puff + light shake + hit word ([[#Hit words]])                                |
| Coin pop       | own cab collects a coin (predicted)                                     | coin sprite flips up + gold sparks + "+£0.20" popup ([[Game Feel#Coins]])                                    |
| Prop shatter   | any cab drives into a tree, lamp, phone box…                            | tumbling low-poly chunks in the prop's colours + dust puff ([[Game Feel#Shattering street props]])           |
| Hit words      | smashes, bumps, poaches, wall clangs, big landings, spin-outs           | camera-facing comic sprites over the hit ([[#Hit words]])                                                    |

### Smoke

Tyre smoke, landing dust, debris puffs and the pickup puff ring are one `ChunkPool` in its `puff` shape (`render/chunks.ts`, owned by `CabEffects`): one draw call, no shadow casting, no alpha.

- **Shape.** One detail-1 icosphere (80 triangles, 0.07 jitter baked once from the seeded RNG). Variety comes from per-instance rotation, a squash (x 0.9–1.2, y 0.7–1, z 0.9–1.2) and a size spread of 0.6–1.4. Plan T4 asked for 4 jittered 20-triangle variants; a rough icosahedron read as a boulder, so there is one round mesh instead.
- **Shading.** The material is `MeshLambertMaterial` with an injected fragment mix: 80 % flat `albedo × (0.88, 0.87, 0.97)` and 20 % of the lit result. Shaded faces stay within about 85–90 % of lit ones, so facets are barely visible and the silhouette does the work. The lilac factor is the underside tint.
- **Motion.** Buoyancy +2.2 m/s² (plan T4: 0.6, which left the whole wake on the road), drag 1.8, no gravity, no floor. Fade is by scale, never alpha: `0.45 → 1.15` over the first 30 % of life, then to 0 (`puffScale`).
- **Near the camera.** `CabEffects` passes the camera to `ChunkPool.fadeNearEye` each frame. A clump has no size within 2.5 m of the camera and is full size from 6 m (`cameraFade`), so opaque smoke never hides traffic or the cab.
- **Pool.** Capacity is 200 × `vfx` (200 / 120 / 70). When full, a new puff replaces the one with the least life left.
- **Tyre smoke.** Spawns at the rear tyre contact points (0.2 m up), 5 overlapping clumps per spawn spread ±0.3 m, life 0.6–0.9 s, so the wake is one connected lumpy plume that widens and lifts. Colour `#F1EFF6`.
- **Landing dust.** At least 24 clumps (`LANDING_MIN_CLUMPS`, 22–40 scaled by strength), in a flattened ring (2.7 m along, 1.6 m across the cab) just outside the wheels, moving slowly outward and staying low. Colour `#F3EFE6`.
- **Density.** Smoke counts scale with `max(vfx, 0.6)`, because below that the plume breaks into separate blobs. Clump size is ×1 on desktop and low, ×1.3 on phone. Pickup puffs are `#C9E8D4`, debris puffs use the dust colour.
- **Reduced motion.** `CabEffects` takes the flag `LevelScene` reads for `ComicWords` as its fourth constructor argument. Smoke then has half the clumps and half the speed, and the pool is calm: scale `0.8 → 0.95`, so no fast swelling. The landing floor of 24 still applies.
- **Cost.** Up to 200 × 80 = 16k triangles when the pool is full, over the plan's 4.4k for smoke; typical staged frames add 1–7k. The effect director (task B) owns the global cap.
- **Seed.** The pool takes the seeded RNG of `CabEffects`, so `?fx=` captures repeat.

> [!note] Reduced motion
> With `prefers-reduced-motion: reduce` the camera never shakes, CSS animations stop and the speed-line overlay is hidden.

## Hit words

`ComicWords` (`render/vfx/comicWords.ts`) draws a comic word over a hit: a camera-facing sprite 2.4 m above the hit point. It pops in with an overshoot, wobbles, rises 1.6 m and fades over its 0.8 s life. With reduced motion the life is 0.5 s and the pop, wobble and rotation are dropped. Each word is picked from its kind's set by a hash of the hit's seed. Every word texture is drawn once during loading, after the font loads, and uploaded before the first frame ([[Client#Effects warm-up]]).

| Kind      | Words                       | Raised when                                                                                       |
| --------- | --------------------------- | ------------------------------------------------------------------------------------------------- |
| `smash`   | BAM!, CRASH!, SMASH!, KRAK! | a street or server prop breaks (anything but planter, small tree and stall)                       |
| `soft`    | POOF!, FWUMP!               | a planter, small tree or stall breaks                                                             |
| `bump`    | BONK!, WHAM!, THUD!         | two cabs, or a cab and traffic, touch at 3 m/s closing speed or more (never traffic with traffic) |
| `poach`   | POW!                        | a cab is poached (word at the victim)                                                             |
| `wall`    | CLANG!                      | the own cab hits a wall at 7 m/s or more                                                          |
| `landing` | THUMP!                      | the own cab lands after at least 0.8 s in the air                                                 |
| `slick`   | SKRRT!                      | a cab spins out on an oil slick                                                                   |
| `pigeon`  | SPLAT!                      | a cab spins out from a pigeon strike                                                              |

Limits (`WORD_LIMITS`): four words alive at once; one word per source every 0.25 s; words for other cabs only within 40 m of the own cab. A poach replaces a word still showing from the same source. Word size is 15 % of the screen height up to 12 m from the camera, easing to 8 % by 52 m. These words replace the old orange "SMASH!" popup.

## Camera

`CameraBoom` keeps the chase camera out of buildings: a ray from a pivot 1.5 m above the cab to the wanted camera spot is tested against every building wall (`CameraObstacles`, 2D segments with base and roof heights, 16 m grid). The camera stops 1.1 m short of the first hit, snaps in at once, eases back out at rate 2.5/s, rises up to 2.2 m while pulled in, is pushed 1.1 m clear of nearby walls and keeps 1.8 m over the terrain sampled along the ray.

`CameraDirector` picks the view (see [[Client#Chase camera]]). In chase views `ChaseCamera.kick(fov, shake)` adds a decaying FOV kick (up to +9°) and positional shake; mounted views ignore kicks, and so does the shift-end driver shot ([[Client#Chase camera]]). `CameraMoments` runs after the director for the shift-start swoop and the pickup/drop-off punch-in ([[Game Feel]]). While airborne the close chase camera lowers from 3.2 m to 2.1 m and looks 1.4 m higher, blended at rate 3/s; the other chase framings use their own air heights. Particles fade by their distance to the camera (`nearFade`): invisible within 1 m and fully visible from 3 m, so smoke and debris do not cover a mounted view. Particles update once per frame after the camera is placed, so they read the final eye position.

## Markers

| Marker           | Look                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Guide arrow      | off by default (G or Settings shows it); only while carrying, toward the drop-off, and not with GPS off; bevelled glossy extrusion with a dark backing, green `#3BE37A`, slight pulse                                                                                                                                                                                                                                                                                                                                                                                              |
| Pickup ring      | lime ring + additive halo on the stop of the nearest waiting customer within 40 m while empty (the real pickup zone)                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Passenger emblem | `passengerEmblems.ts`: a 128 px canvas disc with a dark rim (`#1b1b1b`), filled in the kind's `EMBLEM_HEX` colour (In a Hurry `#ff5a36`, Thrill-Seeker `#b04cff`, Nervous `#3fb6ff`, Group `#ffb300`, Tourist `#19c37d`, VIP `#ffd700`) and a white glyph: stopwatch, bolt, heart, crowd, camera, crown. Drawn on a 1.5 m plane. Above a waiting non-regular customer's cone marker (marker at 3 m, emblem at 4.6 m above the ground, plus the bob) and over a rival cab carrying a VIP (3.4 m above the cab, 1.2 times the size). Own cab shows none                              |
| Shortcut post    | Traffic cones at both ends of every gate, checkpoints included. Each slides from its gate end toward the middle until the ground is no lower than half a metre under the middle ([[Client#Shortcuts]]).                                                                                                                                                                                                                                                                                                                                                                            |
| Destination      | at the fare's drop-off point: pulsing double ring, glowing column, checkered flag on a pole, slanted label in the display font with the landmark name and a kicker: "DROP-OFF", or "DROP-OFF · 350 M" while carrying. The plate is 6.5 % of the screen height, at least 46 px (kicker 40 px and title 48 px on the 160 px canvas). Its top edge stays 4.5° above eye level at every distance, it is pulled in to 80 % of the far plane, and it slides to at most 30 % of the half-width from the screen centre, clear of the side panels (`labelPlacement` in `render/markers.ts`) |

## Passport

The marks and copy for the landmark passport. Rules: [[Game Rules#Passport]]. Code: [[Client#Passport]].

| Element      | Look                                                                                                                                                                                                                                             |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Street badge | A small round postmark disc drawn on the canvas, not an emoji: white with a red ring and three wavy bars. It sits beside the passenger emblem, or in its place when there is none. Shown on a marked waiting customer while its marker is shown. |
| Minimap ring | A white outer ring around the marked customer's dot. The ring is the signal, so it still reads when the dot colour is hard to see.                                                                                                               |
| Callout line | A second line on the drop-off callout: `NEW STAMP`, `GOLD STAMP`, `PASSPORT COMPLETE` or `ALL GOLD`, then the landmark name where there is one, `+N coins` and the page count `n/total`.                                                         |
| Results line | One line under the wallet lines: `Passport n/total`, then `+k new`, `g gold` and `+N coins`, each part shown only when above zero. It is hidden when the shift added no stamp and no gold.                                                       |
| Garage tiles | One tile per landmark on the page, in page order, with the landmark name. Each state has a shape and a label, not colour alone: not stamped (open circle, "not stamped"), stamped (filled circle, "stamped"), gold stamp (star, "gold stamp").   |

## Related

- [[Art Direction]]
- [[Client]]
- [[Game Rules]]
