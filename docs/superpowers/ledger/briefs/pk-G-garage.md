# G — Garage interior from pack items (Opus)

Read `docs/superpowers/ledger/briefs/pk-common.md` first and follow it.

**Workspace:** `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/pk-garage`, branch `pk/garage`, base `7f65f720`.

## Goal

The garage scene (car selection / showroom, `client/src/render/showroomRoom.ts`, `client/src/render/garagePreview.ts`) is a procedural room with a `garage-*.ktx2` surface and no models. Dress it as a believable London car workshop with pack interior items, so it matches the pack look the rest of the game now uses. The selected car stays the hero: nothing blocks the camera's view of it, and the existing camera framing and car turntable keep working.

## Read first

- `client/src/render/showroomRoom.ts`, `client/src/render/garagePreview.ts`, their tests, and whoever builds/opens the garage (`rg -l "showroomRoom|garagePreview" client/src`).
- `docs/` pages on the garage/showroom (`rg -il "garage|showroom" docs`).
- Recon of pack interiors: `/private/tmp/claude-501/s/658470383129/scratchpad/recon-props.md` (garage candidates: AutoRepair set — car lifts, tyre stand, toolbox, wheel balancer, tools; ceiling and wall lights; warehouse racks and cartons; file cabinets; shelves; steel table). Pack files: `/Users/mswiszcz/Labs/Taxiworld/3dmodels/package/src/FBX/Individual Assets/Interiors/` and `Props/`.
- `tools/art/pack_props.py` as the reference for importing pack FBX, relinking textures and exporting (reuse its helpers by import; don't copy them).

## Rules

1. New Blender script `tools/art/pack_garage.py` → one GLB `client/public/models/garage_set.glb`, each item a named root node, real scale, base at z = 0. Pick 10–16 items that read at the garage camera's distance; skip tiny tools. Total ≤ 20,000 tris; add a family `pack garage` in `tools/art/budgets.json` (only that entry, plus its group if one fits).
2. Texture: use the pack atlas sets already shipped (`loadPackAtlas("props"|"vehicles", quality)` from `client/src/render/packAtlas.ts`). If an item needs a texture set we don't ship (check which `T_SimpligonUniverse_0N` each uses), move its faces to identical swatches on a shipped atlas (as `pack_props.py` does for 01_A → props), or drop that item. Report which.
3. Layout lives in code in the garage module (a small list of item name + position + rotation), placed around the room's walls and corners so the car's turntable area and camera line are clear. Ceiling lights get an emissive face if the room is lit by bloom/emissive; otherwise just the model.
4. Room shell: keep the procedural room; if the walls/floor clash with the pack look, you may retint them (floor concrete grey, walls painted brick) — report what you changed. No new textures.
5. Load the GLB only when the garage opens (it must not add to the city's load).
6. Phone/low quality: same items; no extra shadows-casting lights.

## Tests

One test that the layout places every listed item and none inside the car's clear zone (pure function on the layout list). No tests of GLB content beyond `art:check`.

## Fence

`tools/art/pack_garage.py` (new), `client/public/models/garage_set.glb`, the `pack garage` entry in `tools/art/budgets.json`, `client/src/render/{showroomRoom,garagePreview}.ts` and their tests, a new small module next to them if the layout is clearer there. Not `package.json`, not docs.

## Done check

```sh
timeout 600 npm run art:check
timeout 600 npx vitest run --project client client/src/render/showroomRoom client/src/render/garagePreview
timeout 600 npm run typecheck
timeout 600 npx eslint <every file you touched>
```

Visual: Blender render of the item set; then box captures of the garage with two different cars, desktop and phone framing, before vs after (remote-browser.md). Report tris and bytes, and the item list with pack source names.
