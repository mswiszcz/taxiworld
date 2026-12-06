# Brief U — 4.5 desktop radial speed blur

Read `p4-common.md` in this folder first. Branch `p4-blur`.

## Requirements

`docs/art/fidelity/Fidelity Gap - Rendering.md`, section "T11 · Speed blur, desktop (M) — GFX-13", plus gap row GFX-13. Plan item 4.5.

## What to build

- Radial blur folded into the existing output pass (`client/src/render/post/postChain.ts`): no new full-screen pass. 6 taps, the centre 40 % of the frame untouched, active only above 70 % of top speed, ramping in smoothly.
- Desktop (`post: full`) only. Off on phone and low (they have no chain), and off under reduced motion.
- The speed input is a single uniform the game sets each frame: find where `stage` is driven from the match loop and pass the speed share there. A pure function maps speed to blur strength and is unit-tested (below threshold, at threshold, at top speed, reduced motion).
- The desktop pass count must not rise: check `render/passTimer.ts` and the stats the dev camera exposes.

## Fence

`client/src/render/post/*`, `client/src/render/stage*`, `client/src/render/passTimer*`, the one call that feeds speed in (name it under "Outside the fence"), a dev camera parameter to stage the blur if none of the `fx` stages reaches 70 % speed, docs.

## Done check

- A `fx=boost` capture (or your staged parameter) on desktop shows streaked edges with a sharp cab and a sharp centre, like `docs/gdd/reference/` `ny-downtown-rush`.
- The same capture with the blur at zero is pixel-identical to the base SHA.
- Full-screen pass count on desktop is unchanged.
