# Task F2 — share frame sizes, per-leg ground, party ads test

Workspace: /Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/ads-f2 (branch ads/f2). Base: given in your prompt. Read `ads-common.md` (ignore its base SHA) and findings S3-1, S3-5 and S3-6 (only the partyRounds part) in `ads-review.md` next to this file. No browser in this task.

## 1. One source for frame geometry (S3-1)

- Add to `shared/src/ads.ts`:

```ts
export interface AdFrame {
  legs: readonly number[];
  legRadius: number;
  setback: number;
}
export const AD_FRAMES: Readonly<Record<"billboard" | "post", AdFrame>> = {
  billboard: { legs: [-4.5, 4.5], legRadius: 0.25, setback: 0.4 },
  post: { legs: [0], legRadius: 0.08, setback: 0 },
};
```

`legs` are offsets along the face direction `u` from the point `position - n * setback`.

- `shared/src/physics.ts` `addAdSlot`: compute legs from `AD_FRAMES`, using collision radius = `legRadius`. Wall slots still add nothing.
- `client/src/render/adView.ts`: use the same leg positions and radius for the rendered legs and pole. No other magic numbers for leg placement remain in either file.

## 2. Per-leg ground height (S3-5)

In `adView.ts`, each billboard leg starts at `groundHeight` at that leg's own x/y and reaches up to the face bottom. The face and panel stay at the slot-centre ground height plus `elevation`. A leg on lower ground is longer, and one on higher ground is shorter. Add a test with a sloped `groundHeight` that checks the two leg instances get different heights (read the instance matrices).

## 3. Party ads buffering (S3-6)

`client/src/play/partyRounds.ts` buffers gameplay messages before a round's match attaches. Add a test that an `ads` message delivered before attach reaches the match after attach, in order with `welcome`. Copy the style of the existing buffering test in `partyRounds.test.ts`.

## Fence

`shared/src/ads.ts`, `shared/src/physics.ts`, `shared/src/physics.test.ts`, `client/src/render/adView.ts`, `client/src/render/adView.test.ts`, `client/src/play/partyRounds.test.ts`.

## Done check

```
cd /Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/ads-f2
timeout 600 ./node_modules/.bin/vitest run --project shared
timeout 600 ./node_modules/.bin/vitest run --project client
timeout 600 ./node_modules/.bin/tsc -p shared --noEmit && timeout 600 ./node_modules/.bin/tsc -p client --noEmit && timeout 600 ./node_modules/.bin/tsc -p server --noEmit && timeout 600 ./node_modules/.bin/tsc -p tools --noEmit
./node_modules/.bin/eslint shared/src client/src
./node_modules/.bin/prettier --check shared/src client/src
```
