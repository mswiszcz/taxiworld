# T1 — Traffic cars from the pack (Opus)

Read `docs/superpowers/ledger/briefs/pk-common.md` first and follow it.

**Workspace:** `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/pk-traffic`, branch `pk/traffic`, base SHA given in your dispatch message.

## Goal

The five generic traffic cars become pack cars, tinted per car at runtime as today. The black cab and the red bus stay ours.

| Variant (unchanged name) | Pack source (`FBX/Individual Assets/Vehicle/Land/`) |
| ------------------------ | --------------------------------------------------- |
| `sedan`                  | `SM_Vehicle_Land_Sedan_01.fbx`                      |
| `hatchback`              | `SM_Vehicle_Land_Hatchback.fbx`                     |
| `van`                    | `SM_Vehicle_Land_Van.fbx`                           |
| `estate`                 | `SM_Vehicle_Land_SUV.fbx`                           |
| `compact`                | `SM_Vehicle_Land_Sedan_EV.fbx`                      |

## Read first

- `tools/art/vehicles.py` — `car()` and `shared_wheels()` (about lines 1125–1170) for the frame, root/child naming (`{name}_body`, `{name}_wheel_{fl,fr,rl,rr}`, front wheels under `{name}_steer_f{l,r}` empties), and `build()` (about 1375–1396) for the export.
- `tools/art/common.py` — `export` (`texcoords=True`), `bake_vertex_ao`.
- `client/src/render/models/traffic.ts`, `client/src/render/models/tint.ts` (`bakeTinted`, `createTintMaterial`, `tinted()`, light boosts), `client/src/render/worldView.ts` around 330–350 and 765–790 (per-variant InstancedMesh layers, shared wheel layer, `pushMatrix` with the per-instance colour), `client/src/render/models/library.ts` (model names), `client/src/play/levelScene.ts` and `client/src/play/preloader.ts` (how the vehicle atlas reaches the world).
- `shared/` — search for any per-variant traffic size, collision shape or capsule. Pack cars are true scale (sedan 4.84 × 1.84 m); if the game holds per-variant dimensions, scale each pack car uniformly so its length matches the existing variant within 5 %, and report the factors.

## Blender: new script `tools/art/pack_traffic.py` → `client/public/models/traffic_pack.glb`

Per car, one root empty named by the variant, in the same frame and orientation as `vehicles.py` cars:

1. Import the FBX, relink textures (see common). Apply transforms; ground the wheels' lowest point at z = 0.
2. Delete the steering wheel. Merge doors, door glass, trunk and plates into `{name}_body`.
3. **Windows are dark and opaque (user decision):** every glass face gets material `interior` with its UVs moved onto a pure-white texel area of the atlas (the client multiplies the atlas; `interior` is recoloured to `CAB_INTERIOR`). Then delete every face that cannot be seen from outside with the glass treated as opaque (seats, dashboard, inner door panels, inner roof). Choose the method (e.g. ray casts from a sphere of outside directions); prove it with renders.
4. **Paint:** the body paint is the atlas swatch that covers the largest exterior area of the body. Its faces get material `paint_body` and their UVs move to the same white texel area, so the client's per-instance tint shows the colour (`tinted()` keys on the `paint` prefix and forces the vertex colour white).
5. **Lights:** faces whose UV centre lands on a non-black texel of `T_SimpligonUniverse_03_Emissive.png` get `light_head` (front half) or `light_brake` (rear half).
6. Everything else: one material (name it `body`), UVs unchanged except nudged off swatch edges (pitfall in common).
7. Wheels: `{name}_wheel_{fl,fr,rl,rr}`, front ones parented to `{name}_steer_f{l,r}` empties at the wheel centres, as in `shared_wheels()`. Simplify each wheel to ≤ 160 tris while keeping a round silhouette.
8. Per root ≤ 5,000 tris (family `pack traffic` in `budgets.json`, already on your base: wheels nodes, materials `paint_*`, `interior`, `light_head`, `light_brake`, attributes `uv`, `_ao`). Decimate the body only where the chase camera cannot tell.
9. `bake_vertex_ao(roots)`, then `export(roots, "traffic_pack.glb", texcoords=True)`.

Atlas: encode `T_SimpligonUniverse_03_A.png` to `client/public/textures/pack_vehicles-1024.ktx2` and `-512.ktx2` (common).

`vehicles.py`: remove the five generic cars from `TRAFFIC` and from the vehicle atlas side marks if they become unused; `traffic.glb` keeps `blackcab` and `bus`. Re-run its build only for what changed and check `traffic.glb` still passes `art:check`. If removing them forces a change to the vehicle atlas layout or to unrelated outputs (cab GLBs), stop and report instead.

## Client

- `library.ts`: load `traffic_pack` too.
- `traffic.ts`: a variant's node comes from `traffic_pack` for the five pack cars and from `traffic` for `blackcab` and `bus`. Keep `TRAFFIC_VARIANTS` and `trafficLook` as they are.
- `worldView.ts`: pack-car layers use `createTintMaterial(packVehiclesAtlas)` from `loadPackAtlas("vehicles", quality)`; blackcab and bus keep the current material. Pack cars need their own wheel layer (the shared wheel layer is cut from `sedan`, which is now a pack car with a different wheel: decide which source the black cab and bus wheels use and keep them looking as now).
- Thread the pack atlas the way the vehicle atlas is threaded (`levelScene.ts`, `preloader.ts`, dev camera in `client/src/dev/camera.ts` and `cameraActors.ts`).
- Tests: update `models/traffic.test.ts` / `models/testTraffic.ts` fixtures for the two-file split; one test that a pack variant resolves from `traffic_pack` and `blackcab` from `traffic`; one test that pack layers get the pack atlas and the black cab layer does not. No tests of the GLB content beyond `art:check`.

## Fence

`tools/art/pack_traffic.py` (new), `tools/art/vehicles.py`, `client/public/models/traffic.glb`, `client/public/models/traffic_pack.glb`, `client/public/textures/pack_vehicles-*.ktx2`, `client/public/textures/vehicles-*.ktx2` only if `vehicles.py` rewrites them, `client/src/render/models/{traffic,library,tint}.ts` and their tests, `client/src/render/worldView.ts`, `client/src/play/{levelScene,preloader}.ts`, `client/src/dev/{camera,cameraActors}.ts`, `shared/**` only for per-variant traffic dimensions. Not `budgets.json`, not `package.json`, not docs (the lead does those). Tell the lead the Blender command for a `package.json` script.

## Done check

```sh
timeout 600 npm run art:check
timeout 600 npx vitest run --project client client/src/render/models client/src/render/worldView client/src/render/packAtlas
timeout 600 npm run typecheck
timeout 600 npx eslint <every file you touched>
```

Visual: Blender renders of all five pack cars, front/back/side, painted with two different tint colours; then one in-game capture with traffic in view (dev camera preset `traffic` if it exists). Report tris per root, bytes of both GLBs and both KTX2 files.
