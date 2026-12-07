# T3 · Walkers: pace variety, running, no intersections

Workspace: `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/sf-walkers`, branch `sf/walkers`. Task id for scratch: `sf-walkers`.

Read first: `docs/superpowers/ledger/briefs/sf-common.md`; `docs/art/Vehicles and Characters.md` lines 188–297 (crowd rules as shipped); `docs/art/Model Delivery.md` lines 429–452 (crowd clips); `client/src/render/walkers.ts`, `client/src/render/crowd.ts`, `client/src/render/crowdMotion.ts`, `client/src/render/crowdMood.ts`, `client/src/render/worldView.ts` lines 940–1005 (`drawCrowd`), `client/src/render/models/crowdRig.ts` lines 149–226, `tools/art/crowd_anims.py`.

## What exists

The crowd is client-only and deterministic: every random value is a hash of a spot or member id (`crowd.ts:99-107`), no RNG state. Spots sit every 6 m on pavements; a spot holds a group of 1, 2 or 3 members (`crowd.ts:300-365`), spaced by `MEMBER_GAP`. Walkers move at `WALK_SPEED` 1.1 m/s plus a spread of 0.5 (`walkers.ts:42-64`, `:159`), with `HURRY` 2.4. Walk phase = distance travelled / `STRIDE_METRES` (`crowdMotion.ts:136-152`). Clips: idle, walk, chat, hail, cheer, leap, recover, sit. There is no run clip. Pedestrians avoid cars and props but not each other, so walkers pass through each other and through standing groups.

## Behaviour required

User: "I need some noise to people animation, so they walk slower / faster or they run, they also shouldn't intersect each other so you have to consider them as groups."

1. **Pace variety.** Each walking unit (a single walker or a whole group) has its own pace from its hash: strollers around 0.8 m/s, normal around 1.3, brisk around 1.8, and runners around 3.2–4.0. Roughly 8–12 % of single walkers run; groups of 2 or 3 never run and never go brisk; leashed (dog) units stay as they are. The spread must be visible: on a street with 10 walkers, the fastest non-runner is at least 1.8 times the slowest.
2. **Animation matches pace.** Feet do not slide: phase stays distance-driven, with a stride length that fits the pace (a stroller's stride is shorter than a brisk walker's). Runners play a new `run` clip, added to `tools/art/crowd_anims.py` in the style of the existing `walk` clip (arms bent, longer stride, forward lean, a flight moment), baked through `npm run art:crowd-anims` into `client/public/models/crowd_anims.glb`. Per-member phase offsets stay, so a group is not in lockstep. Add small per-member variation that reads as life, for example a slight speed wobble over time inside a unit's pace band, as long as it stays deterministic and members of one group stay together.
3. **A group is one body.** Members of one group move with one velocity and keep their formation. Avoidance treats the group as one disc that covers all its members.
4. **No intersections.** No two units' discs overlap, moving or standing, at any time: walker against walker, walker against a standing or chatting group, group against group. A faster unit coming up behind a slower one steers around it when the pavement has room, and otherwise slows to follow at a gap. Units meeting head-on pass side by side (keep to one side consistently). Nobody is pushed off the pavement into the road or into a prop; existing car and prop avoidance and the leap reaction keep working.
5. **Deterministic and cheap.** Same city, same cab path, same frames in → same crowd. No per-frame allocation in `update` or `drawCrowd`. Neighbour search is bounded (spatial buckets or the existing lane order), not all-pairs over 160 members. Measure `Walkers.update` cost for 160 members before and after and report it; it may grow by at most 0.3 ms per frame on the box.
6. **Far layer.** Past the near range the far figures keep working; a runner on the far layer may use the walk row if a run row is not available there, but must not slide visibly.

Edge cases you must handle and test: a runner reaching a standing group on a narrow pavement (slows, does not pass through, does not stop forever: it gets past or turns back within 10 s); two groups of three meeting head-on; a walker spawning (recull every 8 m) inside another unit's disc (it does not spawn, or spawns displaced); a unit at the end of its lane turning round into a follower; leashed units; the school city (`shared/data/school.json`), which is plazas and service roads only.

## Fence

`client/src/render/walkers.ts`, `client/src/render/crowd.ts`, `client/src/render/crowdMotion.ts`, `client/src/render/crowdMood.ts`, `client/src/render/worldView.ts` (the `drawCrowd` function only, smallest possible diff: another worker may also touch crowd drawing for faces), `client/src/render/models/crowdRig.ts` (only what a new clip row needs), `client/src/dev/crowd*.ts`, `tools/art/crowd_anims.py`, `client/public/models/crowd_anims.glb`, and the tests of these files. Not `client/src/render/models/crowdMaterial.ts`, `people.ts`, `instanceLayer.ts`, any `ped_*.glb` or the crowd atlas: the crowd art worker owns those. If the run clip needs a change there, stop and report it.

`npm run art:crowd-anims` runs Blender on this Mac. Every model file other than `crowd_anims.glb` must come out byte-identical; restore it otherwise. Run `npm run art:check` after the bake.

## Tests

Pure-logic tests on small synthetic lanes (never whole-city counts): pace bands and the runner share over 1,000 hashed ids (as ranges); groups never run; group members share velocity and keep formation; the no-overlap invariant over a 60 s simulated run at 60 Hz for each edge case above (assert the minimum disc gap is ≥ 0 at every step); the runner gets past or turns back within 10 s; determinism (two runs, identical positions); phase advance per metre for each pace band. After the tests pass, break each rule once (let groups run; drop the avoidance; make phase time-driven) and note which test went red, then restore.

## Verify by looking

Commit, then follow `docs/superpowers/ledger/briefs/remote-browser.md`. On a busy London pavement, from the chase camera, capture a 10-frame strip at 0.5 s steps showing: a runner with the run clip, a runner or brisk walker passing a slower one without touching, a walker going round a standing group. Read the frames yourself at full size: check for foot sliding, bodies overlapping, anyone walking in the road. Also run the dev crowd views that exist (`client/src/dev/crowd*.ts`) if they help.

## Done check

```
cd /Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/sf-walkers
timeout 600 npx vitest run --project client client/src/render client/src/dev
timeout 600 npm run art:check
timeout 600 npm run typecheck
timeout 600 npm run lint
```

All pass with zero warnings.

## Report

The template in sf-common.md. Under "Measured": pace bands and shares, stride per band, disc radii and gaps, the run clip's length, `update` cost before and after, the name and row of the new clip.
