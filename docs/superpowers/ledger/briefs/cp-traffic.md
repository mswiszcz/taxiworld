# cp-traffic: traffic never drawn inside the player cab

Read `cp-common.md` first. Base SHA: see dispatch message. Ports: server 3154, client 5254.

## Problem

Traffic cars visibly overlap the player cab. Recon (`docs/superpowers/ledger/cab-polish.md` findings):

- `client/src/net/prediction.ts:108-113` predicts the cab with `stepCar` only (walls/props); traffic exists only on the server (`simulation.ts:724 collide()`, `traffic.ts:180 hit()`), so locally the cab drives ~RTT into a car before reconcile (`prediction.ts:74`, `CORRECTION_RATE` 10) snaps it back.
- `client/src/play/match.ts:904-906` draws traffic at now − `INTERPOLATION_DELAY_MS` (100, `interpolation.ts:15`) while the cab is predicted ahead → traffic drawn 2–3 m behind its server position; rear-ending a car shows it inside the cab even after the server separated them.
- `interpolation.ts:47` holds the last frame when snapshots are late (no extrapolation) → freeze then jump.
- Collision is circle vs circle radius 2.2 (`shared/src/physics.ts:582-593`); heights differing > 1.2 skip collision (:588) while traffic z comes from lane points and the cab's from the physics ground.

## Goal

From the chase camera a traffic car never appears inside the player cab: bumping, rear-ending, side-swiping, at low and high speed, with 100 ms+ RTT. The server stays authoritative for knocks (another worker, cp-knock, changes knock strength in `server/src/game/traffic.ts`; don't touch server files).

## Design is yours; the lead's suggestion

- Local blocking: give the predictor the traffic poses extrapolated to predicted time and resolve the cab against them as immovable bodies (cab moves, traffic doesn't), so the predicted cab stops/slides where the server will put it. Knocks stay server-side. Measure correction size before/after.
- Draw-time separation: push each drawn traffic pose out of the cab's drawn footprint along the line between centres, fading the push over 3–4 m so nothing pops; skip cars with lift (knocked, in the air).
- Extrapolate traffic from snapshot velocity up to ~100 ms when the buffer runs dry instead of freezing.
- Decide whether the radius/height check in `physics.ts` needs a change; if it does, keep it to that function, tell me, and keep shared tests green (another worker edits `bridgeSpans` in the same file).

## Tests

Behaviour tests for each rule you add (prediction blocks against a parked car; drawn traffic never inside the cab footprint; extrapolation past the last snapshot within the cap). ≤ 40-char names, contexts start with when/with/without. After they pass, break each rule once and report which test went red.

## Visual check (required)

Live game against your own server, add artificial latency if you can (e.g. a dev-only delay on the client socket, removed before commit): rear-end a car, side-swipe one, push against one at low speed. Screenshots from the chase camera. Measure and report the max overlap you saw before/after (log the distance between the drawn cab and drawn traffic per frame in a temporary probe).

## Fence

`client/src/net/prediction.ts`, `client/src/net/interpolation.ts` (+ tests), `client/src/play/match.ts` (traffic sampling/drawing and feeding traffic to prediction), `client/src/render/worldView.ts` `drawTraffic` only (another worker edits `drawCrowd`/`drawCustomers`), `shared/src/physics.ts` collision helpers only if needed (not `bridgeSpans`). Docs: `docs/architecture/Client.md` prediction/interpolation sections, `docs/architecture/Protocol.md` if timing statements change.
