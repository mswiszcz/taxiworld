# cl-fix-misc — review findings (traffic, crowd, docs)

Read `docs/superpowers/ledger/briefs/cl-common.md` first (base SHA in your prompt supersedes the one there). Task `fix-misc`, ports 3168/5268. No browser needed.

Review report: `/private/tmp/claude-501/-Users-mswiszcz-Labs-Taxiworld/776b78a5-2e5f-47c2-9fc0-a61668d3c446/scratchpad/cl/review.md`. Fix exactly these, as the report describes:

1. **S2-1** `server/src/game/traffic.ts` `hit()`: apply the `minKick` gate to already-knocked cars too. Below the threshold resolve the push against the light knock body (position + velocity copy) without calling `knock()`, so `knock.time`/`sliding` are not reset. Test: a cab touching a recovering car at 0.5 m/s every tick → the car still rejoins its lane within the existing recovery time.
2. **S3-1** `client/src/play/match.ts`: on the victim's client, after a poach event, hide the released customer (its `customerId` from the poach event) from the hail cue, pickup ring and waiting count for `POACH.prioritySeconds`. Use the existing `hiddenCustomers` set if one fits. Test the pure helper if you add one.
3. **S3-2** `client/src/render/worldView.ts` `trafficMover`: when the position jumps more than the teleport distance used by the interpolation buffer (find the constant; e.g. 30 m), set velocity to 0 for that frame. Test: a teleported car makes no walker leap.
4. **S3-3** `worldView.ts` `drawCustomers`: draw the shadow, ring and marker and sample `z` at the displaced point (`x + reaction.dx`, `y + reaction.dy`); pass a reusable scratch object as `out` to `figurePose` instead of allocating per customer per frame.
5. **S3-4** remove the dead export `moving()` from `client/src/render/walkers.ts` (and tests that only test it).
6. **S3-5** `client/src/render/models/traffic.ts`: do not mutate the cached GLB scene; map `interior` to the cab interior colour inside the bake step (look at how `buildCar` uses a material lookup).
7. **S3-9** delete the two config-style tests "replaces the GLB interior" (`client/src/render/models/car.test.ts`) and "bakes the GLB interior in the cab colour" (`client/src/render/models/traffic.test.ts`), and the library mocks that only they need.
8. **S3-7** docs: `docs/architecture/Client.md:158`, `docs/art/Art Direction.md:44`, `docs/gdd/Game Design Document.md:287` — pedestrians no longer wave; only interested people (customers) hail; people leap out of the way of cars. Add the Client.md note: traffic `Pose.z` carries the knock lift from the snapshot, and landing triggers the wobble (`client/src/render/trafficPoses.ts`). Every sentence backed by code.

Fence: exactly the files named above plus their tests. Break each new rule (1–4) once and note which test went red.
