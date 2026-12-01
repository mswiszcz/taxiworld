# cw-traffic — more traffic that follows the slope

Read `docs/superpowers/ledger/briefs/cw-common.md` first. Task name `traffic`, ports 3152/5252, browser session `cw-traffic`.

## Problem (user)

4. "Add more traffic." 5. "Traffic should take elevation and road slope into consideration."

## Known (lead)

- Server: `server/src/game/traffic.ts` moves cars along `RoadNetwork` lanes (`server/src/game/roadNetwork.ts`); `place()` sets z (bridge → `groundHeight`, else `terrainHeight`) and yaw only. `TRAFFIC_CARS = 40` in `shared/src/constants.ts`. Snapshot `TrafficView` = id, x, y, heading (`shared/src/protocol.ts`).
- Client: `client/src/render/worldView.ts` `drawTraffic` places instances at `groundHeight` with yaw only (`InstanceLayer.push(x, z, -y, heading, scale, color)`), so cars stay level and their noses/tails dig into or float above slopes. Models: `client/src/render/models/traffic.ts`.
- Traffic ignores one-way roads (`Road.oneway`, base data) and drives both directions on one-way halves.

## What to do

1. **Slope**: traffic cars pitch and roll with the road surface (sample ground under front/back and left/right axles from the car footprint; smooth over time so they don't jitter on bumps); wheels sit on the surface on ramps, bridges and crests. Compute on the client unless you prove the server needs it. Extend `InstanceLayer` (or the traffic path) to take an orientation; keep one draw call per variant.
2. **Speed on slopes**: cars slow on steep climbs and before crests/sharp turns a little (simple, deterministic; server side).
3. **More traffic**: raise the count (scale per city by drivable lane length, e.g. one car per N metres, with a cap), measure server tick cost (`server/scripts/benchmark.ts` or a timing of `Traffic.step`) and snapshot size before/after, and client frame time on the high tier. State the chosen numbers with the measurements. Avoid cars spawning on top of each other or of a player; add simple spacing (a car slows behind a car ahead in the same lane/direction).
4. **One-way**: traffic on a `oneway` road only drives in its point order.

Don't change player or bot driving rules.

## Fence

`server/src/game/traffic.ts`, `server/src/game/roadNetwork.ts` (+ tests), the traffic count in `shared/src/constants.ts`, `TrafficView` in `shared/src/protocol.ts` only if proven needed, `client/src/render/worldView.ts` `drawTraffic` + its InstanceLayer support (`client/src/render/instances*.ts` or wherever `InstanceLayer` lives), `client/src/render/models/traffic.ts`, `docs/architecture/Server.md` §traffic, `docs/architecture/Client.md` §traffic, `docs/gdd/Game Design Document.md` traffic lines.

## Tests (behaviour)

Pitch/roll from a sloped ground function; one-way lanes never driven backwards; spacing keeps a gap; count scales with lane length and caps. Break each once.

## Report

Plus: tick cost and snapshot bytes before/after, chosen count per city, screenshots of traffic on a hill/ramp/bridge from the chase camera before/after.
