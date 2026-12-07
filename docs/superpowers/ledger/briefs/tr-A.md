# Task A: rebuild the six traffic cars, with a shared vehicle atlas

Workspace: `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/tr-art`, branch `tr-art`. Your base SHA is in the dispatch message.

Read `docs/superpowers/ledger/briefs/tr-common.md` and `docs/superpowers/ledger/traffic-roster.md` first.

## Goal

Traffic cars today are 1.4–1.6k triangles, share one generic side profile, and lack chamfers, lamp clusters and chunky wheels (gap VC-23 in `docs/art/fidelity/Fidelity Gap - Vehicles and Characters.md`, task T8 at about line 218). Rebuild `sedan`, `hatchback`, `van`, `estate`, `compact` and `blackcab` so each has its own silhouette and the finish of the player cab. The bus is task B, which you will get next: leave its shape alone, but it must still export, pass the checks, and carry UVs mapped to a white texel.

## Read first

- `tools/art/vehicles.py`: `Shape` (:41), `materials` (:100), `side_profile` (:134), `cabin` (:190), `headlamp` (:244), `lights` (:253), `rims` (:353), `wheel` (:373), `wheels` (:385), `vehicle` (:538), `TRAFFIC` (:713), `blackcab` (:766), `bus` (:791), `build` (:831).
- `tools/art/cabbie.py`: the functions to reuse, not copy: `chamfer` from `common` (used :401, :464), `wheel` (:462), `wheels` (:470), `nose` (:230, headlamps :241), `tail` (:246, wraparound clusters :252), `wheel_arch` (:94), `export_cabbie` (:560, exports with UVs).
- `tools/art/common.py`: `bake_vertex_ao` (:233), `store_ao` (:326), `export` (:335, currently `export_texcoords=False`).
- `tools/art/prop_atlas.py` and `tools/art/ktx2.sh`: how an atlas and its KTX2 files are made today. `basisu` is at `/opt/homebrew/bin/basisu`.
- Boards and briefs: `docs/gdd/reference/boards/` (look at the vehicle boards with the Read tool), `tools/art/tripo/assets.tsv` rows `sedan` … `blackcab` (target sizes and character of each car). The van stays the 4.7 m panel van of today, not the 6 m box truck in that file: its collision footprint must not change.
- `docs/art/Vehicles and Characters.md` and `docs/art/Art Direction.md` for the style: texture-light, colour blocks, detail in the silhouette.
- How the client consumes the file: `client/src/render/models/tint.ts` (`bakeTinted`, `glow` from material emission, tint mask from `paint_*`), `client/src/render/lampHalos.ts:46` (`carLamps`, by material name), `client/src/render/contactShadows.ts:69` (`footprintOf`).

## Rules

1. Each of the six cars: 2,000–2,400 triangles per root, wheels included. Report the count per root.
2. Outer dimensions (length, width, height, wheelbase, wheel radius) of each car stay within 3 % of today's `Shape` values. Gameplay collision and the contact shadow depend on them.
3. Reuse the cab's chamfer, lamp and wheel functions. Move a function to `common.py` when both scripts need it; do not keep two copies.
4. Every mass has a 6–8 cm chamfer so paint shows three or four value bands. Wheels stand proud of the body with a dark hub and a sidewall chamfer. Tail lamps are wraparound clusters in `light_brake`; headlamps are in `light_head` with a bezel.
5. Silhouettes must differ: saloon three-box, hatchback two-box with a raked tail, van tall and slab-sided, estate long roof with rails, compact short and tall with big wheels, black cab upright with the amber roof sign. Acceptance from T8: bus, saloon and hatch are told apart at 64 px wide in greyscale.
6. Detail where seen: no faces on undersides beyond a dark floor plane, no inner wheel-arch detail, no engine bay, nothing behind dark glass except the existing `interior` blocks. Spend triangles on the roofline, shoulders, tail and wheels, which is what a chase camera sees.
7. The `traffic.glb` contract in the ledger is binding: root names, wheel and steer node names, material names, `_ao` on every mesh, and now `TEXCOORD_0` on every mesh.
8. Vehicle atlas: write `tools/art/vehicle_atlas.py`, which draws the atlas procedurally (no external images) and is the one source of the cell rectangles the model script maps UVs into. Content is flat and bold: pane dividers and pillars, door shut lines, grille slats, number plates, bumper strips, the bus cells task B will need (pane rows, cream band, destination blind: reserve and draw them now, about a third of the sheet). One white cell for everything unmapped. Texels are an albedo multiplier: the client multiplies them with the vertex colour, so paint areas stay near white with darker lines. Lines are at least 3 texels wide at 512² so they survive the 256² sheet and mip-mapping. Leave a 4 texel gutter around every cell.
9. Output `client/public/textures/vehicles-512.ktx2` and `vehicles-256.ktx2` through `tools/art/ktx2.sh` in its colour mode, with mip-maps. Follow whatever `prop_atlas.py` does for the intermediate PNG (do not commit a PNG if the prop atlas does not).
10. `export()` in `common.py`: add UV export for traffic without changing any other model's bytes. After `npm run art:vehicles`, every GLB except `traffic.glb` must be byte-identical to the committed file (`git status` shows only `traffic.glb`). If the committed files are already stale against the script before your change, stop and report that instead.
11. `tools/art/budgets.json`: `traffic.trisPerRoot` 3000 → 2900. Add the two KTX2 files wherever texture files are budgeted, following the existing entries. The "vehicles and characters" group cap (1,572,864 bytes) and `totalBytes` must still hold: report the new sizes.
12. The script stays deterministic: two runs give the same bytes.

## Verify by looking

Render a contact sheet with Blender (Eevee or Workbench, flat sun, neutral ground): for each of the seven roots, front, back, side and rear three-quarter views at ≥ 512 px per tile, with the atlas applied as the client will apply it (base colour × atlas). Add one greyscale row with every root at 64 px wide, side view. Save it to `docs/art/fidelity/phase5/traffic-roster-cars.jpg` (JPEG, ≤ 600 KB), and also a before sheet of today's models as `traffic-roster-before.jpg`. Read your own sheet with the Read tool and fix what looks wrong: z-fighting, inverted normals, flat unchamfered slabs, wheels sunk into the body, lamps that read as stickers, cars that read alike. Do at least two look-and-fix rounds. If a shape still fails after two rounds, change the approach for that shape rather than nudging numbers.

## Tests

- Extend the existing art tests only where behaviour changed (`tools/art/check.test.ts`, `tools/art/budget.test.ts`). If `check.ts` can verify that every traffic mesh carries `TEXCOORD_0`, add that rule to the traffic family in `budgets.json` the way node and material rules are expressed today, with one failing-case test. Do not test constants.

## Fence

`tools/art/vehicles.py`, `tools/art/cabbie.py` (only to move shared functions out), `tools/art/common.py`, new `tools/art/vehicle_atlas.py`, `tools/art/ktx2.sh` (only if it cannot emit the two sizes), `tools/art/budgets.json`, `tools/art/budget.ts`, `tools/art/check.ts` and their tests, `package.json` (one `art:` script for the atlas, if needed), `client/public/models/traffic.glb`, `client/public/textures/vehicles-*.ktx2`, `docs/art/fidelity/phase5/*.jpg`. Nothing under `client/src`, `shared` or `server`. No docs text: a docs task follows.

No Tripo calls. If you believe a small element needs one, stop and ask the lead.

## Done check

```
timeout 900 npm run art:vehicles        (needs /Applications/Blender.app; sandbox off if Blender cannot start)
git status --short client/public/models  → only traffic.glb
timeout 600 npm run art:check
timeout 600 npx vitest run tools/art
timeout 600 npx vitest run --project client client/src/render/models
timeout 600 npm run lint && timeout 600 npm run typecheck
```

The client model tests must stay green with the new file: the client ignores UVs until task M.

## Report numbers

Triangles per root; `traffic.glb` bytes before and after; KTX2 bytes; group and total bytes against their caps; the path of both contact sheets; which shapes took a change of approach.
