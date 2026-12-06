# T6 — tune the four new cabs so every lesson and jump works

Read first: `docs/superpowers/ledger/briefs/cs-common.md`, the spec's Contract section "Roster", then `shared/src/roster.ts`, `shared/src/roster.test.ts`, `shared/src/tuning.ts` (`performanceIndex`), `shared/src/school.ts`, `shared/src/schoolLessons.test.ts`, `shared/src/physics.ts` (ramps, air, dash, drift), and the London shortcut jumps (`rg -n "jump|ramp" shared/src/shortcuts* docs/architecture/Game\ Rules.md | head -40`).

## Problem

With the spec's stats three tests in `shared/src/schoolLessons.test.ts` fail: the Dawn Float cannot earn two or three stars on the Bridge Jump, and the Double Decker cannot earn a star on the Drift Slalom. A cab a player paid for must be able to earn every star and clear every jump the free cabs can.

## What to do

Retune ONLY the numeric stats of `bus`, `float`, `tuktuk` and `icecream` in `shared/src/roster.ts` until:

1. Every test in `shared/src/schoolLessons.test.ts` passes for all seven cabs, with no change to that file, to the lessons, or to physics.
2. `shared/src/roster.test.ts` stays green (sidegrade band against the free cabs, radius cap).
3. Every named London shortcut jump that the slowest free cab can clear, each new cab can clear too. Find how the shortcut tests simulate a jump and run the same simulation for the four cabs; if there is no such helper, state the minimum launch speed each jump needs from the code and show each cab reaches it on the approach.
4. Each cab keeps its character, in this order of priority:
   - Double Decker: heaviest by far (mass stays ≥ 2.2), slowest acceleration of the seven, widest (radius stays 2.5).
   - Dawn Float: lowest top speed of the seven, highest acceleration of the seven.
   - Brick Lane Tuk-Tuk: lightest (mass stays ≤ 0.7), smallest radius (stays 1.5), highest turn rate.
   - Ninety-Nine Van: highest drift grip of the seven, taller and heavier than the Hackney Classic (mass ≥ 1.45).
     Change as few numbers as possible, in steps a player would not call a different cab. Do not touch `cabbie`, `roadster`, `hatch`, any `price`, name, tagline or colour.

Add to `shared/src/roster.test.ts` one behaviour test per character rule above that can regress silently ("the float is the slowest and the quickest off the line", "the bus is the heaviest and the slowest to accelerate", "the tuk-tuk is the lightest and turns tightest", "the van holds a drift best"), computed from `CARS`.

If no stat set satisfies 1–4 together, stop and report the conflict with numbers and the closest set you found. Do not weaken a test.

## Fence

`shared/src/roster.ts` (the four new cabs' numbers only), `shared/src/roster.test.ts`. Nothing else. You may write throwaway scripts under `$TMPDIR`.

## Done check

```
npm_config_cache=$TMPDIR/npm-cache timeout 600 npm run typecheck
npm_config_cache=$TMPDIR/npm-cache timeout 600 npm run lint
npm_config_cache=$TMPDIR/npm-cache timeout 600 npx vitest run --project shared
```

All clean. Fix until it passes, at most 3 attempts at the done check (tuning iterations in scripts are not counted, but cap them at 200 candidate stat sets). Commit as "Tune the new cabs so every lesson and jump works". Report the final stat rows and each cab's performance index.
