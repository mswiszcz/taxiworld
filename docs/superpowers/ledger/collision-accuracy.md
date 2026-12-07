---
title: Collision accuracy — ledger
tags:
  - ledger
status: done
updated: 2026-12-07
---

# Collision accuracy — ledger

User report (2026-12-07): collisions feel laggy, and the cab sometimes collides with traffic that is far away. Integration branch `feat/collision-accuracy`, worktree `.claude/worktrees/feat-collision-accuracy`, cut from `main` `6f9d0f5c`.

## Root causes (measured with a probe on the real client classes, 20 / 80 / 160 ms round trip)

1. Car against car is circle against circle, radius 2.2 m each, while the drawn cars are about 4.4 m × 2.0 m. A pass with 1.0 m of air between the bodies is a hit; anything under 2.4 m of side clearance is.
2. The own cab is drawn at predicted time. Traffic is drawn 100 ms behind the last snapshot, while the predictor collides against traffic moved forward to the input's server time. The drawn car is 200 to 350 ms (2 to 4 m) behind the car that is hit. Head-on the cab bounces 1.3 to 2.3 m early; rear-end it sinks 2.3 to 3.9 m into the drawn car. The drawn car reacts to a knock 130 to 300 ms after the cab.
3. Sound, jolt and sparks come from `BumpWatch` over the drawn poses, not from the predictor's contact: 30 to 100 ms late head-on, 70 to 130 ms early from behind.

## Decisions

- User: fix all three, in the order hitbox, drawn traffic, feedback.
- Lead: the car body for car-against-car contact is a capsule derived from the existing `radius`: half length = `radius`, half width = `CAR_WIDTH_SHARE × radius` with `CAR_WIDTH_SHARE = 0.46` (cabbie and traffic 2.2 → 1.01 m, tuk-tuk 1.5 → 0.69 m, limo 2.5 → 1.15 m). No new roster field. Walls, props, shore and pickups keep the circle `radius`.
- Lead: `resolveCarPair` keeps its signature. The contact normal is the line between the closest points of the two capsule axes. There is no rotation response.
- Lead: the Close Shave rule (`Simulation.observeTips`, centre distance ≤ both radii + 3 m, no touch) is unchanged. A clean side pass that used to be a crash now pays the tip.
- Lead: cab against cab is still not predicted on the client. Out of scope.
- Lead: near the own cab traffic is drawn at the own cab's time (snapshot position + velocity × lead). Full lead within 30 m, none beyond 60 m.
- Lead: `Traffic.knock` keeps computing spin from the centre-to-centre direction, as today.
- Lead: known and left alone: the server re-knocks an already knocked car when the kick is high enough, the predictor never does (it keeps the trial result).
- Lead: the visual shove (`client/src/render/trafficClearance.ts`) stays as a last resort.

## Contract

### Shared (`shared/src/physics.ts`, `shared/src/constants.ts`), T1

```ts
export const CAR_WIDTH_SHARE = 0.46;
export const TRAFFIC_FLING = { base: 1.3, perKick: 0.06, maxSpeed: 45 } as const;

export type CarBody = Pick<CarState, "x" | "y" | "heading">;

export interface CarContact {
  nx: number;
  ny: number;
  overlap: number;
  x: number;
  y: number;
}

export function carContact(
  a: CarBody,
  aRadius: number,
  b: CarBody,
  bRadius: number,
  slack?: number,
): CarContact | null;

export function resolveCarPair(
  a: CarState,
  aSpec: Pick<CarSpec, "radius" | "mass">,
  b: CarState,
  bSpec: Pick<CarSpec, "radius" | "mass">,
): boolean;

export function flungVelocity(
  before: Pick<CarState, "vx" | "vy">,
  after: Pick<CarState, "vx" | "vy">,
): { vx: number; vy: number };
```

- Capsule of a car: half width `w = CAR_WIDTH_SHARE × radius`, axis from `centre − (radius − w) × (cos heading, sin heading)` to `centre + (radius − w) × (cos heading, sin heading)`.
- `carContact`: `P` on `a`'s axis and `Q` on `b`'s axis are the closest points of the two axis segments, `d = |Q − P|`. Returns `null` when `d ≥ wA + wB + slack` (`slack` defaults to 0). Otherwise `overlap = wA + wB − d` (negative inside the slack), `(nx, ny)` is the unit vector from `P` to `Q`, and `(x, y)` is the midpoint of `P + n × wA` and `Q − n × wB`. When `d < 1e-6` (the axes cross or overlap) the old circle rule applies: the normal is the unit vector from `a`'s centre to `b`'s centre (`(1, 0)` when those are also closer than `1e-6`), `overlap = aRadius + bRadius − centre distance`, and `(x, y)` is the midpoint of the two centres. For two cars on one line this is continuous with the capsule result. It does not look at `z`.
- `resolveCarPair`: `false` when `|a.z − b.z| > 1.2` or `carContact` is `null`. Otherwise it pushes both out along the normal by `overlap`, split by mass, and applies the same impulse as today along the normal (restitution `WALL_RESTITUTION`, only when closing).
- `flungVelocity`: `kick = |after − before|`, `factor = base + perKick × kick`, result `before + (after − before) × factor`, scaled down to `maxSpeed` when faster. The server's `Traffic.knock` uses it.

### Client predictor (`client/src/net/prediction.ts`), T1

```ts
export interface TrafficBody {
  id: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  vx: number;
  vy: number;
  lift: number;
  knocked: boolean;
}

export interface TrafficContact {
  id: number;
  x: number;
  y: number;
  z: number;
  closing: number;
  knocked: boolean;
  after: { x: number; y: number; vx: number; vy: number };
}

class CarPredictor {
  get contacts(): readonly TrafficContact[];
  get trafficBodies(): readonly TrafficBody[];
}
```

- `TrafficTrack.observe` copies `TrafficView.heading` into the body. `meetTraffic` gives the traffic car that heading.
- `contacts`: the contacts made by the most recent `applyInput` call, in traffic list order; empty when it touched nothing. `reconcile` replays never add to it and never clear it.
- One contact per traffic car touched in that step. `x, y` from `carContact` before the push, `z` the cab's `z`. `closing` is the speed at which the two close along the normal before the resolve (`(cab.v − car.v) · n`, can be negative). `knocked` is `true` only when this step newly knocked the car (the branch that sets `this.knocked`). `after` is then the car's position after the trial resolve and `flungVelocity(car velocity, trial velocity)`; for every other contact `after` is the car's position and velocity at that step before the resolve. All positions are at that step's time (the snapshot position moved forward by `velocity × ahead`, the `other` pose in `meetTraffic`), never the raw snapshot position.
- `trafficBodies`: the list last given to `setTraffic`.

### Drawn traffic (`client/src/net/trafficLead.ts`), T2

Behaviour is fixed, internals are the worker's. See `briefs/ca-T2-lead.md`.

### Feedback, T3

See `briefs/ca-T3-feedback.md`.

## Pitfalls (paste into every brief)

- Prefix npm/npx with `npm_config_cache=$TMPDIR/npm-cache`. `tsx` cannot open its IPC pipe in the sandbox: use `node --import tsx` or run it unsandboxed.
- The done check covers prettier, eslint, `tsc` for the touched workspaces and the scoped vitest. Verify that new tests fail first.
- No tests for constants, catalogues, zod schemas or config. Test behaviour. Spec description at most 40 characters; contexts start with "when", "with" or "without".
- No code comments. Never put `.env` in a command. `rg`, not `grep`. `trash`, not `rm`, as its own Bash call.
- Client tests run in the node environment: no DOM.
- Never pin whole-city prop counts or exact defect counts in a test. Assert the rule on a small synthetic city.
- `shared/data/school.json` is made of plazas and service roads and has no traffic.
- `client/src/render/riverBank.test.ts` and `client/src/render/buildings/check.london.desktop.test.ts` time out under load on this machine: if only those fail, rerun them alone once.
- Browser checks run on the homelab box per `docs/superpowers/ledger/briefs/remote-browser.md`; take your stacks down. Driving keys reach the game only as window-dispatched events.
- No detail on surfaces the chase camera never sees.
- The server and the client predictor must run the same contact rules: any change to `Traffic.hit` has its twin in `CarPredictor.meetTraffic`.

## Tasks

| #   | Tier   | Task                                                                           | Depends | Status                                                   | Next action |
| --- | ------ | ------------------------------------------------------------------------------ | ------- | -------------------------------------------------------- | ----------- |
| R1  | haiku  | recon: every circle user, tests that pin it, drawn sizes                       | —       | done                                                     | none        |
| R2  | haiku  | recon: drawn traffic consumers, feedback path                                  | —       | done                                                     | none        |
| B1  | sonnet | builder check of the contract and the T1 brief                                 | —       | done                                                     | none        |
| T1  | opus   | capsule contact, traffic heading, predictor contacts, server twin              | B1      | merged `5ed5e725`                                        | none        |
| T2  | opus   | draw near traffic at the cab's time, predicted knock                           | T1      | merged `fbafc9f5`                                        | none        |
| T3  | haiku  | feedback from predictor contacts, capsule `BumpWatch`                          | T1      | merged `1311496c`                                        | none        |
| V1  | opus   | drive on the box: side pass, head-on, rear-end, knock; console clean           | T2, T3  | done                                                     | none        |
| RV  | opus   | review of the merged range                                                     | T2, T3  | done                                                     | none        |
| D1  | haiku  | docs from code                                                                 | RV      | merged `d281d157`                                        | none        |
| G   | lead   | gate on the merge result with current `main`                                   | D1      | passed on `7dd40ffb` (box: 8,474 tests, typecheck, lint) | none        |
| F1  | opus   | review fixes: swept first touch, cheap reject, heading lead, flight end, tests | RV      | merged `f9e4ef65`                                        | none        |
| F2  | opus   | drive fixes: one bump per touching episode, braking-aware lead, despawn jump   | V1      | merged `87a53a16`                                        | none        |

## Drive on the box, `9582b34a` against base `6f9d0f5c` (London free roam, read-only probe)

- Side pass: 13 passes at 15 to 41 m/s with 2.21 to 4.56 m between centres made no contact (capsule gap 0.07 to 1.97 m). At base, side hits happened at 5.6 to 6.7 m between centres.
- First contact, drawn poses: head-on (10 rams) 3.82 to 4.40 m between centres, capsule gap −0.15 to 0.01 m; rear-end (6 rams) 3.63 to 4.57 m, gap −0.33 to 0.21 m. At base: rear-end contact at 5.77 and 6.5 m (2.1 to 2.3 m of air) and once 1.09 m inside the car; head-on gap up to 1.16 m.
- Knock reaction: the drawn car changed velocity on the contact frame in 14 of 14 new knocks. At base 12 to 15 frames (211 to 306 ms). A car the server already marks knocked reacts in 1 to 9 frames.
- Feedback: one bump on the contact frame for 14 of 14 new knocks. Defect: 2 to 4 bumps in 100 ms when ramming an already knocked car (F2 item 1).
- Smoothness, 6,321 samples over 19 cars within 30 m: per-frame speed change median 0.08 m/s, 95th percentile 1.36, 99th 4.3. Defect: stopping cars slide back 0.4 to 1.1 m, six times in 150 s (F2 item 2). A knocked car jumps back about 1.5 m in its last frame (F2 item 3).
- Brake lights not judged (cars seen from the front only). Console clean.

### F2 results (`87a53a16`)

- One bump per touching episode with a traffic car (`TrafficHits`).
- Braking-aware lead: `TrafficBody.slowing`, `trafficAhead` used by `meetTraffic` and `TrafficLead`. Lane cars brake at 7 m/s² and accelerate at 2.5 m/s². Measured backward travel 0 m at 7 and at 3.5 m/s²; error 0.5 s after the stop 0.074 m and 0.037 m.
- Left open: a lane car whose gap to its leader (a cab included) drops under 8 m stops in one tick on the server (`Traffic.nextSpeed`). The drawn car then slides back 1.68 m, error 0.52 m after 0.5 s. Only a finite braking rate on the server removes it, and that lets traffic run into a cab that cuts in: a gameplay decision for the user.
- Despawn jump: the body left one snapshot before the delayed pose, so the car was drawn at the delayed pose for about 100 ms. The drawn car now keeps its last offset when the body is gone or more than 30 m away.

### Re-drive at `d199b39b`

- Already knocked cars: 13 rams at 6.3 to 42.8 m/s closing, one bump each. New knocks: 17 of 17 one bump. A fresh knock followed by a second touch about 100 ms later counts as a new touch. Slow grinding not measured.
- Stopping traffic, 299 s, 5,280 car-frames within 30 m: a normal stop moves back 0.13 to 0.22 m (4 times); with the own cab under 8 m in front 0.13 to 1.54 m (4 times, the known one-tick stop). The 0.8 to 1.1 m slides on normal stops are gone.
- Despawn: three knocked cars, last frame 0 to 0.13 m, no jump.
- Off-centre head-on: offsets 1.44 to 1.80 m at 18 to 28 m/s closing, every one a contact and one bump (3 rams, no boost).
- Regression: 9 side passes at 2.55 to 3.4 m without contact; head-on gap 0.01 to 0.17 m; rear-end gap 0.08 to 0.27 m; knock reaction 0 frames for 8 of 8. Console clean.

## Review of `9582b34a` (Opus): S1 1, S2 2, S3 6

- S1 fast off-centre head-ons slip past (capsule end cap shorter than one tick of travel): F1 item 1.
- S2 predictor keeps the snapshot heading while it leads the position: F1 item 3.
- S2 tick cost, capsule 6.7 ms against circle 2.5 ms in a 120 cab micro-benchmark, reject 0.27 ms: F1 item 2.
- S3 fixed in F1: mispredicted knock flies 1 s; contact point of side-by-side cars; weak tests; unused export.
- S3 not fixed, decisions: Close Shave stays on centre distance (pays up to 5.4 m of air on a side pass, 3 m nose to tail; a tuning question for the user); drawn traffic may lead the cab by one tick; a server knock the predictor missed gives no own-cab feedback; the crossing fallback jumps from 2.02 to 3.21 m push, only reached above 60 m/s closing.
- F1 verify (Sonnet): no S1 or S2. S3 left: `resolveCarPair` rewinds by the car's current velocity, which is not the step's real one for a cab bumped earlier in the same tick or clamped by a wall, so the cab can be displaced up to about 0.7 m until the next tick's wall check; `meetTraffic` and `resolveCarPair` both run `firstCarContact` on contact ticks.
- F1 measured: off-centre head-ons at 0 to 2.0 m offset, 20 to 90 m/s closing and 16 tick phases all hit; server bench tick mean / p95 10.47 / 18.29 ms before F1, 8.90 / 13.25 ms after (noisy on this machine).

## Bus hitbox and Close Shave

Branch `feat/bus-hitbox-close-shave`, brief `briefs/bh-bus-close-shave.md`.

- The bus rule moved to `shared/src/traffic.ts`: `isTrafficBus(id)` (`id % 9 === 4`) and `trafficBodies(id)` (heavy and knocked contact bodies). `trafficLook` calls it. No wire change.
- `BodyShape` gains an optional `halfWidth`; `carContact`, `firstCarContact` and `resolveCarPair` take bodies instead of radii. Cars and cabs keep `CAR_WIDTH_SHARE × radius`.
- Bus body: half length 4.2 m, half width 1.3 m. Measured from `client/public/models/traffic.glb`: the `bus` node and its children have no scale and the renderer draws traffic unscaled; the vertex extents are 8.37 m long and 2.70 m wide with mirrors, 2.6 m at the body.
- Users of the per-car body: `Traffic.hit`, `Traffic.jostle` (reach = own radius + `MAX_TRAFFIC_RADIUS`), `CarPredictor.meetTraffic` (reach per car), `BumpWatch` (via `BumpBody.body`), `smashersFrom`, `Simulation.obstaclesAround`. Prop smashing and walls keep the 2.2 m circle.
- Lane following subtracts each bus's extra half length (2 m) from the gap, so every queue keeps the 3.6 m bumper gap of two cars. Spawn spacing (18 m between centres) still leaves 9.6 m between two buses and is unchanged.
- Close Shave: near when `carContact(cab, cab.spec, obstacle, body, 1.5)` touches, after a per-obstacle box reject. `TIPS.nearMiss.distance` is 1.5 m of air (the user raised it to 2 m and lowered it back to 1.5 m on 2026-12-07).

## Worker runs

| #   | Tier   | Kind   | Task                                | Wall time | Outcome  | Notes                                                                                                                                                                                                                                                                                                                       |
| --- | ------ | ------ | ----------------------------------- | --------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1  | haiku  | recon  | circle users                        | 4.5 min   | accurate | found the fake traffic heading in `meetTraffic`                                                                                                                                                                                                                                                                             |
| R2  | haiku  | recon  | drawn traffic consumers             | 2 min     | accurate | found that brake lights, wheels and crowd derive speed from the drawn pose                                                                                                                                                                                                                                                  |
| B1  | sonnet | check  | builder check of T1                 | 2 min     | accurate | 4 real gaps: deep-overlap push, vacuous traffic tests, spin normal, frame of `after`                                                                                                                                                                                                                                        |
| T1  | opus   | impl   | capsule contact, predictor contacts | 20 min    | clean    | lead reran the done check: 910 + 77 tests, tsc, eslint, prettier green                                                                                                                                                                                                                                                      |
| T3  | haiku  | impl   | feedback from predictor contacts    | 6 min     | clean    | lead reran the done check: 570 tests, tsc, eslint, prettier green; tests written after the code, mutations prove them                                                                                                                                                                                                       |
| T2  | opus   | impl   | near traffic at the cab's time      | 17 min    | clean    | lead reran the done check (146 tests). Measured gap at first contact: 4.40 m head-on and rear-end at 10 and 80 ms one way (before 5.40/6.97 and 3.34/2.52). Worst per-frame speed error 14 % steady, 9 % entering the near ring. The visual shove still moves a touching car 0.1 to 0.4 m in the last frames before contact |
| RV  | opus   | review | merged range                        | 9 min     | accurate | S1 1, S2 2, S3 6; ran the bench and a scratch simulation for the S1                                                                                                                                                                                                                                                         |
| F1  | opus   | impl   | 7 review fixes                      | 11 min    | clean    | resumed T1 worker; chose rewind, impulse, forward again over a plain rewind and said why                                                                                                                                                                                                                                    |
| VF  | sonnet | verify | F1                                  | 2 min     | accurate | reran the done check (975 + 747), ran the S1 matrix wider than briefed, one naming S3 fixed by the lead at merge                                                                                                                                                                                                            |
| V1  | opus   | drive  | box check with a read-only probe    | 30 min    | accurate | base comparison by the same method; found 3 defects tests did not: repeated bumps, backward slide, despawn jump                                                                                                                                                                                                             |
| F2  | opus   | impl   | 3 drive fixes                       | 7 min     | clean    | resumed T2 worker; found the server's one-tick stop as the remaining cause and stayed in the fence                                                                                                                                                                                                                          |
| D1  | haiku  | docs   | six doc files from code             | 6 min     | clean    | looks-wrong list: remote cab against traffic uses an assumed 11 m/s; cab footprint is 4.4 × 2.1 m in `worldView.ts`, 2.0 in the docs                                                                                                                                                                                        |
| V2  | opus   | drive  | re-drive after F1 and F2            | 8 min     | accurate | said plainly what it did not measure (slow grind, boost)                                                                                                                                                                                                                                                                    |
