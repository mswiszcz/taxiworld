# T1 · Landmark models (Fidelity Plan 6.3, Environment T13)

Workspace: `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/wl-landmarks`, branch `wl-landmarks`. Base SHA is in your prompt.

Read first: `docs/superpowers/ledger/briefs/wl-common.md`, `docs/superpowers/ledger/waterfront-landmarks.md`, `docs/art/fidelity/Fidelity Gap - Environment.md` lines 346–353, `docs/art/City and Landmarks.md` lines 327–349, `tools/art/landmarks.py` (whole file), `client/src/render/landmarkView.ts`, `client/src/render/landmarks.ts`, the reference frames in `docs/gdd/reference/` whose names start with `london`.

## Goal

The three London landmarks read as chunky toy silhouettes at chase distance (100–400 m), like `london-pickup`. Thin parts vanish on a phone at 720p: thickness is the point, not detail.

## Changes

1. **Elizabeth Tower** (`elizabeth_tower()` in `tools/art/landmarks.py`):
   - a recessed panel grid on the shaft, on all four faces: vertical ribs and horizontal bands that stand at least 0.35 m proud of the recessed panels. At most +1,500 triangles for the grid;
   - a chunkier belfry: the openings and their mullions at least 1.5× today's thickness, the belfry stage visibly wider than the shaft;
   - a clock bezel: a raised ring around each face, at least 0.5 m wide and 0.3 m proud, in the stone accent colour. Keep the lit clock faces and their material (they go to the glow mesh).
2. **London Eye** (`london_eye()`): rim tube and spokes 2 to 2.5× today's radius; a white hub at least 2× today's hub. Pod count, pod radius (`EYE_POD_RADIUS = 64`) and the node names the client reads stay exactly as they are: `client/src/render/landmarkView.ts` splits the wheel and pods by name, read how before you touch them.
3. **Pinnacles** (`palace_pinnacle()` and `PINNACLE_SHAPE` in `landmarkView.ts`): pinnacles twice as thick as today in x and z, same height. Decide whether to change the model or the instance scale; change one, not both.
4. **Palace turrets** (`client/src/render/landmarkView.ts`, `client/src/render/landmarks.ts`): along the river front of the Palace of Westminster estate only, one `palace_pinnacle` instance at 3× the new pinnacle scale every 30 to 40 m.
   - "River front" = roofline points of restyled, non-hidden estate buildings whose outward edge faces the through-river and lies within 60 m of it. Write this as a pure exported function in `landmarks.ts` (inputs: footprint ring, river polygon, spacing; output: `Vec2[]`), so a test can see it. Reuse `roofline` and helpers from `client/src/render/cityMath.ts`; do not copy them.
   - Same spacing on every profile: turrets are few (expect 6 to 12) and carry the silhouette.
   - A building with no edge facing the river gets none. A city with no through-river gets none.

## Limits

- Each model at most 15,000 triangles and at most 2,000 more than it has today. Record before and after per model (`npm run art:check` prints them, or count in the script).
- No new materials or textures; palette keys from `PALETTE` only.
- Origin and axes of every model stay as they are (base centre at the origin, +Z up in Blender). Check a placed capture: a tower that moved or turned is a failure.
- Nothing on faces the camera cannot see (undersides, inside the shaft).

## Tests

- River-front function: a building with one edge facing the river gets points only on that edge at the given spacing; a building far from the river gets none; an empty river polygon gets none; spacing longer than the edge gets one point.
- `landmarkView` or `planLandmarks` tests that pin `PINNACLE_SHAPE`, model names or counts: run `timeout 600 npx vitest run --project client client/src/render/landmarks.test.ts client/src/render/cityGeometry.test.ts client/src/render/buildings/exposure.test.ts` and keep them green.
- No test for mesh triangle numbers beyond what `art:check` enforces.

## Fence

`tools/art/landmarks.py`, `client/public/models/{elizabeth_tower,london_eye,palace_pinnacle}.glb`, `client/src/render/landmarkView.ts`, `client/src/render/landmarks.ts`, `client/src/render/landmarks.test.ts`, a new `client/src/render/landmarkView.test.ts` if needed, `docs/art/fidelity/phase6/` (captures). `npm run art:landmarks` rewrites every landmark glb: commit only the three named ones and restore the others with `git checkout -- <path>` unless their bytes are identical.

## Done check

The common one, plus `timeout 600 npm run art:landmarks`, `timeout 600 npm run art:check`, a contact sheet of the three models (look at it), and one capture on the box from a road where the tower is visible (commit it per the capture rules). In the report give triangles before and after per model and the turret count in `london` and `london-westminster`.
