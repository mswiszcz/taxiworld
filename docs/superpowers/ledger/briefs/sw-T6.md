# T6 — tune the four new cabs so every lesson and jump works

Read first: `docs/superpowers/ledger/briefs/cs-common.md` (its rules apply; the spec is `docs/superpowers/specs/2026-12-06-cab-swap-design.md`, the pitfalls are in `docs/superpowers/ledger/cab-swap.md`), then `shared/src/roster.ts`, `shared/src/roster.test.ts`, `shared/src/tuning.ts` (`performanceIndex`), `shared/src/school.ts`, `shared/src/schoolLessons.test.ts`, `shared/src/physics.ts`, and the London shortcut jumps (`rg -n "jump|ramp" shared/src docs/architecture/Game\ Rules.md | head -40`).

## What to do

Retune ONLY the numeric stats of `ebike`, `cabrio`, `limo` and `pickup` in `shared/src/roster.ts` until:

1. Every test in `shared/src/schoolLessons.test.ts` passes for all ten cabs, with no change to that file, the lessons or physics.
2. `shared/src/roster.test.ts` is green: the sidegrade band, the radius cap and the seven character tests (float, tuk-tuk, van, bike, cabrio, limo, pickup). Do not weaken a character test.
3. Every London shortcut jump the slowest free cab can clear, each new cab clears too. Use the simulation the shortcut tests use; if there is none, state the minimum launch speed each jump needs from the code and show each cab reaches it on the approach.
4. Nothing breaks at the bike's mass (0.45) and radius (1.2): car-to-car push, walls, shore, dash, the Double-Decker pickup effect (mass × 4). Run the bike through the existing physics test helpers against the heaviest cab. If a mass that low makes the bike unplayable (it cannot hold a lane against traffic contact, or a number goes non-finite), raise it as little as needed and keep it the lightest.
5. Each cab keeps its character:
   - Shoreditch Volt: lightest and narrowest; quick, but the float stays quickest off the line.
   - Chelsea Cabrio: highest grip of the ten.
   - Mayfair Stretch: lowest turn rate, radius 2.5, fast in a straight line (top speed above every cab except the roadster).
   - Big Tex: heaviest, highest dash impulse, slowest acceleration.
     Change as few numbers as possible. Do not touch any other cab, any `price`, name, tagline or colour.

If no stat set satisfies 1–5 together, stop and report the conflict with numbers and the closest set. Cap tuning at 200 candidate stat sets.

## Fence

`shared/src/roster.ts` (the four new cabs' numbers only), `shared/src/roster.test.ts` (only if a character test needs a tie-break that keeps its meaning; say why). Throwaway scripts under `$TMPDIR`.

## Done check

```
npm_config_cache=$TMPDIR/npm-cache timeout 600 npm run typecheck
npm_config_cache=$TMPDIR/npm-cache timeout 600 npm run lint
npm_config_cache=$TMPDIR/npm-cache timeout 600 npx vitest run --project shared
```

All clean, at most 3 attempts. Commit as "Tune the four new cabs so every lesson and jump works". Report the final stat rows and each cab's performance index.
