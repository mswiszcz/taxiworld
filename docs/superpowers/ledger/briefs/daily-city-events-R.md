# Brief R — review of the merged range

## Workspace

- Read-only review of `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/daily-city-events`, branch `daily-city-events`, at SHA `70e6b41`. Range: `d292307..70e6b41` (`git diff d292307..70e6b41 -- shared server client`).
- Change no tracked file. Write only your report file: `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/daily-city-events/docs/superpowers/ledger/briefs/daily-city-events-review.md`. Do not commit.
- You may run tests and small throwaway scripts (place them in `$TMPDIR`; `tsx` needs the sandbox off). Every run in the foreground with `timeout 600`. Do not start the dev server or a browser. Do not run the full suite: the lead runs it once.
- Never read or print secret files; never put `.env` in a shell command. Use `rg`, not `grep`.
- The machine is under heavy load; a timing-sensitive test that fails should be re-run alone before you report it.

## Context

Spec: `docs/superpowers/specs/2026-12-06-daily-city-events-design.md`. Ledger with decisions and what each task did: `docs/superpowers/ledger/daily-city-events.md`. Briefs of each task sit beside this file.

The feature was built by five workers in parallel on one contract. Each task was verified alone. Nobody has yet read the whole range as one change. **The seams between tasks are where you look hardest.**

## Review order

Architecture, code quality, tests, performance. Then these specific questions; answer each one explicitly with evidence (`path:line`), even when the answer is "fine":

1. **Midnight.** A player loads the city at 23:59:50 UTC and says hello at 00:00:05. A player parked in a world of yesterday reconnects after midnight. A party round opens before midnight and ends after. A world worker prewarmed for yesterday receives a `create` for today. Follow each through client and server. Can any client end up in a world whose props differ from the city it built?
2. **Prop indices.** Smashable and blockade state is addressed by index into `props`. Is the index space identical on client, main thread and world worker for the same day, in every path (in-process host, worker host, party, resumed session)? What if the events route and the world disagree (pick failed on one side)?
3. **Failure of the pick.** Helper thread crashes, times out, or the city file is missing. What does a public join see? A party? The HTTP route? Is anything cached that should not be? Any unhandled rejection or leaked thread on shutdown?
4. **Trust boundary.** `day` arrives from clients in `hello` and in the HTTP query. Can a client make the server pick or cache for arbitrary days, grow memory, or spawn helper threads without bound (many cities × days, concurrent requests)?
5. **Sealing.** Can a cab, bot, AI car, coin, customer pick-up or drop-off, or a respawn end up inside a shut stretch? Look at respawn and unstick paths, bots' routing, and customers spawned before the stretch existed (parked players of the same day are fine). Roadworks: traffic is cut there; can a bot or fare route still pass (it should)?
6. **Determinism.** Does `pickCityEvents` give the same result in Node (server, helper thread) and in the browser (the dev page) for the same city and day? Look for iteration-order, float-formatting, `Math` function and locale dependencies. Events travel as JSON to the client: is anything lost in the round trip that `applyCityEvents` or the renderer relies on (object identity of `ends` in `client/src/render/cityView.ts` `addClosures` is one to check: the match builds props from the fetched events, are they the same objects)?
7. **Client lifetime.** Does anything built for the events leak on match dispose or on a party's next round (geometries, materials, the ground decal material)?
8. **Dead code and leftovers.** Stubs, unused exports, options no caller passes, tests that assert nothing, code comments (the project allows none), alias methods.
9. **Tests.** Which behaviour in the spec has no test? Which test would still pass if the feature were removed?

## Severity

- S1: wrong behaviour a player or operator will hit, data loss, crash, security.
- S2: wrong behaviour in an edge case, a leak, a seam that will break on the next change.
- S3: quality, naming, small duplication.

## Report file

Per finding: severity, `path:line`, what happens (concrete inputs → wrong result), the fix you recommend. Then the nine answers. Verify each S1/S2 by reading the code path end to end or by running something; mark anything unverified as such. No praise, no summary of what the feature does.

Final reply: the report path, then one line per finding (severity, `path:line`, six words). Under 2,500 characters.
