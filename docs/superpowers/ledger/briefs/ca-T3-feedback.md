# T3 — collision feedback from the predictor's contact, capsule BumpWatch

Read `docs/superpowers/ledger/briefs/ca-common.md` first and follow it. Worktree `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/ca-T3`, branch `feat/ca-T3`.

## The defect

Sound, camera jolt and sparks for the own cab hitting traffic come from `BumpWatch` (`client/src/render/vfx/comicWords.ts`), which tests the drawn poses as circles. The predictor already knows the real contact. On your base `CarPredictor` has `get contacts(): readonly TrafficContact[]` (the contacts of the most recent `applyInput`; see the ledger's Contract) and shared exports `carContact` (capsule contact).

## Read first

- The ledger's Contract section.
- `client/src/render/vfx/comicWords.ts` lines 225–295 (`BumpBody`, `Bump`, `BumpWatch`) and its tests `client/src/render/vfx/comicWords.test.ts` `describe("BumpWatch"`.
- `client/src/play/streetSmash.ts` lines 20–75 (`MovingCab`, `smashersFrom`).
- `client/src/play/match.ts`: `stepPrediction` (about 1025), the `smashersFrom` call in `render` (about 1134), `showBumps` (about 1271).
- `client/src/play/schoolRun.ts` near line 525 (the other `smashersFrom` caller).
- `client/src/play/cabFeel.ts` `bump` (about 110): unchanged, you only call it.

## Exact changes

1. `client/src/render/vfx/comicWords.ts`
   - `BumpBody` gains `heading: number`.
   - Export `BUMP_CLOSING` (it is 3).
   - `BumpWatch.update`, per pair, in this order:
     1. skip when both are traffic (as today);
     2. skip when one is `own` and the other is `traffic` (new: the predictor reports that pair);
     3. skip when `|a.z − b.z| > BUMP_HEIGHT` (as today);
     4. `const contact = carContact(a, a.radius, b, b.radius, BUMP_SLACK)`; skip when `null`;
     5. key, `next.add`, "already touching" exactly as today;
     6. `closing = (a.vx − b.vx) × contact.nx + (a.vy − b.vy) × contact.ny`; skip when below `BUMP_CLOSING`;
     7. push the `Bump` as today, but `x: contact.x`, `y: contact.y`.
   - New pure function next to `BumpWatch`:

     ```ts
     export function trafficBump(
       contact: Pick<TrafficContact, "id" | "x" | "y" | "z" | "closing">,
       source: number,
     ): Bump | undefined;
     ```

     Returns `undefined` when `contact.closing < BUMP_CLOSING`. Otherwise `{ source, own: true, seed: source × 7919 + contact.id, x: contact.x, y: contact.y, z: contact.z, closing: contact.closing }`. Import the `TrafficContact` type from `../../net/prediction.ts` with `import type`.

2. `client/src/play/streetSmash.ts`
   - `MovingCab` gains `heading: number`.
   - `smashersFrom` passes `heading` through for cabs (it is in `...moving`) and sets `heading: pose.heading` for traffic.
   - Delete the local `TRAFFIC_RADIUS` and use `TRAFFIC_CONTACT_BODY.heavy.radius` from `@taxiworld/shared`.
   - Make both callers compile: `match.ts` (the `own` object and the remotes must carry `heading`; say in the report where each gets it) and `schoolRun.ts`.

3. `client/src/play/match.ts`
   - In `stepPrediction`, right after the existing `this.feel?.step(...)` line:

     ```ts
     for (const contact of predictor.contacts) this.showTrafficHit(contact, predictor.state);
     ```

   - New private method beside `showBumps`:

     ```ts
     private showTrafficHit(contact: TrafficContact, own: Pick<Pose, "x" | "y">): void {
       const bump = trafficBump(contact, this.selfNet);
       if (!bump) return;
       this.scene?.words.hit({ ...bump, kind: "bump" }, this.time);
       this.feel?.bump(bump, own, this.time);
     }
     ```

   - `showBumps` stays as it is.
   - Touch nothing else in `match.ts`; in particular not `render`'s `trafficBuffer.sample` line and not `onSnapshot`: another worker edits those in parallel.

## Edge cases

- A contact with `closing` below 3 (grinding against a car, a gentle touch) makes no word, sound, jolt or sparks.
- Contacts can arrive on consecutive ticks. `CabFeel`'s 0.25 s cooldown and the word pool's per-source limit already cover that: add no new limiter.
- Cab against cab and remote cab against traffic still come from `BumpWatch`.
- Two cars side by side 3 m apart with the same heading are not a bump any more (capsule). Nose to tail at 4 m still is.

## Tests

Update `describe("BumpWatch"` (its `body` helper gets `heading: 0`) and add:

- side by side: two cabs with heading 0, `b` at `y = 3`, closing sideways at 5 m/s → no bump; at `y = 1.8` → a bump;
- own cab against a traffic body in contact → no bump;
- remote cab against a traffic body in contact, closing 5 → one bump;
- the bump's `x, y` is the contact point (for the nose-to-tail case at `x = 4`: `x` is 2, `y` is 0).

`trafficBump`: closing 2.9 → `undefined`; closing 12 → the exact object.

No test for `match.ts` wiring or for `smashersFrom` passing a field through. No tests of constants.

After the tests pass, break each rule once (own-traffic skip, capsule side gap, closing along the contact normal, contact point, `trafficBump` threshold) and paste which test went red.

## Fence

- `client/src/render/vfx/comicWords.ts`, `client/src/render/vfx/comicWords.test.ts`.
- `client/src/play/streetSmash.ts`, `client/src/play/streetSmash.test.ts` (only if it stops compiling).
- `client/src/play/match.ts` and `client/src/play/schoolRun.ts`: only what is listed above.
- Any other file that fails `tsc` only because `BumpBody` or `MovingCab` gained `heading`: the minimal fix, listed in the report.

## Done check

```sh
npm_config_cache=$TMPDIR/npm-cache npx vitest run --project client client/src/render/vfx client/src/play
npm_config_cache=$TMPDIR/npm-cache npx tsc -p client --noEmit
npm_config_cache=$TMPDIR/npm-cache npx eslint client/src/render/vfx client/src/play
npm_config_cache=$TMPDIR/npm-cache npx prettier --check client/src/render/vfx client/src/play
```

Fix until all pass, at most 3 attempts each.
