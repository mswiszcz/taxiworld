# T2 — draw near traffic at the own cab's time, predicted knock

Read `docs/superpowers/ledger/briefs/ca-common.md` first and follow it. Worktree `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/ca-T2`, branch `feat/ca-T2`.

## The defect

The own cab is drawn at predicted time (`Match.ownPose`, the predictor's latest tick). Traffic is drawn from `this.trafficBuffer.sample(now − 100 ms)` (`client/src/play/match.ts`, `render`). The predictor collides the cab with each traffic car at `snapshot position + velocity × ticks ahead` (`CarPredictor.meetTraffic`). So the drawn car is 200 to 350 ms behind the car that is hit: 2 to 4 m at traffic speed. The cab bounces off air head-on and sinks into the drawn car from behind, and a knocked car reacts 130 to 300 ms after the cab.

## Read first

- The ledger: root causes, Decisions, Contract (the predictor's `contacts`, `trafficBodies`, `TrafficBody.heading`, `TrafficContact` exist on your base).
- `client/src/net/prediction.ts`, `client/src/net/interpolation.ts` in full.
- `client/src/play/match.ts`: `onSnapshot` (about 540), the welcome handler that clears `trafficBuffer` (about 515), `stepPrediction` (about 1025), `render` (about 1056–1150), `ownPose`.
- `client/src/render/worldView.ts` `drawTraffic` (about 748) and `trackTraffic`; `client/src/render/crowdMood.ts` `trackMover`; `client/src/render/trafficBrake.ts`; `client/src/render/trafficWheels.ts`; `client/src/render/trafficClearance.ts`; `client/src/render/trafficPoses.ts`. All of these derive speed, braking, wheel spin and steer from the frame-to-frame change of the drawn pose, so the drawn pose must move smoothly.
- `docs/architecture/Client.md`: the module table (which folder is pure, which is glue) and "Prediction and reconciliation", "Interpolation".

## Fixed behaviour

New pure module `client/src/net/trafficLead.ts`:

```ts
export const TRAFFIC_LEAD = { near: 30, far: 60, handover: 0.2 } as const;

export interface LeadFrame<T extends Pose> {
  delayed: ReadonlyMap<number, T>;
  bodies: readonly TrafficBody[];
  own: Pick<Pose, "x" | "y"> | undefined;
  lead: number;
  dt: number;
}

export class TrafficLead<T extends Pose> {
  knock(contact: TrafficContact): void;
  update(frame: LeadFrame<T>): ReadonlyMap<number, T>;
  clear(): void;
}
```

Rules:

1. The result has exactly the ids of `delayed`. Fields other than `x`, `y`, `heading` (lift in `z`, `deck`) come from `delayed` unchanged.
2. The led pose of a car is `body.x + body.vx × lead`, `body.y + body.vy × lead`, heading `body.heading`, with `lead` clamped to `[0, TRAFFIC_CONTACT.lead]`.
3. Weight `w` is 1 when the car is within `near` metres of `own`, 0 beyond `far`, linear between. The drawn pose is the delayed pose moved toward the led pose by `w` (heading by the shortest angle).
4. No `own`, or an id with no body: the delayed pose.
5. `knock(contact)` (only called with `contact.knocked === true`) starts a flight for `contact.id` at `contact.after` position, moving at `contact.after` velocity. While the flight lasts the car is drawn at the flight position whatever its distance; its heading stays what was last drawn.
6. A flight ends when the body of that id reports `knocked: true`, when `TRAFFIC_CONTACT.memory` seconds have passed, or when the id is gone from `bodies` or `delayed`. After it ends the drawn position goes over to rule 3's result within `handover` seconds without a jump.
7. A second `knock` for an id in flight restarts the flight from the new contact.
8. `clear()` forgets everything.

`Match` wiring (glue only, no logic in `match.ts`):

- `stepPrediction`, right after `predictor.applyInput`: for each of `predictor.contacts` with `knocked`, call `trafficLead.knock(contact)`.
- `render`: the `traffic` map every consumer gets is `trafficLead.update({ delayed: trafficBuffer.sample(renderTime), bodies: predictor?.trafficBodies ?? [], own: predictor?.state, lead: predictor.pendingCount × TICK_DT + this.accumulator, dt })`.
- Wherever `trafficBuffer.clear()` runs, `trafficLead.clear()` runs too.

The own cab is drawn at the predictor's latest tick with no sub-tick interpolation, and the lead includes the accumulator so traffic moves every frame. The drawn car may therefore be up to one tick (`TICK_DT × speed`) ahead of the collision position. That is accepted.

## Internals are yours

How you keep the drawn pose smooth is your call (for example a filter on the offset between the delayed and the led pose). These must hold, as tests:

- S1. A car at a constant 11 m/s inside `near`, snapshots every 2 ticks, 60 frames per second, `lead` following a sawtooth (grows by `dt` per frame, drops by `2 × TICK_DT` when a snapshot arrives), with a one-tick jitter on some snapshots' arrival: every frame's drawn displacement is within 20 % of `11 × dt`, and the drawn position stays within 0.3 m of `true position at (latest snapshot time + lead)`.
- S2. The same car driving from 70 m to 20 m of `own`: every frame's drawn displacement is within 40 % of `11 × dt`.
- S3. A car braking from 11 m/s to 0 at 4 m/s² inside `near`: the drawn speed never rises between frames by more than 1 m/s and never goes backwards.
- S4. With the real `CarPredictor` and `TrafficTrack` (two cars on one line; simulate the server side as `prediction.test.ts` does, with snapshots delayed by 10 ms and by 80 ms each way): at the frame of the predictor's first contact, head-on and rear-end, the distance between the own pose and the drawn car is within 0.6 m of the true contact distance (`4.4` for two 2.2 m cars on one line). Before this task those numbers were 5.68 to 6.68 head-on and 2.11 to 0.54 rear-end.
- S5. After `knock`, the drawn car's velocity on the next frame is within 10 % of `contact.after` velocity; when the server's `knocked` flag arrives 250 ms later with the car 1 m away from the flight position, no frame moves the car more than 1.5× its speed × `dt`.
- S6. Rules 1, 4, 6 (each end condition), 7, 8.

Known hazard: on the first snapshot after a knock, `TrafficTrack` derives the car's velocity from a pre-knock and a post-knock position, so the led pose of a freshly knocked car is wrong for one snapshot. Rule 6's handover has to hide it.

If a rule cannot be met without breaking another, stop and report the numbers; do not weaken a threshold.

## Also check, and report

- Brake lights (`TrafficBrakes`), wheel spin and steer (`TrafficWheels`) and crowd threats read the drawn pose's frame delta. Feed your S1 and S3 pose sequences through `TrafficBrakes.update` in a test: no brake flag on the constant-speed car, a brake flag on the braking one.
- `clearance` (the visual shove in `drawTraffic`) stays. Say in the report whether it still fires in S4's head-on and rear-end runs just before contact (feed it the poses with the default footprints), and by how much.

## Tests not wanted

No test of `match.ts` wiring (there is no headless seam). No tests of constants.

After the tests pass, break each rule once (weight, lead clamp, flight start, each flight end, handover, clear) and paste which test went red.

## Fence

- `client/src/net/trafficLead.ts`, `client/src/net/trafficLead.test.ts` (new).
- `client/src/play/match.ts`: only the three wiring points above and one field. Do not touch `showBumps`, `smashersFrom` calls or anything about `feel`: another worker edits those lines in parallel.
- Not yours: `client/src/net/prediction.ts` (ask the lead if the contract is short of something), `client/src/render/*`, `client/src/play/cabFeel.ts`, `client/src/render/vfx/*`, server, shared, docs.

## Done check

```sh
npm_config_cache=$TMPDIR/npm-cache npx vitest run --project client client/src/net client/src/render/trafficBrake.test.ts client/src/render/trafficWheels.test.ts client/src/render/trafficClearance.test.ts
npm_config_cache=$TMPDIR/npm-cache npx tsc -p client --noEmit
npm_config_cache=$TMPDIR/npm-cache npx eslint client/src/net client/src/play/match.ts
npm_config_cache=$TMPDIR/npm-cache npx prettier --check client/src/net client/src/play/match.ts
```

Fix until all pass, at most 3 attempts each.

## Report

The common template, plus: the measured S4 numbers (head-on and rear-end, both latencies), the largest per-frame speed error in S1 and S2, and the `clearance` finding.
