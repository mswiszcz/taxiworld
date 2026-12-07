# F3 · Visual pass fixes: wall dips, draw calls, turret size, kind type

Workspace: `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/wl-f3`, branch `wl-f3`. Base SHA is in your prompt. Read `docs/superpowers/ledger/briefs/wl-common.md` first and follow it (browser work on the GPU box, captures capped, commit before reporting).

Read: `docs/superpowers/ledger/waterfront-landmarks.md`, `client/src/render/waterfrontGeometry.ts`, `shared/src/waterfront.ts` (`Waterfront`, `sample`, the apron tiles, `openShore`), `client/src/render/waterfrontProps.ts`, `client/src/render/streetLife.ts`, `client/src/render/landmarkView.ts`, and look at `docs/art/fidelity/phase6/t6-dip3-lamp-in-notch-desktop.jpg` and `t6-palace-turrets-deck-desktop.jpg`.

1. **Wall dips.** In `london` the river wall top drops from the promenade level (about 16 to 18 m) to near the water in a V at (204.7, −234.0), (259.4, 11.6) and (980.4, 534.5) (world x, y), and at (31.7, 127.6) in `london-westminster`. The dips existed before this branch; the parapet now traces each V and a lamp can stand in the notch.
   - Diagnose first: at each point print, for the shore vertices 10 m each side, `waterfront.sample` hit or miss, the grade used for `top`, and `ground(x, y)`. State the cause in the report (a missing apron tile so `ground` returns the riverbed, a road clearance term, a bridge or stair cut, something else).
   - Fix at the cause, in the wall-top computation, so that the wall top and the paving edge beside it agree and the top does not fall into the river where the land beside it is high. The paving and the wall must still share their edge (no crack, no overlap), physics heights must not change (`Waterfront.sample` is what the cab drives on: if the fix needs a change there, stop and report instead), and bridge mouths (`openShore`) stay as they are.
   - If the cause is a real opening (stairs to the water, a slipway in the data) and the wall is meant to drop there, do not fill it: end the parapet with caps at the top of the drop instead, and give the drop no parapet.
   - Then, in `waterfrontProps`, no lamp stands where the coping top is more than 1.0 m below the tops 9 m before and after it along the chain. Test: with a V-shaped dip in a straight chain, no lamp in the dip and the others keep their positions.
   - Tests: a unit test reproducing the cause with a small synthetic waterfront; and in `client/src/render/riverBank.city.test.ts`, for all three Thames maps, no parapet run whose top is more than 3 m below the paving grade 1.5 m inland of it, except within 3 m of an open (bridge mouth) piece.
   - Capture dip 2 and dip 3 from the promenade before and after (desktop), and look.
2. **Draw calls in river views.** The visual pass measured, same camera, head minus base (`0f37ed81`): chase shots +0, but river-facing free cameras +1 to +2 calls on every profile (far bank from (165, −330); Eye from (170, −300); (980, 549)). Find which meshes account for them: on the box at one of those cameras read `renderer.info.render.calls` with the street-life solid batch hidden, the glow batch hidden, the `banks` chunks hidden, in turn (use the dev page's scene access; do not commit debug code). Report the cause. If it is an existing batch that simply was empty in that view before (lamps now give the street-life solid and glow batches something to draw), that is accepted: say so with the numbers. If anything else adds a call (a second geometry page, a shadow pass, a material split, more `banks` chunks because their bounds grew), fix it so the count returns to base in those views.
3. **Turret size.** `TURRET_SHAPE` in `client/src/render/landmarkView.ts` is `PINNACLE_SHAPE × 3`. Make it `PINNACLE_SHAPE × 2.2`. Capture the palace front from the Westminster Bridge deck (desktop) and look: turrets clearly taller than pinnacles, clearly shorter than the facade below the roof.
4. **Kind type.** `client/src/render/streetLife.ts` widened `ScatterKind` to `string` for `TREE_KINDS`, `parts` and `models`. Add `export type StreetLifeKind = ScatterKind | WaterfrontProp["kind"]` (in `streetLife.ts`, importing the two types as types) and use it in place of `string` there and for `scatterModels` in `client/src/render/cityView.ts`. `StandingProp.kind` becomes `WaterfrontProp["kind"]`, or delete `StandingProp` and use `WaterfrontProp` if they are the same shape. Typecheck is the test.

## Limits

No new draw call, texture or material. Triangles in `banks` may not rise by more than 500 on any profile in `london` (report before and after). No physics change.

## Fence

`client/src/render/waterfrontGeometry.ts` and its test, `client/src/render/riverBank.city.test.ts`, `client/src/render/waterfrontProps.ts` and its tests, `client/src/render/streetLife.ts`, `client/src/render/cityView.ts`, `client/src/render/landmarkView.ts`, `docs/art/fidelity/phase6/` (at most 5 new JPEGs, names starting `f3-`). `shared/src/waterfront.ts` only for a drawing-side helper; never for `sample`, the tiles or `openShore`'s rule.

## Done check

```sh
timeout 600 npx vitest run --project client client/src/render/waterfrontGeometry.test.ts client/src/render/waterfrontProps.test.ts client/src/render/landmarks.test.ts client/src/render/scatter.test.ts client/src/render/streetSmash.test.ts
timeout 600 npx vitest run --project city client/src/render/riverBank.city.test.ts client/src/render/waterfrontProps.city.test.ts
timeout 600 npx vitest run --project shared shared/src/waterfront.test.ts shared/src/physics.test.ts
timeout 600 npm run typecheck
timeout 600 npm run lint
```

Report in the common template, with the cause of the dips, the draw-call table for item 2, and lamp counts per profile after the notch rule.
