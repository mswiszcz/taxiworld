# Brief R — 4.4 trails and speed lines

Read `p4-common.md` in this folder first. Branch `p4-trails`.

## Requirements

`docs/art/fidelity/Fidelity Gap - VFX and Tech Art.md`, section "T7 · Trails and speed lines (VFX-07, VFX-08, VFX-09)", plus those gap rows. Plan item 4.4. The ledger's Decisions, Additions (with its "Do not do" list), Rulings and Pitfalls bind you.

## Decisions that override the spec text

- **Boost is blue** (user decision D12). Where T7 says "Boost keeps an orange tint", the tint is the same blue the flame task just shipped (`STREAK_BOOST` in `client/src/render/vfx/`, `--cyan` in `client/src/styles.css`). There is no orange boost state anywhere.
- **Earned, never permanent.** A trail appears only on boost, dash, or airborne for more than 0.35 s. Normal fast driving shows a short trail at most (T7: tops out at 5 m) and cruising shows none. The art direction excludes glow trails on the road: no stretched light streaks on road markings or lamps.
- No camera changes of any kind.

## What to build

- `SpeedTrails` (`client/src/render/vfx/speedTrails.ts`): tapered, gradient, ground-hugging ribbons with the T7 values (24 points, width 0.35 → 0, ground-hugging when grounded, up to 10 m only when earned). Colours from a gradient stop list; the cosmetic `trail` id maps to a 2–3 stop gradient (find the trail cosmetics with `rg -n "trailCyan|trailMagenta" client/src shared/src` and keep `setTrailColor`'s callers working, or replace that API cleanly).
- Remote cabs within 60 m get ribbons from the SAME mesh, up to 6 ribbons in one draw call. Their particle dot trails (`emitTrail` and its rate and colour tables in `client/src/render/worldView.ts`) are deleted. If `render/particles.ts` loses its last user, delete it with its tests; if not, say what still uses it.
- CSS speed lines (`.hud-speedlines` in `client/src/styles.css`, driven by `client/src/ui/hud.ts`): thin white streaks with a radial mask, blue tint on boost, hidden under reduced motion as today.
- The trail attaches at the existing tail constants in `cabEffects.ts`; task A replaces them with model anchors later: keep positions in one place.
- Reduced motion: `CabEffects` already has the flag. Trails stay but without any wobble or pulse.

## Fence

`client/src/render/vfx/speedTrails*`, the trail code in `client/src/render/vfx/cabEffects.ts` (smoke, flame and sparks are finished: leave them), `client/src/render/vfx/cabFx*`, `emitTrail` and its tables in `client/src/render/worldView.ts`, `client/src/render/particles*` only if it loses its last user, speed-line rules in `client/src/styles.css` and their driver in `client/src/ui/hud.ts`, the trail callers in `client/src/play/match.ts` and `client/src/play/schoolRun.ts` (smallest edit), the boost and air staging in `client/src/dev/cameraFx.ts`, `client/src/render/stage.ts` (warm-up; `WARM_HIDDEN`), docs.

## Done check

- `shot=air&fx=boost` (the `air` shot with a boost or landing stage: `air` is a camera shot, not an fx stage) shows a two-colour arc trail on desktop and low.
- `shot=corner&fx=none` at cruising speed shows no trail; `fx=boost` shows the full trail hugging the ground behind the flame.
- A capture with a remote cab boosting within 60 m shows a ribbon, not dots. If no stage shows a remote cab, add the smallest staging for it.
- Draw calls: the trails are one call for the local cab and all remote ribbons together; the boost stage does not gain calls over today.
- Tests: when a trail is earned and when it is not (cruise, fast, boost, dash, airborne 0.3 s and 0.4 s), taper and length caps, ground-hugging height, gradient lookup for each cosmetic and an unknown id, the 60 m and 6-ribbon limits for remote cabs, reduced motion.
