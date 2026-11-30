# cf-pickup — players cannot pick up passengers

First read `docs/superpowers/ledger/briefs/cf-common.md` (in your worktree) and follow it. Load the `superpowers:systematic-debugging` skill and follow it.

- Worktree `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/cf-pickup`, base SHA given in your message.
- Ports: server 3121, client 5221. Browser session `cf-pickup`.
- Fence: read anything. Edit `server/src/game/*`, `client/src/game/*`, `client/src/play/*`, `client/src/net/*`, `client/src/ui/*` and their tests. Anything else: report first.

## The bug (user's words)

"I cannot pick up any passenger (for some reason there is a first one already selected for me or I cannot pick up anyone)."

## What the lead knows

- Server pickup: `server/src/game/simulation.ts` `handleFares` (~line 913): the cab must be on shift, not parked, not airborne, slower than `STOPPED_SPEED` (2.5 m/s) and within `PICKUP_RADIUS` (9 m); `CustomerPool.takeNearest` (`server/src/game/customers.ts` ~136) skips customers reserved for another cab. A first customer is placed near each new cab via `ensureNear(..., firstCustomerRadius 150, cab.net)` (~line 620) — check whether that reserves it, and whether the client then shows it as "selected" (objective/route ribbon) while the player stops next to others.
- Client side to check: `client/src/game/{objective,firstDrive,navigation}.ts`, `client/src/play/{presentation,match}.ts`, the HUD and markers. Possible causes, none confirmed: the shift never starts (`startShift` / Enter), the cab never counts as "stopped" (speed or `parked`/`airborne` flags, e.g. the cab never settles on sloped ground), reservation, client prediction disagreeing with the server, or markers drawn where the server's customer isn't.

## Do

1. Reproduce in the real game: start a shift, drive to the highlighted customer, stop, and also stop next to a different customer. Record what the server state says (write a temporary server-side log or a vitest that runs the `Simulation` with the London city data) and what the client shows.
2. Find the root cause with evidence. Write a failing test first that captures it, then fix it.
3. Confirm in the browser that a pickup now works (screenshot of a passenger aboard / fare HUD).

Report also: the root cause in two plain sentences, and how you proved it.
