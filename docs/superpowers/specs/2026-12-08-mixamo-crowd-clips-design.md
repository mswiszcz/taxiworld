# Mixamo crowd clips — design

Date: 2026-12-08. Status: approved 2026-12-08, built. See [[#As built]] for where the build differs.

## Intent

The crowd's motion is hand-written maths and looks stiff (item 11 of [[pack-swap]]). The user downloaded 30 Mixamo clips. All but `Sitting Talking` go into the game, so pedestrians walk, run, talk, dodge and cheer with captured motion, and parks gain activities that exist nowhere else: dancing, sitting on the grass, exercising.

## Goals

- Every clip in the placement table below plays in the game in the place listed.
- Dancing, floor sitting, situps and stretching appear only inside parks.
- The Mixamo walks and runs replace the hand-made ones. The old clips and the code that generated them are deleted, not kept beside the new ones.
- Frame rate is unchanged. The crowd stays one instanced draw per figure, skinned from the bone texture.

## Non-goals

- `Sitting Talking` (44 s) is not used.
- No change to how many people a street or park holds, except the new dance groups.
- No new figure models, no fingers or extra bones: the rig stays at 18 bones.
- Rival and driver poses in the cab are untouched.

## Anti-goals

- A standing person in the game world must never use `Male Standing Pose`. That pose is for the garage character only.
- Park-only activities must never appear on a pavement, a plaza or `shared/data/school.json` (which has no parks).
- The FBX files must never be served to the browser.

## Constraints

- Model work happens in Blender scripts under `tools/art/` ([[Model Delivery]]). Blender needs the sandbox off.
- The 18-bone rig of `client/src/render/models/crowdRig.ts` (`RIG_BONES`) is fixed. Mixamo's skeleton has about 65 bones, including shoulders, extra spine joints, fingers and toes.
- The bone texture costs 10.4 KB of GPU memory per frame row (648 texels × 16 bytes). Today it has 152 rows.
- Mixamo clips are 60 fps. The shader already blends between two rows, so clips are resampled to sparse keys.
- Never pin whole-city counts in a test; assert placement rules on a small synthetic city.

## Approaches

1. **Blender retarget script into `crowd_anims.glb` (chosen).** A script imports each FBX, copies the motion onto the 18-bone rig, resamples it and writes the clips into the file the game already loads. The client's loader, bake and shader keep their shape; only the clip list and the rules that pick a clip change. Fits the project's Blender-only rule.
2. **Retarget in the browser at load.** Rejected: it ships about 33 MB of FBX and a second skeleton.
3. **Node build script with three.js `FBXLoader` and `SkeletonUtils.retargetClip`.** Runs without Blender, but adds a second art pipeline beside the Blender one and that helper is fragile across differing rest poses. Rejected.

The user handed over the how; approach 1 is Claude's pick.

## Placement (decided by the user)

| Where                                                                   | Clips                                                                                |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Walking and running, replacing today's `stroll`, `walk`, `brisk`, `run` | `Walk`, `Standard Walk`, `Female Walk`, `Jogging`, `Running Slow`, `Running`         |
| Rare extra walk                                                         | `Drunk Walk`                                                                         |
| Dodging the cab, replacing the hand-made `leap` and `recover`           | `Jump` for people who were standing, `Running Jump` for people who were walking      |
| Cheering                                                                | `Cheering`, `Clapping`; `Sitting Clap` for people sitting on benches                 |
| Chat variants, streets and parks                                        | `Talking`, `talking-2`, `Talking 3`                                                  |
| Customers hailing                                                       | `Waving`                                                                             |
| After a dodge                                                           | `Dismissing Gesture`                                                                 |
| Park benches                                                            | `Sitting`, `Sitting-2`, `Sitting Laughing`                                           |
| Park lawn                                                               | `Sitting Idle On the floor`, `Sitting Pose On the floor`, `Situps`, `Arm Stretching` |
| Park dance groups                                                       | `Twist Dance`, `Breakdance Uprock Var 2`                                             |
| Standing idle, replacing the hand-made `idle`                           | `Breathing Idle`, `Standing Idle`                                                    |
| Garage character only                                                   | `Male Standing Pose`                                                                 |

No hand-made clip remains: every clip in the game comes from Mixamo.

## Design

### 1. Retarget tool

`tools/art/crowd_anims.py` is rewritten. It keeps the rig definition, drops every pose function and the solver that served them, and gains the Mixamo import.

- Input: a folder of FBX files, passed as an argument. A manifest in the script lists, per clip: the FBX file name, the clip name in the game, keys, loop or one-shot, and an optional trim range. A file in the folder that the manifest does not name is ignored; a manifest entry whose file is missing fails the run.
- Bone mapping: each of the 18 rig bones takes the world rotation of its Mixamo counterpart, relative to rest, so the difference in rest pose (Mixamo's T-pose against our rig's rest) is cancelled. Mixamo bones with no counterpart fold into the nearest mapped ancestor: `Spine`, `Spine1`, `Spine2` onto `spine` and `chest`; shoulders onto `chest`; toes onto `foot`; fingers are dropped.
- Hips: vertical motion is kept and scaled by the ratio of hip heights. For gaits, horizontal travel is removed so the clip plays in place; the game moves the person. For everything else horizontal hip motion is kept relative to the first frame.
- Heights are real: every clip carries the hip height Mixamo recorded, scaled to our rig, with the ground at z = 0. Floor clips and `Situps` therefore sit and lie on the ground with no lift from the client. Chair clips carry the chair's seat height; the script prints it. Today's convention (seated hips at standing height, the client sinking the figure) is dropped, so the lifts in `parkCrowd.ts` (`SIT_SEAT`, `BENCH_SEAT`) and `PASSENGER_HIP` in `cabin.ts` are recomputed from the printed heights.
- Jumps: `Jump` and `Running Jump` are each cut at the landing into a flight part and a landing part, which become the standing and running variants of `leap` and `recover`. The crouch before take-off is trimmed. Horizontal hip travel and the vertical arc of the flight are removed, because the game moves and lifts the person during a dodge; the crouch and landing dip of the hips stay.
- `sit`: a one-key clip taken from the first frame of `Sitting`, for the passenger riding in the cab.
- Key density: 16 keys per stride for gaits and jumps, about 6 keys/s for gestures, talking and sitting, about 12 keys/s for the two dances and situps. Poses are one key.
- Loops: a looping clip must end on its first key. If the Mixamo clip does not loop cleanly, the script blends the last few keys into the first.
- Stride: for each gait the script measures the distance a planted foot travels per cycle and prints it. The client's stride per gait must equal that measurement so feet do not slide.
- Output: `client/public/models/crowd_anims.glb`, same structure as today (skeleton, no mesh, one animation per clip), and the film strips the script already renders for review.
- `Male Standing Pose` goes through the same mapping but is written as a pose for the garage character, not into the crowd clips (section 4).

Expected size, to be confirmed by the build: about 1,000 rows, about 11 MB of GPU memory, about 170 KB of GLB.

### 2. Clips and who plays them

`CLIP_LOOPS` in `client/src/render/crowdMotion.ts` becomes the new list. Where several clips serve one purpose, each person keeps one variant for life, picked from their stable `look` or id hash, so a person never switches walk mid-stride.

- **Gaits.** `stroll` and `walk` play the person's walk clip: `Female Walk` for the woman figures, `Walk` or `Standard Walk` for the men. `brisk` plays `Jogging`. `run` plays `Running Slow` or `Running`. Park joggers use `Jogging`. About 1 walker in 40 uses `Drunk Walk` for stroll and walk speeds. Stride is per clip, not per gait, and each person advances their own cycle from the distance they walked, so members of one walking group can use different clips without their feet sliding. Today one cycle counter is shared per group (`walkers.ts`, `parkCrowd.ts`); that becomes per member.
- **Idle.** `Breathing Idle` or `Standing Idle` in place of the hand-made `idle`, everywhere `idle` plays today (standing pedestrians, waiting customers, park idlers).
- **Chat.** Three variants in place of the one hand-made `chat`.
- **Hail.** `Waving` replaces the hand-made `hail`.
- **Cheer.** `Cheering` or `Clapping` replace the hand-made `cheer`. Bench sitters inside the cheer radius stay seated and play `Sitting Clap`, then go back to their sitting clip. Today every sitter stands up to cheer (`worldView.ts`); that stops. Lawn sitters, exercisers and dancers do not react to cheering.
- **Dodge.** `leap` and `recover` keep their roles and timing (`LEAP_SECONDS`, `RECOVER_SECONDS`), each now with two variants cut from the Mixamo jumps: from `Jump` if the person was standing, from `Running Jump` if walking. The code in `crowdMood.ts` still owns the dodge's distance, height and timing; each part is stretched to its window.
- **Boarding.** A passenger jumping into the cab plays the standing `leap` on its existing arc (`boarding.ts`), then holds `sit` in the cab.
- **After a dodge.** About 1 dodger in 3 turns to face the cab and plays `Dismissing Gesture` once before walking back to their spot. The rest walk back as today.

### 3. Park activities

`ParkActivity` in `client/src/render/parkCrowd.ts` gains what the new clips need.

- **Bench.** Each sitter plays one of `Sitting`, `Sitting-2`, `Sitting Laughing` in place of the frozen pose.
- **Lawn.** Each lawn sitter plays `Sitting Idle On the floor` or holds `Sitting Pose On the floor`.
- **Exercise (new).** Single people on the lawn doing `Situps` or `Arm Stretching`. They take a share of today's lawn spots, so the park's head count does not grow.
- **Dance (new).** A group of 2–4 people on open lawn, facing a common centre, each on `Twist Dance` or `Breakdance Uprock Var 2` with a different phase. At most one group per park, and only in parks large enough to hold today's lawn crowd plus the group. Group spots obey the same rules as lawn spots: free, unobstructed, off the road.
- Park people keep dodging as they do today.

These activities are created only by `ParkCrowd`, which only visits areas of kind `park`. The test for the rule uses a small synthetic city with one park and one plaza.

### 4. Garage character

The standing pose in `client/src/render/persona/pose.ts` (`relax()`) is replaced by `Male Standing Pose`, for both body types and for every standing view of the player's character: the garage, the landing-screen preview and the badge portraits. The seated pose and the head turn are unchanged. The fist pump today re-aims only the right upper arm on top of the standing pose; it must still read as a raised fist from the new pose, re-aiming the forearm too if the Mixamo pose bends it. The pose never enters the crowd's bone texture.

### 5. Source files

The FBX files stay out of git, as `mixamo/` is today: about 38 MB of binaries whose output is committed. `mixamo/` is added to `.gitignore`. The script reads the folder path from its argument; `npm run art:crowd-anims` points it at the main checkout's `mixamo/`.

### 6. Docs

Update [[Model Delivery#Crowd clips]] (the clip table, the retarget steps, where the FBX live), [[Vehicles and Characters]] (gaits, park activities, dodge), [[Client]] where it names clips, and the Mixamo row of [[pack-swap]].

## Left to the builder

- The exact Blender mechanics of the retarget (constraints and bake, or direct matrix maths).
- How measured strides reach the client (constants in `crowdMotion.ts` or data in the GLB).
- How the standing pose reaches `pose.ts` (a small GLB or generated constants).
- Trim ranges and exact key counts per clip, judged on the film strips.
- The park size threshold and exact shares for exercise and dance, within the rules above.

## Calls made by Claude, for the user to check

- `Dismissing Gesture` plays for 1 dodger in 3; `Drunk Walk` for 1 walker in 40.
- `Sitting Clap` is for bench sitters only; lawn sitters do not clap, since the clip sits on a chair.
- `Male Standing Pose` is used for both body types and for all standing views of the player's character (garage, landing preview, badges), since they share one pose today.
- Jump clips lose their own flight and travel; the game's existing dodge arc moves the person.
- Sitters stop standing up to cheer; only bench sitters clap.
- The cab passenger's seated pose becomes the first frame of `Sitting`.
- `Waving` replaces the hand-made hail outright.
- One dance group per park at most.
- FBX sources stay out of git.

## Acceptance

- Film strips of every clip on one man and one woman figure, side and front, reviewed at full size.
- A live drive past a park showing bench, lawn, exercise and dance people, and a street showing the walks, a dodge, a dismissal, a cheer and a hail.
- The garage character in the new standing pose, both bodies.
- `npm run art:check`, the related tests, and the remote gate pass.

## As built

- **Jumps.** Both Mixamo jumps are running jumps with no standing landing, so each is cut at its highest flight: the flight is `leap`, what follows is `recover`.
- **File format.** glTF animation tracks came to 251 KB and broke the model budget. The clips are packed instead, 78 bytes a key, inside the same `crowd_anims.glb`: 75 KB for 928 keys. The bone texture is 9.6 MB.
- **Park joggers** use `Jogging` as designed, but at 2.0–2.6 m/s instead of 2.8–3.6: the clip's natural pace at street size is 1.6 m/s and it looked frantic faster.
- **Brisk street walkers** use `Jogging` or `Running Slow`; only the run band uses `Running`.
- **Standing pose.** `Male Standing Pose` is a lean: weight back, ankles crossed, one hand resting. It reaches `pose.ts` as one direction per bone, and the hips are lowered until the sole is on the ground.
- **Dance group.** One per park of at least 4,000 m², at the lawn spot nearest the middle of the park's bounding box.
- **Strides** are constants in `crowdMotion.ts` (`CLIP_STRIDE`), copied from the script's report.
