---
title: Vehicles and Characters
tags:
  - art
  - client
---

# Vehicles and Characters

Everything that moves or is alive: the twelve player cabs (four free starters and eight paid cabs), the persona figures in them, traffic including the double-decker bus, pedestrians, pavement crowds and customers. Look and palette follow [[Art Direction]].

## Regenerate

```sh
npm run art:vehicles
```

Runs Blender headless (`--background --factory-startup`) on `tools/art/vehicles.py` (which also builds the cab from `tools/art/cabbie.py`), writing to `client/public/models/`. The scripts are the source of truth; the GLBs are committed build output. The same run writes the vehicle atlas to `client/public/textures/` ([[#Vehicle atlas]]). `icecream.glb` is not byte-deterministic between runs (it predates the traffic roster), so a rerun changes its bytes. In the Claude Code sandbox Blender has to run outside the sandbox.

Turntables for judging a model (Eevee, four views each):

```sh
/Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup \
  --python tools/art/turntable.py -- client/public/models <out-dir> cabbie traffic:bus
```

`file` renders the first root in the file, `file:root` a named root.

To compare a model with its [[Tripo Reference Boards|reference board]], render the same four orthographic views (front, right, back, left on light grey) and put them beside the board:

```sh
/Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup \
  --python tools/art/board_render.py -- client/public/models/cabbie.glb cabbie <out-dir>
```

| Script             | Contents                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `common.py`        | scene reset, sRGB materials, chamfered boxes, cylinders, side-profile extrusion, decals and block lettering, `Builder` (merges parts into one mesh with material slots), export with tri report                                                                                                                                                                                                                                                                                                                                                                         |
| `cabs/`            | Crafted Toy Low-Poly v2 sculpted procedural builder package (`sculpt.py`, `sculpt_cabs.py`, `tuktuk.py`, `toy_cabs.py`, `toy_builder.py`, `builder.py`, `specs.py`, `mesh_ops.py`) generating all 12 playable cabs directly in `bpy`/`bmesh` against `docs/gdd/reference/boards/cabs/*.png`, with multi-station 3D curved hull surfaces, outward-wound arched fenders, bevelled roof domes, chamfered gasketed windows, hinged sculpted `+Y` `door_l`, UK RHD `driver_seat` + `steering_wheel`, metric kit anchors, and `tuktuk` 3-wheel charcoal-canopy trike assembly |
| `car_parts.py`     | shared NFS body-kit variants (`frontBumper_0..3`, `rearBumper_0..3`, `skirts_0..3`, `hood_0..3`, `spoiler_0..4`, `mirrors_0..3`, `roofScoop_0..3`, `exhaust_0..3`), 14-segment lathed tyres + brake rotors/calipers + 7 rim variants (`rims_0..6`), UV0 + UV1 decal projection, and effect anchors                                                                                                                                                                                                                                                                      |
| `cabbie.py`        | builds `cabbie.glb` via `pack_cabs.build_cab("cabbie")`, bakes kit AO, unwraps UV0/UV1, stages and validates via `art:check`. Run alone: `Blender --background --factory-startup --python tools/art/cabbie.py`                                                                                                                                                                                                                                                                                                                                                          |
| `vehicles.py`      | builds the nine remaining player cabs via `pack_cabs.build_cab(name)`, plus sculpted traffic `blackcab` (`SM_Vehicle_Land_Taxi.fbx`) and London double-decker `bus` (`SM_Vehicle_Land_Bus.fbx` lower deck + sculpted upper deck) into `traffic.glb`                                                                                                                                                                                                                                                                                                                     |
| `vehicle_atlas.py` | the traffic vehicle atlas: `CELLS` (the one source of cell rectangles), both sheets drawn from them, the 512 px PNG in `tools/art/source/`, and the KTX2 encodes through `ktx2.sh`                                                                                                                                                                                                                                                                                                                                                                                      |
| `turntable.py`     | Eevee renders for review                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `board_render.py`  | four orthographic views in the reference-board layout (frame fitted to tall or wide models), for side-by-side comparison                                                                                                                                                                                                                                                                                                                                                                                                                                                |

> [!note] Export settings
> The procedural GLBs ship without normals. UVs: the cab ships UV0 and UV1 (decal space, [[Cab Customisation#Decal space (UV1)]]), and `traffic.glb` ships `TEXCOORD_0` on every mesh, addressing the vehicle atlas ([[#Vehicle atlas]]). The cab's paint samples the per-build livery (paint, sill shading, decals) on UV1. The client projects plate UVs. An authored cab can ship normals and a neutral base-colour atlas on UV0; the game retains that atlas when replacing the paint colour (without decals for now) and uses the same atlas in the remote cab instances.

## Files and nodes

Models face **+x** (three.js), stand on `y = 0`; driver's side is the right (+z, UK).

| File           | Roots      | Named nodes                                                                                                                                                                                                                                                                                                                                                                                                     |
| -------------- | ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cabbie.glb`   | `cabbie`   | `body`, `wheel_fl/fr/rl/rr` (spin about z), `steer_fl/fr` (pivot, turn about y), `driver_seat`, `steering_wheel`, `door_l` (hinge at its front edge); part variants `frontBumper_0/1`, `rearBumper_0/1`, `skirts_0/1`, `hood_0/1`, `spoiler_0/1/3`, `mirrors_0`, `exhaust_0/1`, `rims_0…3_<wheel>` ([[Cab Customisation#Part contract]])                                                                        |
| `roadster.glb` | `roadster` | `body`, `wheel_fl/fr/rl/rr` (spin about z), `steer_fl/fr` (pivot, turn about y), `driver_seat`, `steering_wheel`, `door_l`; part variants `spoiler_0/1/3`, `exhaust_0/1`, `rims_0…3_<wheel>`. No bumpers, skirts, hood or mirrors.                                                                                                                                                                              |
| `hatch.glb`    | `hatch`    | `body`, `wheel_fl/fr/rl/rr` (spin about z), `steer_fl/fr` (pivot, turn about y), `driver_seat`, `steering_wheel`, `door_l`; part variants `spoiler_1/3`, `exhaust_0/1`, `rims_0…3_<wheel>`. No bumpers, skirts, hood or mirrors.                                                                                                                                                                                |
| `ecar.glb`     | `ecar`     | `body`, `wheel_fl/fr/rl/rr` (spin about z), `steer_fl/fr` (pivot, turn about y), `driver_seat`, `steering_wheel`, `door_l`; part variants `spoiler_1/3`, `exhaust_0/1` (`exhaust_0` is empty, as on the float), `rims_0…3_<wheel>`. No bumpers, skirts, hood or mirrors.                                                                                                                                        |
| `cabrio.glb`   | `cabrio`   | `body`, `wheel_fl/fr/rl/rr` (spin about z), `steer_fl/fr` (pivot, turn about y), `driver_seat`, `steering_wheel`, `door_l`; part variants `spoiler_1/3`, `exhaust_0/1`, `rims_0…3_<wheel>`. No bumpers, skirts, hood or mirrors.                                                                                                                                                                                |
| `limo.glb`     | `limo`     | `body`, `wheel_fl/fr/rl/rr` (spin about z), `steer_fl/fr` (pivot, turn about y), `driver_seat`, `steering_wheel`, `door_l`; part variants `spoiler_1/3`, `exhaust_0/1`, `rims_0…3_<wheel>`. No bumpers, skirts, hood or mirrors.                                                                                                                                                                                |
| `pickup.glb`   | `pickup`   | `body`, `wheel_fl/fr/rl/rr` (spin about z), `steer_fl/fr` (pivot, turn about y), `driver_seat`, `steering_wheel`, `door_l`; part variants `spoiler_1/3`, `exhaust_0/1`, `rims_0…3_<wheel>`. No bumpers, skirts, hood or mirrors.                                                                                                                                                                                |
| `float.glb`    | `float`    | `body`, `wheel_fl/fr/rl/rr` (spin about z), `steer_fl/fr` (pivot, turn about y), `driver_seat`, `steering_wheel`, `door_l`; part variants `spoiler_1/3`, `exhaust_1` (`exhaust_0` is empty: the stock float has no exhaust tip), `rims_0…3_<wheel>`. No bumpers, skirts, hood or mirrors.                                                                                                                       |
| `cart.glb`     | `cart`     | `body`, `wheel_fl/fr/rl/rr` (spin about z), `steer_fl/fr` (pivot, turn about y), `driver_seat`, `steering_wheel`, `door_l` (side safety rail); Crafted Toy Low-Poly 4-wheel electric park shuttle (`tools/art/cabs/sculpt_cabs.py`) with open step-through footwell, mid-body seat plinth, 4-post dark canopy roof, rear upper transom glass, and `mirrors_0`                                                   |
| `icecream.glb` | `icecream` | `body`, `wheel_fl/fr/rl/rr` (spin about z), `steer_fl/fr` (pivot, turn about y), `driver_seat`, `steering_wheel`, `door_l`; wide-body stubby-nosed yellow panel transit van (**Camden Van**, `tools/art/cabs/sculpt_cabs.py`, side sliding-door track & pull handle, twin rear barn-door windows, no ice-cream props); part variants `spoiler_1/3`, `exhaust_0/1`, `rims_0…3_<wheel>`.                          |
| `tuktuk.glb`   | `tuktuk`   | `body`, `wheel_fl` (the single centred front wheel), `wheel_rl/rr`, `steer_fl`, `door_l`, `driver_seat`, `steering_wheel`. Pure-code Crafted Toy Low-Poly 3-wheel auto-rickshaw (`tools/art/cabs/tuktuk.py`) with faceted yellow nose shield, jutting yellow mudguard, octagonal cyclops headlamp, and charcoal (`#353A42`) curved faceted soft-top canopy wrapping down the rear. No `wheel_fr` or `steer_fr`. |

| `traffic.glb` | `sedan`, `hatchback`, `van`, `estate`, `compact`, `blackcab`, `bus` | children prefixed with the root name; `{root}_wheel_fl/fr/rl/rr` (the front two under `{root}_steer_fl/fr`), one mesh shared by the four wheels of a root; `TEXCOORD_0` on every mesh. Near wheels are drawn apart, see [[#Traffic wheels]] |
| `ped_<name>.glb`, `ped_<name>_far.glb` | `ped_<name>`, `ped_<name>_far` | `rig` with the 18 bones and the skinned mesh `figure`; a near and a far file per figure, made from the pack ([[Model Delivery#Crowd figures]]) |

### Effect anchors

Every cab carries eight empty nodes: `fx_exhaust_0_l/r`, `fx_exhaust_1_l/r`, `fx_tail_l/r` and `fx_wheel_rl/rr`. `effect_anchors` (`tools/art/common.py`) writes them from `anchor_points` in `vehicles.py` and `cabbie.py`, and `tools/art/budgets.json` lists them among the required nodes, so `art:check` fails a cab without them. They are empties: no geometry, nothing to draw. `cabAnchors(car, exhaustVariant)` (`render/cabAnchors.ts`) reads them once per model and variant, in model space (x forward, y up, z right). `CabEffects` and `RemoteTrails` place smoke, sparks, skid marks, flames and ribbons from them.

- `fx_exhaust_<variant>_*`: the flame starts here, with the pipes of the equipped `exhaust` part (`CabEffects.setCab(car, look.parts.exhaust)`). `x` is the rear face of the body, so the cone leaves the bumper instead of starting inside it (`vehicles.py` bumpers reach 0.25 m behind the body, the stock tailpipe ends inside them). A cab with one tailpipe puts both anchors on it and draws one flame (`singleExhaust`): every cab but the stock cabbie, whose oval variant also has one pipe.
- `fx_tail_*`: the tail lamps. The two local ribbons start behind them in plan, a remote cab's single ribbon halfway between them. A grounded ribbon lies on the road (0.15 m); in the air it rides at the lamp height.
- `fx_wheel_rl/rr`: the rear tyres' contact points, at `y = 0` under the wheel centres. Smoke, drift sparks and skid marks start here.

The effects scale the anchors with the body (`DOUBLE_DECKER_SCALE`, 1.2, in `render/cabSize.ts`). If a model is missing from the library, or lacks a node, `cabAnchors` returns the anchors of the stand-in box instead.

Material names are part of the contract:

| Material          | Client behaviour                                                                                                                                                                                                               |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `paint*`          | Taxis use the selected paint (with its finish) or gold for gold/royal tiers, multiplied by an authored neutral atlas when present. The cab paints its livery texture on UV1. Traffic is tinted per instance.                   |
| `trim`            | bumpers and belt strip; chrome for chrome/gold, glowing purple for royal                                                                                                                                                       |
| `light_brake`     | per-rig copy, glows when braking                                                                                                                                                                                               |
| `light_reverse`   | per-rig copy, glows while reversing (replaces the old reverse cubes)                                                                                                                                                           |
| `light_tail_core` | always-on red core of the cab's tail clusters (authored emission)                                                                                                                                                              |
| `light_head`      | shared per lamp tint (`lightTint`)                                                                                                                                                                                             |
| `plate`           | own cab and garage: canvas texture with the account plate, else the cab's `PLATES` entry (`TXW-01` to `TXW-11`; `TXW-04` is unused). `mapPlate` gives each side of the plate mesh its own texture box (`render/models/car.ts`) |
| `glass`           | casts no shadow; one material per window tint (`glassMaterial`)                                                                                                                                                                |

| `skin`, `hair`, `top`, `bottom` | crowd figures: the colour zones, tinted per person (see [[#Drawing]]); `detail` keeps its baked colour |

## Budgets

| Model                         | Triangles (default / heaviest kit) | Budget                 |
| ----------------------------- | ---------------------------------- | ---------------------- |
| `cabbie`                      | 5676 / 7908                        | 6500 / 8500 (heaviest) |
| `roadster`                    | 5256 / 7408                        | 6500 / 8500 (heaviest) |
| `cruiser` (Strand Cruiser)    | 5240 / 7392                        | 6500 / 8500 (heaviest) |
| `hatch`                       | 5444 / 7596                        | 6500 / 8500 (heaviest) |
| `float` (Dawn Float)          | 6104 / 8480                        | 6500 / 8500 (heaviest) |
| `cart` (Hyde Park Cart)       | 4436 / 6812                        | 6500 / 8500 (heaviest) |
| `icecream` (Camden Van)       | 5148 / 7380                        | 6500 / 8500 (heaviest) |
| `tuktuk` (Brick Lane Tuk-Tuk) | 3564 / 5812                        | 6500 / 8500 (heaviest) |
| `ecar` (Shoreditch Volt)      | 5588 / 7964                        | 6500 / 8500 (heaviest) |
| `cabrio` (Chelsea Cabrio)     | 4596 / 6676                        | 6500 / 8500 (heaviest) |
| `limo` (Mayfair Stretch)      | 5696 / 7928                        | 6500 / 8500 (heaviest) |
| `pickup` (Big Tex)            | 5648 / 7880                        | 6500 / 8500 (heaviest) |
| traffic `blackcab`            | 3866                               | 5000                   |
| traffic `bus` (double-decker) | 4647                               | 5000                   |
| crowd figures, near           | 599–600                            | 600                    |
| crowd figures, far            | 199–200                            | 200                    |

All 12 player cabs (`cabbie`, `roadster`, `cruiser`, `hatch`, `float`, `cart`, `tuktuk`, `icecream`, `ecar`, `cabrio`, `limo`, `pickup`) are authored procedurally in pure `bpy`/`bmesh` (`tools/art/cabs/sculpt.py`, `sculpt_cabs.py`, `tuktuk.py`) matching the Crafted Toy Low-Poly reference boards in `docs/gdd/reference/boards/cabs/`, with continuous manifold flanks, grounded horseshoe wheel arches, unified full-width bonnets, horizontally-mitered pillars & door frames, exact 2D miter-inset window gaskets, and surface-hugging wraparound headlamps (`ecar`, `cabrio`, `cart`), at `302–353 KB` per GLB and strictly within the `6,500` default / `8,500` heaviest-kit triangle budget verified by `npm run art:check`, `npm run art:audit`, and `npm run art:topo-audit` (`tools/art/topo_audit.py`). `traffic.glb` (`blackcab` and the double-decker `bus` lower deck) remains derived from `traffic_pack.glb`. Budgets live in `tools/art/budgets.json` ([[Art Direction#Assets pipeline]]). The cab triangle counts are the default kit (every slot at variant 0) and the heaviest kit (the heaviest variant of each slot), counted the way `tools/art/budget.ts` counts them, with spare variants left out of the default.

## Client side

- `render/models/library.ts`: `loadLibrary()` loads every GLB once (the loader chunk is imported lazily). It never rejects: a file that fails is logged once and its models fall back to plain stand-in boxes. The garage preview waits for it before showing a car; `Match.start` waits for it together with the city.
- `buildCar(car, driver, tier)` clones the taxi, swaps tier materials, seats the player's persona (`PersonaFigure`, seated, cab detail) at `driver_seat`, furnishes the cabin (`models/cabin.ts`, see [[#Cabin interior]]), and returns a rig with `update`, `seat(passenger)`, `celebrate()` (persona fist-pump, `fist_r` and `cheer` keys) and `swingDoor()` (`doorSwing`). Remote cabs are baked to one geometry per car × driver × tier × body look (`bodyLookKey`: parts, paint, finish, tints, decals; never trail, horn or plate).

## Cabin interior

Glass: every pane uses `glassMaterial(tint)`; stock is a dark tint (`#0d1820`) at 50 % opacity (window tints use their colour at 72 %) with roughness 0.05 and no depth write, so it reads darker than the body while the driver and passenger still read through the windows in daylight (check `?shot=pickup`). The GLB's own glass (55 % opacity, glossy) turned milky under the old studio environment. The pane reflects the painted sky at 1.4 through its own `envMap` (see [[UI and VFX#Sky environment]]); the standard material's Fresnel gives the grazing sheen without an extra pass or material. For rival cabs `takeGlass` lifts the panes out before baking, and `WorldView` draws them as one transparent instanced batch per car model and window tint (one extra draw call each).

The GLBs carry an open cabin, not a solid body up to the belt line. `vehicles.py` lowers the cabin floor to `max(wheel-arch top + 4 cm, belt − 30 cm)`, so the floor sits just above the arch tops. Door-sill walls (6 cm thick, paint outside, cabin-coloured inside) run from the floor to the belt along the cabin, and the dashboard, front seat backs and traffic dummy seat all stand on that floor. Vans with a cargo box keep the cargo area closed. `cabinLayout(model)` reads the cabin from the nodes in every model, so no GLB edit is needed:

| Value           | Taken from                                                    |
| --------------- | ------------------------------------------------------------- |
| `seat`          | the `driver_seat` node                                        |
| `belt`          | lowest `glass` vertex                                         |
| `roof`          | highest `glass` vertex                                        |
| `rear`          | rear window top edge (rearmost glass within 6 cm of the roof) |
| `front`         | windscreen top edge (foremost glass in the same band)         |
| `halfWidth`     | widest `interior` vertex                                      |
| `roofHalfWidth` | widest glass vertex in the same band                          |
| `backTop`       | top of the front seat backs (highest `interior` vertex)       |

Every GLB `interior` material is swapped for `CAB_INTERIOR` (`cab_interior`, `#9a9488` light grey-beige plastic, double-sided like the GLB) in `buildCar` for player cabs and in `trafficGeometry` for traffic, so the cabin reads light rather than black. The outside `trim` is not touched on plain tiers. `furnishCabin` adds, in tan leather: a headrest on each front seat back (`#6e4a33`), a front seat cushion on each side and the rear bench (`#8a5a3c`). Each front cushion's top sits at the `driver_seat` node's height, and the rear bench cushion shares that top. The rear bench backrest rises from that same height to 4 cm under the passenger's shoulders. A cream headliner (`#cfc7b6`, faintly emissive so it stays light from inside) sits 6 cm under the roof and spans the roof-line glass (`rear` to `front`, `roofHalfWidth` either side), so the cockpit view no longer looks at the dark underside of the roof panel. A cab with no roof glass behind the driver gets no headliner (`cabinLayout` returns no `roof`). A model without glass, interior or `driver_seat` (the stand-in box) gets no furniture and no passenger seat.

### Passenger

While a fare is aboard, its riders sit on the rear bench: one for most fares, one per stop for a group (2 or 3, see [[Game Rules#Group legs]]). `passenger_seat` is the bench, 0.2 m ahead of the rear window top with the head 10 cm under the roof; it holds three `rider_seat` nodes from `riderSpots`. The first is kerbside, across from the driver, the second behind the driver, the third in the middle. They sit `reach` either side of the centre: the bench half-width less its 8 cm inset (no wider than the roof's half-width) less 0.24 m, half a rider's shoulders, and never closer than `driver_seat.z`. On the London cab that is ±0.44 m, so three riders sit side by side without overlapping. A cab with no roof glass behind the driver is open (only the Chelsea Cabrio): `cabinLayout` takes `rear` from the interior instead, and the figure's origin sits at the driver's seat height less `SEATED_HIP`. The `sit` clip carries its real pelvis height, 0.28 m under the standing one (`SEATED_DROP`), so `SEATED_HIP`, `SEATED_SHOULDER` and `SEATED_HEIGHT` in `render/crowd.ts` are the standing measures less that drop (0.66 m, the underside of the seated thighs: the lowest hip joint of the six figures less the thigh's radius), so the thighs rest on the seat (`passengerSpot`). The figure is that customer's crowd figure (`customerId % 6`) with the same four colours as on the kerb, at the art size (not the 1.15 street scale of [[#Drawing]]): the seat is placed for the tallest figure (1.75 m) and the bench back ends under the lowest shoulder (1.18 m), so head and shoulders show through the windows. It holds the one-frame `sit` clip: thighs forward, shins down, hands on the knees. The intake weights put the hip joint at crotch height, so the top of the thigh does not bend fully; only the head and shoulders show through the windows, so this is not seen in play. A test reads the six shipped files and fails if a figure outgrows those two numbers.

- Own cab: `CarRig.seat(seating)` takes one entry per `rider_seat` and swaps one `InstancedMesh` (count 1, `crowdMaterial` and `crowdDepthMaterial`) under each seat whose rider changed; it rides the chassis with the body lean. The cockpit trim never hides it.
- Rival cabs: `WorldView` pushes one instance per seated rider into `SeatedPassengers` (one instanced layer per crowd figure), placed with the cab's lean matrix × the car's `passengerSeats` matrix for that seat.
- When: `Riders` (`render/passengers.ts`) keeps the riders per cab, in seat order. A rider shows when the cab has a fare (`self.fare` / `hasFare`), is booked to it, and is not mid-jump; a rider mid-jump leaves its seat empty, so the others never shift seats. Riders appear when their boarding jump lands, go at once when they get out (the exit jump starts) or when the fare bails, and on a poach the whole group moves to the poacher's cab once the jump out lands.
- Group riders: `riderIds(customerId, stops)` gives one id per rider, the customer's own first and then `customerId + k × 1,000,003`, capped at `GROUP.maxStops`. The ids pick each rider's crowd figure and look, so the members of a group look different. A waiting group stands at its kerb point in a row along the kerb, `MEMBER_GAP` apart (`kerbGroup`, `render/kerbside.ts`: along the nearest road first, then any bearing; never on a road, a wall, water or a street prop; stacked on the kerb point if nowhere is free). They dodge and react together, and only the first shows the marker and ring. At pickup every member jumps in, 0.15 s apart. At each drop-off the riders aboard less `stopsLeft` get out, the last seated first, landing 0.8 m apart along the cab; a group that ends early (shared-clock overtime) gets out together. A poached group jumps across together.

- The seated figure is a `PersonaFigure` built from the v4 persona and the modular pack character kit (`pack_characters` atlas). Its detail levels and rival layer are in [[Persona]]. `PersonaFigure.look` yaws the `neck` and `head` bones about the seat's up axis (40 % neck, 60 % head) toward a world point, so hair, glasses and hats skinned to them follow with no seam; `lookAhead` puts them back to rest. The shift-end shot no longer uses it: it frames the whole car while the cab drifts to a stop (see [[Game Feel#Shift-end car shot]]).
- Traffic is baked by `bakeTinted` into vertex colours plus `tint`, `glow`, `ao` and `wheel` attributes. `createTintMaterial(vehicleAtlas)` multiplies the instance colour only where `tint = 1`, so a car body changes colour while glass and tyres keep theirs, and it multiplies the atlas on every mesh. Rival persona layers (`persona/rivals.ts`) use textured `MeshStandardMaterial` bound to `pack_characters` with `ZONE_NEUTRAL` compensation rather than map-free `tintMaterial`. People are drawn differently, see [[#Drawing]].

## Traffic

`traffic.glb` holds seven roots: five cars (`sedan`, `hatchback`, `van`, `estate`, `compact`), the `blackcab` and the `bus`. Each car is a `Car` spec in `TRAFFIC` (`tools/art/vehicles.py`) and shares the cab's chamfer, lamp and wheel functions. The cars run 2,004–2,152 triangles and the bus 2,424, wheels included, against a family budget of 2,900 per root.

The bus has a rounded roof, window panes, a cream band, an emissive blind and wheel wells. Its open rear platform is not modelled.

### Vehicle atlas

One texture, `vehicles-512.ktx2` (13,564 bytes) on desktop and phone and `vehicles-256.ktx2` (6,788 bytes) on low, loaded by `loadVehicleAtlas` (`render/vehicleAtlas.ts`) and set as the map of the traffic material. Texels are an sRGB multiplier on the vertex colour. White is unchanged, so a mesh with no atlas detail maps to a white cell. Player cabs are not on this atlas.

`tools/art/vehicle_atlas.py` draws the sheet from `CELLS`, the one list of cell rectangles that the UVs in `vehicles.py` map into. The cells hold the dark underside, six side panels (one per car, with dark lines from `side_marks`), glass, rims, headlamp lenses, tail lamps, the plate, two grille designs, the bumper, and the bus blind, cream band and front. Detail that would cost triangles sits here: pane dividers, door lines, grille slats and the plate.

The 512 sheet is saved as `tools/art/source/vehicles_atlas.png` and encoded with `ktx2.sh`. The 256 sheet is drawn natively from the same cells, with every line at least 2 texels wide (3 on 512), so a downscale does not smear it. Regenerate with `npm run art:vehicles`.

A failed atlas download fails the level load, the same as the prop atlas.

### Traffic wheels

Near traffic cars draw their wheels from one instanced layer. The baked wheels of those cars are hidden in the vertex shader (the `wheel` attribute marks the wheel vertices, and the instance `brake` attribute carries the hide flag). The layer uses the vehicle atlas and the traffic material, and adds one draw call in total.

- Range: the horizontal distance from the camera eye. 40 m on desktop and phone, 25 m on low (`trafficWheelRange`). Beyond range the baked wheels stay and do not turn.
- Cap: the 24 nearest cars in range, so at most 96 wheels (`WHEELED_CARS`, `NearestCars`).
- Spin: the wheel turns by the distance the car has moved since the last frame, divided by the wheel radius. The car is tracked from its server position and heading (`TrafficWheels`), with no wire change.
- Steer: the front wheels turn by `atan(wheelbase × yaw rate / speed)`, clamped to ±0.55 rad and smoothed over 0.2 s. Below 1 m/s they stay straight.
- A car that leaves range and comes back starts its wheels from zero.

Measured on the homelab GPU with the dev camera at 1600 × 900, from base `0f37ed81` to `e2b46a87` (phone was not re-measured at the final commit):

| View      | Profile | Draw calls | Triangles             |
| --------- | ------- | ---------- | --------------------- |
| traffic   | desktop | 213 → 214  | 1,201,078 → 1,208,150 |
| car close | desktop | 194 → 195  | 757,731 → 766,715     |
| bus close | desktop | 163 → 164  | 950,401 → 959,089     |
| traffic   | low     | 131 → 131  | 606,722 → 609,854     |
| car close | low     | 116 → 117  | 426,913 → 431,957     |
| bus close | low     | 79 → 80    | 421,822 → 425,762     |

The low traffic preset has no car within 25 m, so the wheel layer draws nothing there. Close views add one draw call on every profile. None of this has run on a real phone. The in-game sheets are `docs/art/fidelity/phase5/traffic-roster-ingame.jpg` (base left, head right) and `traffic-roster-before.jpg`; the Blender contact sheet is `traffic-roster-cars.jpg` in the same folder.

## Crowds and customers

`CrowdSpots` (pure, `render/crowd.ts`) samples pavement spots every 6 m along both sides of major, minor and pedestrian roads, shifted up to ±1.8 m along the road. Each spot is a group of one (45 %), two (35 %) or three (20 %) people standing 0.84 m apart in a row along the pavement (`MEMBER_GAP`: the 0.6 m a figure is wide with its arms down, times the 1.15 street scale, plus 0.15 m), so neighbours never overlap and a chatting pair faces each other at that distance. Its band (0–7) puts it 1.6 m beyond the road edge plus 0.5 m per band. Spots are kept at 0.7 × a per-segment "busy" factor, which clusters people. Bridges get none. Cells of 64 m are sampled lazily the first time the cab comes near, so London costs nothing up front.

### Pavement lanes

Each road segment, side and band is one lane line. `CrowdSpots.lane` samples it every 1 m and keeps the free runs: off every carriageway (road half-width + 0.8 m), off drawn asphalt (`CrowdSite.onAsphalt`: the road mask's coverage at least 0.75, `RoadSink.onAsphalt`, so lane-gap infill, junction patches and pockets count), clear of building walls (`CollisionWorld.isBlocked`, 0.5 m), water and street props ([[#Street obstacles]]), and with no wall between the road edge and the lane (so no run hides inside a building; a lamp post at the kerb does not count). Runs shorter than 3.4 m are dropped, and each run is trimmed 0.84 m (`GROUP_HALF_WIDTH`) at both ends so a whole group fits. A spot whose position is not on a run is skipped. The asphalt rule drops the inner lanes of a dual carriageway whose median is paved over, and walkers keep the outer pavements. Before 2026-12-08 about 1,500 lane points in London lay on lane-gap or junction asphalt, and the crowd walked down the middle of the road (bug hunt). With the mask's 1.1 m cells, a 0.5 threshold also cut lanes 0.9 m from a kerb and lost about 220 crossings; at 0.75, 40 lane points remain on asphalt and 164 of 1,786 crossings go, 160 of them with their waiting spot on asphalt.

A lane's crossings are the junction mouths of its segment where the junction has a zebra (`hasZebra`): `clearance + 2 m + 1.5 m` from a junction node, the centre of the zebra the renderer paints there. A junction without a zebra gives no crossing, so nobody steps out at a plain corner. A crossing counts only when the point lies on this run and on the run straight across, and the walk across touches no other road and nothing that blocks a lane (three lines of probes 0.84 m apart, every 1 m across), so nobody crosses through a roadworks barrier or a kerbside lamp post.

### Street obstacles

Nobody on foot walks, stands, waits or lands inside a street prop. `WorldView.obstructed(x, y, radius)` is the one query, and it reads the two indexes the cab already smashes props with, so there is no third:

| Source                             | Index                                                                                         | Props                                                                                                                                                   | Body                                                                                                                                                                                         |
| ---------------------------------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| City props, roadworks and ad slots | `CollisionWorld.hitsProp` (the `smashables` grid in `shared/src/physics.ts`)                  | stall, bin, bollard, cone, barrier; a billboard's two legs; an ad post's pole and panel                                                                 | `SMASHABLE_RADIUS`; legs 0.25 m; the post panel as a 1.2 m line 0.2 m thick                                                                                                                  |
| Street-life scatter                | `PropGrid.blocks` (`render/propHits.ts`), the grid `StreetLife` builds and `StreetSmash` hits | every scatter kind: trees, plants, hedges, signals, rails, signs, poles, racks, shop dressing, lamp post, phone box, post box, bench, bus stop, planter | the circle `PROP_BODIES[kind].hitRadius` times the instance's size (a tree is its trunk); a guard rail is its `rail` footprint, a 1.6 m line 0.2 m thick, so a run has no gaps at the joints |

A point is blocked when it is nearer than the prop's body plus the person's radius. A billboard panel hangs above head height and blocks nothing, and a wall ad has no body. A broken prop still blocks: lanes are cached and the prop grows back.

Who asks:

- **Lanes, standing spots and chat pauses**: `WorldView` gives `CrowdSpots` the query as `CrowdSite.isObstructed`, with 0.5 m, beside the `isFree` that covers walls, water and shut streets. A prop on a lane line cuts the run in two, so walkers turn round before it, and a spot beside it is skipped. Lanes are sampled every 1 m with a 0.5 m radius, so no point of a run can lie inside a prop's body. Lanes are built once per segment, side and band, so this costs nothing per frame. Building every lane of London took the same time with and without the query (1.2–1.5 s for the whole city in three alternating runs, the difference inside the noise).
- **Crossings**: see [[#Pavement lanes]].
- **Leap landings**: `Reactions` tests the middle and the end of a leap with `WorldView.isFree`, which adds `obstructed` with `PERSON_WALL_RADIUS`; a blocked leap falls back to a shorter one, then to the other side.
- **Waiting customers**: `WorldView.kerbPoint` passes the same test to `kerbside`, which then takes the other kerb or the nearest clear pavement round the stop.
- **Dogs on leads**: `Fauna` reads the `CrowdSpots` of `WorldView` (`WorldView.crowd`), so a dog never sits at a spot the crowd dropped.

On London this drops 5.9 % of the standing spots (8767 to 8250): those whose place on the lane a prop takes. Measured on London with the desktop scatter, a cab parked at five places and the crowd stepped for 60 s at 10 Hz: before, 89 to 1137 of the drawn figure positions per place lay inside a prop body; after, none lay inside one or within 0.4 m of one.

Not covered: a rider alighting from the cab lands 2.3 m beside it wherever the cab stopped (`Boarding.alight` checks walls and water only), a person pushed out of a car's footprint (`escapeCars`) or out of a wall (`keepOutside`) is not tested against props, the straight walk back after a leap is not tested, and protest marchers stand on a shut carriageway, where there is no scatter. Every scatter prop is a circle, so a prop longer than its circle is covered only that far.

### Walkers

`Walkers` (pure, `render/walkers.ts`) moves the groups. Every 8 m of cab travel it takes the groups within 100 m, nearest first, up to 160 people, keeping the state of groups it already had. Each step is a small state machine, and every choice is a hash of the group id and its leg count, so the same inputs replay the same paths. A frame longer than 0.1 s advances the crowd by 0.1 s only. The phases are:

| Phase   | What happens                                                                                                                                                                                                                                                                                                        |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `walk`  | along the lane at the unit's pace ([[#Pace]]) toward a target 4–20 m ahead (25 % turn back first), clamped to the run                                                                                                                                                                                               |
| `pause` | 1–4 s, groups only (a lone walker pauses only as it appears); a pair turns face to face; a group of three steps into a triangle (0.84 m sides, centred on the lane, the middle one on the road side) and faces its centre, easing in and out with the gait                                                          |
| `wait`  | at the kerb end of a crossing, facing the road, for 1.5–3.5 s at least (looking both ways), then until no moving car (own cab, remote cabs, traffic) is within 25 m of either kerb or the middle of the crossing and none would reach those points within 6 s (`impactSeconds`); gives up and turns back after 30 s |
| `cross` | straight across, perpendicular to the road, at 2.4 m/s, or 4.8 m/s while a car is due (impact under 2 s, re-checked every 0.25 s on the road); the group walks abreast, then continues on the far lane                                                                                                              |

After each leg: 30 % pause (groups only: a lone walker walks on instead, so nobody stands alone staring), 8 % head for a crossing (only on lanes that have one), the rest walk. One crossing in 40 (`JAYWALK_SHARE`) is a jaywalk at a random point mid-block, at least 6 m from a zebra; the rest use the nearest crossing, spread along the zebra. A jaywalk that would touch another road falls back to the zebra. A unit queuing behind another for a crossing gives up after the same 30 s.

Measured on London (five places, 300 s each, no cars, 1735 walker-minutes): before, 0.255 crossings per walker-minute, 28 % of them away from a painted zebra; after, 0.115, 12 % away from one (0.071 to 0.014 per walker-minute), the mean kerb wait 1.6 to 5.2 s. No standing, walking or waiting person stood on a carriageway in either run.

Groups with a leashed dog (`leashed`, at the active quality tier's `leashRate`: 14 % desktop, 10 % phone, 7 % low; `Walkers` takes the same rate as the fauna) stay where they spawn so the dog keeps its owner (see [[Animals]]).

### Pace

A group's pace band comes from a hash of its spot id. Singles: stroll 25 %, walk 35 %, brisk 30 %, run 10 %. Groups of two or three: stroll 45 %, walk 55 %, never brisk or run. Each unit has a speed inside its band (m/s): stroll 0.7–0.9, walk 1.15–1.45, brisk 1.65–1.95, run 3.2–4.0. The speed eases toward that target at 3 m/s² with a ±6 % slow wobble per unit.

### Bodies and avoidance

A person is a disc of radius 0.345 m. A group is one disc of radius (n − 1) / 2 × 0.84 m + 0.345 m: 0.345, 0.765 and 1.185 m for one, two and three people. Discs keep 0.1 m apart, so nobody passes through anybody. Neighbours are found in 8 m cells.

A unit looks ahead 1 m + 1.2 s × its speed for a disc in its path. Overtaking and meeting head-on use opposite sides: a unit passes on the side clear of the unit ahead, and when that unit comes towards it, on the other side. It sidesteps at 0.8 m/s or more (60 % of its pace). If neither side is walkable it follows the unit ahead at a gap. A unit stuck for 3 s turns back. A crosser stuck for 3 s turns back to the kerb it started from. A group waiting at a kerb steps aside for a group crossing towards it.

### Spawns

Once a crowd exists, a group is added only at a spot that lay outside the radius at the previous recull, and only where its discs have room. People walk into view from the edge instead of appearing in front of the cab. The first recull adds every spot.

### Drawing

People are the six whole crowd figures of [[Model Delivery#Crowd figures]] ([[2026-12-06-crowd-swap-design]]). The layered character kit is for players only.

**Skinning**: every figure is drawn skinned, as one instanced mesh per file. three.js cannot skin an instanced mesh itself, so the crowd has its own small skinning path.

- `skinnedFigure` (`models/people.ts`) turns a figure file into one indexed geometry when the level loads. Positions are in the figure's rest pose (read through the skeleton with `SkinnedMesh.getVertexPosition`, because the packed integers in the file only make sense skinned). Each vertex keeps its two strongest bones and their weights in the `skin` attribute.
- The clips are Mixamo motion capture converted in Blender ([[Model Delivery#Crowd clips]]) and ship packed in `crowd_anims.glb`. `loadModel` hands the packed keys over with the scene (`userData.clips`, `userData.clipKeys`) and `sampleClips` unpacks them. `crowdRig` (`models/crowdRig.ts`) reads them once and bakes one float texture, `crowdBones`: one row per clip frame, and in each row a 3×4 matrix for every bone of every figure (12 figures × 18 bones × 3 texels = 648 texels wide, one row per key of every clip: 928 rows, about 9.6 MB as 32-bit float).
- Each instance carries a `motion` attribute (two rows of the texture and the mix between them) and a `motionOther` attribute (the share of a second clip, then its two rows and their mix). A mesh without `motionOther`, such as a cab passenger built on its own, reads a share of zero and plays `motion` alone. The vertex shader reads the bone matrices of both rows with `texelFetch`, skins the vertex in each and mixes the two results. It does the same for the second clip only when its share is above zero, then mixes the two clips by that share. The shadow pass uses `crowdDepthMaterial`, which skins the same way, so shadows follow the limbs.
- The clips describe turns about the figure's own axes, so one clip fits all six skeletons. `bakeBones` places each figure's own joints, scales the pelvis travel by its hip height, and turns each arm so it lies where the reference arm lies (the figures are delivered with their arms held out at different angles).
- A skirt or a long coat joins both legs. Leg-weighted mesh that touches both legs hangs between the two thighs (half of each) instead of following one leg, unless each of its colour zones stays on one leg down to a shin or a foot. Mesh on one leg hangs when it never reaches a shin or a foot. Below the hip joint, a garment that reaches under the hips (the skirt of `ped_casual_woman`) follows the thighs by side and depth, so its front lifts with the leading thigh. Without this the skirt tore into shards at every step.
- If `crowd_anims.glb` fails to load, the texture has one row and everybody stands in the rest pose.

**Motion**: `crowdMood.ts` still decides the mood. `crowdMotion.ts` (pure) turns a mood into a `Motion` (a clip and a phase, and for blends a second clip and its share), and `motionRows` turns that into the rows, the mixes and the share. A pose is always interpolated between the two keys around its phase, so motion is smooth at any key rate. When a person cuts to a clip that was not in their previous pose (idle to cheer, walk to leap, hail to boarding), `ClipFades` freezes the old clip where it was and fades it out over 0.25 s (`FADE_SECONDS`). `WorldView` keeps one for the crowd and one for customers and jumpers, by person id, for near figures only; a person unseen for a second is forgotten and returns without a fade. `Turns` does the same for the way a person faces: a near figure turns towards its target yaw at no more than 5 rad/s (`TURN_RATE`), so a walker who turns back or a stander who looks at the cab swings round instead of snapping.

- One clip: the two frames around the phase, mixed by the fraction between them.
- Two clips (walking off from a stand, slowing to a stop, walking back after a dodge): each clip interpolated between its own two keys, then mixed by the share. Street walkers are in this state almost all the time, because `stepping` eases toward 1 without reaching it.

**Colour**: all people share one material, `crowdMaterial` (`models/crowdMaterial.ts`), with the pack character atlas (`loadPackAtlas("characters")`, loaded by `loadLibrary`).

- Every vertex carries its zone in the `zone` attribute: 0 skin, 1 hair, 2 top, 3 bottom, 4 detail. The zone is the name of the material the triangle had in the file.
- Every instance carries four colours in one `zones` attribute (a `vec4`). Each colour is its 24-bit sRGB number stored in one float, which a 32-bit float holds exactly. `InstanceLayer` has a `zoned` option and `pushZoned` for this.
- The vertex shader unpacks the colour of the vertex's zone, turns it linear and divides by the atlas's neutral grey (sRGB 0.8). The fragment shader multiplies the atlas texel by it. So a zone's main colour comes out as the colour given, and painted folds stay. `detail` is multiplied by white.
- `personColours(variant, look)` picks the colours (`dressedPerson`). Each zone comes from a palette (skipping any top or bottom within 60, in sRGB distance of 0–255, of that person's skin, and any bottom within 30 of the top, so nobody reads as unclothed) with `mulberry32(look)`: skin from the persona's `SKIN_TONES`, hair from the eight natural `HAIR_COLORS` (`NATURAL_HAIR`, no pink or blue), the top from `TOP_HEX` (eleven muted colours that sit with the pastel buildings) and the bottom from `BOTTOM_HEX` (nine trouser colours). A crowd member's `look` is its own number; a customer, jumper or passenger uses the customer id, and their top is the bright fare colour instead, which no crowd top comes close to.
- If the atlas fails to load, figures are drawn in their flat zone colours. If a figure file fails, a plain box stands in.

**Height**: the art files are 1.75 m (men) and 1.68 m (women). At that size the five-heads-tall figures read as children beside the cab and the buildings, so every figure on the street is drawn 1.15 times larger (`FIGURE_SCALE` in `render/crowd.ts`): men stand 2.01 m and women 1.93 m. The cabbie is 2.08 m to the top of its roof sign and 1.72 m to the top of its glass, so a man stands 0.97 of the cab's height and a head above the roofline. The scale is applied where figures are drawn, not in the art files:

- `Figures.compose` scales the instance matrix of walkers, far figures, customers and jumpers; limb pivots are in figure space, so they scale with it.
- `eventDressing` scales each protest marcher's matrix, and the placard it carries with it.
- The seated passenger is not scaled: it stays at the art size, which is the size the seat is placed for ([[#Passenger]]).

What follows the scale: the contact shadow (0.92 m), the wall keep-out radius (`PERSON_WALL_RADIUS`, 0.40 m), the dog lead's hand (`HAND` in `render/fauna/fauna.ts`), the hail bubble (2.07 m) and the cues above a customer, which rise by the 0.26 m the tallest head gained: the marker floats at 2.96 m, emblems at 4.56 m and a stamp above an emblem at 6.26 m. Leap and hop heights are absolute and did not change.

Each frame `WorldView` steps the walkers and draws every member: within 45 m (`crowdLod` → `near`) with the near mesh, further with the far mesh. Both play the same clips, because the two files share the skeleton. The per-frame path reuses one figure, placement, motion and reaction object.

**Cost**: `Figures` keeps two layers per figure: near (casts shadows) and far. That is at most 12 draws plus 6 shadow draws for the whole crowd, against 36 and 18 for the rigid parts it replaces. Measured on the corner capture, phone profile: 224 → 188 draw calls, triangles and GPU time unchanged ([[Client#Busy scene]]).

**Stride**: each walker counts the metres it has moved (`travelled`), and each of its members counts the strides that makes in their own clip (`cycles[k]`, metres over `CLIP_STRIDE` of the clip). `strollMotion` sets the gait clip's phase from that, so the feet do not slide at any speed, and members of one group can walk with different clips. The gait follows the unit's target speed: stroll under 1 m/s, walk under 1.55, brisk under 2.6, run above. It moves up at once, moves down only when the speed falls 0.15 m/s below the threshold, and holds each gait for at least 0.5 s. Each walker also eases a `stepping` weight toward 1 while moving and 0 while standing (6/s). That weight blends the gait clip with the standing clip, and each member is offset by its own phase.

**Which clip** (`crowdMotion.ts`): where several clips serve one purpose, a person keeps one for life, picked from their `look` (and their figure for the walk).

| Gait         | Clip                                                                     | Stride at street size          |
| ------------ | ------------------------------------------------------------------------ | ------------------------------ |
| stroll, walk | women: `walk_f`; men: `walk_a` or `walk_b`; 1 person in 40: `walk_drunk` | 1.16 m, 1.31 m, 1.43 m, 2.04 m |
| brisk        | `jog` or `run_a`                                                         | 3.97 m (several steps), 1.68 m |
| run          | `run_b`                                                                  | 2.60 m                         |

Moods (`render/crowdMood.ts`):

| Mood      | When                                                      | Clip                                                                                               |
| --------- | --------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `idle`    | default when standing alone                               | `idle_a` or `idle_b`                                                                               |
| `chat`    | a paused group of two or three (members face each other)  | `chat_a`, `chat_b` or `chat_c`                                                                     |
| `walk`    | while walking or crossing, and walking back after a dodge | the person's walk                                                                                  |
| `cheer`   | own cab within 35 m for 2.2 s after a tip or dropoff      | `cheer_a` or `cheer_b`; a bench sitter stays seated and plays `bench_clap`                         |
| `scatter` | a car about to hit them (see below)                       | `leap` (0.5 s) then `recover` (0.6 s); `leap_run` and `recover_run` for walkers and park strollers |
| `dismiss` | after the landing, one dodger in three (`dismisses`)      | `dismiss` (2.2 s), looking the way the car went, then the walk back                                |
| `hail`    | waiting customer while the own cab has no fare            | `hail`: waving                                                                                     |
| `leap`    | customer boarding, alighting or poached                   | `leap`, spread over the jump                                                                       |

The protest figures of [[Client#Daily events|daily events]] animate through looping protest clips (`cheer_a`, `cheer_b`, `hail`, `chat_a`/`chat_b`/`chat_c`) at staggered phases and tempos (`protestMotion`); placard holders play `cheer_a` while their instanced placards pump and sway in rhythm (`EventCrowd`).

Nobody waves at a passing cab: only customers hail. Only `cheer` turns a figure to face the cab (`facesCab`).

**Diving out of the way** (`Reactions`): every car is a threat: the own cab, remote cabs and traffic (traffic velocity is the change in its drawn pose per frame, heading is its drawn heading). A car moving at ≥ 0.5 m/s triggers a leap when its moving, oriented 4.4 m × 2.0 m footprint, padded by 0.25 m, sweeps over the person within the lookahead, max(1.2 s, (3 + 0.15 × speed) / speed) (`impactSeconds`, `lookaheadSeconds`). A cab passing parallel to the kerb keeps pedestrians calm when the footprint clears them. A person already leaping or recovering starts a new leap when a second car would reach them sooner than the one they are dodging (`Reactions.react`). Every pedestrian and customer, near or far, is then pushed to the nearest point outside each car footprint (4.4 m × 2.0 m, grown by 0.4 m), so nobody stays inside a body (`escapeCars`). They jump sideways away from the path (the side they already stand on; dead ahead, by id parity), far enough to end 3.4 m from it, clamped to 2–4 m: 0.5 s in the air, 1.1 m high at the peak, covering most of the distance early (ease-out). They stand for 0.6 s, then walk back to their spot at 1.6 m/s with a normal stride. While a member dodges, the group's walker is held so the path does not slide on. A new car closing in while they walk back starts a new leap from where they are. Leashed dogs use the same `Reactions` against the same threat list (`Fauna.update`), so they flee traffic too. Customers dodge the same way (their own `Reactions`) and return to their kerb point. Crowd dodges run within 45 m of the own cab (the near figures), so a cab at the fastest car's top speed with nitro (57.5 m/s) still triggers the leap 0.74 s before contact; a test drives that case frame by frame and checks the person is never under the cab.

### Park people

`ParkCrowd` (`render/parkCrowd.ts`) fills every area of kind `park`, and only those: a plaza or a city without parks (`school.json`) gets nobody from it. Each person has one activity, and `parkMotion` plays it.

| Activity        | Where                                                                                                                                                                                                  | Clip                                                              |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------- |
| `bench`         | on a bench (`benchKeep` of them), 6 cm behind its middle and 0.45 m either side of it, lifted so the hip joint is 8.5 cm above the 0.5 m seat (`BENCH_LIFT`)                                           | `bench_a`, `bench_b` or `bench_laugh`                             |
| `lawn`          | groups of one to three on the grass                                                                                                                                                                    | `floor_idle` or `floor_pose`                                      |
| `exercise`      | 40 % of the lawn spots that hold one person (`EXERCISE_SHARE`)                                                                                                                                         | `situps` or `stretch`                                             |
| `dance`         | one group of two to four per park of at least 4,000 m² (`DANCE_AREA`), in a ring facing its centre, at the lawn spot nearest the middle of the park's bounding box; none if that spot is not free lawn | `dance_twist` or `dance_break`                                    |
| `chat`, `play`  | lawn groups of two to four (nobody stands alone on a lawn), and round play equipment                                                                                                                   | chat clips; at play a third cheer, a third talk and a third stand |
| `stroll`, `jog` | the path loop inside the park edge                                                                                                                                                                     | the person's walk; joggers `jog` at 2.0–2.6 m/s                   |

A bench sitter carries the index of their bench in the street items (`seat`). While a cab has knocked that bench down (`StreetLife.isBroken`), `Strays` walks them off the way the bench faced at 1.2 m/s, then back and forth between 3 m and 10 m from the seat; when the bench has grown back they walk to the seat and sit.

`locate` puts a stroller or jogger beside the path by a lane offset. The offset turns with the path's heading, which is the direction between the samples before and after each path sample, blended along the step, so the offset swings round a corner over 2 m instead of jumping. Strides count forwards whichever way round the path a person goes.

Everybody dodges cars as on the street. Bench sitters clap seated when the crowd cheers. People on the lawn, exercising or dancing do not react to a cheer (`PARK_HABITS` in `worldView.ts`).

### Customers

Customers are placed by the server and never walk. Server stops lie on road centrelines, so the client draws each waiting customer at a kerbside point instead (`render/kerbside.ts`: 1.2 m past the road edge on either side; otherwise the nearest clear point off every road on rings 0.5 m apart round the stop; never more than `PICKUP_RADIUS − 0.5` m (8.5 m) from the stop, so pickup still works. Where no pavement lies in reach, as on London streets whose buildings stand on the road edge, the customer keeps to the edge of the carriageway, never its middle); the point is cached per customer id (`WorldView.kerbPoint`). The boarding jump starts from it and the lime pickup ring is drawn at it. They wear their fare colour. `customerCue` decides how they show: with no fare on board they hail, face the cab and carry a ground ring and a floating marker. While the own cab carries a fare (`WorldViewFrame.carrying`) they stand `idle` with their own facing, without ring or marker, like any pedestrian. The minimap drops their dots and the objective drops the "waiting nearby" count in the same state (`Match`). Remote cabs see their own state.

## Ground levelling

`render/groundTilt.ts` (pure) levels every cab on the terrain. Five height probes give the slope: the centre, the front and rear axle ends, and the left and right of the centre. Each axis takes the smaller-magnitude of its forward and backward differences (minmod), so a crest or dip flattens that axis. Both axes follow the full slope, capped at atan(0.3) ≈ 16.7°, so a banked road rolls the cab toward its low side just as a climb pitches it.

Lift is the highest contact among the wheels that sit within 8 cm of the fitted plane (the step rule), capped at 1.2 m. A wheel standing on a step more than 8 cm off the plane is left out of the lift, so one step does not raise the whole cab. Each cab's wheel heights and probes are written into one buffer that the per-frame path reuses. The body eases toward that tilt at 12/s and toward the lift at 10/s, and never sinks more than 3 cm below the contact lift. While airborne the target is level and the tilt eases at 2.5/s.

Axles come from the wheel nodes of the car model (`axlesFrom`), falling back to ±1.4 m along the car and a 0.8 m half track. The own cab takes its probes from the predicted position each frame (`Match` → `buildCar`). Remote cabs take theirs from the snapshot, and count as airborne when more than 0.3 m above the ground (`WorldView`).

## Related

- [[Animals]] — dogs, birds, cats, foxes and cavalry.
- [[Model Delivery]] — pack persona & crowd figure export pipelines, rig contract, and animals intake.
- [[Art Direction]]
- [[Client]]
