---
name: 3d-asset-pipeline
description: Standard Taxiworld workflow for authoring, polishing, auditing, and shipping Blender and AI-assisted 3D assets (vehicles, hard-surface props, rigged characters, and animals).
---

# Taxiworld 3D Asset Pipeline

Never iterate blind on Blender geometry or jump straight to remote GPU capture for coordinate debugging. Follow these five gates in order.

## 1. Pick the Route by Measurability

- **Hard-surface (`bpy` + `bmesh`)**: Vehicles, kits, bumpers, signs, buildings, street props — anything measurable with a ruler. Use modular code (`tools/art/cabs/` for cabs, `tools/art/city_props.py` for props). Do **not** send vehicles, buildings, or hard-surface props through image-to-3D.
- **Organic (`tools/art/tripo/` + `intake.py`)**: Characters, modular hair/garments, and animals. Generate clean orthographic reference views first (`TRIPO_SHOT=board` or `TRIPO_SHOT=tpose` for spread-finger front + top T-pose), then run Blender intake cleanup, decimation, rigging, and weighting.

## 2. Spec First (Measure Before Writing `bmesh`)

- Obtain **flat orthographic references** (never measure off perspective concept shots).
- Before editing coordinates for a new asset or major rework, write down dimensions in metric units (`+X` forward, `+Y` left, `+Z` up, ground at `z = 0`): overall L×W×H, wheelbase, glass beltline, bumper heights, and parent attachment coordinates (`cabs.specs.load_parts_spec` validates a JSON `parts.json` spec if constructing multi-part props).
- Use `extrude_contour` (`tools/art/cabs/mesh_ops.py`) for curved hard-surface profiles instead of stacking arbitrary primitives.

## 3. Fast Single-Asset Iteration Loop (Max 3 Rounds)

Rebuild **only** the asset you are editing, run the local automated geometry audit, and inspect a local Blender 2×3 diagnostic contact sheet before touching TypeScript or remote captures:

```sh
# 1. Single-target rebuild (~3-5 s instead of 40 s for all cabs)
npm run art:vehicles -- <cab_id>

# 2. Geometric integrity audit (protrusions, floating kits, spikes, UV1)
npm run art:audit -- client/public/models/<cab_id>.glb

# 3. 2x3 local diagnostic sheet (front 3/4, rear + exh_1, ortho side + 10cm grid, ortho front/rear, Material ID pass, cabin closeup)
npm run art:inspect -- client/public/models/<cab_id>.glb --out /tmp/<cab_id>_inspect.png
```

Inspect `/tmp/<cab_id>_inspect.png` directly (`read_file`) to catch flipped normals, misassigned materials (Panel 5), floating parts/scale drift (Panels 3–4), leftover baked exhausts (Panel 2), or interior leaks (Panel 6). **Cap autonomous coordinate-tweak loops at 3 rounds** — if a flaw persists after 3 rounds, stop and review topology/approach rather than brute-forcing numbers.

## 4. Rig & Deformation Gate (Characters / Animals)

For skinned assets:

- Apply rule-based bone masks per semantic part tag via `intake_core.sanitize_weights_by_part` (zero arm bone weights on torso/coat, 100% head weight on head; never smooth weights across part seams).
- Validate deformation across diagnostic poses:

```sh
npm run art:rig-audit -- client/public/models/<model>.glb
```

- For animation clips, validate foot slide (`<= 4 cm`), floor clearance, pelvis range, and loop closure with `intake_core.audit_clip_metrics`.

## 5. Final Verification & Engine Gate

Before committing any 3D asset change:

1. `npm run art:check` (runs triangle/byte budgets, atlas density checks, tree trunk checks, **and** `meshAudit.ts` across all shipped cabs).
2. Relevant Vitest & Python tests (`npx vitest run --project tools`, `python3 tools/art/intake_test.py`, `npx vitest run --project client client/src/render/models/car.test.ts`).
3. Only after local `art:audit` and `art:inspect` are clean, run the final Three.js/Vulkan WebGL capture on the remote GPU stack (`tools/remote/stack.sh`) and inspect the live in-engine shaders, liveries, and swapped parts.
