# Ledger — ads market (projects 2–4)

Integration branch `feat/ads-market`, worktree `.claude/worktrees/ads-market`. Spec: `docs/superpowers/specs/2026-12-01-advertising-2-4-design.md`. Advisor: on (asked).

## Decisions
- User: "just use /power-rangers to implement it e2e" — no brainstorm; all design points are Claude's calls, listed in the spec.

## Pitfalls
- P1 Never pipe a test command into rg/tail before deciding success; check the real exit code.
- P2 New tables must be in `reset()` in `server/src/test/database.ts` (done in contracts).
- P3 `bigint` columns come back from pg as strings: convert with `Number()` at the repository edge.
- P4 Route params that are not valid UUIDs / creative ids answer 404 before touching the DB.
- P5 Another advertiser's resource is 404, never 403.

## Tasks
| Task | Tier | Depends | Status | Branch | SHA | Next |
|---|---|---|---|---|---|---|
| C contracts | lead | – | merged | feat/ads-market | 16ca3a0 | – |
| T1 accounts + guards | opus | C | dispatched | ads-t1 | | verify |
| T2 PNG check | haiku | C | dispatched | ads-t2 | | verify |
| T3 selection + catalog | haiku | C | dispatched | ads-t3 | | verify |
| T4 visibility + sightBlocked | haiku | C | dispatched | ads-t4 | | verify |
| T5 ledger + impression store | opus | C | dispatched | ads-t5 | | verify |
| T11 client adsLoaded | haiku | C | dispatched | ads-t11 | | verify |
| P1 portal scaffold + auth pages | haiku | C | dispatched | ads-p1 | | verify |
| T6 creative routes | haiku | T1,T2 | waiting | | | |
| T7 campaign routes + report | haiku | T1 | waiting | | | |
| T8 Stripe + billing + refunds | opus | T1,T5 | waiting | | | |
| T9 admin moderation | haiku | T1,T3 | waiting | | | |
| T10 world integration + wiring | opus | T3,T4,T5 | waiting | | | |
| P2 creatives + campaigns pages | haiku | P1 | waiting | | | |
| P3 billing + admin pages | haiku | P1 | waiting | | | |
| DOC docs | haiku | all code | waiting | | | |
| R review | opus | DOC | waiting | | | |

## Worker runs
| # | Tier | Kind | Task | Wall time | Outcome | Notes |
|---|---|---|---|---|---|---|
