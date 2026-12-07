# T5 · Embankment lamps and piers (Fidelity Plan 6.2, Environment T11)

Workspace: `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/wl-lamps`, branch `wl-lamps`. Base SHA is in your prompt.

Read first: `docs/superpowers/ledger/briefs/wl-common.md`, `docs/superpowers/ledger/waterfront-landmarks.md`, `docs/art/fidelity/Fidelity Gap - Environment.md` lines 319–332, `client/src/render/waterfrontGeometry.ts` (the parapet and the runs it exports; see "Parapet contract" below), `tools/art/city_props.py` (`lamp_post`, the `HIGH` table), `tools/art/prop_atlas.py` (`lamp_post_low`, the `LOW` table, how a kind gets its atlas cell and glb), `client/src/render/scatter.ts` (`SCATTER_KINDS`, `placeAlongRoad`, the density rule), `client/src/render/streetLife.ts` (the two `BatchedMesh`es: solid and glow), `client/src/render/assets.ts`, `client/src/render/propAtlas.ts`, `docs/art/Model Delivery.md`, `tools/art/budgets.json`.

## Goal

The Thames embankment gets lamps standing on the parapet every 18 m on both banks, and 2 to 3 small piers over the water. Both are visual only: the cab cannot reach them (the shore collider is the parapet's land face), so no collider, no smash, no server data, no mapgen.

## Parapet contract

`waterfrontGeometry(...)` in `client/src/render/waterfrontGeometry.ts` returns `parapetRuns: ParapetRun[]` next to `banks` and `bankPaving`, and `CityGeometry.parapetRuns` carries them (`client/src/render/cityGeometry.ts`). Each run is `{ a: Vec2; b: Vec2; nx: number; ny: number; topA: number; topB: number }`: `a` and `b` lie on the shore line, `(nx, ny)` points to land, `topA` and `topB` are the coping top heights at each end. Runs stop at bridge mouths and map cuts (the parapet is not drawn there). The coping spans 0 to 0.48 m from the shore line towards the river on `full`; on `low` (`waterfront: "plain"`) the parapet is a plain 0.40 m box with the same top height. Check both in the code before you place anything, and read `shoreChains` in `shared/src/waterfront.ts` before writing your own chain walk.

## Changes

1. **`embankment_lamp` prop** (Blender script, original design, not a copy of the London dolphin lamp): a square stone-coloured foot, a dark cast-iron column with one chunky collar, a single round globe on top. Height 3.2 m, foot 0.4 m square so it sits on the 0.48 m coping. At most 220 triangles; aim for 120. Origin at the centre of the foot's underside, +Z up in Blender, no facing (it is symmetric about Z). The globe goes to the glow batch the way `lamp_post`'s lamp does; read how that split is made and do the same.
2. **`pier` prop**: an 8 m long, 3 m wide plank deck 0.25 m thick on six square piles 3 m long, two low rails as single beams. At most 200 triangles. Origin at the middle of the shore end of the deck, at the deck's top surface; the deck runs along +X in Blender, away from the shore. State in the report how +X maps to the client's heading.
3. **Atlas and bytes.** Both use the existing prop atlas page and its existing colour cells where they fit; a new cell only if the atlas has free space, and no second page. The model total (`totalBytes` in `tools/art/budgets.json`) has about 3 kB left. First try to fit: no normals or UVs the client does not read, shared meshes, the same export options as the smallest existing props. If the two props still do not fit, raise `totalBytes` by the smallest multiple of 8,192 bytes that fits, at most 24,576, and say so in the report with the measured sizes. Do not shrink another model to make room.
4. **Placement** in a new pure module `client/src/render/waterfrontProps.ts`:

   ```ts
   export interface WaterfrontProp {
     kind: "embankment_lamp" | "pier";
     position: Vec2;
     base: number; // world height of the prop's origin
     heading: number; // radians, 0 = east, counter-clockwise
   }
   export function waterfrontProps(
     runs: readonly ParapetRun[],
     options: { lampSpacing: number; density: number; waterLevel: number; seed: number },
   ): WaterfrontProp[];
   ```

   - Lamps: walk each chain of connected runs along its length; one lamp every `lampSpacing / density` metres (18 m on desktop, 30 m on phone, about 51 m on low, because density is 1 / 0.6 / 0.35), first lamp half a spacing from the chain's start. Position: 0.24 m out from the shore edge towards the river (the middle of the coping). `base`: the coping top at that point, interpolated along the run. A chain shorter than one spacing gets no lamp. No lamp within 2 m of a chain end (a bridge mouth or a map cut).
   - Piers: candidates are straight stretches (heading change under 5° over 20 m) at least 20 m from a chain end. Pick with a hash of the seed and the stretch's rounded midpoint, so the same city always gets the same piers: 3 on desktop, 2 on phone, 0 on low. Two piers are at least 150 m apart. Position on the parapet's river face; `base` = `waterLevel + 0.9`; heading = away from the land (the −n direction of the run). If fewer candidates exist than wanted, return what exists.
   - Deterministic: same inputs, same output, in the same order. No `Math.random`.

5. **Drawing.** Both kinds go into the existing street-life `BatchedMesh`es (solid, and glow for the globe), like scatter props, but they are not `SCATTER_KINDS` (those are hit-tested and shattered). Add them where street life registers geometries, with the same distance culling scatter uses (`scatterRadius`). No new mesh, material or draw call: verify with `renderer.info.render.calls` before and after on the box, in the report.
6. **Low profile.** Lamp globes do not glow-flicker or cast light anywhere (there is no light per lamp today; keep it so). Nothing new casts shadows on `low`.

## Tests (`client/src/render/waterfrontProps.test.ts`)

- With one straight 90 m run at density 1: 5 lamps, 18 m apart, the first 9 m in, each 0.24 m on the river side, `base` equal to the coping top.
- With density 0.35: fewer lamps, spacing 18 / 0.35.
- With a run shorter than the spacing: none.
- With two runs that share an endpoint: spacing carries across the joint.
- With a sloping run: `base` follows the interpolated top.
- Piers: with a long straight chain, the wanted count, at least 150 m apart, heading away from land; with the same seed twice, identical output; with a different seed, a different site when more candidates exist than wanted; with density for low, none; with only curved chains, none.
- Without runs: an empty list.
- City test (`*.city.test.ts`, `city` project): in `london`, every lamp and pier lies on the river side of the shore edge, no lamp stands in a bridge mouth (within 2 m of a chain end), and the counts per profile are within the triangle limit below.

## Limits

At most +15,000 triangles on desktop, +9,000 on phone, +3,000 on low in `london`, counted as instances × model triangles within the whole city (not only the cull radius). If 18 m spacing on desktop exceeds that, lower the lamp's triangles, not the spacing.

## Fence

`tools/art/city_props.py`, `tools/art/prop_atlas.py`, `client/public/models/{embankment_lamp,pier}.glb`, `client/public/textures/props_atlas-*.ktx2` only if a new cell is needed, `tools/art/budgets.json` (the family entry for the two props, and `totalBytes` under the rule above), `client/src/render/assets.ts`, `client/src/render/waterfrontProps.ts` and its tests, `client/src/render/streetLife.ts`, the call site in `client/src/render/cityView.ts`, `docs/art/fidelity/phase6/`. `npm run art:props` rewrites every prop glb and the atlas: commit only what changed in bytes on purpose, and restore the rest with `git checkout -- <path>`. Run `timeout 600 npm run art:check` after.

When you edit or add an npm script, run it once. When you add a model, check every test that loops over the model list (`rg -n "models/" client/src tools --glob '*.test.ts'`).

## Done check

The common one with `--project client` and `--project city` for your files, `npm run art:check`, a contact sheet of both props (look at it), and two captures on the box: lamps along the near parapet from a cab on Victoria Embankment (desktop and low), and one pier from the opposite bank or a bridge (desktop). Look before you commit: a lamp floating above or sunk into the coping, a lamp in a bridge mouth, or a pier pointing along the shore is a failure.
