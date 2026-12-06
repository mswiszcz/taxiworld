# Driving School ledger

Spec: [[2026-12-06-driving-school-design]]. Integration branch: `driving-school` (worktree `.claude/worktrees/driving-school`). No plan document: the user asked to go from the spec straight to workers.

## Decisions

- Stars are a record; Cab Coins stay the only currency. 10 coins per new star (lead's proposal, not objected to).
- Lessons run in the browser with no socket. The server stores the result and pays.
- Three lessons: Drift Slalom, Bridge Jump, Three Fares. No dash lesson.
- A separate `school` level, not in `CITIES`.
- Hop is removed from the whole game.
- School courses are called lessons in code and interface. "Challenge" stays the daily and weekly goals.
- Advisor: off for this session.

## Contract

`shared/src/school.ts` (types, rules, scoring), `shared/src/schoolLessons.ts` (lesson data), `shared/src/schoolApi.ts` (HTTP shapes). Committed on the integration branch before worktrees are cut.

## Tasks

| #   | Task                                                  | Tier  | Depends on      | Branch         | Status     | Verified SHA | Next action                                               |
| --- | ----------------------------------------------------- | ----- | --------------- | -------------- | ---------- | ------------ | --------------------------------------------------------- |
| C   | Contract: shared types, stubs, API shapes             | lead  | recon           | driving-school | done       | 1d64b3a      |                                                           |
| T1  | Remove hop                                            | haiku | recon R1        | ds-hop         | merged     | cc771ca      |                                                           |
| T2  | Lesson rules and scoring in `shared/src/school.ts`    | haiku | C               | ds-rules       | merged     | 9df6086      |                                                           |
| T3  | Server: stars table, endpoints, guest handover        | opus  | C               | ds-server      | merged     | 2ad419c      |                                                           |
| T4  | Client: school screen, HUD, results card, API client  | haiku | C               | ds-ui          | merged     | 1653637      |                                                           |
| T5  | School level, lesson data, level served by the server | opus  | T2              | ds-level       | merged     | 0db0b8c      |                                                           |
| T6  | Client: connectionless run, landing entry, wiring     | opus  | T2, T4, T5      | ds-run         | merged     | dea05ec      |                                                           |
| T7  | Browser preview with screenshots                      | haiku | T6              |                | done by T6 |              |                                                           |
| T8  | Visual pass                                           | opus  | T7              |                | done       | 2bb211e      | lead read the round 1 and round 2 screenshots             |
| T9  | Review of the merged range                            | opus  | T6              |                | done       | 43a0c82      | 0 S1, 1 S2, 7 S3; all fixed except the two accepted below |
| T10 | Docs                                                  | haiku | last code merge | ds-docs        | merged     | 750254a      |                                                           |
| G   | Gate: full suite on the final SHA merged with main    | lead  | all             |                | passed     | 384cbf1      | user decides on the merge to main                         |

## Pitfalls

- Before briefing a helper, search for an existing one (`formatClock` already existed).

- Searching for "hop" also matches "shop". Use whole-word patterns.
- `challenge` in code means daily and weekly goals. School code says `lesson`.
- A water polygon touching the level bounds becomes a river with walls that block airborne cars. One of 2000 m² or more needs the server-only splash respawn.
- `git commit` in a worktree needs the sandbox off.
- npm in the sandbox needs `npm_config_cache=$TMPDIR/npm-cache`.

## Worker runs

| #   | Tier   | Kind   | Task                               | Wall time     | Outcome     | Notes                                                                                                                                                     |
| --- | ------ | ------ | ---------------------------------- | ------------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | haiku  | recon  | hop touch points                   | 2 min         | accurate    |                                                                                                                                                           |
| 2   | haiku  | recon  | client and server conventions      | 2 min         | accurate    |                                                                                                                                                           |
| 3   | haiku  | impl   | T2 lesson rules                    | 5 min         | clean       |                                                                                                                                                           |
| 4   | haiku  | impl   | T4 school UI                       | 5 min + 3 min | fixed       | brief gap: asked for a clock formatter that `formatClock` already provides; worker flagged it                                                             |
| 5   | opus   | impl   | T3 server                          | 8 min         | clean       | noted that handover only happens on account creation                                                                                                      |
| 6   | haiku  | impl   | T1 hop removal                     | 10 min        | clean       | changed one unrelated copy line ("hop in"), lead restored it; brief gap: the grep rule caught prose                                                       |
| 7   | opus   | impl   | T5 level, lesson data, level route | 9 min         | clean       | tuned fares thresholds to 27 and 37 s left after measuring; flagged `tsx` cannot run in the sandbox                                                       |
| 8   | haiku  | docs   | T10 part A                         | 7 min         | clean       | listed 5 code observations, one dead constant claim to check in review                                                                                    |
| 9   | opus   | impl   | T6 run, entry, extraction          | 50 min        | fix round 1 | brief gap: plaza scatter puts a fountain and decor on the courses, not foreseen in T5 or T6 briefs; brief gap: touch pause and item buttons not specified |
| 10  | opus   | review | T9 merged range                    | 12 min        | accurate    | S2 Retry focus trap; S3 shop race, error string, late 401, dead exports, duplicate constant                                                               |
| 11  | haiku  | impl   | server error strings               | 3 min         | clean       | found a duplicated section left by the docs worker                                                                                                        |
| 12  | opus   | impl   | T6 round 1 (decor, touch, readout) | 24 min        | clean       | solved decor in level data, no renderer branch                                                                                                            |
| 13  | opus   | impl   | T6 round 2 (review fixes)          | 18 min        | clean       |                                                                                                                                                           |
| 14  | sonnet | review | verify fix rounds                  | 5 min         | accurate    | 7 of 7 fixed; 2 new S3                                                                                                                                    |
| 15  | haiku  | docs   | T10 part B client docs             | 6 min         | clean       | found the mute key gap and a stale doc line                                                                                                               |
| 16  | haiku  | impl   | late 401 guard, mute key, doc line | 2 min         | clean       |                                                                                                                                                           |

## Gate

Final SHA `384cbf1`, main (`296f38f`) merged in. Clean detached checkout: typecheck 0, lint 0, intake 0, vitest 4062 of 4067. The 5 failures are timeouts (20 s and 60 s) in `riverBank.test.ts` and four `check.london.*` tests under a host load average near 80; all 5 pass when run alone on the same SHA. None of those files is touched by this branch.

## Accepted, not fixed

- Removing the daily goal `d-hop-3` changes the seeded daily pick on the day of deploy. Deploying just after midnight UTC avoids it.
- A hung shop request keeps the lesson loading screen up until the browser gives up, as a hung city request does in the main game.
- A result whose post fails after the player left the results card is lost silently (a 401 still forgets the session).

## Not verified

- No human has driven the lessons. Thresholds come from scripted physics runs. The headless browser ran at about 1 fps, so only Bridge Jump was driven to a result there.

## Follow-up: breakables and people (branch `school-polish`)

Asked by the user after playing: things should break in a lesson as in the public game, and Three Fares had no people.

- Smashable props, plaza furniture and trees break in a lesson through the public game's code. Retry and Next restore everything. A break pays nothing and changes no score.
- Three Fares shows one fixed customer per fare: waiting and waving at the kerb, boarding, getting out at the drop-off.
- The pickup and drop-off rings are drawn at `SCHOOL.ringRadius`, the zone that counts. Before, the pickup ring was drawn at the public 2.4 m.
- Extracted from `Match` and `Presentation`: `play/propBreaks.ts`, `play/boarding.ts`, `play/chatter.ts`.

| Run | Model | Role   | Task                         | Outcome  | Note                                                                 |
| --- | ----- | ------ | ---------------------------- | -------- | -------------------------------------------------------------------- |
| 17  | opus  | impl   | breakables and people        | accepted | brief gap: did not ask for the drawn ring to match the stop zone     |
| 18  | opus  | review | commit `780d2d0`             | accurate | public game unchanged; 3 S3 (test margins, retry leftovers, exports) |
| 19  | opus  | impl   | fix round 1                  | clean    |                                                                      |
| 20  | opus  | impl   | merge of `main` (40 commits) | clean    | ported main's alight `stays` change into `boarding.ts`               |

Gate: remote gate on `1bc66ab` (current `main` merged in): install, 4396 of 4396 tests, typecheck and lint pass. A first run on `7db3bb9` failed one party test that `main` fixed in `3dabead` minutes later.

Seated rider (asked by the user): no car showed a seated rider in either mode, because `car.ts` swapped the `interior` material before `cabinLayout` ran. The layout is read before the swap, and `rear`, `front` and the headliner width come from the roof-line glass, which puts the Hackney Classic's rider on the rear bench. Every cab also shows its bench, cushions, headrests and headliner again. Tests load the three real car models. Gate: remote gate on `dbaa66b` (current `main` merged in), 4411 of 4411 tests, typecheck and lint pass.

Accepted, not fixed: the driver's hand rests slightly outside the door sill on all three cars; it belongs to the driver model.

Not verified: the public-game pickup ring was not screenshotted after the change (the dev database lacked a column `main` expects); the marker defaults are unchanged in code. The ring pulses as in the public game, so its drawn edge moves between about 5.5 and 6.5 m.
