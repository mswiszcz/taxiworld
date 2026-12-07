# T6 · Pin the destination label and the plates to their place

Workspace: `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/sf-popup`, branch `sf/popup`. Task id for scratch: `sf-popup`.

Read first: `docs/superpowers/ledger/briefs/sf-common.md`, then `client/src/render/markers.ts` (lines 130–165 and 376–415), `client/src/render/plates.ts` (whole file), and their tests `client/src/render/markers.test.ts`, `client/src/render/plates.test.ts`.

## Goal

Today two markers chase the screen when their target leaves the view. Both must stay at their world position instead. When the target is off camera or behind it, the marker is simply not in view.

## Exact changes

### A. `client/src/render/markers.ts`, `DestinationBeacon.placeLabel`

Now:

```ts
const point = this.eye.fromArray(offset).add(anchor).project(camera);
if (Math.abs(point.z) < 1) point.x = MathUtils.clamp(point.x, -LABEL_ACROSS, LABEL_ACROSS);
label.position.copy(point.unproject(camera).sub(anchor));
```

Becomes: `label.position.fromArray(offset);` (the offset from `labelPlacement` is already relative to the anchor). Remove the `LABEL_ACROSS` constant. Remove imports and fields that become unused. `labelPlacement` itself does not change.

### B. `client/src/render/plates.ts`, `platePlacement`

Keep: the marker position, `depth`, `share`, `height`, and `out = marker` raised by `CAB_CLEARANCE + height / 2`.

Remove: the behind-camera fallback branch (`if (local.z > -MIN_AHEAD) { … }`) and the frame clamp (`framed`, `reachX`, `reachTop`, the two `clamp` calls and the `unproject`). The function returns `{ position: out, height }` with `out` at the raised world anchor in every case.

Remove constants and module-level vectors that become unused (`FALLBACK_DISTANCE`, `FALLBACK_HEIGHT`, `FRAME_MARGIN`, `FRAME_BOTTOM`, `FRAME_TOP`, `framed`), but only after `rg -n "<name>" client` shows no other user. `MIN_AHEAD` stays (it bounds `depth`). The bob in `plateFrame` and in `update` stays.

### C. Callers

Run `rg -n "platePlacement|labelPlacement|LABEL_ACROSS" client` and check each caller still type-checks and makes sense (`client/src/dev/cameraFx.ts` and `client/src/render/lessonMarkers.ts` use the beacon). You may not edit `client/src/play/match.ts` or `client/src/dev/cameraFx.ts`: another worker is changing them. If one of them needs an edit, stop and report the exact line.

## Rules and edge cases

- Target in view: label and plate render exactly where they did before whenever the old clamp did not engage.
- Target left or right of the frame: the marker stays on the target and is outside the frame. It does not slide to the edge.
- Target behind the camera: the marker is at its world anchor, so it is not drawn in view. No fallback position in front of the camera.
- Camera turns while the marker is off screen: its world position does not change between frames (apart from the plate's bob, which is vertical and stays).

## Tests

Update the existing tests:

- `plates.test.ts`: replace clamp and fallback tests with: (1) anchor in view → position is the raised anchor; (2) anchor far to the side → position is still the raised anchor, with the same expected coordinates rule as (1); (3) anchor behind the camera → position is the raised anchor; (4) two cameras with different headings, same anchor at equal view depth → identical world positions.
- `markers.test.ts`: `labelPlacement` tests stay. If a test covers the across clamp, replace it with one that builds a `DestinationBeacon`, calls the label's `onBeforeRender` with a camera looking 60° away from the anchor, and expects `label.position` to equal the `labelPlacement` offset. If building the beacon needs a canvas the test environment lacks, follow how the existing `DestinationBeacon` tests at `markers.test.ts:208-250` do it.

Do not test constants. After the tests pass, break each rule once (put a clamp back; put the fallback back) and note in the report which test went red, then restore.

## Fence

`client/src/render/markers.ts`, `client/src/render/markers.test.ts`, `client/src/render/plates.ts`, `client/src/render/plates.test.ts`.

## Done check

```
cd /Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/sf-popup
timeout 600 npx vitest run --project client client/src/render/markers.test.ts client/src/render/plates.test.ts
timeout 600 npm run typecheck
timeout 600 npm run lint
```

All pass with zero warnings. At most 3 fix attempts, then report what is left. No browser work in this task; the lead runs a visual pass after merge.
