# T9 · Piers and moored sailboats (Fidelity Plan 6.2, Environment T11, ENV-19)

Workspace: `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/waterfront-piers`, branch `feat/waterfront-piers`. Base SHA is in your prompt.

Read first: `docs/superpowers/ledger/briefs/wl-common.md` (rules; low-end section; browser on the GPU box; Blender), `docs/superpowers/ledger/waterfront-landmarks.md` (decisions, and why the first pier was removed), `docs/art/fidelity/Phase 6 Review.md`, `client/src/render/waterfrontProps.ts` and its two test files, `client/src/render/streetLife.ts`, `client/src/render/cityView.ts` (`WATERFRONT_MODELS`, the `waterfrontProps` call), `client/src/render/waterfrontGeometry.ts` (`ParapetRun`), `tools/art/prop_atlas.py` (the `embankment_lamp` builder: unbaked, faces mapped onto flat texels of existing atlas regions), `tools/art/budgets.json`. The first pier attempt is in history: `git show ad758451:client/src/render/waterfrontProps.ts`, `git show ad758451:tools/art/prop_atlas.py`, `git show ad758451:client/src/render/waterfrontProps.test.ts`. Reuse what fits.

## Why the first pier failed, and the design now

The Thames wall is about 21 m above the water in every map (median 21.4 to 21.8 m). A pier at water level was a speck at the foot of a cliff, hidden from every road by the parapet. So the pier now stands at promenade level, where the Close chase camera sees it.

## Changes

1. **`pier` prop** (Blender script in `tools/art/prop_atlas.py`, original design): a viewing jetty.
   - Deck 8 m long, 3 m wide, 0.3 m thick, its top surface 0.15 m above the coping top (so it reads as sitting on the parapet), running out over the river.
   - Two chunky rails along the long sides and one across the river end: posts 0.2 m square, a top beam 0.18 m, 1.0 m above the deck. No rail on the shore end.
   - Four square piles 0.45 m across at the outer corners and mid-span, 30 m long, going straight down from the deck's underside (they pass through the water surface; nothing below the water matters, so no pile caps or bottoms). Two diagonal braces between each pile pair in the top 4 m, 0.25 m square.
   - Colours from existing atlas texels: deck and rails from the bench's darker wood, piles and braces from the lamp_post's iron or a dark timber texel. No bright orange.
   - At most 200 triangles. No faces nobody sees: no deck underside beyond what a bridge view shows (keep the underside as one quad), no pile tops, no pile bottoms.
   - Origin: the middle of the deck's shore end, at the coping top (deck top is +0.15 above the origin). +X runs away from the shore, +Z up in Blender. State in the report how +X maps to the client heading (the lamp code uses `atan2(-ny, -nx)`).
2. **`boat_sail` prop** (same script, original design): a small moored sailing boat. Hull about 6 m long and 2 m wide, white; one mast 7 m; one white triangular mainsail and a small jib as flat double-sided-looking shapes (two triangles each side or single quads if the prop material is double-sided: check the street-life material; do not change the material); a coloured stripe on the hull from an existing bright texel. At most 150 triangles. Origin at the waterline, hull centre, +X = bow.
3. **Placement** in `client/src/render/waterfrontProps.ts`. `WaterfrontProp["kind"]` becomes `"embankment_lamp" | "pier" | "boat_sail"`. Options gain `piers: number` (wanted count), `waterLevel: number`, `seed: number`.
   - Pier candidates: stretches of a chain where the heading changes by less than 5° over 24 m, the coping top varies by less than 0.3 m over those 24 m, and the stretch is at least 20 m from a chain end. Each candidate is the midpoint of such a stretch.
   - Pick with a hash of the seed and the candidate's midpoint rounded to 1 m (use `hash2` from `client/src/render/cityMath.ts`), so one city always gets the same piers. Piers are at least 150 m apart along and across chains (straight-line distance). If fewer candidates exist than wanted, return what exists.
   - A pier sits with its origin on the coping middle (0.24 m river-ward of the shore edge), `base` = coping top there, heading away from land.
   - No lamp within 3 m of a pier's centre line: drop such lamps (the pier takes the spot).
   - Each pier gets one `boat_sail`: 5 m river-ward of the pier's river end and 4 m to one side (side chosen by the same hash), `base` = `waterLevel`, heading along the shore. If that point is not at least 3 m river-ward of every shore edge within 30 m (a narrow inlet), try the other side, then skip the boat.
   - Counts per profile, set in `client/src/render/cityQuality.ts` next to `waterfront` (one new field, for example `piers`): desktop 3, phone 2, low 2. Check every literal of that detail type in tests (`rg -n "waterfront:" client/src`).
   - Deterministic, no `Math.random`.
4. **Drawing.** Both kinds join `WATERFRONT_MODELS` and go through the existing street-life batches as standing props. No new mesh, material, texture or draw call. No collider, not smashable, not in the prop grid (the existing standing-prop path already guarantees this; keep it).
5. **Bytes.** `tools/art/budgets.json`: add both to the `waterfront prop` family (220-triangle cap) and do not change `totalBytes`; report the room left.

## Limits

At most +900 triangles in the whole of `london` on any profile (3 piers × 200 + 3 boats × 150 = 1,050 would be over: so keep the models under their caps enough to fit, or report the measured number). River-view draw calls unchanged against the base of this task; chase-shot draw calls unchanged.

## Tests

`client/src/render/waterfrontProps.test.ts`:

- With a long straight level chain and `piers: 3`: three piers at least 150 m apart, each heading away from land, base at the coping top, origin 0.24 m river-ward.
- With the same seed twice: identical output. With another seed and more candidates than wanted: at least one site differs.
- With a chain shorter than 64 m (24 + 2 × 20): no pier. With only curved chains: none. With a chain whose top steps by 1 m: no pier on the step.
- With `piers: 0`: none, and the lamps are exactly as without piers.
- Lamps: none within 3 m of a pier's centre line; the others keep their positions.
- Boat: one per pier, at the water level, 5 m beyond the pier end, heading along the shore; in a narrow inlet (far bank 10 m away) no boat.
- Without runs: an empty list.

`client/src/render/waterfrontProps.city.test.ts` (city project), for `london`, `london-westminster`, `london-covent-garden`: the wanted number of piers on each profile where the map has candidates (report the counts; if a map has none, say which), every pier and boat lies river-ward of the shore edge, every boat is inside the river polygon, no pier within 20 m of a bridge mouth (a chain end), and the triangle limit holds.

After the tests pass, break each new rule once and note which test went red.

## Look before you commit

Contact sheet of both props. Then on the box, at this branch's head: (1) Close chase camera from a cab on the promenade about 30 m before a pier, desktop and low: the deck and rails must read above the parapet, not hidden behind it; (2) the same pier and its boat from the opposite bank or the nearest bridge deck, desktop; (3) the boat from the promenade looking down, if the parapet lets the camera see it; say so if it does not. Failures: a pier floating above or sunk into the coping, piles that stop above the water, a pier pointing along the shore, a boat inside a wall or on land, sails seen edge-on from every road. Commit at most 5 JPEGs named `t9-*.jpg` under `docs/art/fidelity/phase6/`, capped as in the common rules. Record `renderer.info.render.calls` for shots 1 and 2 before (base of this task) and after.

## Fence

`tools/art/prop_atlas.py`, `client/public/models/{pier,boat_sail}.glb`, `tools/art/budgets.json`, `client/src/render/waterfrontProps.ts` and its two tests, `client/src/render/cityView.ts`, `client/src/render/cityQuality.ts` and test literals of its detail type, `client/src/render/streetLife.ts` only if a type needs widening, `docs/art/fidelity/phase6/`. `npm run art:props` rewrites every prop glb and the atlas with bake noise: commit only the two new glbs and restore everything else with `git checkout -- <path>`. Docs are the lead's.

## Done check

```sh
timeout 600 npx vitest run --project client client/src/render/waterfrontProps.test.ts client/src/render/scatter.test.ts client/src/play/streetSmash.test.ts client/src/render/cityGeometry.test.ts
timeout 600 npx vitest run --project city client/src/render/waterfrontProps.city.test.ts client/src/render/riverBank.city.test.ts
timeout 600 npm run art:check
timeout 600 npm run typecheck
timeout 600 npm run lint
```

Report in the common template, with pier and boat counts per map and profile, triangles per model, the draw-call numbers, and bytes left in the model total.
