---
name: 3d-asset-pipeline
description: >-
  Use this skill whenever authoring, reworking, polishing, auditing, inspecting, or shipping
  3D assets in Taxiworld — player cabs, body kits, traffic vehicles, hard-surface street props,
  landmarks, rigged characters/persona kits, animals, or animations. Enforces GDD reference
  alignment, metric-spec-first Blender authoring, meshAudit and budget checks, and dual
  Blender + live Three.js contact-sheet verification.
---

# Taxiworld 3D Asset Pipeline

Never iterate blind on Blender geometry, never ship patched real-world vehicle shells that fight
the GDD look, and never jump straight to remote GPU capture before local inspection passes.
Follow these five gates in order.

## 0. GDD Style & Original Geometry Rule

Before writing or editing a single vertex, open the GDD reference art with `read_file`:

- Vehicles & driver: `docs/gdd/reference/boards/vehicle-taxi-driver.png`,
  `docs/gdd/reference/london-pickup.png`, `docs/gdd/reference/sf-big-air.png`
- Characters: `docs/gdd/reference/boards/character-driver.png`,
  `docs/gdd/reference/sf-dropoff.png`
- Street props & buildings: `docs/gdd/reference/boards/env-ny-downtown-kit.png`,
  `docs/gdd/reference/boards/env-sf-hill-kit.png`
- Palette, shading, budgets: `docs/art/Art Direction.md`, `docs/art/Model Delivery.md`,
  `tools/art/budgets.json`

**Hard rule for vehicles, buildings, foliage, and hard-surface hero assets:**

- Author **original, chunky, bevelled low-poly arcade geometry** matching the GDD boards (clean
  planar facets, crisp chamfers, recessed light/grille housings, `1:1` uniform realistic
  proportions, zero real-world logos or brand silhouettes).
- **Characters & Crowds (`tools/art/toy_crowd.py`):** Follow the locked **Target A ("Crafted Toy
  Arcade")** standard for crowds/passengers (`london-pickup.png` / `sf-dropoff.png`) — faceted
  V-jaw heads (`height:width ≈ 1.3`), sculpted 3D polygon expression overlays (`ped_face_*.glb`),
  **no** 2D face decals, **no** white square pixel-dot eye glints, swept bangs peeking under
  hats/caps, and structural variety via chunky 3D beards (`ped_head_beard`) and glasses/shades.
  Reserve **Target B (`character-driver.png`)** richer sculpted detail strictly for close-up hero
  driver UI/garage contexts.
- Ground-floor shopfronts and awnings (`tools/art/street_trims.py` + `streetTrims.ts`) are authored
  as chunky 3D instanced GLB trims placed via `SliceEnvelope` / `keepOuts` mutual exclusion with
  `trim_portico` — never painted as flat 2D procedural wall decals or placed by re-guessing wall
  origins outside `SliceEnvelope`.
- Baked facade window kits (`tools/art/facade_kit.py` + `facade_bake.py`) use chunky stylized
  frames (`SASH_FRAME >= 0.10 m`), bold mullions (`BAR >= 0.038 m`, 2-over-2 / 2-over-1 panes),
  and crisp projecting sills/hoods so windows stay sharp at low atlas mips instead of blurring thin
  hairline muntins into pixel mush.
- Trees (`tools/art/trees.py`) use original chunky low-poly multi-cluster canopies (`~200–260`
  tris near, `~80–120` tris far, forked trunks with `_tint` and `_ao`) rather than smooth
  third-party FBX spheres.
- **Do not patch or "de-brand" third-party realistic FBX shells** by bolting flat bars/planks over
  curved grilles, taillights, or emblems. Bolted boxes protrude past curved fenders, and source
  FBX window/sunroof gasket shells double up and clip through roofs. Build the silhouette cleanly
  from scratch in `bpy`/`bmesh`.

## 1. Pick the Route by Measurability

- **Hard-surface (`bpy` + `bmesh`)**: Player cabs, body kits, bumpers, signs, traffic, buildings,
  landmarks, street props — anything measurable with a ruler (`tools/art/cabs/`,
  `tools/art/vehicles.py`, `tools/art/car_parts.py`, `tools/art/city_props.py`,
  `tools/art/landmarks.py`). Never send vehicles, buildings, or hard-surface props through
  image-to-3D.
- **Organic (`tools/art/tripo/` + `tools/art/intake.py`)**: Organic characters, hair/garments, and
  animals. Generate flat orthographic turnaround boards first (`TRIPO_SHOT=board` or
  `TRIPO_SHOT=tpose` for spread-finger front + top T-pose), then run Blender intake cleanup,
  decimation, rigging, and weighting (`npm run art:intake -- <file.glb>`).
- **Purchased character/crowd kits**: `npm run art:persona` (`tools/art/pack_persona.py`) and
  `tools/art/pack_crowd.py`; crowd animations via `npm run art:crowd-anims`
  (`tools/art/crowd_anims.py`).

## 2. Spec First (Measure Before Writing `bmesh`)

- Measure only from **flat orthographic views** (front, rear, side, top) — never guess dimensions
  from perspective concept renders.
- Write down metric coordinates before coding (`+X` forward, `+Y` left, `+Z` up, ground at
  `z = 0`): overall `L × W × H`, wheelbase, track width, wheel radius & arch center/radius, beltline
  height, roof height, driver seat/eye clearance, and kit attachment planes.
- For multi-part procedural vehicles or props, validate the dimension spec with
  `cabs.specs.load_parts_spec` (`*_parts.json`, e.g. `tools/art/cabs/tuktuk_parts.json`).
- Use contour extrusions (`extrude_contour` in `tools/art/cabs/mesh_ops.py`), lofted stations,
  `profile`, and `chamfer` (`tools/art/common.py`) rather than stacking loose boxes.
- Read [references/blender-authoring.md](./references/blender-authoring.md) before authoring new
  `bmesh` geometry — it documents critical Blender 5.2 gotchas (concave arch triangulation,
  single-shell roofs, recessed lights, `uv1` livery unwrapping, vertex AO, and required nodes).

## 3. Single-Asset Loop: Build -> Audit -> Dual Inspect (Max 3 Rounds)

Rebuild **only** the asset you are working on, run automated geometry/budget gates, and visually
inspect **both** the Blender diagnostic sheet **and** (for vehicles) the live Three.js 13-panel
game sheet before touching anything else.

> Blender (`/Applications/Blender.app/Contents/MacOS/Blender`, 5.2+ LTS) and `agent-browser` /
> Vite (`art:inspect:game`) must run outside the macOS sandbox (`BypassSandbox: true`). In a git
> worktree, pass a free port via `--url http://localhost:5180` so Vite does not collide with `:5173`.

```sh
# 1. Single-target rebuild (~3–5 s)
npm run art:vehicles -- <cab_id>

# 2. Automated geometry integrity & budget checks
npm run art:audit -- client/public/models/<cab_id>.glb
node tools/art/check.ts client/public/models/<cab_id>.glb

# 3a. Blender diagnostic sheet (3x3 = 9 panels for cars; 2x3 = 6 panels for props/characters)
npm run art:inspect -- client/public/models/<cab_id>.glb --out /tmp/<cab_id>_inspect.png

# 3b. Live Three.js 13-panel game sheet (vehicles — real buildCar shaders, livery, driver, kits)
npm run art:inspect:game -- <cab_id> --url http://localhost:5180 --out /tmp/game_sheets \
  --diff-against /tmp/game_sheets_before
```

Or run audit + check + both sheets together for one or more cars:

```sh
npm run art:inspect:cars -- <cab_id...> --url http://localhost:5180 --out /tmp/inspect \
  --diff-against /tmp/inspect_before
```

**Mandatory visual critique:**

1. Open every generated PNG directly with `read_file` — never trust passing tests alone.
2. Check **every panel** against the checklist in
   [references/inspection-guide.md](./references/inspection-guide.md): especially the 4 wheel half-side
   shots (`WHEEL FL/RL/FR/RR`), `HOOD`, `TRUNK / BED`, `ROOF`, `DOOR OPEN + DRIVER`,
   `MAX KIT + SLAMMED`, and Blender `MATERIAL ID + BACKFACES`.
3. Compare side-by-side against the GDD reference board (`docs/gdd/reference/boards/...`) and check
   RMSE/changed-% diffs in `<out>/diff/`.
4. **Hard cap: 3 autonomous tweak rounds** per asset. If a geometric, proportion, or style flaw
   survives 3 rounds, stop nudging numbers and rethink the topology or reference spec.

## 4. Rig, Weighting & Animation Gate (Characters / Animals)

For any skinned GLB (`body_base_*`, `hair_*`, `top_*`, `bottom_*`, `shoes_*`, `ped_*`, animals):

- Assign weights with rule-based semantic bone masks (`intake_core.sanitize_weights_by_part` —
  zero arm weights on torso/coat, 100% head weight on head; never blur weights across part seams).
- Validate multi-pose edge stretch across diagnostic poses (`arms_up_90`, `arms_fwd_60`, `step_l`,
  `head_turn_60`):

```sh
npm run art:rig-audit -- client/public/models/<model>.glb
```

- For animation clips (`crowd_anims.glb`), verify foot slide (`<= 4 cm`), floor clearance, pelvis
  range, and loop closure with `intake_core.audit_clip_metrics`, and visually check `--strips`
  retarget frames.

## 5. Pre-Commit & Engine Shipping Gate

Before committing any 3D asset change (remember to remove any temporary worktree `node_modules`
symlink first):

1. `npm run art:audit` — passes all `meshAudit.ts` checks across every cab.
2. `npm run art:check` — passes all triangle/byte/node/material/KTX2 budgets in `budgets.json` plus
   `meshAudit.ts`.
3. `python3 tools/art/intake_test.py` — passes all Python intake/pipeline unit tests.
4. Relevant Vitest suites:
   - Vehicles: `npx vitest run tools/art/meshAudit.test.ts tools/art/check.test.ts client/src/render/models/car.test.ts client/src/render/models/cabin.test.ts client/src/render/vfx/cabEffects.anchors.test.ts --testTimeout=15000`
   - Characters / general: `npx vitest run tools/art/intake.test.ts tools/art/check.test.ts` or
     `npm run test:related -- <files>`.
5. Inspect all final `art:inspect` / `art:inspect:game` contact sheets with `read_file` and verify
   zero regressions.
6. Only after all local gates and sheets are clean, run remote GPU verification
   (`npm run remote:gate` / `npm run remote:capture` via `tools/remote/stack.sh`) for full-city
   lighting, bloom, and gameplay validation.

## References

- [Blender Authoring & Geometry Contract](./references/blender-authoring.md) — Coordinates, Blender
  5.2 `bmesh` pitfalls, single-shell topology, `uv1` liveries, vertex AO, required GLB nodes &
  materials.
- [Inspection Sheets & Audit Reference](./references/inspection-guide.md) — Panel-by-panel reading
  guide for Blender `art:inspect` (9/6 panels) and live Three.js `art:inspect:game` (13 panels),
  `meshAudit.ts` checks, and worktree/sandbox rules.
