---
title: Art Direction
tags:
  - art
  - design
---

# Art Direction

Target look: the five reference images in `docs/gdd/reference/` — **bright, saturated, chunky low-poly arcade**, golden hour, realistic vehicle proportions matching the **Poly Pro Universe** traffic pack, readable silhouettes, high-energy arcade clarity. London is our first city: `docs/gdd/reference/london-pickup.png` is the closest target.

Per-asset fidelity: the model boards in `docs/gdd/reference/boards/` (taxi and driver, character sheet, two street kits) set the bar for every model: faceted low-poly with crisp bevels, rich secondary detail, glossy paint and glowing lights. [[Tripo Reference Boards]] turns them into per-asset reference views.

> [!warning] Original work only
> References are mood targets. No logos, brand names or real-product markings. Landmarks are stylised interpretations.

## Pillars

1. **Sunny and saturated.** Warm sun, cyan-blue sky with painted cumulus clouds, light-blue distance haze (not grey fog).
2. **Crisp low-poly, flat-shaded.** Bevelled sculpted forms, clean planar/quad facets, flat or vertex colours; detail via silhouette, flush body kits, and colour blocks, not noisy textures. Vehicles use **1:1 uniform realistic proportions** matching `traffic_pack.glb` (no squashed or vertically-stretched silhouettes; circular wheel arches).
3. **Busy, alive streets.** Trees, lamp posts, crowds on pavements, buses, traffic, birds, boats on the Thames, shop awnings.
4. **Landmarks as hero props.** Each city has a few big, recognisable, stylised landmarks visible from far away (London: Elizabeth Tower with clock faces, Palace of Westminster, London Eye, Nelson's Column, red double-decker buses, red phone boxes).
5. **Loud arcade UI.** Heavy italic display type with dark outline and drop shadow, slanted dark panels, yellow/orange/purple accents, big numbers, punchy popups.

## Palette

| Role              | Colours                                                                                                                                                                                                          |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Taxi hero         | yellow `#FFC42E` (hue 43°; `#FFD22E` at 47° read olive in shade, `#FFC21A` was mustard), shade `#E39A00`, checker black `#1B1B1F` / white                                                                        |
| Sky               | painted panorama with white clouds (`tools/art/sky/`); fog and background `#8CD6FE` (`PANORAMA_HORIZON` in `sky.ts`)                                                                                             |
| London stone      | cream `#F1DDB0`, sandstone `#D9B77E`, Portland `#ECE6D6`                                                                                                                                                         |
| Townhouse pastels | pink `#F29BB4`, mint `#9FE0C2`, lilac `#B9A7F2`, peach `#FFC79A`, sky `#9CCFF5`, brick `#C8553D`                                                                                                                 |
| Street            | lilac-grey asphalt `#6D6B74` on major roads (minor and service a step lighter), lane yellow `#FFD23F`, lane white `#F5F5F5`, warm pavement `#C2BBB1`, kerb with a light top `#E4DCCD` and a dark riser `#67626A` |
| Nature            | grass `#698C4E`, tree `#4CBB4A` / `#2E9E45`, water `#3FA9F5` → `#1D7FD8`                                                                                                                                         |
| Accent            | bus red `#E2231A`, UI purple `#5B2BC2`, UI orange `#FF8A00`, success green `#3BE37A`                                                                                                                             |

## Lighting & rendering (three.js)

- `MeshStandardMaterial` with `flatShading: true`, low metalness, roughness 0.6–0.9; vertex colours where possible to keep draw calls low. Car paint: roughness 0.37, metalness 0.12, reflecting the sky environment, for a toy-glossy look.
- Hemisphere light (pale blue `#C6DCFF` sky, warm `#C4A284` ground, intensity 2.6) + one warm directional sun (`#FFE2B6`, intensity 3.5, about 25° elevation from the south-west, a fixed golden hour) with soft shadows; the sky panorama carries a shader patch (`skyShader.ts`) with an HDR sun disc, corona, warm horizon halo and slow cloud drift, and roads are wet-sheened (sky reflection at 0.75, puddle patches at roughness down to 0.16, lamp streaks from `LampHalos`); a graded tone curve (Neutral, then saturation 1.18, contrast 1.06, cool shadows and warm highlights) on every profile, exposure 1.1, sRGB output. Targets: lit road L 0.38–0.48, shaded road 0.26–0.34 and blue-violet, sunlit stone about 0.70 (see [[Fidelity Gap - Art Direction#Look scorecard]]).
- Post: desktop runs bloom on emissive/bright; phone and low render direct. There is no screen-space AO: models carry baked vertex AO on every profile (see Assets pipeline). The grade is in the tone curve, so all three match; the vignette is a CSS overlay. Speed lines and FOV kick at high speed.
- Distance: light-blue linear fog from 300 m, matching the horizon colour.

## Characters

- **Locked style — "Crafted Toy Arcade" (Target A):** Aim for Poki / web-arcade 1-second thumbnail and 120 km/h chase-cam readability (Subway Surfers / Crazy Taxi / LEGO Movie energy matching `docs/gdd/reference/london-pickup.png` and `docs/gdd/reference/sf-dropoff.png`). Explicitly **avoid** cheap voxel / Roblox / Minecraft box-and-pixel clones.
- **Head & body proportions:** Faceted, slightly taller heads (`height:width ≈ 1.3`) with a crisp tapered V-jaw/chin, flat-shaded cheek planes, flush ears, and an angled sculpted nose wedge — never stubby cylinders or raw cubes.
- **3D sculpted polygon faces (no 2D face decals, no voxel pixel-dot eyes):** Expressions are chunky 3D geometry built from angled faceted wedges and trapezoids (`ped_face_*.glb`, 6 moods: `grin`, `smirk`, `excited`, `impatient`, `surprised`, `laugh`) — bold wide joyful white-teeth grins, clean angled brows, smooth chevron laughs, tapered hexagonal "O" surprise, and cheek-lifted smirk. Never put tiny white square pixel-glint dots in eye corners, and never use 2D normal-mapped face stickers.
- **Hair framing & structural crowd variety:** Dynamic angled swept hair fringes/bangs (including bangs peeking beneath caps and beanies), chunky 3D beards (`ped_head_beard`), and bold sunglasses / thick-framed glasses (`ped_head_spiky`, `ped_head_parted`) so street crowds vary structurally rather than looking like bare clone heads with swapped mouths.
- **Two-tier rule (Target A vs. Target B):** Street crowds and gameplay passengers strictly follow **Target A** (`london-pickup.png` / `sf-dropoff.png`) for Chromebook/Poki performance and distance clarity. Reserve **Target B** (`docs/gdd/reference/boards/character-driver.png`) richer sculpted detail (layered hair spikes, nuanced eye/brow planes) strictly for close-up hero driver UI/garage contexts.
- **Behaviour:** Drivers lean an arm out of the window and fist-pump on tips. Pedestrians cheer near the cab after a tip or dropoff and leap clear of cars; only customers hail the cab, and the customer runs and leaps into the cab on pickup.

## Vehicles (Crafted Toy Low-Poly)

- **Locked cab style:** All 12 player cabs (`cabbie`, `roadster`, `cruiser`, `hatch`, `float`, `cart`, `tuktuk`, `icecream`, `ecar`, `cabrio`, `limo`, `pickup`) are sculpted procedurally in pure `bpy`/`bmesh` (`tools/art/cabs/sculpt.py`, `sculpt_cabs.py`, `tuktuk.py`) using true multi-station 3D surfaces (plan taper, nose/tail lean, fender tumblehome, crowned hoods/roofs, curved wraparound bumpers, and chamfered gasketed windows) matching the calibrated reference boards in `docs/gdd/reference/boards/cabs/`.
- **Visual rules:** Flat-shaded planar/bevelled facets (`use_smooth = False`), `#FFC42E` taxi yellow (plus cream `#FFF6E3` accents on `float`, charcoal `#353A42` curved canopy on `tuktuk`, champagne `#CFC3A4` trim on `limo`, glowing `#30D8FF` cyan EV accents on `ecar`), 2-row checker belt stripe (`UV1`) framed cleanly by yellow shoulder paint above, chamfered-corner solid glass panes with closed-ring dark rubber gaskets, arched wheelhouses, chunky stock wing mirrors (`mirrors_0`), pure boxy yellow transit van silhouette for `icecream` (no cone/hatch/awning), strictly 3-wheeled `tuktuk` with jutting yellow front mudguard, and open-top `cabrio` with dark sports rollbar and zero glass or roof behind `driver_seat`.

## Assets pipeline

- Models are authored as **Blender Python scripts** (`tools/art/*.py`), run headless (`Blender --background --factory-startup --python <script> -- <out.glb>`), exported to `client/public/models/*.glb`. Scripts are the source of truth; GLBs are committed build output.
- **Mobile rule**: the silhouette is geometry, detail is texture. Anything that can be done with baking, texturing and UV mapping instead of polygons is (street props: [[City and Landmarks#Prop atlas]]).
- Budget: the player cab ≤ 6k tris, every other vehicle ≤ 3k tris, each pedestrian ≤ 600 tris, each landmark ≤ 15k tris, total models ≤ 3,932,160 bytes.
- Named nodes for animation (`wheel_fl`, `wheel_fr`, `wheel_rl`, `wheel_rr`, `steer_fl`, `steer_fr`, `door_l`, `eye_wheel`…).
- **Budgets and contract:** `tools/art/budgets.json` is the single source of every model and texture budget. Nothing else holds a number.
  - `totalBytes`: all `client/public/models/*.glb` together, except the on-demand character kit (3,932,160 bytes; raised from 3,670,016 on 2026-12-07 when the ten cabs, the crowd figures and the Phase 3 street props met at 3,678,106 bytes; to be brought back down in the optimisation phase).
  - `families`: each GLB belongs to exactly one family (its `assets` are file names, or `*` patterns such as `hair_*` for the character kit, which are not required to exist), which sets `trisPerRoot` (each top-level node of the scene), the `nodes` every root must contain and the `materials` the file must use. Patterns take `*` as a wildcard (`paint_*`, `*_wheel_fl` for the prefixed traffic roots).
  - `groups`: byte sub-budgets over several families (vehicles and characters ≤ 2,097,152 bytes: ten cabs plus the crowd figures).
  - `textures`: the largest width each quality profile loads (4096 / 2048 / 2048) and the vertical strips (`textures/facade/maps` stacks 10 square tiles).
- **`npm run art:check`** (`tools/art/check.ts`) parses every GLB with `GLTFLoader.parseAsync` and every `client/public/**/*.ktx2` header. It fails on:
  - a root over its family's tris, a family group or the total over its bytes;
  - a missing node or material, a GLB that no family lists, or a listed GLB that is missing;
  - a body-kit part mesh whose attribute set (names, indexed or not) differs from its host mesh of the same material, which the client could not merge;
  - a KTX2 whose width disagrees with its `-<size>` name, that is not a power of two (per tile for strips), lacks a full mip chain, is wider than every profile, or has no variant within some profile's maximum.

  `tools/art/check.test.ts` runs the same check, so `npm test` fails on a regression. The pure rules live in `tools/art/budget.ts`.

  `node tools/art/check.ts [--family NAME] FILE…` checks single GLBs against their family's per-file rules (family from the file name unless given; no totals or missing-asset checks). `cabbie.py` and the intake call it through `tools/art/contract.py` before they move a staged file into place.

- **Export gate:** `export(roots, filename)` in `tools/art/common.py` reads the family's `trisPerRoot` from `budgets.json`, prints each root's count and exits non-zero without writing the file when a root is over budget, or when no family lists the file. `citykit.py` exports (landmarks, street props) are only covered by `art:check`.
- **Vertex AO:** `bake_vertex_ao(roots)` in `tools/art/common.py` runs a Cycles AO bake (48 samples, 0.9 m distance, strength 0.8) into the float point attribute `_ao` (1 = open) of every mesh under each root, one root at a time over a ground plane when the root rests on z = 0. Call it before `export`; the exporter writes it as `_AO` (`export_attributes`), GLTFLoader exposes it as `_ao`, and the client renames it `ao`. `vehicles.py`, `characters.py` (pedestrians), `animals.py`, `city_props.py` and `prop_atlas.py` call it. Parts that never coexist go through `bake_vertex_ao_groups(groups)`, a list of (targets, occluders) mesh lists where only the targets receive `_ao`: `cabbie.py` bakes the body with the stock kit, then each non-stock part variant against the stock kit minus its own slot. The attribute costs 4 bytes per vertex plus an accessor per primitive, and stops the exporter sharing identical wheels, so `traffic.glb` is about 250 KB. All models share the 3,932,160-byte budget in `tools/art/budgets.json` (see [[UI and VFX]] for the render side).
- **Client contract:** `bakeModel`, `bakeTinted` and `bakeAnimal` always output `ao` (1 where nothing was baked), so merged, `BatchedMesh` and instanced geometry stays consistent. A material opts in with `withVertexAo(material)` (`render/vertexAo.ts`): the `USE_VERTEX_AO` define makes `aomap_fragment` multiply indirect diffuse and specular by `vAo`. Direct sun light is untouched. Opted in: traffic, figures and passengers (`tintMaterial`), animals, street props and trees, smashable props, closures, boats and gulls, and the cab and its driver. `buildCar` gives every mesh an `ao` attribute before fitting parts (1 where nothing was baked, so a part variant never reads the missing attribute as 0 and goes black), then swaps each material for its `withBakedAo` copy (`models/parts.ts`: a cached clone with the define, sky reflection kept; the glass is left out). `bakeCabParts` carries `ao` into the remote batches, whose materials are opted in the same way.

- **Model intake:** Tripo models (character bodies, kit pieces) go through `tools/art/intake.py`, one command per asset (`npm run art:intake -- <file.glb>`). It stands the model in the contract frame (+X forward, 1.75 / 1.68 m), decimates to the family budget, bakes its base colour into the shared `character_kit` atlas, renames to the contract, fits the 18-bone skeleton with rigid weights, builds the face and hand shape keys, and runs the budget rules before writing the GLB. The delivery checklist is [[Model Delivery]]; the cab is cut by [[Cab Customisation]], not by intake. `npm run art:intake:dryrun` proves it on stand-ins built in Blender.

## Related

- [[Game Design Document]] — gameplay.
- [[Client]] — render pipeline.
