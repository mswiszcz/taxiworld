# T2 — music director (pure rules)

Read `ms-common.md` in this folder first. Worktree, branch and base SHA are in the dispatch message.

## Goal

Replace the stub bodies in `client/src/audio/musicDirector.ts` with the rules below and add `client/src/audio/musicDirector.test.ts`. Keep every exported name, type and signature exactly as in the stub. No Web Audio, DOM or timers in this file.

## Rules

`songRole(scene)`:

- `"menu"` → `"menu"`; `"shift"` and `"school"` → `"shift"`; `"results"` and `"silent"` → `undefined`.

`nextSong(pool, last, random)` (`pool` holds song ids, `random()` returns [0, 1)):

- Empty pool → `undefined`.
- One song → that song, even when it equals `last`.
- Otherwise pick from the pool without `last` (if `last` is not in the pool, from the whole pool): `candidates[Math.floor(random() * candidates.length)]`. Clamp the index to `candidates.length - 1` so `random() === 1` cannot overflow.

`panicState(wasPanic, timeLeft)`:

- `timeLeft === undefined` or `timeLeft <= 0` → `false`.
- `wasPanic === false` → `timeLeft <= PANIC_ENTER_SECONDS` (10).
- `wasPanic === true` → `timeLeft <= PANIC_EXIT_SECONDS` (15). So 12 s stays in panic, 15.01 s leaves it.

`MixEnvelope` (stateful; one per player):

- Constants (module-private): `IMPACT_MIN = 0.35`, `IMPACT_SECONDS = 0.4`, `SPIN_SECONDS = 0.9`, `HIT_GAIN = 0.63`, `HIT_CUTOFF = 1200`, `AIR_CUTOFF = 800`, `PAUSE_CUTOFF = 1500`, `THROTTLE_DIP = 0.29`, `BOOST_GAIN = 1.19`.
- `impact(strength)`: ignore `strength < IMPACT_MIN` and non-finite values; otherwise `hold = max(hold, IMPACT_SECONDS)`.
- `spin()`: `hold = max(hold, SPIN_SECONDS)`.
- `update(dt, drive, paused)`: first `hold = max(0, hold - max(0, dt))`, then build the target:
  - start `gain = 1`, `cutoff = OPEN_CUTOFF`;
  - if `drive` is defined: `gain *= 1 - THROTTLE_DIP * clamp01(drive.throttle) * clamp01(drive.speedRatio)`; if `drive.boosting` `gain *= BOOST_GAIN`; if `drive.airborne` `cutoff = min(cutoff, AIR_CUTOFF)`;
  - if `hold > 0`: `gain *= HIT_GAIN`, `cutoff = min(cutoff, HIT_CUTOFF)`;
  - if `paused`: `cutoff = min(cutoff, PAUSE_CUTOFF)`;
  - return `{ gain, cutoff }`.
- `clamp01` treats NaN as 0. Negative throttle (reverse) counts as 0.
- Note the hold decrements before the target: an impact then `update(0.4, …)` returns the open mix; `update(0.39, …)` still returns the hit mix.

## Tests (`musicDirector.test.ts`)

Cover each rule above, including: every scene in `songRole`; `nextSong` empty / one / avoids last / last not in pool / `random` 0 and 0.999999 and 1; `panicState` enter at 10, not at 10.01, stay at 12, leave at 15.01, 0 and undefined; envelope: open mix with no drive, full throttle at full speed (0.71), reverse throttle, boost, airborne, impact below and above the minimum, spin longer than impact, overlapping impact does not shorten a spin, paused, airborne plus paused takes the lower cutoff, NaN inputs.

Do not test the constants' values directly.

## Fence

`client/src/audio/musicDirector.ts`, `client/src/audio/musicDirector.test.ts`. Nothing else.

## Done check

```sh
cd <worktree>
timeout 600 npx vitest run --project client client/src/audio/musicDirector.test.ts
timeout 600 npx tsc -p client --noEmit
timeout 600 npx eslint client/src/audio/musicDirector.ts client/src/audio/musicDirector.test.ts
npx prettier --check client/src/audio/musicDirector.ts client/src/audio/musicDirector.test.ts
```

Fix until all pass, at most 3 attempts per failure.
