# T2: metres in the DROP-OFF label

Read `docs/superpowers/ledger/briefs/hmg-common.md` first and follow it.

## Read first

- `client/src/render/markers.ts` lines 36–96 (`canvasTexture`, `arcadeLabel`) and the `DestinationBeacon` class (from line 209 to its end)
- `client/src/game/objective.ts` and `client/src/game/objective.test.ts`
- `client/src/game/format.ts` `formatDistance` (do not change it)
- `client/src/ui/hud.ts` lines 60–70, 130–140, 203–216, 296–308, 478–497
- `client/src/play/match.ts` lines 1054–1058, 1096–1102, 1139, 1255–1312

## Goal

The distance to the destination ("350 m") moves from the objective chip at the top of the HUD into the DROP-OFF label that floats over the destination beacon.

## Exact API

`client/src/game/objective.ts`, new pure function:

```ts
export interface DropoffLabel {
  kicker: string;
  title: string;
}

export function dropoffLabel(name: string, metres: number | undefined): DropoffLabel;
```

Rules:

1. `title` is `name.toUpperCase()`.
2. `metres === undefined` → `kicker` is `"DROP-OFF"`.
3. Otherwise `kicker` is `` `DROP-OFF · ${formatDistance(metres).toUpperCase()}` ``, for example `"DROP-OFF · 350 M"`, `"DROP-OFF · 42 M"`, `"DROP-OFF · 0 M"` for a negative input (formatDistance clamps).

`client/src/render/markers.ts`, `DestinationBeacon`:

```ts
show(x: number, y: number, z: number, label: DropoffLabel): void
```

Rules:

4. The label sprite is created once and kept. Its canvas (512×160) and its `CanvasTexture` are created once and reused: when the kicker or title differs from what is drawn, clear the canvas, redraw and set `texture.needsUpdate = true`. No new canvas, texture, material or sprite per change (the distance changes every metre near the end).
5. When neither string changed, nothing is redrawn.
6. To allow the redraw, split `arcadeLabel`: a function that draws a label into a given 2D context (it must start from a cleared canvas and an identity transform, and leave an identity transform), and `arcadeLabel(kicker, title)` keeps its signature and behaviour by calling it through `canvasTexture`. No copy of the drawing code.
7. The sprite keeps its current material options, `renderOrder`, `sizeAttenuation = false`, scale and position. The beacon's dispose path still frees the texture and material exactly once.
8. `hide()` is unchanged.

`client/src/play/match.ts`:

9. Line 1100: `this.beacon.show(x, y, world.groundHeight(x, y), dropoffLabel(destination.landmark.name, metres))`. `metres` is the existing constant from line 1057; do not change line 1057. It is `undefined` in fog and without a fare, and then the label shows no distance.
10. Remove the `metres` argument from the `updateHud` call (line 1139), the `metres` parameter (line 1265) and `metresLeft: metres` (line 1309). Keep the `metresLeft` import: line 1057 still uses it.

`client/src/ui/hud.ts`:

11. Remove `metresLeft` from the frame type (line 65), the `objectiveDistance` element (near line 137) and its append (line 213), the fourth argument at line 304, the `metres` parameter of `renderObjective` and the five lines that compute and apply `distance`. `objectiveDetail` is then never hidden by this code: remove the `this.objectiveDetail.hidden = …` line that depended on `distance`. Remove the `formatDistance` import if nothing else in the file uses it.

`client/src/styles.css`:

12. Delete the `.hud-objective-distance` rule (near line 1534) and the `html.touch .hud-objective-distance` rule (near line 3157), whole rules only. If a selector list shares a rule with other selectors, remove only this selector.

`rg -n "objectiveDistance|hud-objective-distance" client` must return nothing when you finish.

## Tests

`client/src/game/objective.test.ts`, for `dropoffLabel`: no metres; 350; 42; a negative value; the title is upper-cased. Do not test the beacon or the HUD (no canvas, no DOM). `rg` other tests that build a HUD frame with `metresLeft` or call `beacon.show`, and fix them.

## Fence

`client/src/game/objective.ts`, `client/src/game/objective.test.ts`, `client/src/render/markers.ts`, `client/src/ui/hud.ts` (the lines named), `client/src/play/match.ts` (the lines named), `client/src/styles.css` (the two rules), and any test that the signature changes break.

## Done check

The common done check with `--project client client/src/game/objective.test.ts client/src/game/format.test.ts`.
