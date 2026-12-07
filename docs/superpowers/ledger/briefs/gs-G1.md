# G1 — showroom stage: room, lights, camera shots, look-around

Read first: `docs/superpowers/ledger/briefs/cs-common.md` (its rules apply; the spec is `docs/superpowers/specs/2026-12-07-garage-showroom-design.md`, sections "Contract → Focus" and "Contract → Stage"; the pitfalls are in `docs/superpowers/ledger/garage-showroom.md`). Then `client/src/render/garagePreview.ts`, `client/src/render/previewStage.ts` (+ test), `client/src/render/cabSize.ts`, `client/src/render/models/car.ts` (`buildCar`, `CarRig`, `fitParts`, part node names, the plate and sign nodes), `client/src/render/environment.ts`, `client/src/render/persona/stage.ts` (another small stage, for style), `client/src/game/garageFocus.ts`, `docs/art/Art Direction.md`.

Another worker (G2) rebuilds the garage UI at the same time. It does not touch `client/src/render/**`. You do not touch `client/src/ui/**` or `client/src/game/**`. The two meet at `GaragePreview.showroom(on)` and `GaragePreview.focus(focus)`; the lead wires them.

## What to build

1. `GaragePreview.showroom(on: boolean)` and `GaragePreview.focus(focus: GarageFocus)` exactly as the spec's Stage section says. With the showroom off, the landing preview is pixel-for-pixel what it is today (sky, disc, turntable spin, `previewShot`): the pins in `previewStage.test.ts` stay green unchanged.
2. **The room** (new module, e.g. `client/src/render/showroomRoom.ts`), built in code: floor, back wall with a roller shutter, side walls, ceiling strip lights, a few garage props. Low-poly, flat-shaded, in the game's art direction. The floor should feel polished: a cheap fake (a mirrored, dimmed copy of the cab under a semi-transparent floor, or an environment map with low roughness) is fine if it holds the frame rate; no planar-reflection render pass per frame on phones. Geometry and materials are created when the showroom first opens, not at landing load, and are disposed with the preview.
3. **Lights**: neutral warm key on the cab (the only shadow caster), cyan and magenta rims from behind and the sides, a low purple fill. The cab's paint must read true: check a yellow, a black and a white cab.
4. **Shots** (new pure module, e.g. `client/src/render/showroomShots.ts`): `showroomShot(focus, cab, aspect)` returns eye and target for each `GarageFocus`, from the cab's bounds (`measureCab`/`CabBounds`), its wheel positions and the positions of the nodes that matter (front-left wheel, rear plate, roof sign; fall back to bounds when a node is missing). The same sphere-fit idea as `previewShot`: the framed thing stays in frame at any aspect from 0.42 (tall phone stage) to 2.4 (wide desktop). The UI covers parts of the screen: a rail on the left (about 22% of the width), a card on the right (about 26%) and a strip along the bottom (about 24% of the height) on desktop; frame the subject in the free middle by offsetting the target, with the offsets passed in as a `safeArea` argument (fractions of the viewport), so the UI can report other insets on a phone. Add `GaragePreview.safeArea(insets)` for that and say so in the report: the lead adds it to the wiring.
5. **Camera movement**: glide between shots in at most 0.6 s with an ease-out; a new `focus` call mid-glide starts from where the camera is. Drag to orbit (pointer events on the canvas, mouse and one finger, pinch or wheel to zoom within limits), clamped above the floor and inside the walls. Idle drift in `whole` after 4 s. `prefers-reduced-motion`: cuts, no drift. The pointer handlers exist only while the showroom is on.
6. The cab stands still in the showroom; the turntable angle is reset to a fixed heading when it opens and the spin resumes when it closes. The persona figure stands beside the cab in `whole` and is hidden in every other focus.
7. Try-on and loadout changes (`setLook`, `show`) keep working in the showroom and must not reset the camera.

## Tests (pure functions, real GLBs where a cab is needed, as `previewStage.test.ts` does)

- For all ten cabs and aspects 0.42, 1 and 2.4: each focus keeps its subject inside the safe area (whole: all eight corners of the bounds; wheel: the wheel's box; rear and front: that end's face; roof: the sign; plate: the plate).
- The eye is never below the floor or outside the room for any cab and focus.
- Orbit clamps: a drag past the limits stops at them.
- The glide: reaches the target in at most 0.6 s; a mid-glide retarget is continuous (no jump at the switch).
- With the showroom off, `previewShot` results are unchanged (existing pins).
  No tests for colours, light intensities or prop positions.

## Verify by eye

On the homelab box per `docs/superpowers/ledger/briefs/remote-browser.md`. The garage UI is still the old dialog on your branch, so drive the stage from the page: expose nothing new in production code; from the browser's console (agent-browser `eval`) reach the preview through a temporary dev-only hook you do NOT commit, or call the methods through a small throwaway patch applied only on the stack's checkout. Make the canvas fill the viewport for the shots. Shots at 1440x900 and 390x844: each of the seven focuses on the Hackney Classic, `whole` + `wheel` + `rear` on the tuk-tuk, the limo and the pickup, and `whole` on a yellow, a black and a white cab. LOOK at every image: the room reads as a garage, the cab is the brightest thing, paint colours are true, nothing clips a wall, the framed part is in the free middle. Fix and reshoot. Report the frame time you measured in the showroom on the box (`renderer.info` and a 5 s rAF average). Take the stacks down. Do not commit images.

## Fence

`client/src/render/garagePreview.ts`, `client/src/render/previewStage.ts`, new `client/src/render/showroom*.ts` (+ tests). Read-only for you: `client/src/game/garageFocus.ts`. Nothing else; if you need a change elsewhere, report it.

## Done check

```
npm_config_cache=$TMPDIR/npm-cache timeout 600 npm run typecheck
npm_config_cache=$TMPDIR/npm-cache timeout 600 npm run lint
npm_config_cache=$TMPDIR/npm-cache timeout 900 npx vitest run --project client client/src/render
```

All green, at most 3 attempts. Commit as "Add the garage showroom stage". Report in the cs-common template, plus: the public methods and their exact signatures, the image paths, the measured frame time, and anything in the spec you could not meet.
