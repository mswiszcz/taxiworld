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

Runs Blender headless (`--background --factory-startup`) on `tools/art/vehicles.py` (which also builds the cab from `tools/art/cabbie.py`), writing to `client/public/models/`. The scripts are the source of truth; the GLBs are committed build output. In the Claude Code sandbox Blender has to run outside the sandbox.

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

| Script            | Contents                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `common.py`       | scene reset, sRGB materials, chamfered boxes, cylinders, side-profile extrusion, decals and block lettering, `Builder` (merges parts into one mesh with material slots), export with tri report                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `cabbie.py`       | the player cab, modelled against its reference board (`tools/art/tripo/out/cabbie/board.png`) at 4.5 × 1.8 × 1.72 m: 7 cm chamfered body, rounded wheel arches with flares and dark wells, proud r 0.45 wheels, tapered glasshouse, twin chrome-bezel headlamps, wraparound tail clusters (brake, glowing core, reverse cell), grille, `TAXI` sign, yellow `#FFD22E`. Exports the body-kit slot variants of [[Cab Customisation]] (`<slot>_<variant>` nodes, rims per wheel) and writes UV0 + UV1 decal space; the checker band is a decal, not geometry. Run alone: `Blender --background --factory-startup --python tools/art/cabbie.py` |
| `vehicles.py`     | `Shape` dataclass per vehicle (the taxis in `TAXIS`, the paid cabs in `CABS`, traffic in `TRAFFIC`; the black cab keeps the old cab shape), taxi details (checker stripe, `TAXI` roof sign as geometry, plates, door, a `light_reverse` cell under each brake lamp), traffic variants, bus                                                                                                                                                                                                                                                                                                                                                 |
| `turntable.py`    | Eevee renders for review                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `board_render.py` | four orthographic views in the reference-board layout (frame fitted to tall or wide models), for side-by-side comparison                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

> [!note] Export settings
> The procedural GLBs ship without normals or UVs, except the cab, which ships UV0 and UV1 (decal space, [[Cab Customisation#Decal space (UV1)]]). The cab's paint samples the per-build livery (paint, sill shading, decals) on UV1. The client projects plate UVs. An authored cab can ship normals and a neutral base-colour atlas on UV0; the game retains that atlas when replacing the paint colour (without decals for now) and uses the same atlas in the remote cab instances.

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

| `traffic.glb` | `sedan`, `hatchback`, `van`, `estate`, `compact`, `blackcab`, `bus` | children prefixed with the root name (baked whole, never animated) |
| `ped_<name>.glb`, `ped_<name>_far.glb` | `ped_<name>`, `ped_<name>_far` | `rig` with the 18 bones and the skinned mesh `figure`; six figures, a near and a far file each, made by intake ([[Model Delivery#Crowd figures]]) |

### Effect anchors

Every cab except `icecream.glb` carries six empty nodes, `fx_exhaust_l/r`, `fx_tail_l/r` and `fx_wheel_rl/rr`, written by `effect_anchors` (`tools/art/common.py`) from `anchor_points` in `vehicles.py` and `cabbie.py`. `tools/art/budgets.json` lists them among the required nodes, so `art:check` fails a cab without them. They are empties: no geometry, nothing to draw. `cabAnchors(car)` (`render/cabAnchors.ts`) reads them once per model, in model space (x forward, y up, z right), and `CabEffects` and `RemoteTrails` place smoke, sparks, skid marks, flames and ribbons from them.

- `fx_exhaust_*`: the flame starts here. `x` is the rear face of the body, so the cone leaves the bumper instead of starting inside it (`vehicles.py` bumpers reach 0.25 m behind the body, the stock tailpipe ends inside them). A cab with one tailpipe puts both anchors on it. The cab's twin or oval exhaust variant (`exhaust_0/1`) does not move them.
- `fx_tail_*`: the tail lamps; the two local ribbons start here, and a remote cab's single ribbon starts halfway between them.
- `fx_wheel_rl/rr`: the rear tyres' contact points, at `y = 0` under the wheel centres. Smoke, drift sparks and skid marks start here.

`icecream.glb` has none: a rebuild of it differs from the committed file in its baked vertex AO (up to 0.44 on some vertices, so the bake is not reproducible), and a model is not shipped changed for anchors alone. Its family in `budgets.json` is `car without anchors`. Any cab or model that lacks an anchor gets it from `deriveAnchors`: the rear face and underside of the body without its wheels, `fx_wheel_*` from the `wheel_rl/rr` nodes. A missing library model derives them from a stand-in box. Rebuild `icecream.glb` and merge its family back into `car` when its AO bake is made deterministic.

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
| traffic cars                  | 1456–1628                          | 3000                   |
| traffic `bus`                 | 1120                               | 3000                   |
| crowd figures, near           | 599–600                            | 600                    |
| crowd figures, far            | 199–200                            | 200                    |

The cab's budget is raised because there is one per player and it is the model on screen the most. The budgets live in `tools/art/budgets.json` ([[Art Direction#Assets pipeline]]). The twenty-four GLBs of the "vehicles and characters" group (the ten cabs, `traffic`, the twelve crowd figure files and `crowd_anims`) total 1,900,036 bytes against its 2,097,152-byte cap, of which the figures are 301,924; their atlas in `textures/` is 125 KB on desktop and 50 KB on phone and low; the cap for all models, leaving out the on-demand character kit, is 3,670,016 bytes. The cab triangle counts are the default kit (every slot at variant 0) and the heaviest kit (the heaviest variant of each slot), counted the way `tools/art/budget.ts` counts them, with spare variants left out of the default.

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

While a fare is aboard, a seated customer rides in the rear kerbside seat: `passenger_seat` sits 0.2 m ahead of the rear window top, mirrored across from the driver (`z = -driver_seat.z`), with the head 10 cm under the roof. A cab with no roof glass behind the driver is open (only the Chelsea Cabrio): `cabinLayout` takes `rear` from the interior instead, and the figure's origin sits at the driver's seat height less `PASSENGER_HIP` (0.66 m, the underside of the seated thighs: the lowest hip joint of the six figures less the thigh's radius), so the thighs rest on the seat (`passengerSpot`). The figure is that customer's crowd figure (`customerId % 6`) with the same four colours as on the kerb, at the art size (not the 1.15 street scale of [[#Drawing]]): the seat is placed for the tallest figure (1.75 m) and the bench back ends under the lowest shoulder (1.18 m), so head and shoulders show through the windows. It holds the one-frame `sit` clip: thighs forward, shins down, hands on the knees. The intake weights put the hip joint at crotch height, so the top of the thigh does not bend fully; only the head and shoulders show through the windows, so this is not seen in play. A test reads the six shipped files and fails if a figure outgrows those two numbers.

- Own cab: `CarRig.seat(passenger | undefined)` swaps one `InstancedMesh` (count 1, `crowdMaterial` and `crowdDepthMaterial`) under `passenger_seat`; it rides the chassis with the body lean. The cockpit trim never hides it.
- Rival cabs: `WorldView` pushes one instance per carrying cab into `SeatedPassengers` (one instanced layer per crowd figure), placed with the cab's lean matrix × the car's `passengerSeat` matrix.
- When: `Riders` (`render/passengers.ts`) keeps the rider per cab. The passenger shows when the cab has a fare (`self.fare` / `hasFare`), a rider is booked to it, and that customer is not mid-jump: it appears when the boarding jump lands, goes at once on drop-off (the exit jump starts) or when the fare bails, and on a poach it moves to the poacher's cab once the jump out lands.

- The seated figure is a `PersonaFigure` built from the persona and the character kit. Its detail levels and the rival layer are in [[Persona]]. At shift end the driver shot turns its head toward the camera: `PersonaFigure.look` yaws the `neck` and `head` bones about the seat's up axis (40 % neck, 60 % head), so the face parts, hair, glasses and hats skinned to them follow with no seam; `lookAhead` puts them back to rest.
- Traffic is baked by `bakeTinted` into vertex colours plus a `tint` attribute; `tintMaterial` multiplies the instance colour only where `tint = 1`, so a car body changes colour while glass and tyres keep theirs. People are drawn differently, see [[#Drawing]].

## Crowds and customers

`CrowdSpots` (pure, `render/crowd.ts`) samples pavement spots every 6 m along both sides of major, minor and pedestrian roads, shifted up to ±1.8 m along the road. Each spot is a group of one (45 %), two (35 %) or three (20 %) people standing 0.84 m apart in a row along the pavement (`MEMBER_GAP`: the 0.6 m a figure is wide with its arms down, times the 1.15 street scale, plus 0.15 m), so neighbours never overlap and a chatting pair faces each other at that distance. Its band (0–7) puts it 1.6 m beyond the road edge plus 0.5 m per band. Spots are kept at 0.7 × a per-segment "busy" factor, which clusters people. Bridges get none. Cells of 64 m are sampled lazily the first time the cab comes near, so London costs nothing up front.

### Pavement lanes

Each road segment, side and band is one lane line. `CrowdSpots.lane` samples it every 1 m and keeps the free runs: off every carriageway (road half-width + 0.8 m), clear of building walls (`CollisionWorld.isBlocked`, 0.5 m), water and street props ([[#Street obstacles]]), and with no wall between the road edge and the lane (so no run hides inside a building; a lamp post at the kerb does not count). Runs shorter than 3.4 m are dropped, and each run is trimmed 0.84 m (`GROUP_HALF_WIDTH`) at both ends so a whole group fits. A spot whose position is not on a run is skipped.

A lane's crossings are the junction mouths of its segment: `clearance + 2 m + 1.5 m` from a junction node, the centre of the zebra the renderer paints there (or would paint, when the junction has no zebra). A crossing counts only when the point lies on this run and on the run straight across, and the walk across touches no other road and nothing that blocks a lane (three lines of probes 0.84 m apart, every 1 m across), so nobody crosses through a roadworks barrier or a kerbside lamp post.

### Street obstacles

Nobody on foot walks, stands, waits or lands inside a street prop. `WorldView.obstructed(x, y, radius)` is the one query, and it reads the two indexes the cab already smashes props with, so there is no third:

| Source                             | Index                                                                                         | Props                                                                                   | Body                                                                        |
| ---------------------------------- | --------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| City props, roadworks and ad slots | `CollisionWorld.hitsProp` (the `smashables` grid in `shared/src/physics.ts`)                  | stall, bin, bollard, cone, barrier; a billboard's two legs; an ad post's pole and panel | `SMASHABLE_RADIUS`; legs 0.25 m; the post panel as a 1.2 m line 0.2 m thick |
| Street-life scatter                | `PropGrid.blocks` (`render/propHits.ts`), the grid `StreetLife` builds and `StreetSmash` hits | trees, lamp post, phone box, post box, bench, bus stop, planter                         | the circle `PROP_BODIES[kind].hitRadius` (a tree is its trunk)              |

A point is blocked when it is nearer than the prop's body plus the person's radius. A billboard panel hangs above head height and blocks nothing, and a wall ad has no body. A broken prop still blocks: lanes are cached and the prop grows back.

Who asks:

- **Lanes, standing spots and chat pauses**: `WorldView` gives `CrowdSpots` the query as `CrowdSite.isObstructed`, with 0.5 m, beside the `isFree` that covers walls, water and shut streets. A prop on a lane line cuts the run in two, so walkers turn round before it, and a spot beside it is skipped. Lanes are sampled every 1 m with a 0.5 m radius, so no point of a run can lie inside a prop's body. Lanes are built once per segment, side and band, so this costs nothing per frame. Building every lane of London took the same time with and without the query (1.2–1.5 s for the whole city in three alternating runs, the difference inside the noise).
- **Crossings**: see [[#Pavement lanes]].
- **Leap landings**: `Reactions` tests the middle and the end of a leap with `WorldView.isFree`, which adds `obstructed` with `PERSON_WALL_RADIUS`; a blocked leap falls back to a shorter one, then to the other side.
- **Waiting customers**: `WorldView.kerbPoint` passes the same test to `kerbside`, which then takes the other kerb or a bearing round the stop.
- **Dogs on leads**: `Fauna` reads the `CrowdSpots` of `WorldView` (`WorldView.crowd`), so a dog never sits at a spot the crowd dropped.

On London this drops 5.9 % of the standing spots (8767 to 8250): those whose place on the lane a prop takes. Measured on London with the desktop scatter, a cab parked at five places and the crowd stepped for 60 s at 10 Hz: before, 89 to 1137 of the drawn figure positions per place lay inside a prop body; after, none lay inside one or within 0.4 m of one.

Not covered: a rider alighting from the cab lands 2.3 m beside it wherever the cab stopped (`Boarding.alight` checks walls and water only), a person pushed out of a car's footprint (`escapeCars`) or out of a wall (`keepOutside`) is not tested against props, the straight walk back after a leap is not tested, and protest marchers stand on a shut carriageway, where there is no scatter. Every scatter prop is a circle, so a prop longer than its circle is covered only that far.

### Walkers

`Walkers` (pure, `render/walkers.ts`) moves the groups. Every 8 m of cab travel it takes the groups within 100 m, nearest first, up to 160 people, keeping the state of groups it already had. Each step is a small state machine, and every choice is a hash of the group id and its leg count, so the same inputs replay the same paths:

| Phase   | What happens                                                                                                                                                                                           |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `walk`  | along the lane at 1.1–1.6 m/s toward a target 4–20 m ahead (25 % turn back first), clamped to the run                                                                                                  |
| `pause` | 1–4 s; a pair turns face to face; a group of three steps into a triangle (0.84 m sides, centred on the lane, the middle one on the road side) and faces its centre, easing in and out with the gait    |
| `wait`  | at the kerb end of a crossing, facing the road, while any car is within 14 m of the crossing centre (own cab, remote cabs, traffic); gives up and turns back after 12 s                                |
| `cross` | straight across, perpendicular to the road, at 2.4 m/s, or 4.8 m/s while a car is due (impact under 2 s, re-checked every 0.25 s on the road); the group walks abreast, then continues on the far lane |

After each leg: 30 % pause, 15 % head for a crossing (only on lanes that have one), the rest walk. One crossing in 20 (`JAYWALK_SHARE`) is a jaywalk at a random point mid-block, at least 6 m from a zebra; the rest use the nearest crossing, spread over its 3 m width. A jaywalk that would touch another road falls back to the zebra.

Groups with a leashed dog (`leashed`, at the active quality tier's `leashRate`: 14 % desktop, 10 % phone, 7 % low; `Walkers` takes the same rate as the fauna) stay where they spawn so the dog keeps its owner (see [[Animals]]).

### Drawing

People are the six whole crowd figures of [[Model Delivery#Crowd figures]] ([[2026-12-06-crowd-swap-design]]). The layered character kit is for players only.

**Skinning**: every figure is drawn skinned, as one instanced mesh per file. three.js cannot skin an instanced mesh itself, so the crowd has its own small skinning path.

- `skinnedFigure` (`models/people.ts`) turns a figure file into one indexed geometry when the level loads. Positions are in the figure's rest pose (read through the skeleton with `SkinnedMesh.getVertexPosition`, because the packed integers in the file only make sense skinned). Each vertex keeps its two strongest bones and their weights in the `skin` attribute.
- The clips are authored in Blender ([[Model Delivery#Crowd clips]]) and ship in `crowd_anims.glb`. `crowdRig` (`models/crowdRig.ts`) reads them once and bakes one float texture, `crowdBones`: one row per clip frame, and in each row a 3×4 matrix for every bone of every figure (6 figures × 18 bones × 3 texels = 324 texels wide, 104 rows).
- Each instance carries a `motion` attribute: two rows of the texture and a mix between them. The vertex shader reads the bone matrices of both rows with `texelFetch`, skins the vertex in each and mixes the two results. The shadow pass uses `crowdDepthMaterial`, which skins the same way, so shadows follow the limbs.
- The clips describe turns about the figure's own axes, so one clip fits all six skeletons. `bakeBones` places each figure's own joints, scales the pelvis travel by its hip height, and turns each arm so it lies where the reference arm lies (the figures are delivered with their arms held out at different angles).
- A skirt or a long coat joins both legs. Any connected piece of leg-weighted mesh that touches both legs, or that never reaches a shin or a foot, is hung between the two thighs (half of each) instead of following one leg. Without this the skirt of `ped_casual_woman` tore into shards at every step.
- If `crowd_anims.glb` fails to load, the texture has one row and everybody stands in the rest pose.

**Motion**: `crowdMood.ts` still decides the mood. `crowdMotion.ts` (pure) turns a mood into a `Motion` (a clip and a phase, and for blends a second clip and its share), and `motionRows` turns that into the two rows and the mix.

- One clip: the two frames around the phase, mixed by the fraction between them.
- Two clips (walking off from a stand, slowing to a stop, walking back after a dodge): the nearest frame of each, mixed by the share.

**Colour**: all people share one material, `crowdMaterial` (`models/crowdMaterial.ts`), with the `crowd` atlas, loaded by `loadLibrary` through `loadKtx2`. The atlas follows the profile's `propAtlas` size like the character kit: `textures/crowd-1024.ktx2` on desktop and `crowd-512.ktx2` on phone. The low profile also loads the 512 px one, because faces turn to mush at 256 px.

- Every vertex carries its zone in the `zone` attribute: 0 skin, 1 hair, 2 top, 3 bottom, 4 detail. The zone is the name of the material the triangle had in the file.
- Every instance carries four colours in one `zones` attribute (a `vec4`). Each colour is its 24-bit sRGB number stored in one float, which a 32-bit float holds exactly. `InstanceLayer` has a `zoned` option and `pushZoned` for this.
- The vertex shader unpacks the colour of the vertex's zone, turns it linear and divides by the atlas's neutral grey (sRGB 0.8). The fragment shader multiplies the atlas texel by it. So a zone's main colour comes out as the colour given, and painted folds stay. `detail` is multiplied by white.
- `personColours(variant, look)` picks the colours (`dressedPerson`). About half the people wear the figure's own four colours, read from `asset.extras.zones` of its file, so most of the crowd looks as the artist drew it. The rest draw each zone from a palette (skipping any top or bottom within 60, in sRGB distance of 0–255, of that person's skin, and any bottom within 30 of the top, so nobody reads as unclothed) with `mulberry32(look)`: skin from the persona's `SKIN_TONES`, hair from the eight natural `HAIR_COLORS` (`NATURAL_HAIR`, no pink or blue), the top from `TOP_HEX` (eleven muted colours that sit with the pastel buildings) and the bottom from `BOTTOM_HEX` (nine trouser colours). A figure without a hair zone keeps the palette's hair colour. A crowd member's `look` is its own number; a customer, jumper or passenger uses the customer id, and their top is the bright fare colour instead, which no crowd top comes close to.
- If the atlas fails to load, figures are drawn in their flat zone colours. If a figure file fails, a plain box stands in.

**Height**: the art files are 1.75 m (men) and 1.68 m (women). At that size the five-heads-tall figures read as children beside the cab and the buildings, so every figure on the street is drawn 1.15 times larger (`FIGURE_SCALE` in `render/crowd.ts`): men stand 2.01 m and women 1.93 m. The cabbie is 2.08 m to the top of its roof sign and 1.72 m to the top of its glass, so a man stands 0.97 of the cab's height and a head above the roofline. The scale is applied where figures are drawn, not in the art files:

- `Figures.compose` scales the instance matrix of walkers, far figures, customers and jumpers; limb pivots are in figure space, so they scale with it.
- `eventDressing` scales each protest marcher's matrix, and the placard it carries with it.
- The seated passenger is not scaled: it stays at the art size, which is the size the seat is placed for ([[#Passenger]]).

What follows the scale: the contact shadow (0.92 m), the wall keep-out radius (`PERSON_WALL_RADIUS`, 0.40 m), the dog lead's hand (`HAND` in `render/fauna/fauna.ts`), the hail bubble (2.07 m) and the cues above a customer, which rise by the 0.26 m the tallest head gained: the marker floats at 2.96 m, emblems at 4.56 m and a stamp above an emblem at 6.26 m. Leap and hop heights are absolute and did not change.

Each frame `WorldView` steps the walkers and draws every member: within 45 m (`crowdLod` → `near`) with the near mesh, further with the far mesh. Both play the same clips, because the two files share the skeleton. The per-frame path reuses one figure, placement, motion and reaction object.

**Cost**: `Figures` keeps two layers per figure: near (casts shadows) and far. That is at most 12 draws plus 6 shadow draws for the whole crowd, against 36 and 18 for the rigid parts it replaces. Measured on the corner capture, phone profile: 224 → 188 draw calls, triangles and GPU time unchanged ([[Client#Busy scene]]).

**Stride**: each walker counts the metres it has moved (`travelled`, from `walk` and `cross` steps) and eases a `gait` weight toward 1 while moving and 0 while standing (6/s). The walk clip covers 1 m per cycle at the art size, so 1.15 m at the street scale (`STRIDE_METRES`), and its planted foot moves back at that speed, so `strollMotion` sets the clip's phase to the metres travelled and the feet do not slide, whatever the walking speed. `gait` is the share of the walk against the standing clip; each member is offset by its own phase.

Moods (`render/crowdMood.ts`):

| Mood      | When                                                      | Clip                                                                                                          |
| --------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `idle`    | default when standing alone                               | `idle`: breathing, weight shifting from foot to foot (4 s)                                                    |
| `chat`    | a paused group of two or three (members face each other)  | `chat`: one hand gestures, the head nods (4.8 s)                                                              |
| `walk`    | while walking or crossing, and walking back after a dodge | `walk`: heel strike, toe-off, arms counter-swing (1 s, 1 m)                                                   |
| `cheer`   | own cab within 35 m for 2.2 s after a tip or dropoff      | `cheer`: both arms pumping, hopping (1.05 s)                                                                  |
| `scatter` | a car about to hit them (see below)                       | `leap` (0.5 s): crouch, arms thrown up, knees tucked; then `recover` (0.6 s): arms out, startled, standing up |
| `hail`    | waiting customer while the own cab has no fare            | `hail`: one arm waving overhead, a hop every 1.6 s                                                            |
| `leap`    | customer boarding, alighting or poached                   | `leap`, spread over the jump                                                                                  |

The protest figures of [[Client#Daily events|daily events]] stand frozen in `cheer` (one in three) or `chat` at a phase of their own (`protestMotion`).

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
