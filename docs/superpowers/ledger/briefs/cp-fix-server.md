# cp-fix-server: review fixes, server traffic and customers

Read `cp-common.md` first. Base SHA: see dispatch message. No browser needed. Findings with full detail: `docs/superpowers/ledger/briefs/cp-review.md`; probe script used by the reviewer: `/private/tmp/claude-501/-Users-mswiszcz-Labs-Taxiworld/776b78a5-2e5f-47c2-9fc0-a61668d3c446/scratchpad/cp/probe.ts`.

Fix, in order:

1. **S1 `server/src/game/traffic.ts:490-509` cabOnLane.** A cab behind or beside a car is counted as a leader on the next lane at gap = remaining, so traffic stops dead 8 m before every lane end when a cab follows it. Rule: a cab is a leader only if its projection onto the lane polyline is unclamped (strictly inside the lane, 0 < along < lane length) and its true distance to the polyline (the `distance` that `directedAlong` returns, measured from the follower's driving line offset) is ≤ `cabLateral`. On the current lane it must also be ahead of the follower (along > car.along). Tests: "ignores a cab following behind" (car keeps cruise speed through a lane end with a cab 25 m behind — reproduce the reviewer's probe), "ignores a cab beside the lane end". Existing cab-leader tests stay green.
2. **S3 `simulation.ts:430`.** Pass only solid cabs (not benched, not held — use the same predicate `collide()` uses) to `traffic.step`. Test: traffic does not brake for a benched cab.
3. **S3 `customers.ts:303`.** A customer reserved for the seeker itself counts as interested in view (so no extra spawn). Test.
4. **S3 `traffic.ts:479`.** No per-car `cabs.filter` allocation per tick: filter reachable cabs inline in the loop.
5. **Docs:** `docs/architecture/Server.md` traffic-spacing claim "1.8 m of driving line" — make it match the code after fix 1.

Fence: `server/src/game/traffic.ts` (only `nearestAhead`, `cabOnLane`, `cabSpeed` and helpers; another worker edits `hit()` and `snapshot()`), `traffic.test.ts`, `server/src/game/simulation.ts` (only the `traffic.step` call), `server/src/game/customers.ts` + test, `docs/architecture/Server.md` spacing paragraph. Break each fix once and report which test went red.
