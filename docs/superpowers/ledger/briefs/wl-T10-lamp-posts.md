# T10 · Embankment lamps become ordinary lamp posts on the pavement

Workspace: `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/embankment-lamp-posts`, branch `feat/embankment-lamp-posts`. Base SHA is in your prompt. Work only there, absolute paths. `git commit` needs the sandbox off. Do not push.

Read first: `docs/superpowers/ledger/briefs/wl-common.md` (rules, low-end section, browser on the GPU box), `client/src/render/waterfrontProps.ts` and its two tests, `client/src/render/scatter.ts` (how `lamp_post` items are made, their collider radius and smash behaviour), `client/src/render/streetLife.ts` (scatter items versus `standing` props, `PropGrid`), `client/src/render/cityView.ts` (the `waterfrontProps` call, `WATERFRONT_MODELS`), `client/src/play/streetSmash.ts`, `docs/art/City and Landmarks.md` (**Lamps.** paragraph).

## What the user asked

"Remove the new lamps, and instead reuse those which we already have; don't put them on the walls, put them right next to it on the pavement."

## Changes

1. **Remove the `embankment_lamp` model entirely**: its builder in `tools/art/prop_atlas.py`, `client/public/models/embankment_lamp.glb`, its entry in `tools/art/budgets.json`, in `WATERFRONT_MODELS`, in the `WaterfrontProp` kind union, and every test and code reference (`rg -n embankment_lamp`). No leftovers.
2. **Lamps along the river are the existing `lamp_post` model**, standing on the pavement on the land side of the wall:
   - Position: 1.0 m landward of the shore edge (the shore edge is the parapet's land face; `run.nx, run.ny` is the land-pointing normal), so the post is clear of the wall and reads as standing beside it.
   - Base: the ground the cab drives on at that point (the same height source scatter props use; pass it in or resolve it where scatter resolves its own), not the coping top.
   - Heading: the same convention existing street `lamp_post` items use for a kerb, with the lamp arm (if the model has a side) facing the land side (the promenade). Look at a contact sheet or the model to decide and say which.
   - Spacing rule unchanged: 18 m divided by profile density, first lamp half a spacing in, none within 2 m of a chain end, none within 3 m of a pier's centre line. The notch rule stays only if it still makes sense for a post on the ground: replace it with "skip when the ground at the post is more than 1.0 m below the parapet's base at that station" if the old rule no longer fits; say what you chose and why.
   - Skip a post whose position lies on a carriageway, inside a building footprint, or within 4 m of an existing scatter `lamp_post` (no doubled lamps).
3. **They behave like every other lamp post.** A cab can reach the promenade, so these must not be ghosts: they go through the same path as scatter `lamp_post` items (in the prop grid, same collider, smashable, same glow) rather than the `standing` path. If scatter cannot take extra placed items without a large change, stop and report the options with their cost before building. Piers and boats stay `standing`.
4. No new model, texture, material or draw call. Report prop counts and triangles per profile for `london` before and after.

## Tests

Unit (`waterfrontProps.test.ts` or wherever the placement lives): posts are 1.0 m on the land side of the edge (assert the sign against the run normal), at the ground height given, spaced and end-cleared as before, none within 3 m of a pier line, none on a carriageway or within 4 m of an existing lamp post; `piers: 0` and empty runs behave as before. City test for the three Thames maps: every river lamp is on the land side of its shore edge and outside the river polygon, none inside a building, counts per profile reported. One test that a river lamp can be smashed like a street one (through the existing smash seam). After the tests pass, break each new rule once and say which test went red.

## Look before you commit

On the box at your head: Close chase camera from a cab on the Victoria Embankment promenade, desktop and low; one shot along the wall showing three or more posts and a pier. Failures: a post inside the wall, floating, sunk, on the road, or doubled with a street lamp. Replace `docs/art/fidelity/phase6/t5-*.jpg` captures that show the old lamp only if they are embedded in docs (`rg -n "t5-" docs`); add at most 3 new JPEGs named `t10-*.jpg`, capped as in the common rules. Tear down your stack.

## Fence

`client/src/render/waterfrontProps.ts` and tests, `client/src/render/scatter.ts`, `client/src/render/streetLife.ts`, `client/src/render/cityView.ts`, `client/src/play/streetSmash*.ts` only if needed, `tools/art/prop_atlas.py`, `tools/art/budgets.json`, `client/public/models/embankment_lamp.glb` (delete with `git rm`), `docs/art/fidelity/phase6/`. Do not rerun `art:props` unless a model changes; none should. Docs are the lead's.

## Done check

```sh
timeout 600 npx vitest run --project client client/src/render client/src/play/streetSmash.test.ts
timeout 600 npx vitest run --project city client/src/render/waterfrontProps.city.test.ts client/src/render/riverBank.city.test.ts
timeout 600 npm run art:check
timeout 600 npm run typecheck
timeout 600 npm run lint
```

Report in the common template, with lamp counts per map and profile, the offset and heading you used, the notch decision, and draw calls for the promenade shot before and after.
