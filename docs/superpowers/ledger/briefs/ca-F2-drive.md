# F2 — fixes from the drive on the box

Read `docs/superpowers/ledger/briefs/ca-common.md` first and follow it. Worktree `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/ca-F2`, branch `feat/ca-F2`, base SHA in your message.

Since your T2 commit the base gained: feedback from predictor contacts (`Match.showTrafficHit`, `trafficBump` in `client/src/render/vfx/comicWords.ts`), and a review fix round (`firstCarContact` and a swept `resolveCarPair` in shared physics; `TrafficBody.turn`; `CarPredictor.knockedCars`; `LeadFrame.knocked`; a flight also ends when the predictor drops the knock). Read `git log --oneline -8` and the changed files before you start.

A drive in the real game (London, remote box, read-only probe, 150 s) confirmed the three fixes and found the following.

## 1. One collision, several bumps

Ramming a car that the server already marks as knocked fired a bump (sound, jolt, sparks, comic word) on every physics step until the closing speed fell under 3 m/s: 2 to 4 bumps in about 100 ms, seen 3 times. Cause: the `car.knocked` branch of `CarPredictor.meetTraffic` pushes the cab back each step and reports a contact each step, and `Match.showTrafficHit` turns every contact with `closing ≥ 3` into a bump. Also, 115 steps of slow grinding gave one stray bump when closing spiked to 3.16 m/s.

Required: the own cab against one traffic car gives one bump per touching episode, as `BumpWatch` does for other pairs ("already touching" pairs are skipped until they separate).

- New pure class next to `trafficBump` in `client/src/render/vfx/comicWords.ts`:

  ```ts
  export class TrafficHits {
    update(contacts: readonly TrafficContact[], source: number, out: Bump[]): Bump[];
    clear(): void;
  }
  ```

  `update` is called once per predictor step with that step's `contacts`. It clears `out`, then for each contact whose `id` was not in the previous step's contacts and whose `closing ≥ BUMP_CLOSING` pushes `trafficBump(contact, source)`. An id counts as touching for the next step whatever its closing speed. Returns `out`.

- `Match.stepPrediction` calls it once per step in place of the loop over `predictor.contacts`; `showTrafficHit` takes the `Bump`. `clear()` runs where `trafficLead.clear()` runs. Keep the logic out of `match.ts`.
- Tests: a contact on three consecutive steps with closing 12, 9, 6 gives one bump; a contact, one empty step, a contact gives two; a first contact at closing 2 then 5 on the next step gives none; two different cars in one step give two; `clear()` forgets the touching set.

## 2. Stopping traffic slides backwards

Cars that were never hit sometimes slide back 0.4 to 1.1 m when they stop (six times in 150 s; for example 11 m/s to 0, then about 0.8 m backwards). The led pose is `snapshot position + velocity × lead` with the velocity of the last two snapshots, so it overshoots a braking car, and the correction is larger than `HOLD_DISTANCE`.

The predictor collides against the same linear guess (`meetTraffic`: `car.x + car.vx × ahead`), so the collision position overshoots a braking car too. Fix both with one rule:

- `TrafficBody` gains `slowing: number` (m/s², at least 0): how fast the car's speed fell between the last two snapshots (previous speed − speed, over the seconds between them); 0 for a new or teleported car, 0 when the previous observation had no velocity, 0 when the car is not slowing. `TrafficTrack` has to remember the previous speed.
- One exported pure function in `client/src/net/prediction.ts`, used by `meetTraffic` and by `TrafficLead.follow` (no second copy of the formula):

  ```ts
  export function trafficAhead(
    car: Pick<TrafficBody, "x" | "y" | "vx" | "vy" | "slowing">,
    ahead: number,
  ): { x: number; y: number };
  ```

  With speed `v` and `slowing = a`: travel time `t = a > 0 ? min(ahead, v / a) : ahead`, distance `v × t − a × t² / 2`, along the direction of `(vx, vy)`. With `v = 0` the position is unchanged. Knocked cars use it too.

- Read `server/src/game/traffic.ts` `nextSpeed` and the constants it uses to find how hard lane cars really brake, and use those rates in the tests.
- Tests (in `trafficLead.test.ts`, 60 frames per second, snapshots every 2 ticks, the sawtooth lead of S1 around 0.2 s): a car inside the near ring braking from 11 m/s to a stop at the server's hardest braking rate and at half of it: the drawn car never moves backwards by more than 0.1 m in total, and 0.5 s after the true stop the drawn position is within 0.15 m of the true one. S1, S2, S3 and S4 still hold unchanged. Predictor: a braking car is met where it will be (a geometry where the linear guess would touch and the braking guess does not).
- If the hardest braking still breaks the 0.1 m bound, report the numbers and what would be needed; do not loosen the bound.

## 3. A knocked car jumps back in its last frame

A knocked car jumped back about 1.5 m in its last frame before it disappeared (it respawns elsewhere after a knock times out). Find the cause. If it is in `TrafficLead` (a flight, handover or led pose dropped one frame before the id leaves), fix it and add a test. If it is the server's respawn teleport arriving in the delayed pose first, say so and leave it.

## Fence

`client/src/net/prediction.ts`, `client/src/net/prediction.test.ts`, `client/src/net/trafficLead.ts`, `client/src/net/trafficLead.test.ts`, `client/src/render/vfx/comicWords.ts`, `client/src/render/vfx/comicWords.test.ts`, `client/src/play/match.ts` (`stepPrediction`, `showTrafficHit`, the clear call, one field). Any other file only to keep `tsc` green after `TrafficBody` gained `slowing` (test helpers that build a `TrafficBody`, including `server/src/game/traffic.test.ts` if its parity test builds one), listed in the report. Not yours: shared, server source, docs.

## Done check

```sh
npm_config_cache=$TMPDIR/npm-cache npx vitest run --project client client/src/net client/src/play client/src/render/vfx client/src/render/trafficBrake.test.ts
npm_config_cache=$TMPDIR/npm-cache npx vitest run --project server server/src/game/traffic.test.ts
npm_config_cache=$TMPDIR/npm-cache npm run typecheck
npm_config_cache=$TMPDIR/npm-cache npx eslint client/src/net client/src/play client/src/render/vfx server/src/game
npm_config_cache=$TMPDIR/npm-cache npx prettier --check client/src/net client/src/play client/src/render/vfx server/src/game
```

Fix until all pass, at most 3 attempts each. After the tests pass, break each new rule once (touching memory, closing threshold on first contact, `slowing` in `trafficAhead`, `trafficAhead` in `meetTraffic`, `trafficAhead` in `TrafficLead`) and paste which test went red.

## Report

The common template, plus: the server's braking rates you found, the measured backward travel and final error for both braking tests, and the cause of item 3.
