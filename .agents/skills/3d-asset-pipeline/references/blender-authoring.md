# Blender Authoring & Geometry Contract

Concrete conventions and hard-won Blender 5.2+ `bmesh` rules for Taxiworld 3D assets.

## Coordinate & Export Contract

- **Blender / GLB space**: `+X` forward, `+Y` left (driver side), `+Z` up, tire contact plane at
  `z = 0`.
- **Three.js runtime mapping**: world `(x, z_height, -y)` -> `Vector3(x, height, -y)`.
- **Scripts are the source of truth** (`tools/art/*.py`, `tools/art/cabs/*.py`); `client/public/models/*.glb`
  and `client/public/textures/*.ktx2` are committed build outputs.
- **Single budget source**: `tools/art/budgets.json` holds every triangle limit (`trisPerRoot`,
  `heaviestTris`), byte cap (`totalBytes`, group caps), required node list, and material list.
  `export(roots, filename)` in `tools/art/common.py` enforces per-root limits at export time.

## Required Player Cab Contract (`tools/art/budgets.json`)

- **Budgets**: `trisPerRoot: 6500`, `heaviestTris: 8500` (with heaviest kit).
- **Required nodes**:
  - Core: `body`, `door_l`, `driver_seat`, `steering_wheel`
  - Wheels & steering: `wheel_fl`, `wheel_fr`, `wheel_rl`, `wheel_rr`, `steer_fl`, `steer_fr`
    (three-wheelers use the `trike` family)
  - VFX anchors: `fx_exhaust_{0..3}_{l,r}`, `fx_tail_{l,r}`, `fx_wheel_{rl,rr}`
  - Kit slots (`<slot>_<variant>`): `frontBumper`, `rearBumper`, `skirts`, `hood`, `spoiler`,
    `rims`, `tyres`, `mirrors`, `exhaust`, `roofScoop`
- **Required materials**: `paint_*` (cab yellow `#FFC42E` / `#FFD22E` base paint; client recolours
  at runtime), `glass`, `light_head`, `light_brake`, `light_reverse`, `rim`, `caliper` (plus
  `trim`, `interior`, `chrome`, `light_indicator`, `tyre`, `plate`, `sign_*`, `sign_text` as
  needed).
- **Driver seat & cabin rules**:
  - `cabin.test.ts` verifies open-top drivers clear the beltline (`seat_z + SEATED_SHOULDER > belt`;
    e.g. `seat_z = 0.62` on open-top cabs) and closed-roof drivers have full head clearance under
    the roof panel (`seat_z <= roof_above_driver - 0.96`).
  - Keep interior floorpan (`floor_z`) below the seat cushion (`min(floor_z, seat_z - 0.09)`), and
    enclose behind grilles/wheel wells/taillights with opaque backing so no street leaks through.
  - Keep the left door (`door_l`) cleanly pivoted at its front hinge and matching the body beltline
    and checker band.

## Critical Blender 5.2 & `bmesh` Pitfalls

1. **Always call `bm.normal_update()` before `bmesh.ops.triangulate(..., ngon_method="EAR_CLIP")`:**
   - Newly created `bm.faces.new(...)` n-gons have `(0, 0, 0)` normals until updated. Without
     `bm.normal_update()` first, `bmesh.ops.triangulate` skips triangulation and leaves concave
     n-gons intact; glTF export's internal triangulator then spans chords straight across concave
     wheel arches. `extrude_contour` in `tools/art/cabs/mesh_ops.py` enforces:
     `bm.normal_update()` -> `bmesh.ops.triangulate(bm, faces=[f_front, f_back], ngon_method="EAR_CLIP")`
     -> `bmesh.ops.recalc_face_normals(bm, faces=bm.faces)`.
2. **Single clean outer shell — never double-skin roofs or trim:**
   - Overlapping window-gasket/sunroof `trim` planes sitting at the same height as the `paint` roof
     clip and create black chevrons/triangles on top-down roof shots. Keep the roof one clean
     manifold surface; sink inner backing/headliner faces well below the roof skin (`>= 2–3 cm`)
     and never let dark gasket trim poke above the roof contour.
3. **Recess lights & grilles into the fascia — never bolt flat planks on curved shells:**
   - Bolting flat light boxes onto the outside of curved bumpers/quarter panels leaves protruding
     corners visible from chase and 3/4 rear angles. Either carve the recess directly into the body
     contour or build the entire fascia as a clean GDD-style bevelled planar block where lamps sit
     flush inside a dark bezel housing.
4. **Widebody kit parts (`skirts_3`, bumpers, spoilers):**
   - Build curved fender flares from convex quad segments (`car_parts.py`) clamped to axle/bumper
     bounds so flares never bridge across wheel openings, clip tires on tall trucks, or drop front
     overhang stilts on sedans.
   - Ensure body-kit part meshes have the exact same vertex attributes (names and indexed/non-indexed
     layout) as their host body mesh of the same material so Three.js merges them cleanly (`check.ts`
     enforces this).
5. **Livery `uv1` projection (`car_parts.py`):**
   - Map downward/inner wheel-arch lip faces (`normal[2] < -0.22`) and recessed wheel-well cutouts
     to `"PLAIN"` so checker bands and vinyls do not bleed into fender wells.
   - Keep `uv1` within `[0, 1]` bounds with meaningful span (`checkUv1` in `meshAudit.ts`).
6. **Vertex AO baking (`common.py`):**
   - Call `bake_vertex_ao` / `bake_kit_ao` before `export` (Cycles AO, 48 samples, 0.9 m distance,
     strength 0.8 into float attribute `_ao`, exported as `_AO`). Parts that cannot coexist are
     baked in separate groups so non-stock kits do not cast black AO shadows onto stock body panels.
7. **Flat-shaded arcade aesthetic (`Art Direction.md` & GDD boards):**
   - Detail belongs in clean bevelled silhouettes, recessed clusters, and colour blocks — not noisy
     high-poly subsurf, thin hairline window bars, or smooth spheres.
   - **Buildings & street trims (`facade_kit.py`, `street_trims.py`):** Use bold frames (`SASH_FRAME >= 0.10 m`), thick mullions (`BAR >= 0.038 m`), and 2-over-2 stylized glazing so baked facade tiles hold up at low mip levels; build extruded 3D shopfronts with integrated awnings inside `street_trims.py` (`<= 180` tris, `SliceEnvelope` + `keepOuts` placement via `streetTrims.ts`) instead of flat 2D wall shaders.
   - **Foliage (`trees.py`):** Build forked 5-sided trunks (`_tint = 0.0`, sunk past `-0.05 m`) supporting 5–7 overlapping faceted icosphere crown clusters (`_tint = 1.0`, `~200–260` tris near, `~80–120` tris far) shaded with `crown_*` facet palettes + baked `_ao`.
   - For packed street props (`city_props.py` + `prop_atlas.py`), author clean low-poly geometry and bake into the shared atlas; `art:check` enforces minimum texel density (`20 px/m` props, `8` trees, `4` far LODs) and rejects unbaked fill cells.

## Useful Authoring Commands

```sh
npm run art:vehicles -- <target...>   # Rebuild one or more cabs / traffic (Blender, BypassSandbox)
npm run art:props                     # Rebuild street props + bake prop atlas (Blender)
npm run art:landmarks                 # Rebuild London landmarks (Blender)
npm run art:facades                   # Rebuild facade kit + bake textures (Blender)
/Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup --python-exit-code 1 --python tools/art/street_trims.py -- client/public/models  # Rebuild 3D porticos, modillions & shopfront trims
/Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup --python-exit-code 1 --python tools/art/trees.py -- client/public/models         # Rebuild chunky low-poly clustered trees & far LODs
npm run art:decals                    # Rebuild decal atlas
npm run art:persona                   # Export 202 pack persona kit GLBs (Blender)
npm run art:crowd-anims               # Convert Mixamo FBX clips to crowd_anims.glb (Blender)
npm run art:animals                   # Build animals.glb (Blender)
npm run art:intake -- <file.glb>      # Run Tripo intake cleanup/decimate/rig/export (Blender)
npm run art:intake:dryrun             # Smoke-test intake pipeline on synthetic Blender stand-ins
```
