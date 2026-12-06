---
title: Vehicles and Characters
tags:
  - art
  - client
---

# Vehicles and Characters

Everything that moves or is alive: the seven player cabs (three taxis and four paid cabs), the persona figures in them, traffic, the double-decker bus, pedestrians, pavement crowds and customers. Look and palette follow [[Art Direction]].

## Regenerate

```sh
npm run art:vehicles
```

Runs Blender headless (`--background --factory-startup`) on `tools/art/vehicles.py` (which also builds the cab from `tools/art/cabbie.py`) and `tools/art/characters.py`, writing to `client/public/models/`. The scripts are the source of truth; the GLBs are committed build output. In the Claude Code sandbox Blender has to run outside the sandbox.

Turntables for judging a model (Eevee, four views each):

```sh
/Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup \
  --python tools/art/turntable.py -- client/public/models <out-dir> cabbie traffic:bus pedestrians:ped0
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
| `characters.py`   | pedestrians: six `Look`s. Player figures are not built here; they come from the character kit ([[Persona]])                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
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
| `bus.glb`      | `bus`      | `body`, `wheel_fl/fr/rl/rr` (spin about z), `steer_fl/fr` (pivot, turn about y), `driver_seat`, `steering_wheel`, `door_l`; part variants `spoiler_1/3`, `exhaust_0/1`, `rims_0…3_<wheel>`. No bumpers, skirts, hood or mirrors.                                                                                                         |
| `float.glb`    | `float`    | `body`, `wheel_fl/fr/rl/rr` (spin about z), `steer_fl/fr` (pivot, turn about y), `driver_seat`, `steering_wheel`, `door_l`; part variants `spoiler_1/3`, `exhaust_1` (`exhaust_0` is empty: the stock float has no exhaust tip), `rims_0…3_<wheel>`. No bumpers, skirts, hood or mirrors.                                                |
| `icecream.glb` | `icecream` | `body`, `wheel_fl/fr/rl/rr` (spin about z), `steer_fl/fr` (pivot, turn about y), `driver_seat`, `steering_wheel`, `door_l`; part variants `spoiler_1/3`, `exhaust_0/1`, `rims_0…3_<wheel>`. No bumpers, skirts, hood or mirrors.                                                                                                         |
| `tuktuk.glb`   | `tuktuk`   | `body`, `wheel_fl` (the single centred front wheel), `wheel_rl/rr`, `steer_fl`, `door_l`, `driver_seat`, `steering_wheel`. No `wheel_fr` or `steer_fr`. Part variants `spoiler_1/3`, `exhaust_0/1`, `rims_0…3_<wheel>` on `fl`, `rl` and `rr`.                                                                                           |

| `traffic.glb` | `sedan`, `hatchback`, `van`, `estate`, `compact`, `blackcab`, `bus` | children prefixed with the root name (baked whole, never animated) |
| `pedestrians.glb` | `ped0` … `ped5` | `pedN_body`, `pedN_arm_l`, `pedN_arm_r` (pivots at the shoulders); legs are split from `pedN_body` in code (see [[#Drawing]]) |

Material names are part of the contract:

| Material          | Client behaviour                                                                                                                                                                                             |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `paint*`          | Taxis use the selected paint (with its finish) or gold for gold/royal tiers, multiplied by an authored neutral atlas when present. The cab paints its livery texture on UV1. Traffic is tinted per instance. |
| `trim`            | bumpers and belt strip; chrome for chrome/gold, glowing purple for royal                                                                                                                                     |
| `light_brake`     | per-rig copy, glows when braking                                                                                                                                                                             |
| `light_reverse`   | per-rig copy, glows while reversing (replaces the old reverse cubes)                                                                                                                                         |
| `light_tail_core` | always-on red core of the cab's tail clusters (authored emission)                                                                                                                                            |
| `light_head`      | shared per lamp tint (`lightTint`)                                                                                                                                                                           |
| `plate`           | own cab and garage: canvas texture with the account plate, else `TXW-01` / `02` / `03`                                                                                                                       |
| `glass`           | casts no shadow; one material per window tint (`glassMaterial`)                                                                                                                                              |

| `shirt` | pedestrians: tinted per instance (crowd shirt palette, or the fare colour for customers) |

## Budgets

| Model                         | Triangles (default / heaviest kit) | Budget                 |
| ----------------------------- | ---------------------------------- | ---------------------- |
| `cabbie`                      | 5402 / 5922                        | 6000 / 7500 (heaviest) |
| `roadster`                    | 2212 / 2600                        | 3000                   |
| `hatch`                       | 1824 / 2272                        | 3000                   |
| `bus` (Double Decker)         | 2444 / 2892                        | 3000                   |
| `float` (Dawn Float)          | 2416 / 2884                        | 3000                   |
| `icecream` (Ninety-Nine Van)  | 2168 / 2616                        | 3000                   |
| `tuktuk` (Brick Lane Tuk-Tuk) | 1652 / 2148                        | 3000                   |
| traffic cars                  | 1456–1628                          | 3000                   |
| traffic `bus`                 | 1120                               | 3000                   |
| pedestrians                   | 388–508                            | 600                    |

The cab's budget is raised because there is one per player and it is the model on screen the most. The budgets live in `tools/art/budgets.json` ([[Art Direction#Assets pipeline]]). The nine GLBs of the "vehicles and characters" group (`cabbie`, `roadster`, `hatch`, `bus`, `float`, `icecream`, `tuktuk`, `traffic`, `pedestrians`) total 1,316,996 bytes against its 1,572,864-byte cap; the cap for all models is 3,145,728 bytes. The cab triangle counts are the default kit (every slot at variant 0) and the heaviest kit (the heaviest variant of each slot), counted the way `tools/art/budget.ts` counts them, with spare variants left out of the default.

The four paid cabs are built by `vehicles.py` from `Shape` entries in `CABS` (`bus`, `float`, `tuktuk`, `icecream`); `vehicle()` builds each one into its own GLB with the cab's name as root. Stock sizes from the GLB bounds, wheels included, in metres (length × width × height, glTF Y up): Double Decker 5.9 × 2.7 × 3.5, Dawn Float 4.3 × 2.1 × 2.3, Brick Lane Tuk-Tuk 3.1 × 1.7 × 2.0, Ninety-Nine Van 5.1 × 2.7 × 3.6 (the cone included). `tuktuk` is the `trike` family: the same rules as `car` but no `wheel_fr` or `steer_fr`. The `car` and `trike` families declare kit `slots` (`spoiler`, `rims`, `tyres`, `exhaust`), so spare kit variants do not count toward the 3,000-triangle cap. The export prints each root's triangle count and fails without writing the file when a root is over budget, and `npm run art:check` (also part of `npm test`) checks the shipped GLBs, their named nodes and material slots.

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

Every GLB `interior` material is swapped for `CAB_INTERIOR` (`cab_interior`, `#9a9488` light grey-beige plastic, double-sided like the GLB) in `buildCar` for player cabs and in `trafficGeometry` for traffic, so the cabin reads light rather than black. The outside `trim` is not touched on plain tiers. `furnishCabin` adds, in tan leather: a headrest on each front seat back (`#6e4a33`), a front seat cushion on each side and the rear bench (`#8a5a3c`). Each front cushion's top sits at the `driver_seat` node's height, and the rear bench cushion shares that top. The rear bench backrest rises from that same height to 4 cm under the passenger's shoulders. A cream headliner (`#cfc7b6`, faintly emissive so it stays light from inside) sits 6 cm under the roof and spans the roof-line glass (`rear` to `front`, `roofHalfWidth` either side), so the cockpit view no longer looks at the dark underside of the roof panel. A model without glass, interior or `driver_seat` (the stand-in box) gets no furniture and no passenger seat.

### Passenger

While a fare is aboard, a seated customer rides in the rear kerbside seat: `passenger_seat` sits 0.2 m ahead of the rear window top, mirrored across from the driver (`z = -driver_seat.z`), with the head 10 cm under the roof. The figure is that customer's pedestrian variant (`customerId % 6`) in their tint, scaled to 0.8 so head and shoulders show above the bench back through the windows. Its legs are folded up to the hip (every vertex below 0.78 m raised to it), so nothing pokes through the wheel arches.

- Own cab: `CarRig.seat(passenger | undefined)` swaps one `InstancedMesh` (count 1, `tintMaterial`) under `passenger_seat`; it rides the chassis with the body lean. The cockpit trim never hides it.
- Rival cabs: `WorldView` pushes one instance per carrying cab into `SeatedPassengers` (one instanced layer per pedestrian variant), placed with the cab's lean matrix × the car's `passengerSeat` matrix.
- When: `Riders` (`render/passengers.ts`) keeps the rider per cab. The passenger shows when the cab has a fare (`self.fare` / `hasFare`), a rider is booked to it, and that customer is not mid-jump: it appears when the boarding jump lands, goes at once on drop-off (the exit jump starts) or when the fare bails, and on a poach it moves to the poacher's cab once the jump out lands.

- The seated figure is a `PersonaFigure` built from the persona and the character kit. Its detail levels and the rival layer are in [[Persona]]. At shift end the driver shot turns its head toward the camera: `PersonaFigure.look` yaws the `neck` and `head` bones about the seat's up axis (40 % neck, 60 % head), so the face parts, hair, glasses and hats skinned to them follow with no seam; `lookAhead` puts them back to rest.
- Traffic and pedestrians are baked by `bakeTinted` into vertex colours plus a `tint` attribute; `tintMaterial` multiplies the instance colour only where `tint = 1`, so a shirt or a car body changes colour while skin, glass and tyres keep theirs.

## Crowds and customers

`CrowdSpots` (pure, `render/crowd.ts`) samples pavement spots every 6 m along both sides of major, minor and pedestrian roads, shifted up to ±1.8 m along the road. Each spot is a group of one (45 %), two (35 %) or three (20 %) people standing 0.7 m apart in a row along the pavement. Its band (0–7) puts it 1.6 m beyond the road edge plus 0.5 m per band. Spots are kept at 0.7 × a per-segment "busy" factor, which clusters people, times 1.2 on major roads (`MAJOR_WEIGHT`; Phase 3.10 set 1.5, 78.7 % to 86.2 % of close-chase frames on major roads showing 8 or more people, and the user's playtest, 2026-12-06, reduced it to 1.2, 83.0 %). The drawn crowd stays capped at `CROWD_LIMIT` (160) within `CROWD_RADIUS` (100 m), so the extra spots add no people, instances or calls. Bridges get none. Cells of 64 m are sampled lazily the first time the cab comes near, so London costs nothing up front.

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

> [!info] Next: whole crowd figures
> The crowd is moving to six whole dressed figures with four colour zones (skin, hair, top, bottom) recoloured per person; the layered character kit is for players only ([[2026-12-06-crowd-figures-design]]). Intake already makes and stages them ([[Model Delivery#Crowd figures]]): each zone is its own material, as `shirt` is today, so `bakeTinted` can extend the `tint` attribute from one zone to four. The game still draws `pedestrians.glb` as described below until [[Low-Poly Fidelity Plan]] step 5.3.

Each frame `WorldView` steps the walkers and draws every member: within 45 m (`crowdLod` → `near`) as body + two posed arms + two legs, further as one still figure. The per-frame path reuses one figure, placement and reaction object.

**Legs**: the `.glb` has no leg nodes, so `pedestrianParts` (`models/people.ts`) splits them out of the baked body. A triangle whose three corners lie below 0.86 m and between 0.005 m and 0.195 m to one side of the centre line is a leg; skirts and shorts that cross the centre line stay on the body. The left leg becomes one geometry with its origin at the hip (top of the leg, middle of its width); both legs draw from it, the right one mirrored to the other hip. `Figures` adds one `legs` layer per variant (two instances per person, casting shadows), so a busy street costs one draw call and one shadow draw more per variant on screen (the old body mesh carried the legs).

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
