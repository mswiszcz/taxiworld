# F1 — review fixes

Read `docs/superpowers/ledger/briefs/ca-common.md` first and follow it. Worktree `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/ca-F1`, branch `feat/ca-F1`, base SHA in your message. The ledger's Contract is still binding except where this list changes it.

The review of `9582b34a` found the following. Do all of them, in this order, one commit per numbered item or one commit for all.

## 1. Fast off-centre head-ons slip past (S1)

`shared/src/physics.ts` `carContact` / `resolveCarPair`. The capsule's end cap is short along the direction of travel when the two centre lines are offset sideways. When two cars close more than that in one tick, the first tick that sees the contact is already side by side: the normal points sideways, the impulse is about 0, nothing is knocked and the cab hops 0.2 to 1 m sideways and drives on.

Reproduction (30 Hz): traffic at `(0, 0)` heading 0 with `vx = 12`; cab at `(12, 1.5)` heading π with `vx = −40`. Expected a knock; today the cab passes. Also seen at offset 1.0 m with 62 m/s closing, and at offset 1.8 m with 40 m/s closing in 2 of 4 tick phases.

Required behaviour:

- `resolveCarPair(a, aSpec, b, bSpec, dt = TICK_DT)`. When the pair touches now and did not touch one `dt` earlier (both cars moved back by their own velocity × `dt`), the contact is resolved at the moment of first touch: find that moment (a bounded bisection between `−dt` and 0 is enough, at most 8 steps), move both cars back to their positions at that moment, and apply the push and the impulse with the normal of that pose.
- When the pair already touched one `dt` earlier, or either check is not applicable, the behaviour is exactly today's.
- The z gate stays first. `heading` is still never changed.
- Server and predictor both get it through the shared function. Check every caller passes states whose `vx, vy` are the real velocities of that step (the trial copies in `Traffic.hit` and `meetTraffic` are; the heavy-body call uses `{ ...car.state }` and `other`).

Another approach is fine if these tests hold:

- for sideways offsets 0, 0.5, 1.0, 1.5, 1.8 m, closing speeds 20, 40 and 62 m/s, and four tick phases each (start distance shifted by a quarter of one tick's travel), a head-on through the server's `Traffic.hit` always knocks the car, and the cab never ends on the far side of the car;
- the same matrix through `CarPredictor` always reports one contact with `knocked: true`;
- a slow side-by-side squeeze (two cars closing sideways at 1 m/s) resolves as today;
- every existing test stays green without changes to what it asserts.

## 2. Cheap reject in `carContact` (S2, tick cost)

At the top of `carContact`: return `null` when `|b.x − a.x|` or `|b.y − a.y|` is at least `aRadius + bRadius + slack`. No trigonometry before it. A micro-benchmark of 120 cabs × 463 cars per tick measured 6.7 ms for the capsule against 2.5 ms for the old circle; the reject alone costs 0.27 ms. Run `npm_config_cache=$TMPDIR/npm-cache timeout 600 npm run bench -w server` before and after this item and report tick mean and p95 both times.

## 3. Traffic heading moves with the lead (S2)

The predictor moves a traffic car's position forward by `velocity × ahead` but keeps the snapshot heading. A knocked car spinning at 3 to 14 rad/s is 0.4 to 2 rad off, so its capsule ends are 0.5 to 1.2 m from where the server has them.

- `TrafficBody` gains `turn: number` (rad/s): the wrapped heading change over the seconds between the two snapshots; 0 for a new or teleported car (the same condition as the velocity).
- `meetTraffic` uses `car.heading + car.turn × ahead`.
- `TrafficLead.follow` aims the led heading at `body.heading + body.turn × ahead`.
- Tests: `TrafficTrack` reports the turn rate of a turning car and 0 for a new one; a predictor contact against a car that turns differs from the unturned case (pick a geometry where the turned capsule touches and the unturned one does not); `TrafficLead` draws the turned heading inside the near ring.

## 4. A mispredicted knock flies for a full second (S3)

`client/src/net/trafficLead.ts`: a flight ends only on the server's flag, after `TRAFFIC_CONTACT.memory`, or when the id is gone. If the server never knocks the car it flies up to about 40 m and glides back.

- `CarPredictor` gains `get knockedCars(): ReadonlySet<number>` (or a `ReadonlyMap` view): the ids in its current `knocked` timeline.
- `LeadFrame` gains `knocked: ReadonlySet<number>` (use a structural type that the predictor's getter satisfies); `Match.render` passes `predictor.knockedCars` (empty set without a predictor).
- A flight also ends, with the usual handover, when its id is in `bodies`, that body is not `knocked`, and the id is no longer in `frame.knocked`.
- Tests: a flight whose id leaves `knocked` while the body is not knocked hands over within `handover`; a flight whose id is still in `knocked` keeps flying; the existing end conditions still hold.

## 5. Contact point of side-by-side cars (S3)

In the parallel-axes case `closestOnAxes` picks the tail of the overlap, so sparks and the comic word for two cars exactly side by side appear at the rear corner (`x = −1.19`). For parallel axes that overlap along their length, take the middle of the overlapping stretch. Test: two radius-2.2 cars side by side at `y = 0` and `y = 1.8`, both heading 0, same `x`: the contact point is `(0, 0.9)`; with `b` shifted 1 m forward it is `(0.5, 0.9)`.

## 6. Tests

- Remove the two `flungVelocity` tests that pin the tuning values (1.9 and 45) and replace them with behaviour: a bigger kick is scaled up more than a smaller one; the result never exceeds `TRAFFIC_FLING.maxSpeed`.
- "keeps an empty list empty" passes with its rule removed: make it fail when `reconcile` clears or adds contacts, or delete it if another test already covers that.
- Parity: one test that runs the same cab and the same lane car (different headings, a corner hit) through the server's `Traffic.hit` and through `CarPredictor` with the car's state as the traffic body, and compares the cab's position and velocity after the step. Put it where both can be imported without a new dependency; if that is not possible, say why and skip it.

## 7. Leftover

`BUMP_CLOSING` in `client/src/render/vfx/comicWords.ts` is exported but only used in its file: remove the `export`.

## Not to do

Recorded decisions, leave them: Close Shave stays on centre distance; drawn traffic may lead the cab by up to one tick; a server knock the predictor did not predict gives no own-cab feedback; `resolveCarPair` keeps returning a boolean.

## Fence

`shared/src/physics.ts`, `shared/src/physics.test.ts`, `server/src/game/traffic.ts` (only if a caller must pass `dt`), `server/src/game/traffic.test.ts`, `server/src/game/simulation.test.ts`, `client/src/net/prediction.ts`, `client/src/net/prediction.test.ts`, `client/src/net/trafficLead.ts`, `client/src/net/trafficLead.test.ts`, `client/src/play/match.ts` (the one `knocked` argument), `client/src/render/vfx/comicWords.ts` (item 7). Any other file only to keep `tsc` green after `TrafficBody` gained `turn`, listed in the report.

## Done check

```sh
npm_config_cache=$TMPDIR/npm-cache npx vitest run --project shared --project server shared/src/physics.test.ts server/src/game
npm_config_cache=$TMPDIR/npm-cache npx vitest run --project client client/src/net client/src/play client/src/render/vfx
npm_config_cache=$TMPDIR/npm-cache npm run typecheck
npm_config_cache=$TMPDIR/npm-cache npx eslint shared/src server/src/game client/src/net client/src/play client/src/render/vfx
npm_config_cache=$TMPDIR/npm-cache npx prettier --check shared/src server/src/game client/src/net client/src/play client/src/render/vfx
```

Fix until all pass, at most 3 attempts each. After the tests pass, break each new rule once (sweep, reject, turn in `meetTraffic`, turn in `TrafficLead`, the new flight end, the parallel midpoint) and paste which test went red.

## Report

The common template, plus the bench numbers before and after item 2, and for item 1 the approach you took.
