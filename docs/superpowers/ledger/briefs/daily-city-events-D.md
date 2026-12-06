# Brief D — docs for daily city events

## Workspace

- Worktree: `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/dce-docs`, branch `dce-docs`, base SHA `70e6b41`.
- Your workspace is that worktree. Stay there even if a system note names another directory.
- First confirm `git log -1` shows the base SHA.
- Markdown only. You change no code, no tests, no `.env` files. Never read or print secret files; never put `.env` in a shell command.
- `git commit` in this worktree needs the sandbox off (index.lock). Never amend, never `git reset --hard`. Do not push. Use your own session's Co-Authored-By line.
- Use `rg`, not `grep`; `trash` as its own Bash call, not `rm`.
- Every search has an explicit bound. Your final reply is the report, under 2,500 characters.

## Goal

The feature "daily city events" is fully merged at the base SHA. Bring the docs in line with the code. Obsidian-flavoured Markdown: `[[wikilinks]]` between notes, the heading and table style each file already uses.

**Rule: every sentence you write must be backed by a line of code you have read.** Do not copy claims from the spec or from this brief without finding them in the code. While reading, list anything in the code that looks wrong or that contradicts the spec; that list is half the value of this task.

## Read first

- Spec: `docs/superpowers/specs/2026-12-06-daily-city-events-design.md`.
- Ledger decisions: `docs/superpowers/ledger/daily-city-events.md`.
- Code: `shared/src/cityEvents.ts`, `shared/src/protocol.ts` (search `day`), `server/src/cities/cityStore.ts`, `server/src/cities/days.ts`, `server/src/cities/eventsHelper.ts`, `server/src/cities/eventsHelperThread.ts`, `server/src/config.ts` (search `CITY_EVENTS_DAY`), `server/src/game/lobby.ts`, `server/src/game/roadNetwork.ts` (search `stretch`), `server/src/game/simulation.ts` (`createCityRuntime`), `server/src/game/party.ts` (search `day`), `server/src/game/host/protocol.ts`, `server/src/game/host/workerPool.ts`, `server/src/game/host/worker/runWorldWorker.ts`, `server/src/http/public.ts` (events route), `server/src/http/gameSocket.ts` (search `day`), `client/src/app/api.ts` (`fetchCityEvents`), `client/src/play/match.ts` (search `dayEvents`, `announceEvents`), `client/src/game/cityEventsLine.ts`, `client/src/ui/minimap.ts` (search `events`), `client/src/render/eventLayout.ts`, `client/src/render/eventDressing.ts`, `client/src/render/smashables.ts`, `client/src/render/closures.ts` (`outwardEnds`), `client/src/dev/cameraParams.ts` (`day`).

## What to write

1. `docs/gdd/Game Design Document.md`: a new section on the daily city events (what changes each day, the three kinds, shut versus clog, what the player sees: the "Today in …" line, minimap marks, crowds, hole, roadworks; that everyone on the server shares the same day; no weather). Find the design pillar that talks about the changing city (`rg -n -i "pillar|changing" "docs/gdd/Game Design Document.md"`) and make its wording match what now exists.
2. `docs/architecture/City Pipeline.md`: the day's city = base city + events, derived at load on both sides (`applyCityEvents`); how events are picked (seed, kinds, the limits the picker enforces: read the constants and name them with values); the new smashable kinds.
3. `docs/architecture/Protocol.md`: `day` in public `hello`, `welcome`, `roundStart`, `partyState`; `GET /api/cities/:id/events` with its statuses and cache header; which days are accepted.
4. `docs/architecture/Server.md`: runtimes per city and day (how many are kept), the lobby's day rule, the helper thread for the pick (timeout, failure behaviour), events passed to world workers in `create`, the prewarm message. The file's current description of worker prewarm is out of date: rewrite it from the code. `CITY_EVENTS_DAY`.
5. `docs/architecture/Navigation.md` and `docs/architecture/Game Rules.md`: what changes for routing, fare time limits, drop-offs, spawn points and AI traffic near events. Only what the code does.
6. `docs/architecture/Client.md`: load order (base city and events fetched together, then applied), day mismatch handling, minimap marks, event dressing and its figure caps per quality tier, keep-outs for street life, the dev camera page's `day` parameter.
7. `docs/architecture/Local Setup.md`, only if it lists env settings: add `CITY_EVENTS_DAY`.
8. `docs/index.md`: only if it lists features or notes that need a new line.

Keep each addition short: a section of 5–20 lines per file, tables where the file uses them. Do not restate the spec; link to it once from the GDD section.

## Done check

- `rg -n "CITY_EVENTS_DAY|applyCityEvents|/events" docs/architecture docs/gdd` shows your additions.
- Every `[[wikilink]]` you add points to a file that exists.
- `timeout 120 npx prettier --check docs` passes if the repo formats docs (check `package.json` scripts and `.prettierignore`; if docs are ignored, skip and say so).
- Commit on `dce-docs`.

## Report

```
SHA: <full sha>
Files: <file → section added or changed>
Looks wrong: <path:line — one line each; "none" if none>
Doc claims I could not back with code and left out: <list | none>
Open questions: <none | list>
```
