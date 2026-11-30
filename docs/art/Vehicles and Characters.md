---
title: Vehicles and Characters
tags:
  - art
  - client
---

# Vehicles and Characters

Everything that moves or is alive: the three player taxis, the drivers, traffic, the double-decker bus, pedestrians, pavement crowds and customers. Look and palette follow [[Art Direction]].

## Regenerate

```sh
npm run art:vehicles
```

Runs Blender headless (`--background --factory-startup`) on `tools/art/vehicles.py` and `tools/art/characters.py`, writing to `client/public/models/`. The scripts are the source of truth; the GLBs are committed build output. In the Claude Code sandbox Blender has to run outside the sandbox.

Turntables for judging a model (Eevee, four views each):

```sh
/Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup \
  --python tools/art/turntable.py -- client/public/models <out-dir> cabbie traffic:bus pedestrians:ped0
```

`file` renders the first root in the file, `file:root` a named root.

| Script          | Contents                                                                                                                                                            |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `common.py`     | scene reset, sRGB materials, chamfered boxes, cylinders, side-profile extrusion, `Builder` (merges parts into one mesh with material slots), export with tri report |
| `vehicles.py`   | `Shape` dataclass per vehicle, taxi details (checker stripe, `TAXI` roof sign as geometry, plates, door), traffic variants, bus                                     |
| `characters.py` | driver (seated, all headwear variants), six pedestrian `Look`s                                                                                                      |
| `turntable.py`  | Eevee renders for review                                                                                                                                            |

> [!note] Export settings
> GLBs carry positions and indices only: no normals, no UVs. `GLTFLoader` turns on `flatShading` for meshes without normals, which is the look we want and keeps files about a third of the size. The plate UVs are generated on the client.

## Files and nodes

Models face **+x** (three.js), stand on `y = 0`; driver's side is the right (+z, UK).

| File              | Roots                                                               | Named nodes                                                                                                                                          |
| ----------------- | ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cabbie.glb`      | `cabbie`                                                            | `body`, `wheel_fl/fr/rl/rr` (spin about z), `steer_fl/fr` (pivot, turn about y), `driver_seat`, `steering_wheel`, `door_l` (hinge at its front edge) |
| `roadster.glb`    | `roadster`                                                          | as `cabbie`                                                                                                                                          |
| `hatch.glb`       | `hatch`                                                             | as `cabbie`                                                                                                                                          |
| `driver.glb`      | `driver`                                                            | `driver_body`, `driver_arm` (pivot at the right shoulder, raise with negative x rotation), `hat_flatcap`, `hat_beanie`, `hair_spiky`                 |
| `traffic.glb`     | `sedan`, `hatchback`, `van`, `estate`, `compact`, `blackcab`, `bus` | children prefixed with the root name (baked whole, never animated)                                                                                   |
| `pedestrians.glb` | `ped0` … `ped5`                                                     | `pedN_body`, `pedN_arm_l`, `pedN_arm_r` (pivots at the shoulders)                                                                                    |

Material names are part of the contract:

| Material                 | Client behaviour                                                                         |
| ------------------------ | ---------------------------------------------------------------------------------------- |
| `paint*`                 | taxis: roster `color`, or gold for gold/royal tiers; traffic: tinted per instance        |
| `trim`                   | bumpers and belt strip; chrome for chrome/gold, glowing purple for royal                 |
| `light_brake`            | per-rig copy, glows when braking                                                         |
| `plate`                  | own cab and garage: canvas texture `TXW-01` / `02` / `03`                                |
| `glass`                  | casts no shadow                                                                          |
| `skin`, `hair`, `jacket` | driver: recoloured from the roster `DriverSpec`                                          |
| `shirt`                  | pedestrians: tinted per instance (crowd shirt palette, or the fare colour for customers) |

## Budgets

| Model                           | Triangles          | Budget |
| ------------------------------- | ------------------ | ------ |
| `cabbie` / `roadster` / `hatch` | 1760 / 2052 / 1664 | 3000   |
| traffic cars                    | 1384–1556          | 3000   |
| bus                             | 1120               | 3000   |
| driver (all headwear)           | 500                | —      |
| pedestrians                     | 388–508            | 600    |

All six GLBs together are about 344 KB (budget 1.5 MB). The export prints each root's triangle count and flags anything over budget.

## Client side

- `render/models/library.ts`: `loadLibrary()` loads every GLB once (the loader chunk is imported lazily). It never rejects: a file that fails is logged once and its models fall back to plain stand-in boxes. The garage preview waits for it before showing a car; `Match.start` waits for it together with the city.
- `buildCar(car, driver, tier)` clones the taxi, swaps tier materials, seats `buildDriver(spec)` at `driver_seat`, and returns a rig with `update`, `celebrate()` (driver fist-pump, `armRaise`) and `swingDoor()` (`doorSwing`). Remote cabs are still baked to one geometry per car × driver × tier.
- `buildDriver(spec: DriverSpec): Group` keeps the headwear for `spec.hat` (`none` → spiky hair) and works for the HUD portrait as long as `loadLibrary()` has resolved.
- Traffic and pedestrians are baked by `bakeTinted` into vertex colours plus a `tint` attribute; `tintMaterial` multiplies the instance colour only where `tint = 1`, so a shirt or a car body changes colour while skin, glass and tyres keep theirs.

## Crowds and customers

`CrowdSpots` (pure, `render/crowd.ts`) samples pavement spots every 6 m along both sides of major, minor and pedestrian roads: 1.6 m beyond the road edge plus a random band up to 3.5 m deep, shifted up to ±1.8 m along the road. Each spot holds a group of one (45 %), two (35 %) or three (20 %) people on a 0.65 m ring, all facing inwards; a lone person faces the road (30 %), or walks along it or against it (35 % each). It skips bridges, spots blocked by buildings (`CollisionWorld.isBlocked`) or water, and spots on another road. Spots are kept at 0.7 × a per-segment "busy" factor, which clusters people. Cells of 64 m are sampled lazily the first time the cab comes near, so London costs nothing up front.

Each frame the 160 nearest spots within 100 m are drawn: within 45 m (`crowdLod` → `near`) as body + two posed arms, further as one still figure. Moods (`render/crowdMood.ts`):

| Mood      | When                                                                 | Pose                                                 |
| --------- | -------------------------------------------------------------------- | ---------------------------------------------------- |
| `idle`    | default                                                              | arms down, slight sway                               |
| `wave`    | own cab within 22 m                                                  | right arm waves low; the figure keeps its own facing |
| `cheer`   | own cab within 35 m for 2.2 s after a tip or dropoff                 | both arms pumping, hopping                           |
| `scatter` | own cab at ≥ 7 m/s heading at them (within 1.3 s, 3.2 m of its path) | jumps and dodges 2.4 m sideways, 1.4 s               |
| `hail`    | waiting customer                                                     | waving and hopping every 1.6 s                       |
| `leap`    | customer boarding, alighting or poached                              | arms up while arcing                                 |

Only `cheer` turns a figure to face the cab (`facesCab`).

Customers wear their fare colour

## Ground levelling

`render/groundTilt.ts` (pure) levels every cab on the terrain. Five height probes give the slope: the centre, the front and rear axle ends, and the left and right of the centre. Each axis takes the smaller-magnitude of its forward and backward differences (minmod), so a crest or dip flattens that axis. Pitch is capped at atan(0.3) ≈ 16.7° and roll at atan(0.025) ≈ 1.4°.

Lift is the highest contact among the wheels that sit within 8 cm of the fitted plane (the step rule), capped at 1.2 m. A wheel standing on a step more than 8 cm off the plane is left out of the lift, so one step does not raise the whole cab. Each cab's wheel heights and probes are written into one buffer that the per-frame path reuses. The body eases toward that tilt at 12/s and toward the lift at 10/s, and never sinks more than 3 cm below the contact lift. While airborne the target is level and the tilt eases at 2.5/s.

Axles come from the wheel nodes of the car model (`axlesFrom`), falling back to ±1.4 m along the car and a 0.8 m half track. The own cab takes its probes from the predicted position each frame (`Match` → `buildCar`). Remote cabs take theirs from the snapshot, and count as airborne when more than 0.3 m above the ground (`WorldView`).

## Related

- [[Animals]] — dogs, birds, cats, foxes, squirrels and cavalry.
- [[Art Direction]]
- [[Client]]
