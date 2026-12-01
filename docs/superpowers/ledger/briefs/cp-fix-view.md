# cp-fix-view: review fixes, world view drawing

Read `cp-common.md` first. Base SHA: see dispatch message. No browser needed. Findings with detail: `docs/superpowers/ledger/briefs/cp-review.md`.

Fix:

1. **S3 `client/src/render/worldView.ts:703`**: crowd `react` must use `this.nearCars` (already prefiltered to reach) instead of all `this.threats`. Fauna keeps the full list.
2. **S3 `worldView.ts:567` vs `collectCars`**: pedestrians/customers must be pushed out of the _drawn_ (shoved) traffic pose. Compute the drawn traffic poses (with clearance applied) before `collectCars` builds the threat movers, and build traffic movers from the drawn pose. Velocity for movers keeps coming from the un-shoved motion so dodges stay smooth.
3. **S3 `worldView.ts:571`**: the clearance gate `pose.z === 0` pops the shove on when a knocked car lands. Fade the shove in over ~0.3 s after landing (or scale it by `1 - lift/threshold`), so nothing pops.
4. **S3 `worldView.ts:559` and `client/src/render/trafficClearance.ts:25`**: no per-frame allocations — reuse scratch objects/arrays.

Tests: drawn-pose push-aside (a figure inside the shoved car's box ends outside it); shove eases in after landing (no jump larger than X cm between consecutive frames). ≤ 40-char names, contexts start with when/with/without. Break each fix once and report which test went red.

Fence: `client/src/render/worldView.ts` (`drawTraffic`, `collectCars`, `trafficMover`, `drawCrowd` react call), `client/src/render/trafficClearance.ts`, their tests.
