# Inspection Sheets & Audit Reference

How to run and read Taxiworld's automated geometry audits and dual contact sheets (`art:inspect` +
`art:inspect:game`).

## 1. Automated Geometry Audit (`npm run art:audit`)

`tools/art/meshAudit.ts` parses GLBs with Three.js `GLTFLoader` and fails on:

| Check                   | What it catches                                                                              |
| ----------------------- | -------------------------------------------------------------------------------------------- |
| `checkFinitePositions`  | `NaN`/`Infinity` vertices in any mesh.                                                       |
| `checkEnvelope`         | `interior`, `trim`, or `glass` protruding past `paint` bounding envelope beyond tolerances.  |
| `checkUv1`              | Missing/out-of-bounds/degenerate `uv1` on painted surfaces (breaks checker & vinyl decals).  |
| `checkWheelSymmetry`    | Misaligned left/right wheel lateral offset (`> 0.045 m`) or axle X mismatch (`> 0.04 m`).    |
| `checkFloatingIslands`  | Detached `interior`/`trim` sub-islands (`>= 4` tris) floating `> 0.06 m` from body geometry. |
| `checkSeeThrough`       | Rays passing straight through opaque core body regions (e.g. open grilles, missing backing). |
| `checkExteriorWinding`  | Inverted outward normals / backfaces on exterior painted shell.                              |
| Trim edge spike         | Collapsed/stretched `trim` edges exceeding `0.92 × bodyLength`.                              |
| Surface attachment gaps | Structural parts/`door_l`/`plate` `> 0.08 m` or accessories `> 0.14 m` off the body surface. |

Run on one GLB or all shipped cabs:

```sh
npm run art:audit -- client/public/models/<cab_id>.glb
npm run art:audit
```

## 2. Blender Diagnostic Sheet (`npm run art:inspect`)

`tools/art/inspect_model.py` renders opaque backface-culled views directly in Blender (outside the
sandbox):

```sh
npm run art:inspect -- client/public/models/<model>.glb --out /tmp/<name>_inspect.png [--exhaust 1]
```

### Car Mode — 3×3 Sheet (`2880 × 2160`, 9 panels)

1. **1. FRONT 3/4 + UV1 CHECKER**: Verify clean silhouette, proportions, and checker stripe flow.
2. **2. REAR 3/4 (EXH 1)**: Verify no double/baked stock exhaust alongside `exhaust_1`, rear lights,
   and bumper seam.
3. **3. ORTHO SIDE (10CM/50CM GRID)**: Check wheelbase, ride height (`z = 0`), arch roundness, door
   alignment, and overhang balance against the orthographic spec.
4. **4. ORTHO FRONT / REAR**: Check track width, wheel symmetry, headlight/taillight symmetry, and
   tumblehome.
5. **5. MATERIAL ID + BACKFACES**: Flat colour-coded material slots (paint yellow, trim magenta,
   interior cyan, chrome green, glass blue) plus **red backface highlight** — any red face on the
   exterior is a winding bug.
6. **6. CABIN / INTERIOR CLOSEUP**: X-ray glass view inspecting seats, steering wheel, floorpan,
   and interior leaks.
7. **7. LOW ARCH / UNDER-CAR**: Low camera catching hollow wheel wells, gaps under bumpers/skirts,
   and underside see-through holes.
8. **8. GRILLE / REAR LAMP CROPS**: Tight crops on front grille/headlights and rear taillights.
9. **9. MAX BODY KIT**: All highest-tier body kit slots mounted together — catches clipping or
   floating kits.

### Character / Prop Mode — 2×3 Sheet (`2880 × 1440`, 6 panels)

Panels 1–5 (without car UV1/exhaust extras) plus **6. JOINT GRID** (for rigged armatures, optional
`--joints joints.json`) or **6. ORTHO TOP** (for static props).

## 3. Live Three.js Game Sheet (`npm run art:inspect:game`)

`tools/art/inspect_game.ts` opens `client/dev/car-sheet.html` (`client/src/dev/carSheet.ts`) via
`agent-browser` at `1920 × 1800` using the actual `buildCar` runtime, game tone curve, sky PMREM
reflection, vertex AO, checker livery, plate, glowing brake/reverse lights, swinging door, seated
male driver persona, and slammed max body kit.

```sh
# Single car or full roster (omit car IDs for all 12 cabs)
npm run art:inspect:game -- <cab_id> --url http://localhost:5180 --out /tmp/game_sheets \
  --diff-against /tmp/game_sheets_before

# Combined audit + check + Blender + live Three.js runner
npm run art:inspect:cars -- <cab_id...> --url http://localhost:5180 --out /tmp/inspect \
  --diff-against /tmp/inspect_before
```

### 13-Panel Reading Checklist (`1920 × 1800`)

- **1. CHASE CAM (GAMEPLAY)** (braking): Primary player viewpoint — check roof sign legibility,
  rear silhouette, glowing brake lights, and whether light bars/spoilers stick out awkwardly.
- **2. FRONT 3/4 (LIVERY)**: Check overall GDD vibe, glossy paint reflections, hood cleanliness, and
  checker stripe continuity across door seam.
- **3. LOW ARCH / GRILLE**: Check front grille depth (no see-through interior behind grille), bumper
  ground clearance, and front wheel-arch opening.
- **4. REAR / LIGHTS / EXH** (braking + reversing, `exhaust_1`): Check flush taillight housings (no
  floating light strips or corner holes), clean `TAXIWORLD` plate clearance, and single exhaust tip.
- **5. DOOR OPEN + DRIVER** (door swung open, steered): Check driver head clearance below roof (no
  hair/head clipping through roof), driver grounded on seat (not floating), hands near wheel, clean
  door jamb and interior cubes.
- **6. MAX KIT + SLAMMED**: Check `skirts_3`, `frontBumper_3`, `rearBumper_3`, `hood_3`,
  `roofScoop_3`, `spoiler_4` — zero tire clipping, zero floating stilts, coherent stance.
- **7–10. WHEEL FL / RL / FR / RR (1/2 SIDE)**: Inspect **all four corners** individually! Catches
  asymmetric right-side concave arch chords, off-center wheels, `uv1` checker bleed onto arch lips,
  and door/fender mismatches.
- **11. HOOD**: Top-front view — catches stray hood emblems, windshield gasket bleed, hood seam
  dents, and asymmetric fenders.
- **12. TRUNK / BED**: Top-rear view — catches rear-window/roof intersections, protruding taillight
  planks, trunk emblems, and pickup/float bed floor issues.
- **13. ROOF**: Overhead angle — catches doubled/intersecting roof & window-gasket shells, sunroof
  z-fighting, TAXI sign placement, and driver head poke-through.

## 4. Diffing & Operational Notes

- **Visual diffing**: Passing `--diff-against <prev_dir>` invokes `tools/art/diff.ts`, logging
  per-file RMSE & changed pixel share and writing side-by-side contact sheets plus `diff.json` into
  `<out>/diff/`.
- **Sandbox rules**: Run `art:vehicles`, `art:inspect`, `art:inspect:game`, `art:inspect:cars`,
  `art:rig-audit`, and `art:intake` with `BypassSandbox: true`. Keep `art:audit`, `art:check`,
  `intake_test.py`, and Vitest inside the sandbox.
- **Worktree hygiene**:
  - When running `art:inspect:game` from a worktree, pass a non-default `--url http://localhost:5180`
    so it spawns Vite from that worktree instead of reusing a server running from `main` on `:5173`.
  - If you symlinked `node_modules` into a worktree to run npm/vitest, delete that symlink before
    `git commit`.
