# Brief G — boost colour shift and blur floor

Read `p4-common.md` in this folder first. Branch `p4-grade`.

## Requirements

The ledger's Additions section ("Boost colour shift", with its "Do not do" list) and the ruling "boost adds a floor to the speed blur". Colour follows D12: blue or cyan, never orange.

## What to build

- **Desktop:** a second uniform beside `speedBlur` in the existing `OutputPass` patch (`client/src/render/post/speedBlur.ts`): a small saturation lift and an edge-weighted blue tint. The centre 40 % of the frame stays untouched, as for the blur. Same guarded-anchor pattern; no extra full-screen pass, no second patch of the pass.
- **Phone and low:** no shader work (`toneCurve.ts` bakes the grade into materials). The tint comes from the existing CSS boost state on the speed-line and vignette overlay (`.hud-speedlines`, `is-boost` in `client/src/styles.css`). HUD colours do not change.
- **Blur floor:** while boost is active the speed blur strength is at least a floor (pick the value from captures; start at 0.35), also below the 70 % speed threshold. Pure function with tests, next to `speedBlurStrength`.
- **Envelope:** the shift follows the boost envelope `CabEffects` already has (`boostOnset`, `BoostEnvelope`): fast in (about 0.2 s), slow out (about 1 s). Expose one value in 0..1 that both the uniform and the CSS state read; task B synchronises the onset with the other cues, so do not add shake or FOV changes here.
- **Reduced motion:** no colour pulse and no blur, on every profile. The static blue of the speed lines is hidden already.
- Dev staging: `fx=boost` drives the shift at full strength so captures show it; `&blur=` keeps working.

## Do not do

Camera changes of any kind, fisheye, chromatic aberration, a second blur implementation, light streaks on road markings or lamps, an extra full-screen pass.

## Fence

`client/src/render/post/speedBlur*`, the feed in `client/src/render/stage.ts`, `client/src/play/match.ts` and `client/src/play/schoolRun.ts` (smallest edit), the boost overlay rules in `client/src/styles.css` and their driver in `client/src/ui/hud.ts`, `client/src/dev/cameraFx.ts`, docs (`docs/art/UI and VFX.md`, `docs/art/Game Feel.md`, `docs/architecture/Client.md`).

## Done check

- `shot=corner` with `fx=boost` against `fx=none` on desktop, phone and low: the frame-edge hue differs visibly, the centre and the HUD do not. Measure it: mean colour of an edge box and a centre box in both captures, per profile, in the report.
- Reduced motion: no difference between boost and no boost in the 3D frame.
- Draw calls and passes unchanged on all profiles.
- Tests: the envelope value (rise, fall, reduced motion), the blur floor (boost below threshold, boost above, no boost, reduced motion), the shader patch throws on a missing anchor.
