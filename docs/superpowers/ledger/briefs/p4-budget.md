# Brief B — 4.9 effect director and the synchronised boost onset

Read `p4-common.md` in this folder first. Branch `p4-budget`. This is the integration task of the phase: it touches every effect, so read each effect's code before designing.

## Requirements

- `docs/art/fidelity/Fidelity Gap - VFX and Tech Art.md`: section "T11 · Effect director (VFX-21)" and the "Global VFX budget" table above the task list. Plan item 4.9.
- The ledger's Additions section: "Boost onset as one synchronised hit", with its "Do not do" list.
- `p4-halfway-review.md` in this folder, section "For the effect director (task B)": the measured cost per stage and what must be capped.

## Part 1 — `FxBudget`

A pure `FxBudget` in `client/src/render/vfx/` that grants emission per category against the profile budget table (draw calls ≤ 14 / 10 / 8 and live triangles ≤ 12k / 6k / 3k on desktop / phone / low, hit words excluded):

- priority: delivery > pickup > boost > drift > ambient. When the budget is short, the lowest priority loses first; a delivery burst is never dropped.
- distance LOD for remote effects (remote ribbons, remote exhaust, coins and hoops by distance).
- a screen-coverage cap for near-camera clumps, using the existing `fadeNearEye`.
- The budget table lives in `QualityProfile` (`render/quality.ts`): this task is the one allowed to add profile fields.

What it has to bring under budget, from the halfway review and later tasks:

- Live smoke puffs: a full pool is 16k / 9.6k / 5.6k tris. Cap the live count per profile and, if that alone guts the look, use a cheaper puff mesh (detail-0 icosahedron, 20 tris) on phone and low. Judge in captures: drift must still read as a connected plume.
- Spark instances, coin and hoop instances by distance, point pool sizes on low.
- Effects that hold a draw call while idle: an effect with nothing alive must not be submitted (`visible = false` or `count = 0`).
- All stages together were about 17 calls on every profile. Merge or gate until the worst realistic overlap (a drop-off burst during a boosted drift with coins and a route sign in view) fits each profile's calls and tris.

Acceptance: a staged worst case (add an `fx=all` or similar stage that fires drift, boost, the drop-off burst, coins and route together) stays within the budget in `__camera.stats` on all three profiles, measured as the difference to the same shot with `fx=none`. Unit-test the arbitration: every priority pair, exhaustion, LOD bands, the coverage cap.

## Part 2 — boost onset as one hit

On the frame boost starts (`CabEffects.boostOnset`; `cabFx.ts` `dashed` or `boost` going true) these fire together: the flame pop, the existing FOV kick, one shake pulse, the speed-line state and the colour shift (task G's envelope value). Fast in (about 0.2 s), slow out (about 1 s).

- Find every cue's current trigger and delay first (`play/cabFeel.ts`, `render/chaseCamera.ts` `kick`, `ui/hud.ts` speed lines, task G's feed in `stage.ts`), write down the frame each one starts on today, then drive all of them from one onset signal.
- Use the camera's existing `kick(fov, shake)` with its existing limits. No camera changes: FOV range 50 → 56, roll ≤ 3°, framing and follow stay exactly as they are. Do not edit `chaseCamera.ts` beyond calling it.
- Reduced motion: no shake, no FOV kick, no colour pulse.
- Acceptance: in `shot=corner&fx=boost` all cues are visible within the same 3 frames. Prove it with a test on the onset signal (all cues receive it in the same update) and a frame sequence capture if the capture tool can step frames; if it cannot, say so.

## Do not do

Camera changes, light streaks on road markings or lamps, fisheye, chromatic aberration, a second blur, a new full-screen pass.

## Fence

`client/src/render/vfx/` (all), `client/src/render/quality.ts`, `client/src/render/chunks.ts`, `client/src/render/coinView*`, `client/src/render/markers*` only for idle draw calls, `client/src/render/worldView.ts` (remote effects), `client/src/play/cabFeel.ts`, the effect callers in `client/src/play/match.ts` and `schoolRun.ts`, `client/src/ui/hud.ts` (speed-line trigger only), `client/src/dev/cameraFx.ts`, `cameraParams.ts`, docs.

## Done check

- A table in the report: per `fx` stage and for the worst case, calls and live tris over `fx=none`, before and after, on desktop, phone and low, from `__camera.stats`.
- Captures on desktop and low of drift, boost, dropoff and the worst case, before and after; read them: no effect may stop reading because of a cap.
- Tests as above. `npm run lint`, `npm run typecheck`, scoped tests on the final SHA.
