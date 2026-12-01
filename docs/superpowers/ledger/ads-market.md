# Ledger — ads market (projects 2–4)

Integration branch `feat/ads-market`, worktree `.claude/worktrees/ads-market`. Spec: `docs/superpowers/specs/2026-12-01-advertising-2-4-design.md`. Advisor: on (asked).

## Decisions

- User: "just use /power-rangers to implement it e2e" — no brainstorm; all design points are Claude's calls, listed in the spec.

## Pitfalls

- P6 After a merge that adds a dependency, run `npm install` in the integration worktree (cloned node_modules lack it).
- P1 Never pipe a test command into rg/tail before deciding success; check the real exit code.
- P2 New tables must be in `reset()` in `server/src/test/database.ts` (done in contracts).
- P3 `bigint` columns come back from pg as strings: convert with `Number()` at the repository edge.
- P4 Route params that are not valid UUIDs / creative ids answer 404 before touching the DB.
- P5 Another advertiser's resource is 404, never 403.

## Tasks

| Task                            | Tier  | Depends  | Status     | Branch          | SHA     | Next   |
| ------------------------------- | ----- | -------- | ---------- | --------------- | ------- | ------ |
| C contracts                     | lead  | –        | merged     | feat/ads-market | 16ca3a0 | –      |
| T1 accounts + guards            | opus  | C        | merged     | ads-t1          | b44fee6 | –      |
| T2 PNG check                    | haiku | C        | merged     | ads-t2          | ae65412 | –      |
| T3 selection + catalog          | haiku | C        | merged     | ads-t3          | 0beffe2 | –      |
| T4 visibility + sightBlocked    | haiku | C        | merged     | ads-t4          | merged  | –      |
| T5 ledger + impression store    | opus  | C        | merged     | ads-t5          | 3acfdb6 | –      |
| T11 client adsLoaded            | haiku | C        | merged     | ads-t11         | c32aed1 | –      |
| P1 portal scaffold + auth pages | haiku | C        | merged     | ads-p1          | 0beffe2 | –      |
| T6 creative routes              | haiku | T1,T2    | merged     | ads-t6          | merged  | –      |
| T7 campaign routes + report     | haiku | T1       | merged     | ads-t7          | merged  | –      |
| T8 Stripe + billing + refunds   | opus  | T1,T5    | merged     | ads-t8          | merged  | –      |
| T9 admin moderation             | haiku | T6,T10   | dispatched | ads-t9          |         | verify |
| T10 world integration + wiring  | opus  | T3,T4,T5 | merged     | ads-t10         | merged  | –      |
| P2 creatives + campaigns pages  | haiku | P1       | merged     | ads-p2          | merged  | –      |
| P3 billing + admin pages        | haiku | P1       | merged     | ads-p3          | merged  | –      |
| DOC docs                        | haiku | all code | waiting    |                 |         |        |
| R review                        | opus  | DOC      | waiting    |                 |         |        |

## Worker runs

| #   | Tier   | Kind   | Task                           | Wall time | Outcome               | Notes                                                                                                |
| --- | ------ | ------ | ------------------------------ | --------- | --------------------- | ---------------------------------------------------------------------------------------------------- |
| 1   | haiku  | impl   | T2 PNG check                   | ~10 min   | clean                 | didn't read ledger pitfalls (n/a here)                                                               |
| 2   | haiku  | impl   | T11 client adsLoaded           | ~10 min   | fixed (lead touch-up) | report() marked slots reported with no listener — brief gap (said 'no throw', not 'no state change') |
| 3   | haiku  | impl   | T4 visibility + sightBlocked   | ~11 min   | clean                 | red-first only on 2 of 7 rules                                                                       |
| 4   | opus   | impl   | T1 accounts + guards           | ~13 min   | clean                 | done check named non-existent auth.test.ts (brief gap, harmless)                                     |
| 5   | haiku  | impl   | T3 selection + catalog         | ~14 min   | clean                 | added a 3-campaign weight test itself (brief's 2-campaign test couldn't catch walk bug — brief gap)  |
| 6   | haiku  | impl   | P1 portal scaffold             | ~14 min   | clean                 |                                                                                                      |
| 7   | opus   | impl   | T5 ledger + impressions        | ~15 min   | clean                 |                                                                                                      |
| 8   | haiku  | impl   | P3 billing + admin pages       | ~10 min   | fixed (lead touch-up) | refreshMe returned void, causing double /me + stale topbar — brief gap in P1 page contract           |
| 9   | haiku  | impl   | T7 campaigns + report          | ~13 min   | clean                 | reported one unreproduced test failure; lead reran 3× green                                          |
| 10  | haiku  | impl   | T6 creative routes             | ~14 min   | clean                 | onRequest guard (better than brief)                                                                  |
| 11  | haiku  | impl   | P2 creatives + campaigns pages | ~13 min   | fixed (lead touch-up) | 'see the methodology' had no target — brief gap (my wording)                                         |
| 12  | opus   | impl   | T8 Stripe + billing + refunds  | ~18 min   | fixed (lead touch-up) | refundParts not scoped by advertiser (flagged by worker; T5 brief gap)                               |
| 13  | opus   | impl   | T10 world integration          | ~20 min   | clean                 | prefix '/advertise/' in brief broke static redirect — worker fixed (brief gap)                       |
| 14  | haiku  | impl   | T9 moderation                  | ~7 min    | clean                 |                                                                                                      |
| 15  | haiku  | docs   | DOC                            | ~9 min    | clean                 | flagged PUBLIC_URL default (also in review), SREM/GETDEL crash window                                |
| 16  | opus   | review | R range 9cdcabb..67dd0ac       | ~12 min   | –                     | S1 0, S2 2 (refund stranding, admin-by-email takeover), S3 6                                         |
| 17  | opus   | impl   | FIX1 review fixes              | ~8 min    | fixed (lead touch-up) | duplicate-refund check counted failed refunds                                                        |
| 18  | sonnet | verify | FIX1                           | ~3 min    | –                     | 4 fixed, S2-1 partial (no cancel) → known limit                                                      |

## Gate

96bd929 (code final; later commits docs only): typecheck 0, lint 0, vitest 167 files / 2644 tests green.
