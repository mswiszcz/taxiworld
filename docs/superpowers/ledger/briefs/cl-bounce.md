# cl-bounce — traffic cars bounce when hit

Read `docs/superpowers/ledger/briefs/cl-common.md` first. Task `bounce`, ports 3164/5264.

## Problem (user)

7. "When hitting traffic cars, make them bouncy."

## Known (lead)

- `server/src/game/simulation.ts:749-779 collide()`; `:773` calls `resolveCarPair` against a COPY of the traffic car, so traffic never moves; the cab takes the whole impulse. `:846-847` resets the tip combo.
- `server/src/game/traffic.ts:12` `TRAFFIC_BODY` (radius 2.2, mass 1000); traffic steps along lanes (`step` `:110-129`), with following, gridlock and respawn logic. Snapshots send x, y, heading (check `shared/src/protocol.ts`). Client draws traffic in `client/src/render/trafficPoses.ts` (pitch/roll from terrain via TiltFollower) and `worldView.drawTraffic`.
- Client prediction runs `stepCar` only (`client/src/net/prediction.ts`).

## What to do

- A hit traffic car gets knocked: it takes its share of the impulse (arcade-exaggerated — a light car goes flying a bit, spins, a visible hop/bounce and a wobble on landing), slides with friction, then recovers: steers back onto its lane and carries on after ~2–3 s. The cab keeps arcade feel (it should not stop dead on a light tap; a head-on at speed still hurts). Knocked cars collide with walls (`resolveWalls`) and other cars, never leave the road into buildings, never fall through terrain/bridges.
- The bounce must be visible from the chase camera: if the hop/spin needs a protocol field (e.g. a knock timer or vertical offset), add it compactly and measure snapshot bytes before/after (bench in `server/bench` or the existing benchmark; the previous mean was 1794 B). Prefer deriving the hop on the client from a knock flag/time.
- Keep traffic gridlock/respawn rules working; a knocked car isn't respawned while recovering unless stuck > the existing limits.

## Tests (behaviour)

A hit moves the traffic car away along the impulse; it spins in proportion to the off-centre hit; it recovers to its lane within N s; knocked car blocked by walls; cab loses less speed than today on a glancing hit. Break each rule once.

## Fence

`server/src/game/traffic.ts`, the `collide()` hunk of `server/src/game/simulation.ts` (not customers, not bots' names), `shared/src/protocol.ts` (traffic fields only), `shared/src/physics.ts` (`resolveCarPair` only if needed), `client/src/render/trafficPoses.ts`, the `drawTraffic` hunk of `client/src/render/worldView.ts`, the traffic snapshot decode on the client, their tests, `docs/architecture/Server.md`/`Protocol.md`/`Terrain and Physics.md` traffic parts, `docs/architecture/Game Rules.md` traffic section.

Report per gm-common plus a 4+ frame screenshot sequence of a hit from the chase camera, snapshot bytes and tick time (benchmark) before/after.
