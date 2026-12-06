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

| #   | Task                                                  | Tier  | Depends on      | Branch         | Status        | Verified SHA | Next action                                                   |
| --- | ----------------------------------------------------- | ----- | --------------- | -------------- | ------------- | ------------ | ------------------------------------------------------------- |
| C   | Contract: shared types, stubs, API shapes             | lead  | recon           | driving-school | done          | 1d64b3a      |                                                               |
| T1  | Remove hop                                            | haiku | recon R1        | ds-hop         | merged        | cc771ca      |                                                               |
| T2  | Lesson rules and scoring in `shared/src/school.ts`    | haiku | C               | ds-rules       | merged        | 9df6086      |                                                               |
| T3  | Server: stars table, endpoints, guest handover        | opus  | C               | ds-server      | merged        | 2ad419c      |                                                               |
| T4  | Client: school screen, HUD, results card, API client  | haiku | C               | ds-ui          | merged        | 1653637      |                                                               |
| T5  | School level, lesson data, level served by the server | opus  | T2              | ds-level       | merged        | 0db0b8c      |                                                               |
| T6  | Client: connectionless run, landing entry, wiring     | opus  | T2, T4, T5      | ds-run         | fix round 1   | aa96ddf      | verify round 1 (decor off courses, touch HUD, readout), merge |
| T7  | Browser preview with screenshots                      | haiku | T6              |                | done by T6    |              | browser check was part of T6                                  |
| T8  | Visual pass                                           | opus  | T7              |                | waiting       |              | lead visual pass on round 1 screenshots                       |
| T9  | Review of the merged range                            | opus  | T6              |                | running       |              | sort findings, one numbered fix round                         |
| T10 | Docs                                                  | haiku | last code merge | ds-docs        | part A merged | c0d462a      | Client.md school section after T6 round 1                     |
| G   | Gate: full suite on the final SHA merged with main    | lead  | all             |                | waiting       |              |                                                               |

## Pitfalls

- Before briefing a helper, search for an existing one (`formatClock` already existed).

- Searching for "hop" also matches "shop". Use whole-word patterns.
- `challenge` in code means daily and weekly goals. School code says `lesson`.
- A water polygon touching the level bounds becomes a river with walls that block airborne cars. One of 2000 m² or more needs the server-only splash respawn.
- `git commit` in a worktree needs the sandbox off.
- npm in the sandbox needs `npm_config_cache=$TMPDIR/npm-cache`.

## Worker runs

| #   | Tier  | Kind  | Task                               | Wall time     | Outcome     | Notes                                                                                                                                                     |
| --- | ----- | ----- | ---------------------------------- | ------------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | haiku | recon | hop touch points                   | 2 min         | accurate    |                                                                                                                                                           |
| 2   | haiku | recon | client and server conventions      | 2 min         | accurate    |                                                                                                                                                           |
| 3   | haiku | impl  | T2 lesson rules                    | 5 min         | clean       |                                                                                                                                                           |
| 4   | haiku | impl  | T4 school UI                       | 5 min + 3 min | fixed       | brief gap: asked for a clock formatter that `formatClock` already provides; worker flagged it                                                             |
| 5   | opus  | impl  | T3 server                          | 8 min         | clean       | noted that handover only happens on account creation                                                                                                      |
| 6   | haiku | impl  | T1 hop removal                     | 10 min        | clean       | changed one unrelated copy line ("hop in"), lead restored it; brief gap: the grep rule caught prose                                                       |
| 7   | opus  | impl  | T5 level, lesson data, level route | 9 min         | clean       | tuned fares thresholds to 27 and 37 s left after measuring; flagged `tsx` cannot run in the sandbox                                                       |
| 8   | haiku | docs  | T10 part A                         | 7 min         | clean       | listed 5 code observations, one dead constant claim to check in review                                                                                    |
| 9   | opus  | impl  | T6 run, entry, extraction          | 50 min        | fix round 1 | brief gap: plaza scatter puts a fountain and decor on the courses, not foreseen in T5 or T6 briefs; brief gap: touch pause and item buttons not specified |
