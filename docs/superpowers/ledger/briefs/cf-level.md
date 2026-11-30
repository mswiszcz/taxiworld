# cf-level — the car body follows the slope

First read `docs/superpowers/ledger/briefs/cf-common.md` (in your worktree) and follow it.

- Worktree `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/cf-level`, base SHA given in your message.
- Ports: server 3123, client 5223. Browser session `cf-level`.
- Fence: `client/src/render/suspension.ts`, the car pose code in `client/src/render/worldView.ts` (around `matrix.multiply(step.makeRotationZ(pose.pitch))` ~line 356 and the ground height sampling ~line 436), new helper files under `client/src/render/`, and their tests. Do not touch the camera (another worker adds camera views in parallel) or `shared/src/physics.ts` — if physics height itself is wrong, stop and report with evidence.

## Bug (user's words)

"Right now when going down the car boot is sinking into the street." The car is not levelled to the road: on a slope the body stays flat (or pitches the wrong way), so one end clips into the ground.

## Do

1. Find how each cab's (and traffic car's, if it shares the path) rendered height, pitch and roll come from today (`suspension.ts`, `worldView.ts`, `world.groundHeight`, terrain in `shared/src/terrain.ts`). Confirm the cause on a real slope (Westminster has bridge ramps and embankments) with a screenshot.
2. Make the body sit on the ground: sample ground height under the front and rear axles (and left/right wheels) from the car's spec/size, set body pitch and roll to the ground plane, and place height so no wheel sinks and none floats. Add it to the existing suspension pitch/roll (accel/brake lean stays on top). Smooth so kerbs and ramp seams don't jitter; airborne cabs keep today's air behaviour and land smoothly. Mind the sign conventions in `CLAUDE.md` (scene `(x, height, -y)`).
3. Apply to every cab drawn by that path (own, others, bots); traffic too if it has the same problem and is in your fence.

Tests: pitch nose-down on a downhill and nose-up uphill, roll on a side slope, flat ground gives zero, height keeps all four wheel points at or above ground (within a small tolerance), airborne skips ground alignment, smoothing bounds. Screenshots side-on going down and up a ramp, before and after.
