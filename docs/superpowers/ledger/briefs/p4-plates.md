# Brief P — 4.10 world-anchored PICK UP / DROP-OFF plates

Read `p4-common.md` in this folder first. Branch `p4-plates`.

## Requirements

`docs/art/fidelity/Fidelity Gap - VFX and Tech Art.md`, section "T12 · Secondary beats (VFX-17, VFX-18, VFX-19, VFX-20)": only the part about world-anchored PICK UP / DROP-OFF plates, plus its gap row. Plan item 4.10. The user chose to move these labels into the world (this is the P0-18 UX change): read what `docs/gdd/Production Quality Backlog.md` says under P0-18 and follow it.

## Where things stand

- HUD callouts "PICK UP!" and "DROP-OFF COMPLETE!" live in `client/src/ui/callouts.ts` with CSS in `client/src/styles.css`, driven by `client/src/play/presentation.ts` from `client/src/play/match.ts` (`announcePickup` and the delivery handler).
- The world already has a drop-off label sprite on `DestinationBeacon` (`client/src/render/markers.ts`), with its kicker text from `client/src/game/objective.ts`. Task M just rebuilt the markers: read `render/markers.ts` and `render/markerGeometry.ts` as they are now.
- Reference: `docs/gdd/reference/london-pickup.png` and `sf-dropoff.png` show the plates as chunky signs in the scene.

## What to build

- A world-anchored plate at the pickup spot when the fare boards ("PICK UP!") and at the drop-off when the fare is delivered ("DROP-OFF!" with the fare line the HUD callout shows today, if it shows one): a chunky bevelled sign that pops in (scale overshoot), holds, and leaves, facing the camera, sized to stay readable at chase distance and on a phone-sized view, and never hidden inside a building or behind the cab.
- The HUD callouts they replace are removed, with their CSS and tests (replace, don't deprecate). Keep any HUD element that carries information the plate does not (score, combo, time bonus): list what you kept and why.
- Text is drawn to a canvas texture; one texture and one draw call per plate kind at most. Reuse the beacon's existing label path if it fits.
- Reduced motion: the plate appears and disappears without the pop or any bob.
- The Driving School (`client/src/play/schoolRun.ts`, `client/src/render/lessonMarkers.ts`) uses the same pickup and delivery events: it must get the plates too, or keep working unchanged; say which.
- Accessibility: if the removed HUD callouts were announced to screen readers (`aria-live`), keep an equivalent announcement.

## Fence

`client/src/ui/callouts*`, `client/src/play/presentation*`, `client/src/game/objective*`, `client/src/render/markers*`, `client/src/render/markerGeometry*`, a new file under `client/src/render/` for the plates, callout CSS in `client/src/styles.css`, the pickup and delivery call sites in `client/src/play/match.ts` and `client/src/play/schoolRun.ts` (smallest possible edit), the pickup and dropoff stages in `client/src/dev/cameraFx.ts`, `client/src/render/stage.ts` (warm-up; `WARM_HIDDEN` in `render/warmHidden.ts`), docs.

## Done check

- `fx=pickup` and `fx=dropoff` captures on desktop and phone show the plate in the world, readable at a glance, and no duplicate HUD callout.
- Tests: the plate's lifetime (pop, hold, leave; reduced motion), its placement rule (kept clear of the cab and above the marker), and that pickup and delivery events each raise exactly one plate.
- Pickup and dropoff stages add at most one draw call each over the markers task's numbers.
