# cp-fix-net: review fixes, prediction / interpolation / input queue

Read `cp-common.md` first. Base SHA: see dispatch message. Findings with full detail: `docs/superpowers/ledger/briefs/cp-review.md` (read the S2s and the prediction S3s). Design the fixes yourself; the server stays authoritative; keep every hunk small.

Fix:

1. **S2 lift mismatch** (`client/src/net/prediction.ts:166` vs `server/src/game/traffic.ts:194` `hit()`): client skips lifted traffic, server collides with it. Make both sides use the same rule from one shared constant in `shared/src/constants.ts` `TRAFFIC_CONTACT_BODY` (e.g. `airborne: 1.2` — no collision when the knocked car's lift exceeds it), on the server in `hit()`/`collide()` and on the client in prediction.
2. **S2 knock state mismatch** (`prediction.ts:163-181` vs `traffic.ts:198-205`): a car the server is knocking (sliding, lift 0) is a 1000-mass wall on the client. Send the knocked state in the traffic snapshot (extend `TrafficTuple` in `shared/src/protocol.ts` with an optional knocked flag, set in `traffic.ts` `snapshot()`, decoded on the client), and have prediction use the knocked body for those cars. Keep the 1 s local knock memory only for cars the client itself knocked and the server has not yet reported. Update Protocol.md.
3. **S2 extrapolation velocity** (`interpolation.ts:68-76`): derive velocity from snapshot server tick/time stamps, not arrival time; never from two samples closer than one tick; clamp the speed to something physical. Test: a burst of two snapshots 1 ms apart does not fling the entity.
4. **S2 input backlog never drains** (`server/src/game/inputQueue.ts:28-38`): a standing backlog (queue length above a small target, e.g. 2, for several consecutive ticks) gets one extra step per tick until it is back at the target; keep "steps never outnumber ticks over a window" in a bounded form so a fast-sending client cannot speed up (cap catch-up to the backlog that built while the client was not ahead of the clock — explain your rule). Tests for the drain and for the anti-speedhack bound.
5. **S3 effect timers** (`prediction.ts:150`): make client and server advance effect timers the same way per simulated input step (or per tick on both) and fix the Client.md "identically" claim to match the code.
6. **S3 `prediction.ts:225`**: a newly seen traffic car must take the ground height nearest its snapshot height, not the top surface.
7. **Docs:** Client.md server-parity claims for contact must be backed by code after these fixes.

Measure with a temporary probe as cp-inputs did (real Simulation + predictor, 120 ms RTT, jitter 0–30 ms, plus a 30 s run with a 20 ms constant client clock drift and one with a server tick stall): report corrections before/after; delete the probe.

Fence: `client/src/net/*` (+tests), `server/src/game/inputQueue.ts` + its tests in `simulation.test.ts`, `server/src/game/traffic.ts` only `hit()` lift check and `snapshot()`, `server/src/game/simulation.ts` only `collide()` lift check and effect-timer stepping in `drive()`, `shared/src/constants.ts` `TRAFFIC_CONTACT_BODY`, `shared/src/protocol.ts` `TrafficTuple`, client snapshot decode, docs Client.md / Protocol.md / Server.md input and contact sections. Another worker edits `nearestAhead`/`cabOnLane` in traffic.ts and the `traffic.step` call in simulation.ts. Break each fix once and report which test went red.
