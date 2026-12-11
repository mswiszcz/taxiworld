---
title: Model Delivery
tags:
  - art
  - tools
date: 2026-12-07
---

# Model Delivery

Pack and Tripo model delivery rules checked by `npm run art:check` and unit tests (`tools/art/intake_test.py`, `tools/art/intake.test.ts`).

> [!info] Scope
> Player cabs are modularised in `tools/art/cabs/` (`sculpt.py`, `sculpt_cabs.py`, `tuktuk.py`, `specs.py`, `mesh_ops.py`, `modifiers.py`, `builder.py`; `pack_cabs.py` re-exports everything for compatibility) and rebuilt via `npm run art:vehicles -- [targets...]`. After any cab edit, run `npm run art:topo-audit -- client/public/models/<car>.glb` (headless Blender `bmesh` + `BVHTree` manifoldness, sliver, miter, hood seam, arch shelf, lamp sweep, and wheel-well intrusion audit) alongside `npm run art:audit` and `npm run art:check`. Player persona kit models (`body_base_*`, `hair_*`, `beard_*`, `hat_*`, `glasses_*`, `top_*`, `bottom_*`, `shoes_*`) are exported from the purchased Poly Pro Universe pack via `tools/art/pack_persona.py` (`npm run art:persona`). [[#Crowd figures|Crowd figures]] (`ped_*`) come from the pack via `tools/art/pack_crowd.py`. Animals (`tools/art/intake.py`) stay on Tripo intake ([[#Animals]]). See `.claude/skills/3d-asset-pipeline/SKILL.md`.

## Pack persona kit (`tools/art/pack_persona.py`)

```sh
npm run art:persona
```

Reads `3dmodels/package/src/FBX/Individual Assets/Characters/` (git-ignored) in Blender (run outside the macOS sandbox) and exports **202 quantized GLBs** (**3,704,672 bytes** total) into `client/public/models/`:

- **Bodies (2):** `body_base_male.glb`, `body_base_female.glb` — bare-neck swimwear heads cut at `Z_NECK_BODY = 1.500` with `skin` + `detail` (eyes/brows) materials.
- **Modular clothing (`top_*`, `bottom_*`, `shoes_*`):** split across canonical `Z_NECK = 1.482`, `Z_WAIST = 0.940`, `Z_ANKLE = 0.080` planes with tucked inner plugs. Arm/hand vertices weighted to `upper_arm_*`, `forearm_*`, `hand_*` are excluded from `Z_WAIST` cuts on `top_*` and stripped before `Z_WAIST` on `bottom_*` so full arms and hands always stay intact on `top_*`. Opposite-body pieces are conformed to target body canonical rings cleanly.
- **Head attachments (`hair_*`, `beard_*`, `hat_*`, `glasses_*`):** 22 hairstyles (`hair_m_01`–`hair_m_12`, `hair_f_01`–`hair_f_10`), 6 male-only beards (`beard_01`–`beard_06`), 8 hats (including extracted firefighter, pilot, and police headgear; all set `hidesHair: true`), and 5 glasses.
- **Materials & atlas:** Shares `client/public/textures/pack_characters-{1024,512}.ktx2` (zero separate character-kit textures). Tintable faces (`skin` on bodies/arms/shins, `tint` on hair/beards/garments) remap into the neutral 0.8 sRGB grey ramp block; facial features, badges, hats, glasses, and trim stay on `detail` (untinted `#ffffff`).
- **Contract & budgets (`tools/art/budgets.json`):** `character kit` group (`onDemand: true`, `maxBytes: 4350000`), 18-bone `rig` armature, max 4 bone influences per vertex, 0 morph targets, `body` ≤ 600, `hair` ≤ 950, `hat` ≤ 950, `glasses` ≤ 300, `top` ≤ 1,600, `bottom` ≤ 1,050, `shoes` ≤ 400, `beard` ≤ 260 tris. Female variants carry `_f.glb` (except beards).

Bones, parent in brackets: `root`, `hips` (root), `spine` (hips), `chest` (spine), `neck` (chest), `head` (neck); per side `_l` / `_r`: `thigh` (hips), `shin` (thigh), `foot` (shin), `upper_arm` (chest), `forearm` (upper_arm), `hand` (forearm). `root` carries no weights.

## Animals

`cat`, `dog`, `fox`, `horse`, `duck`, `swan`, `pigeon` and `gull` follow the same path with `--height`, facing and origin on the ground (animals have no body check, so the facing is trusted). The output is **staged** in `tools/art/source/animals/<name>.glb` (single mesh, ≤ 400 tris, material `coat`, UVs in the `animals` atlas), not shipped: the client reads `animals.glb` with one mesh per animated part ([[Animals#Model]]), and cutting a Tripo animal into those parts is not defined yet.

## Crowd figures

The crowd figures (`ped_*.glb` and `ped_*_far.glb`) come from the purchased pack through `tools/art/pack_crowd.py`, not through intake. They use the pack character atlas (`pack_characters-{1024,512}.ktx2`) and carry the materials `pack`, `top` and `bottom`; the game tints `top` and `bottom` per person.

## Crowd clips

Every crowd clip is motion capture downloaded from [Mixamo](https://www.mixamo.com) as FBX (60 or 30 fps, with or without skin) and converted by one Blender Python script, `tools/art/crowd_anims.py`:

```sh
npm run art:crowd-anims
```

It reads the FBX files from `mixamo/` at the repo root and writes `client/public/models/crowd_anims.glb`. The FBX files are not in git (`mixamo/` is ignored: about 38 MB); only the built file is. From a worktree, run Blender by hand with the main checkout's folder as the second argument (see the head of the script).

`SOURCES` in the script lists every clip: its name in the game, its FBX file, keys per second, loop or one-shot, and how it is stood on the ground. A file in the folder that `SOURCES` does not name is ignored. A missing file fails the run.

| Clip                                | Mixamo file                                          | Length               | Keys       | What                                        |
| ----------------------------------- | ---------------------------------------------------- | -------------------- | ---------- | ------------------------------------------- |
| `idle_a`, `idle_b`                  | Breathing Idle, Standing Idle                        | 9.9 s, 6.0 s         | 40, 24     | standing; player persona idle (`idle_a`)    |
| `walk_a`, `walk_b`                  | Walk, Standard Walk                                  | 1.0 s, 1.17 s        | 16, 16     | men's walks                                 |
| `walk_f`                            | Female Walk                                          | 1.15 s               | 16         | women's walk                                |
| `walk_drunk`                        | Drunk Walk                                           | 2.98 s               | 36         | rare walk                                   |
| `jog`, `run_a`                      | Jogging, Running Slow                                | 2.55 s, 0.82 s       | 51, 16     | brisk pace                                  |
| `run_b`                             | Running                                              | 0.70 s               | 17         | run                                         |
| `chat_a`, `chat_b`, `chat_c`        | Talking, talking-2, Talking 3                        | 10.3 s, 5.2 s, 3.9 s | 62, 31, 24 | talking                                     |
| `hail`                              | Waving                                               | 3.17 s               | 25         | customer hailing                            |
| `cheer_a`, `cheer_b`                | Cheering, Clapping                                   | 2.9 s, 1.17 s        | 29, 14     | cheering                                    |
| `leap`, `recover`                   | Jump                                                 | 0.55 s, 0.30 s       | 13, 6      | dodge of a standing person: flight, landing |
| `leap_run`, `recover_run`           | Running Jump                                         | 0.53 s, 0.32 s       | 13, 6      | dodge of a walking person                   |
| `dismiss`                           | Dismissing Gesture                                   | 2.22 s               | 18         | waving the car off after a dodge            |
| `sit`                               | Sitting (first frame)                                | –                    | 1          | passenger in the cab                        |
| `bench_a`, `bench_b`, `bench_laugh` | Sitting, Sitting-2, Sitting Laughing                 | 5.9 s, 7.0 s, 8.3 s  | 30, 35, 50 | park bench                                  |
| `bench_clap`                        | Sitting Clap                                         | 3.33 s               | 27         | bench sitter cheering                       |
| `floor_idle`, `floor_pose`          | Sitting Idle On the floor, Sitting Pose On the floor | 10.9 s, –            | 54, 1      | park lawn                                   |
| `situps`, `stretch`                 | Situps, Arm Stretching                               | 2.2 s, 8.9 s         | 27, 53     | park exercise                               |
| `dance_twist`, `dance_break`        | Twist Dance, Breakdance Uprock Var 2                 | 9.4 s, 5.3 s         | 113, 64    | park dance                                  |

`leap`, `recover`, `leap_run`, `recover_run`, `dismiss`, `sit` and `floor_pose` are one-shots; the rest loop. That is 928 keys in all. `Sitting Talking` (44 s) is deliberately not used.

How a clip is made:

- **Bones.** Mixamo has 65 bones, the crowd rig 18. Each of ours takes the world turn of one Mixamo bone from its rest pose (`MIXAMO`: `spine` ← `Spine1`, `chest` ← `Spine2`, `upper_arm` ← `Arm`, `thigh` ← `UpLeg`, `shin` ← `Leg`, the rest by name), so shoulders, extra spine joints, toes and fingers fold into the bone above them. Mixamo rests in a T pose and our skeleton with the arms hanging out, so the three arm bones are first turned onto Mixamo's rest arm.
- **Arms tucked.** Mixamo's actor holds the arms wide (17° out from the body in the idles), which on our one-block hands reads as hands sticking out. Every clip swings each arm 10° towards the body about the chest's fore-aft axis (`ARM_TUCK`).
- **Pelvis.** The pelvis is where Mixamo's hips are, scaled by the ratio of hip heights, so heights are real: a clip on the floor has its pelvis near the ground. Nothing is sunk or lifted by a convention of the clip. The ground a clip covers is removed linearly over the clip and the pelvis is centred over the origin, so every clip plays in place and the game moves the figure.
- **Ground** (`ground` of a source). `feet` (the default) lowers the whole clip until its lowest foot touches z = 0. `flight` does so on every key: a jump keeps its tuck and loses its arc, because the game lifts the figure during a dodge. `kept` trusts the recorded height (floor clips, where a foot is not the lowest part).
- **Jumps.** Both Mixamo jumps are running jumps. `airborne` finds the highest flight; `part="flight"` is from 0.05 s before take-off to the landing, `part="landing"` from the landing to the end.
- **Loops.** The gap between a loop's last and first pose is spread over its last quarter, and the repeated key is dropped.
- **Report.** The script prints, per clip, its length, keys, the ground it covered and its pelvis height. The ground covered by a gait is its stride: copy it into `CLIP_STRIDE` in `client/src/render/crowdMotion.ts`. The pelvis height of the chair clips (0.39–0.43 m) is `CHAIR_SEAT` there.

The file:

- It is a glTF file whose nodes are the reference skeleton (`CANON`), every bone unrotated at rest, with no mesh and no glTF animation. The game fits the clips to each figure's own joints ([[Vehicles and Characters#Drawing]]).
- The keys of all clips follow each other in one buffer view (`extras.clipKeys`), in the order of `extras.clips` (name, seconds, keys). A key is 78 bytes: the world turn of each bone in the order of `RIG_BONES` (`crowdRig.ts`) as 32 bits (the index of the largest of x, y, z, w, then the other three at 10 bits each), then the pelvis offset in millimetres as three 16-bit integers.
- glTF animation tracks were tried first: 251 KB, 106 KB of it JSON for the 560 tracks, which broke the model budget. Packed, the file is 75.2 KB. The budget family is `crowd animation` in `budgets.json`.
- To look at the clips, add `--strips <ped file> <folder>` after the FBX folder: it renders eight frames of every clip, from the side and from the front, on that figure with the game's own retarget.

## Street props and the prop atlas

Street props are modelled in detail, then reduced to low silhouettes that share one texture atlas. `tools/art/city_props.py` builds each detailed model (`HIGH`). `tools/art/prop_atlas.py` builds the low model (`LOW`) and bakes the detail into the atlas. [[City and Landmarks#Prop atlas]] describes the layout in full.

- **Command:** `npm run art:props` runs both scripts in Blender. It writes the props to `client/public/models/`, the lossless atlas to `tools/art/source/props_atlas.png` with its cell layout in `props_atlas.json`, and `props_atlas-{1024,512,256}.ktx2` to `client/public/textures/`.
- **Bake:** props in `TIGHT_BAKE` (bench, traffic light, guard rail, street sign, banner pole, bike rack, café set, parasol, A-board, crate stack, barrel, flower cart) bake through a tight cage on a hard-edged copy, with no margin fill. A ray therefore never reaches another part, and texels it misses keep their own colour. Other props bake through a wide cage first, then a closer one, and the margin fills the texels that were missed.
- **Cell size:** each prop gets a square region sized by its surface, weighted by its texel density. A face that points down and sits below 2.6 m gets a quarter of the density, because the chase camera only sees it from below. Flat glass gets 0.6, so texels go to faces the player sees. Cell sizes change with every bake, so they are not listed here.
- **Density floor:** `art:check` fails a prop whose median face (by area) has fewer than 20 texels per metre at 1,024 px. Trees need 8 and far LODs (`_far`) need 4 (`TEXEL_FLOORS` in `tools/art/atlasCells.ts`).
- **Unbaked texels:** `art:check` fails a prop whose cell is blank, whose UVs leave the cell, or where more than 10 % of its triangle corners sample the fill colour.
- **Bench size:** the pack bench is built at 78 % (`BENCH_SCALE` in `pack_props.py`): 1.97 m wide, 1.03 m tall, seat at 0.5 m, so a seated crowd figure's feet reach the ground.
- **Details:** the bench low model has real slats. The street sign carries a plate with generic lettering, and the post box has a plate and a cipher.

## Podium stage set (`tools/art/podium_set.py`)

```sh
npm run art:podium
```

Authors the 9-root Westminster ceremony kit into `client/public/models/podium_set.glb` (on-demand `"podium set"` family/group in `tools/art/budgets.json`, `<= 1,600` tris/root, `<= 256 KB` total, baked `_ao`): `podium_deck` (terraced stone/slate stage, threshold step, red carpet runner & gold rails), `podium_plinth_1/2/3` (octagonal gold/silver/bronze winner plinths with `plaque_anchor_1/2/3` empties), `podium_stanchion_run`, `podium_truss_left/right` (3D checkerboard lanterns, LED bars, spotlight canopies & confetti cannons), `podium_crown` (with counter-rotating `crown_halo`), and `podium_car_pad`. `PodiumStage` (`client/src/render/podiumStage.ts`) preloads the kit during city setup via `preloadPodiumSet()` and clones instances with stylized flat-shaded AO materials (`metalness <= 0.25`) while keeping shared GLB geometries cached across shifts.

## Chaos Orbs (`tools/art/chaos_orbs.py`)

```sh
npm run art:orbs
```

Builds the 5 active Chaos Orb power-up pickup models in one packed glTF (`client/public/models/chaos_orbs.glb`): `orb_pinballBomb`, `orb_rushHour`, `orb_hyperLondon`, `orb_soapStorm`, and `orb_earthquake`. Each root stays ≤ 900 tris, carries baked `_ao` vertex occlusion (no bottom ground-plane occlusion because the orbs float mid-air), uses flat-shaded faceted `bmesh` meshes with glowing `glow_*` highlight parts (`MeshBasicMaterial` on client hydration), and includes a tilted orbiting `halo*` ring child spun independently by `ChaosOrbBeacon`.

## Speed Cameras (`tools/art/speed_cameras.py`)

```sh
npm run art:speed-cameras
```

Builds the 2 non-destructible UK GATSO speed-trap models in `client/public/models/speed_camera.glb` (`speed camera` family in `tools/art/budgets.json`, `<= 900` tris/root, baked `_ao`): `speed_camera_wall` (cantilevered bracket mounted at `5.0 m` on tall roadside building walls) and `speed_camera_parapet` (tall stanchion clamped strictly outboard of bridge parapet collision rails, overhanging at `4.74 m`). Each root includes a dedicated `flash_lens_*` child mesh so `SpeedCameraView` can trigger per-camera double-strobe flashes without touching `StreetLife` or `CollisionWorld`.

## Verification

- `npm run art:audit` runs `tools/art/meshAudit.ts` across all car GLBs (envelope containment for interior/trim/glass vs paint, surface-to-surface attachment gaps for kit parts/doors/plates, trim collapse spikes, and `uv1` bounds).
- `npm run art:inspect -- <model.glb>` renders a local 2×3 Blender diagnostic contact sheet (Front 3/4, Rear 3/4 with `exhaust_1`, Ortho Side with 10 cm/50 cm metric grid, Ortho Front/Rear, flat Material-ID pass, and cabin interior / bone joint closeup).
- `npm run art:rig-audit -- <model.glb>` runs multi-pose vertex-stretch measurement across standard poses (`arms_up_90`, `arms_fwd_60`, `step_l`, `head_turn_60`); `intake_core.sanitize_weights_by_part` and `audit_clip_metrics` enforce rule-based part weighting and animation clip metrics in Python.
- `npm run art:check` validates every GLB in `client/public/models/` against `tools/art/budgets.json` (`check.ts`) **and** runs `meshAudit.ts`.
- `npm test` runs vitest suites (including `tools/art/meshAudit.test.ts`, `tools/art/intake.test.ts` validating all 202 pack persona GLBs) plus `python3 tools/art/intake_test.py` and `python3 tools/sfx/cut_sfx_test.py`.

## Related

- [[Tripo Queue]]
- [[Tripo Reference Boards]]
- [[Vehicles and Characters]]
- [[Art Direction]]
- [[Cab Customisation]]
