---
title: Vehicles and Characters
tags:
  - art
  - client
---

# Vehicles and Characters

Everything that moves or is alive: the ten player cabs (three taxis and seven paid cabs), the persona figures in them, traffic including the double-decker bus, pedestrians, pavement crowds and customers. Look and palette follow [[Art Direction]].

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

| Script             | Contents                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `common.py`        | scene reset, sRGB materials, chamfered boxes, cylinders, side-profile extrusion, decals and block lettering, `Builder` (merges parts into one mesh with material slots), export with tri report                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `cabbie.py`        | the player cab, modelled against its reference board (`tools/art/tripo/out/cabbie/board.png`) at 4.5 × 1.8 × 1.72 m: 7 cm chamfered body, rounded wheel arches with flares and dark wells, proud r 0.45 wheels, tapered glasshouse, twin chrome-bezel headlamps, wraparound tail clusters (brake, glowing core, reverse cell), grille, `TAXI` sign, yellow `#FFD22E`. Exports the body-kit slot variants of [[Cab Customisation]] (`<slot>_<variant>` nodes, rims per wheel) and writes UV0 + UV1 decal space; the checker band is a decal, not geometry. Run alone: `Blender --background --factory-startup --python tools/art/cabbie.py` |
| `vehicles.py`      | `Shape` dataclass per vehicle (the taxis in `TAXIS`, the paid cabs in `CABS`, traffic in `TRAFFIC`; the black cab keeps the old cab shape), taxi details (checker stripe, `TAXI` roof sign as geometry, plates, door, a `light_reverse` cell under each brake lamp), traffic variants, bus                                                                                                                                                                                                                                                                                                                                                 |
| `vehicle_atlas.py` | the traffic vehicle atlas: `CELLS` (the one source of cell rectangles), both sheets drawn from them, the 512 px PNG in `tools/art/source/`, and the KTX2 encodes through `ktx2.sh`                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `turntable.py`     | Eevee renders for review                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `board_render.py`  | four orthographic views in the reference-board layout (frame fitted to tall or wide models), for side-by-side comparison                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

> [!note] Export settings
> The procedural GLBs ship without normals. UVs: the cab ships UV0 and UV1 (decal space, [[Cab Customisation#Decal space (UV1)]]), and `traffic.glb` ships `TEXCOORD_0` on every mesh, addressing the vehicle atlas ([[#Vehicle atlas]]). The cab's paint samples the per-build livery (paint, sill shading, decals) on UV1. The client projects plate UVs. An authored cab can ship normals and a neutral base-colour atlas on UV0; the game retains that atlas when replacing the paint colour (without decals for now) and uses the same atlas in the remote cab instances.

## Files and nodes

Models face **+x** (three.js), stand on `y = 0`; driver's side is the right (+z, UK).

| File           | Roots      | Named nodes                                                                                                                                                                                                                                                                                                                              |
| -------------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cabbie.glb`   | `cabbie`   | `body`, `wheel_fl/fr/rl/rr` (spin about z), `steer_fl/fr` (pivot, turn about y), `driver_seat`, `steering_wheel`, `door_l` (hinge at its front edge); part variants `frontBumper_0/1`, `rearBumper_0/1`, `skirts_0/1`, `hood_0/1`, `spoiler_0/1/3`, `mirrors_0`, `exhaust_0/1`, `rims_0…3_<wheel>` ([[Cab Customisation#Part contract]]) |
| `roadster.glb` | `roadster` | `body`, `wheel_fl/fr/rl/rr` (spin about z), `steer_fl/fr` (pivot, turn about y), `driver_seat`, `steering_wheel`, `door_l`; part variants `spoiler_0/1/3`, `exhaust_0/1`, `rims_0…3_<wheel>`. No bumpers, skirts, hood or mirrors.                                                                                                       |
| `hatch.glb`    | `hatch`    | `body`, `wheel_fl/fr/rl/rr` (spin about z), `steer_fl/fr` (pivot, turn about y), `driver_seat`, `steering_wheel`, `door_l`; part variants `spoiler_1/3`, `exhaust_0/1`, `rims_0…3_<wheel>`. No bumpers, skirts, hood or mirrors.                                                                                                         |
| `ecar.glb`     | `ecar`     | `body`, `wheel_fl/fr/rl/rr` (spin about z), `steer_fl/fr` (pivot, turn about y), `driver_seat`, `steering_wheel`, `door_l`; part variants `spoiler_1/3`, `exhaust_0/1` (`exhaust_0` is empty, as on the float), `rims_0…3_<wheel>`. No bumpers, skirts, hood or mirrors.                                                                 |
| `cabrio.glb`   | `cabrio`   | `body`, `wheel_fl/fr/rl/rr` (spin about z), `steer_fl/fr` (pivot, turn about y), `driver_seat`, `steering_wheel`, `door_l`; part variants `spoiler_1/3`, `exhaust_0/1`, `rims_0…3_<wheel>`. No bumpers, skirts, hood or mirrors.                                                                                                         |
| `limo.glb`     | `limo`     | `body`, `wheel_fl/fr/rl/rr` (spin about z), `steer_fl/fr` (pivot, turn about y), `driver_seat`, `steering_wheel`, `door_l`; part variants `spoiler_1/3`, `exhaust_0/1`, `rims_0…3_<wheel>`. No bumpers, skirts, hood or mirrors.                                                                                                         |
| `pickup.glb`   | `pickup`   | `body`, `wheel_fl/fr/rl/rr` (spin about z), `steer_fl/fr` (pivot, turn about y), `driver_seat`, `steering_wheel`, `door_l`; part variants `spoiler_1/3`, `exhaust_0/1`, `rims_0…3_<wheel>`. No bumpers, skirts, hood or mirrors.                                                                                                         |
| `float.glb`    | `float`    | `body`, `wheel_fl/fr/rl/rr` (spin about z), `steer_fl/fr` (pivot, turn about y), `driver_seat`, `steering_wheel`, `door_l`; part variants `spoiler_1/3`, `exhaust_1` (`exhaust_0` is empty: the stock float has no exhaust tip), `rims_0…3_<wheel>`. No bumpers, skirts, hood or mirrors.                                                |
| `icecream.glb` | `icecream` | `body`, `wheel_fl/fr/rl/rr` (spin about z), `steer_fl/fr` (pivot, turn about y), `driver_seat`, `steering_wheel`, `door_l`; part variants `spoiler_1/3`, `exhaust_0/1`, `rims_0…3_<wheel>`. No bumpers, skirts, hood or mirrors.                                                                                                         |
| `tuktuk.glb`   | `tuktuk`   | `body`, `wheel_fl` (the single centred front wheel), `wheel_rl/rr`, `steer_fl`, `door_l`, `driver_seat`, `steering_wheel`. No `wheel_fr` or `steer_fr`. Part variants `spoiler_1/3`, `exhaust_0/1`, `rims_0…3_<wheel>` on `fl`, `rl` and `rr`.                                                                                           |

| `traffic.glb` | `sedan`, `hatchback`, `van`, `estate`, `compact`, `blackcab`, `bus` | children prefixed with the root name; `{root}_wheel_fl/fr/rl/rr` (the front two under `{root}_steer_fl/fr`), one mesh shared by the four wheels of a root; `TEXCOORD_0` on every mesh. Near wheels are drawn apart, see [[#Traffic wheels]] |
| `ped_<name>.glb`, `ped_<name>_far.glb` | `ped_<name>`, `ped_<name>_far` | `rig` with the 18 bones and the skinned mesh `figure`; six figures, a near and a far file each, made by intake ([[Model Delivery#Crowd figures]]) |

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
| `cabbie`                      | 5402 / 5922                        | 6000 / 7500 (heaviest) |
| `roadster`                    | 2212 / 2600                        | 3000                   |
| `hatch`                       | 1824 / 2272                        | 3000                   |
| `float` (Dawn Float)          | 2416 / 2884                        | 3000                   |
| `icecream` (Ninety-Nine Van)  | 2168 / 2616                        | 3000                   |
| `tuktuk` (Brick Lane Tuk-Tuk) | 1652 / 2148                        | 3000                   |
| `ecar` (Shoreditch Volt)      | 1788 / 2192                        | 3000                   |
| `cabrio` (Chelsea Cabrio)     | 1902 / 2350                        | 3000                   |
| `limo` (Mayfair Stretch)      | 2392 / 2840                        | 3000                   |
| `pickup` (Big Tex)            | 2080 / 2528                        | 3000                   |
| traffic cars                  | 2004–2152                          | 2900                   |
| traffic `bus`                 | 2424                               | 2900                   |
| crowd figures, near           | 599–600                            | 600                    |
| crowd figures, far            | 199–200                            | 200                    |

The cab's budget is raised because there is one per player and it is the model on screen the most. The budgets live in `tools/art/budgets.json` ([[Art Direction#Assets pipeline]]). The twenty-three GLBs of the "vehicles and characters" group (the ten cabs, `traffic` and the twelve crowd figure files) total 1,886,880 bytes against its 2,097,152-byte cap, of which the figures are 302,548; their atlas in `textures/` is 133 KB on desktop and 54 KB on phone and low; the cap for all models, leaving out the on-demand character kit, is 3,670,016 bytes. The cab triangle counts are the default kit (every slot at variant 0) and the heaviest kit (the heaviest variant of each slot), counted the way `tools/art/budget.ts` counts them, with spare variants left out of the default.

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

While a fare is aboard, a seated customer rides in the rear kerbside seat: `passenger_seat` sits 0.2 m ahead of the rear window top, mirrored across from the driver (`z = -driver_seat.z`), with the head 10 cm under the roof. A cab with no roof glass behind the driver is open (only the Chelsea Cabrio): `cabinLayout` takes `rear` from the interior instead, and the seat sits at the driver's seat height less `PASSENGER_HIP` (`passengerSpot`). The figure is that customer's crowd figure (`customerId % 6`) with the same four colours as on the kerb, at full size: the seat is placed for the tallest figure (1.75 m) and the bench back ends under the lowest shoulder (1.18 m), so head and shoulders show through the windows. Its legs are folded up to the hip (every vertex below the figure's hip joint is raised to it), so nothing pokes through the wheel arches. A test reads the six shipped files and fails if a figure outgrows those two numbers.

- Own cab: `CarRig.seat(passenger | undefined)` swaps one `InstancedMesh` (count 1, `crowdMaterial`) under `passenger_seat`; it rides the chassis with the body lean. The cockpit trim never hides it.
- Rival cabs: `WorldView` pushes one instance per carrying cab into `SeatedPassengers` (one instanced layer per crowd figure), placed with the cab's lean matrix × the car's `passengerSeat` matrix.
- When: `Riders` (`render/passengers.ts`) keeps the rider per cab. The passenger shows when the cab has a fare (`self.fare` / `hasFare`), a rider is booked to it, and that customer is not mid-jump: it appears when the boarding jump lands, goes at once on drop-off (the exit jump starts) or when the fare bails, and on a poach it moves to the poacher's cab once the jump out lands.

- The seated figure is a `PersonaFigure` built from the persona and the character kit. Its detail levels and the rival layer are in [[Persona]]. At shift end the driver shot turns its head toward the camera: `PersonaFigure.look` yaws the `neck` and `head` bones about the seat's up axis (40 % neck, 60 % head), so the face parts, hair, glasses and hats skinned to them follow with no seam; `lookAhead` puts them back to rest.
- Traffic is baked by `bakeTinted` into vertex colours plus `tint`, `glow`, `ao` and `wheel` attributes. `createTintMaterial(vehicleAtlas)` multiplies the instance colour only where `tint = 1`, so a car body changes colour while glass and tyres keep theirs, and it multiplies the atlas on every mesh. The map-free `tintMaterial` stays with the rival persona layers (`persona/rivals.ts`). People are drawn differently, see [[#Drawing]].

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

`CrowdSpots` (pure, `render/crowd.ts`) samples pavement spots every 6 m along both sides of major, minor and pedestrian roads, shifted up to ±1.8 m along the road. Each spot is a group of one (45 %), two (35 %) or three (20 %) people standing 0.7 m apart in a row along the pavement. Its band (0–7) puts it 1.6 m beyond the road edge plus 0.5 m per band. Spots are kept at 0.7 × a per-segment "busy" factor, which clusters people. Bridges get none. Cells of 64 m are sampled lazily the first time the cab comes near, so London costs nothing up front.

### Pavement lanes

Each road segment, side and band is one lane line. `CrowdSpots.lane` samples it every 1 m and keeps the free runs: off every carriageway (road half-width + 0.8 m), clear of building walls (`CollisionWorld.isBlocked`, 0.5 m) and water, and with no wall between the road edge and the lane (so no run hides inside a building). Runs shorter than 3.4 m are dropped, and each run is trimmed 0.7 m at both ends so a whole group fits. A spot whose position is not on a run is skipped.

A lane's crossings are the junction mouths of its segment: `clearance + 2 m + 1.5 m` from a junction node, the centre of the zebra the renderer paints there (or would paint, when the junction has no zebra). A crossing counts only when the point lies on this run and on the run straight across, and the walk across touches no other road.

### Walkers

`Walkers` (pure, `render/walkers.ts`) moves the groups. Every 8 m of cab travel it takes the groups within 100 m, nearest first, up to 160 people, keeping the state of groups it already had. Each step is a small state machine, and every choice is a hash of the group id and its leg count, so the same inputs replay the same paths:

| Phase   | What happens                                                                                                                                                                                           |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `walk`  | along the lane at 1.1–1.6 m/s toward a target 4–20 m ahead (25 % turn back first), clamped to the run                                                                                                  |
| `pause` | 1–4 s; members of a group turn to face each other                                                                                                                                                      |
| `wait`  | at the kerb end of a crossing, facing the road, while any car is within 14 m of the crossing centre (own cab, remote cabs, traffic); gives up and turns back after 12 s                                |
| `cross` | straight across, perpendicular to the road, at 2.4 m/s, or 4.8 m/s while a car is due (impact under 2 s, re-checked every 0.25 s on the road); the group walks abreast, then continues on the far lane |

After each leg: 30 % pause, 15 % head for a crossing (only on lanes that have one), the rest walk. One crossing in 20 (`JAYWALK_SHARE`) is a jaywalk at a random point mid-block, at least 6 m from a zebra; the rest use the nearest crossing, spread over its 3 m width. A jaywalk that would touch another road falls back to the zebra.

Groups with a leashed dog (`leashed`, at the active quality tier's `leashRate`: 14 % desktop, 10 % phone, 7 % low; `Walkers` takes the same rate as the fauna) stay where they spawn so the dog keeps its owner (see [[Animals]]).

### Drawing

People are the six whole crowd figures of [[Model Delivery#Crowd figures]] ([[2026-12-06-crowd-swap-design]]). The layered character kit is for players only.

**Parts**: three.js cannot skin an instanced mesh, so `cutFigure` (`models/people.ts`) cuts each near figure into five rigid parts when the level loads: body, two arms, two legs.

- A triangle belongs to the bone that holds most of its weight. Arm bones make an arm, leg bones make a leg, everything else is the body.
- A limb is stored around its joint (the `upper_arm_*` or `thigh_*` bone), so it swings from the shoulder or the hip.
- The figures are delivered with the arms held out about 35°. Each arm vertex is turned about its shoulder until the arm hangs 0.12 rad from vertical. This is done per vertex, so a body triangle that reaches onto the arm follows it down.
- A leg swings only the pieces that reach its shin or foot, and nothing that joins both legs. A skirt, or a stray patch of a garment weighted to a thigh, stays on the body. Without this rule the skirt of `ped_casual_woman` tore into shards at every step.
- The far file goes through the same cut and is merged back into one still mesh (`wholeFigure`), so far figures also have their arms down.
- The positions in the files are packed integers that only make sense skinned. `cutFigure` reads every vertex through the skeleton (`SkinnedMesh.getVertexPosition`).

**Colour**: all people share one material, `crowdMaterial` (`models/crowdMaterial.ts`), with the `crowd` atlas, loaded by `loadLibrary` through `loadKtx2`. The atlas follows the profile's `propAtlas` size like the character kit: `textures/crowd-1024.ktx2` on desktop and `crowd-512.ktx2` on phone. The low profile also loads the 512 px one, because faces turn to mush at 256 px.

- Every vertex carries its zone in the `zone` attribute: 0 skin, 1 hair, 2 top, 3 bottom, 4 detail. The zone is the name of the material the triangle had in the file.
- Every instance carries four colours in one `zones` attribute (a `vec4`). Each colour is its 24-bit sRGB number stored in one float, which a 32-bit float holds exactly. `InstanceLayer` has a `zoned` option and `pushZoned` for this.
- The vertex shader unpacks the colour of the vertex's zone, turns it linear and divides by the atlas's neutral grey (sRGB 0.8). The fragment shader multiplies the atlas texel by it. So a zone's main colour comes out as the colour given, and painted folds stay. `detail` is multiplied by white.
- `personColours(variant, look)` picks the colours (`dressedPerson`). About half the people wear the figure's own four colours, read from `asset.extras.zones` of its file, so most of the crowd looks as the artist drew it. The rest draw each zone from a palette with `mulberry32(look)`: skin from the persona's `SKIN_TONES`, hair from the eight natural `HAIR_COLORS` (`NATURAL_HAIR`, no pink or blue), the top from `TOP_HEX` (eleven muted colours that sit with the pastel buildings) and the bottom from `BOTTOM_HEX` (nine trouser colours). A figure without a hair zone keeps the palette's hair colour. A crowd member's `look` is its own number; a customer, jumper or passenger uses the customer id, and their top is the bright fare colour instead, which no crowd top comes close to.
- If the atlas fails to load, figures are drawn in their flat zone colours. If a figure file fails, a plain box stands in.

**Height**: the figures are 1.75 m (men) and 1.68 m (women), not the 2.06 m of the old box people. The customer marker floats at 2.7 m, emblems at 4.3 m, a stamp above an emblem at 6 m, and the hail bubble at 1.8 m.

Each frame `WorldView` steps the walkers and draws every member: within 45 m (`crowdLod` → `near`) as body + two posed arms + two legs, further as one still far figure. The per-frame path reuses one figure, placement and reaction object.

**Cost**: `Figures` keeps six layers per figure: body, two arms, two legs and the far figure. Body and legs cast shadows. Against the old box people that is one more draw call and one more shadow draw per figure on screen (the two legs used to share one mirrored geometry). Measured on the corner capture, phone profile: 209 → 220 draw calls, 793k → 778k triangles ([[Client#Busy scene]]).

**Stride**: each walker counts the metres it has moved (`travelled`, from `walk` and `cross` steps) and eases a `gait` weight toward 1 while moving and 0 while standing (6/s). `strideAngle(distance, gait)` swings the legs ±0.45 rad over a 1.4 m cycle, so the legs keep pace with the ground speed (faster when hurrying across) and stop when the group stops; each member is offset by its own phase. Arms counter-swing at 0.8 of the leg angle. People who stand (`pause`, `wait`) keep their legs together.

Moods (`render/crowdMood.ts`):

| Mood      | When                                                      | Pose                                                       |
| --------- | --------------------------------------------------------- | ---------------------------------------------------------- |
| `idle`    | default when standing alone                               | arms down, slight sway                                     |
| `chat`    | a paused group of two or three (members face each other)  | one arm gestures now and then                              |
| `walk`    | while walking or crossing, and walking back after a dodge | legs stride with the ground, arms counter-swing, small bob |
| `cheer`   | own cab within 35 m for 2.2 s after a tip or dropoff      | both arms pumping, hopping                                 |
| `scatter` | a car about to hit them (see below)                       | leap with arms up and legs split, then arms out, startled  |
| `hail`    | waiting customer while the own cab has no fare            | waving and hopping every 1.6 s                             |
| `leap`    | customer boarding, alighting or poached                   | arms up, legs split while arcing                           |

Nobody waves at a passing cab: only customers hail. Only `cheer` turns a figure to face the cab (`facesCab`).

**Diving out of the way** (`Reactions`): every car is a threat: the own cab, remote cabs and traffic (traffic velocity is the change in its drawn pose per frame, heading is its drawn heading). A car moving at ≥ 0.5 m/s triggers a leap when its moving, oriented 4.4 m × 2.0 m footprint, padded by 0.25 m, sweeps over the person within the lookahead, max(1.2 s, (3 + 0.15 × speed) / speed) (`impactSeconds`, `lookaheadSeconds`). A cab passing parallel to the kerb keeps pedestrians calm when the footprint clears them. A person already leaping or recovering starts a new leap when a second car would reach them sooner than the one they are dodging (`Reactions.react`). Every pedestrian and customer, near or far, is then pushed to the nearest point outside each car footprint (4.4 m × 2.0 m, grown by 0.4 m), so nobody stays inside a body (`escapeCars`). They jump sideways away from the path (the side they already stand on; dead ahead, by id parity), far enough to end 3.4 m from it, clamped to 2–4 m: 0.5 s in the air, 1.1 m high at the peak, covering most of the distance early (ease-out). They stand for 0.6 s, then walk back to their spot at 1.6 m/s with a normal stride. While a member dodges, the group's walker is held so the path does not slide on. A new car closing in while they walk back starts a new leap from where they are. Leashed dogs use the same `Reactions` against the same threat list (`Fauna.update`), so they flee traffic too. Customers dodge the same way (their own `Reactions`) and return to their kerb point. Crowd dodges run within 45 m of the own cab (the near figures), so a cab at the fastest car's top speed with nitro (57.5 m/s) still triggers the leap 0.74 s before contact; a test drives that case frame by frame and checks the person is never under the cab.

### Customers

Customers are placed by the server and never walk. Server stops lie on road centrelines, so the client draws each waiting customer at a kerbside point instead (`render/kerbside.ts`: 1.2 m past the road edge, never more than `width/2 + 1.2` m from the stop, so pickup still works); the point is cached per customer id (`WorldView.kerbPoint`). The boarding jump starts from it and the lime pickup ring is drawn at it. They wear their fare colour. `customerCue` decides how they show: with no fare on board they hail, face the cab and carry a ground ring and a floating marker. While the own cab carries a fare (`WorldViewFrame.carrying`) they stand `idle` with their own facing, without ring or marker, like any pedestrian. The minimap drops their dots and the objective drops the "waiting nearby" count in the same state (`Match`). Remote cabs see their own state.

## Ground levelling

`render/groundTilt.ts` (pure) levels every cab on the terrain. Five height probes give the slope: the centre, the front and rear axle ends, and the left and right of the centre. Each axis takes the smaller-magnitude of its forward and backward differences (minmod), so a crest or dip flattens that axis. Pitch is capped at atan(0.3) ≈ 16.7° and roll at atan(0.025) ≈ 1.4°.

Lift is the highest contact among the wheels that sit within 8 cm of the fitted plane (the step rule), capped at 1.2 m. A wheel standing on a step more than 8 cm off the plane is left out of the lift, so one step does not raise the whole cab. Each cab's wheel heights and probes are written into one buffer that the per-frame path reuses. The body eases toward that tilt at 12/s and toward the lift at 10/s, and never sinks more than 3 cm below the contact lift. While airborne the target is level and the tilt eases at 2.5/s.

Axles come from the wheel nodes of the car model (`axlesFrom`), falling back to ±1.4 m along the car and a 0.8 m half track. The own cab takes its probes from the predicted position each frame (`Match` → `buildCar`). Remote cabs take theirs from the snapshot, and count as airborne when more than 0.3 m above the ground (`WorldView`).

## Related

- [[Animals]] — dogs, birds, cats, foxes, squirrels and cavalry.
- [[Model Delivery]] — how Tripo characters enter: skeleton, shape keys, atlas, crowd figures.
- [[Art Direction]]
- [[Client]]
