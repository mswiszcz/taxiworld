# Task W: traffic wheels that spin and steer near the camera

Workspace: `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/tr-wheels`, branch `tr-wheels`. Your base SHA is in the dispatch message.

Read `docs/superpowers/ledger/briefs/tr-common.md` and `docs/superpowers/ledger/traffic-roster.md` first.

## Goal

Gap VC-25: traffic wheels are baked into the body mesh, never spin, and the front wheels never steer, so close traffic looks like it slides. Within a range of the camera, draw traffic wheels from one instanced layer that spins and steers. Beyond the range the baked wheels stay as they are. The target is low-end phones: the whole feature may cost exactly one draw call and no per-frame allocation.

Another worker is rebuilding the models in `traffic.glb` in parallel. The node contract in the ledger does not change, so build and test against the committed file and read wheel positions and sizes from the nodes, never from constants.

## Read first

- `client/src/render/models/traffic.ts` (variants, `trafficLook`, `trafficGeometry` :42).
- `client/src/render/models/tint.ts`: `tintMaterial` (:19, the shader with `tint`, `glow` and the per-instance brake attribute), `bakeTinted` (:63, merges every mesh of a root into one geometry).
- `client/src/render/instanceLayer.ts` (`create` :117, brake attribute :120, `pushMatrix` :85).
- `client/src/render/worldView.ts`: layer setup (:317–332), `drawTraffic` (:764–795), `trackTraffic` (:994).
- `client/src/render/trafficPoses.ts` (`place` :43), `client/src/render/trafficBrake.ts` (a pure per-car tracker fed from position deltas: the pattern to follow), `client/src/net/prediction.ts:227` (`TrafficTrack`).
- `client/src/render/models/car.ts:77–83` and `:554–635`: how the player cab spins and steers its wheels.
- `client/src/render/quality.ts` (profiles at :33, :49, :65).
- `client/src/render/contactShadows.ts` and `lampHalos.ts`, for how a per-frame instanced layer with a distance cut-off is written here.
- `docs/architecture/Client.md` sections on traffic and performance.

## Behaviour (fixed)

1. New `QualityProfile` field `trafficWheelRange` in metres: 40 on desktop, 40 on phone, 25 on low.
2. A traffic car whose distance to the camera is ≤ the range is "near". For a near car the body's baked wheels are not visible and four wheel instances are drawn in their place. For any other car nothing changes from today.
3. Hiding baked wheels costs no second geometry and no second layer: mark wheel vertices at bake time (a vertex attribute set from the `*_wheel_*` node ancestry) and collapse them in the vertex shader when a per-instance flag is set. You may pack the flag into the existing per-instance brake attribute or add one instanced attribute; choose the cheaper, and keep brake behaviour identical.
4. All near wheels of all seven variants are drawn by ONE `InstancedMesh` (one draw call) with the tint material, so vertex AO, fog and lighting match the body. Its geometry is one wheel taken from the model file and normalised; per instance it is scaled to that variant's wheel radius and width, read from the variant's wheel node. Left and right wheels face outward. The layer is sized for a fixed cap of instances (state the cap and why; cars past the cap keep baked wheels, nearest first).
5. Spin: wheel angle advances by `distance travelled / wheel radius`, signed by direction of travel along the car's heading. A stopped car's wheels do not turn. Angles stay bounded (wrap).
6. Steer: front wheels yaw by `atan(wheelbase × yaw rate / speed)`, clamped to ±0.55 rad, zero below 1 m/s, and smoothed so one noisy snapshot does not twitch the wheels (state the time constant). Wheelbase comes from the wheel nodes.
7. The motion input is what the client already tracks for traffic (position and heading over time). Do not change the protocol, `shared/` or `server/`.
8. A car that enters the range starts with zero steer and its tracked state; a car that leaves the snapshot has its wheel state dropped (no unbounded map growth). A knocked or lifted car's wheels follow the body matrix exactly, including pitch and roll from `TrafficPoses`.
9. Put the spin and steer maths in a pure module (for example `client/src/render/trafficWheels.ts`) with no three.js scene access, so tests can drive it. The module in `worldView.ts` only wires it.
10. No allocation per frame: reuse matrices, vectors and typed arrays.
11. Shadows: the wheel layer does not cast shadows (the baked wheels in the body already do where shadows are on; a collapsed wheel loses a sliver of shadow, which is accepted).

## Tests (behaviour, not constants)

- Pure module: spin after a known distance at a known radius; reverse travel spins backwards; stopped car does not spin; steer sign for left and right turns; steer clamp; zero steer below 1 m/s; smoothing (one outlier sample moves the angle by less than a stated bound); departed ids are dropped; a returning id starts fresh.
- Near selection: car at range − 1 m is near, at range + 1 m is not; with more near cars than the cap, the nearest keep wheels.
- Bake: wheel vertices are marked for a root built from a small fixture hierarchy with `x_wheel_fl` style nodes, and body vertices are not.
- One test that the layer for all variants is a single mesh (draw-call rule), through the real setup code if it can run headless, as the existing `worldView.test.ts` does.
- Keep `traffic.test.ts`, `trafficBrake.test.ts`, `trafficPoses.test.ts`, `worldView.test.ts`, `skyReflection.test.ts` green.

## Fence

`client/src/render/models/traffic.ts`, `client/src/render/models/tint.ts`, `client/src/render/instanceLayer.ts`, `client/src/render/worldView.ts` (traffic parts only), `client/src/render/quality.ts`, new `client/src/render/trafficWheels.ts`, and tests next to those files. Any other caller of a signature you change (find them with `rg`) may be edited for that change only. No docs: a docs task follows. No model or texture files.

## Done check

```
timeout 600 npx vitest run --project client client/src/render
timeout 600 npm run typecheck
timeout 600 npm run lint
```

Then one look on the homelab box, following `docs/superpowers/ledger/briefs/remote-browser.md` (commit first; the stack runs a commit): open the dev camera traffic preset (`/dev/camera.html`, see `client/dev/` for the preset names; `traffic-zoom` is the close one), take two screenshots about half a second apart, and check in them that near wheels are present, sit in their arches, are not doubled with the baked ones, and that the console is clean. Read `window.__taxiworld.stats()` (or the dev camera's equivalent) for draw calls before and after your change on the same preset: the difference must be exactly +1. If the box is unreachable (exit 75), say so and skip the look; do not start a local browser.

## Report numbers

Draw calls before and after on the traffic preset; the instance cap; the steer time constant; which attribute carries the hide flag; screenshot paths.
