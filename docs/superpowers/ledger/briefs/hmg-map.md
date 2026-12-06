# T3: sat-nav discs, see-through map without a fill

Read `docs/superpowers/ledger/briefs/hmg-common.md` first and follow it. You own the design of the internals; the behaviour below is fixed.

## Read first

- `docs/architecture/Navigation.md` lines 70–90 and `docs/superpowers/ledger/minimap-bubble-tweaks.md` (what the last round did)
- `client/src/game/minimapMode.ts`, `client/src/game/minimapRoute.ts` and their tests
- `client/src/ui/minimap.ts` and `client/src/ui/minimap.test.ts` (whole files)
- `client/src/ui/hud.ts` lines 222–226 and 352 (the `.hud-minimap` wrapper, the "N" badge, `setMapMode`)
- `client/src/styles.css` lines 2030–2100 and 3270–3280
- `client/src/play/match.ts` lines 1140–1151 (the `minimap.draw` call; `heading` is radians, 0 = east, counter-clockwise)
- `docs/superpowers/ledger/briefs/remote-browser.md` (how to look at the game on the GPU box)

## Background

The minimap has four modes: `small`, `medium` (round follow discs; touch uses a disc too), `full` and `overlay` (see-through). All are north-up canvas 2D. The last round added a "look-ahead": the disc centre shifts ahead of the cab along its heading (`LOOK_AHEAD`, `followFrame`). The user did not want a shift. They want perspective.

## Behaviour

Follow discs (small, medium, touch):

1. Remove the look-ahead entirely: `LOOK_AHEAD` and the shift in `followFrame`. The cab sits at the disc centre again. Remove or rewrite the tests that pinned the shift.
2. Heading-up: the map content turns so the cab's driving direction always points to the top of the disc. The cab arrow therefore always points up. No smoothing beyond what the pose already has.
3. Tilt: the disc is shown in perspective, tilted away from the driver like a sat-nav, so the road ahead recedes towards the top. The disc stays inside its current HUD box and must not cover neighbouring HUD parts or be clipped by them. Pick the angle and perspective distance by looking at it; start near 40–50°.
4. Everything drawn on a disc follows the turn: roads, areas, shortcut paths, daily closures and roadworks, customers, parcels, other cabs, the route line, the destination flag and whatever is pinned to the rim when off the disc (see `minimapRoute.ts`). A rim pin must sit on the rim in the direction the target really is, in the turned view.
5. Text and icons stay upright and readable: landmark names, glyphs and the flag are placed at their turned position but not rotated. Name placement (`placeNames` in `client/src/game/landmarkMarks.ts`) must still avoid overlaps in the turned view.
6. The "N" badge moves around the rim to show where north is. When the cab heads north it is at the top. The letter stays upright.
7. The follow layer is pre-rendered and sampled by a source rectangle. A turned disc needs a larger sampled region (the diagonal). No empty wedges may show at any heading; check the city edge too.
8. Frame cost: no per-frame canvas or layer allocation, and no full re-render of the road layer each frame.

Full and see-through:

9. Both stay flat and north-up, with the "N" badge where it is today and no tilt.
10. See-through draws no background at all: remove the `SEE_THROUGH` fill (`minimap.ts` near lines 45 and 162) and clear the canvas to fully transparent instead. Roads keep their 70 % alpha. Check that nothing else paints a backdrop in that mode, in JS and CSS.

Mode switches:

11. Cycling modes with M moves cleanly between turned-and-tilted discs and flat maps: no stale transform, no stale tilt, no stale badge position.
12. If anything reads pointer positions on the minimap, it must still map to the right world point. If nothing does, say so in the report.

## Tests

Put the turn maths in pure functions (in `minimapMode.ts` or `minimapRoute.ts`) and test those: a point ahead of the cab lands above the centre for headings east, north, west, south and one oblique angle; a point to the cab's right lands right of centre; the rim pin direction for a target behind the cab; the north badge angle for the four headings; the cab at the disc centre for any heading (this replaces the look-ahead tests). Fix `minimap.test.ts` and `minimapRoute.test.ts` for the changed frame. Do not test CSS.

## Look at it

Follow `docs/superpowers/ledger/briefs/remote-browser.md`. Capture, at 1280×720 and at one phone size: a small disc, a medium disc and the touch disc while driving in at least three different headings with a fare (route and flag visible, and once with the destination off the disc), then full, then see-through. Look at each capture yourself and fix what is wrong before reporting. Do not commit screenshots; keep them in your scratch directory and give the paths in the report. If the box is unreachable (exit 75), say so and report without captures.

## Fence

`client/src/game/minimapMode.ts`, `client/src/game/minimapRoute.ts`, `client/src/ui/minimap.ts`, their tests, `client/src/game/landmarkMarks.ts` and its test only if rule 5 needs it, `client/src/ui/hud.ts` (the minimap wrapper, badge and `setMapMode` only), `client/src/styles.css` (minimap rules only). Not `client/src/play/match.ts`: if you need a change there, report it.

## Done check

The common done check with `--project client client/src/game/minimapMode.test.ts client/src/game/minimapRoute.test.ts client/src/ui/minimap.test.ts client/src/game/landmarkMarks.test.ts`.
