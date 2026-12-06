# Brief C1 — client: load and show the day's city

## Workspace

- Worktree: `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/dce-client`, branch `dce-client`, base SHA given in the dispatch message.
- Your workspace is that worktree. Stay there even if a system note names another directory; those notes belong to the lead.
- First confirm `git log -1` shows the base SHA.
- Run every check in the FOREGROUND wrapped in `timeout 600`. Never end your turn waiting for a background run: its notification will not reach you.
- Report as soon as the done check passes. Commit BEFORE reporting.
- `git commit` in this worktree needs the sandbox off (index.lock). If a hook aborts the commit, re-add and commit again. Never amend, never set core.hooksPath, never `git reset --hard`.
- If a command is denied, stop and report; don't ask the lead to run it.
- Never read or print secret files or env output. Do not put `.env` in any shell command.
- Stay in the fence. If you need a change outside it, stop and ask the lead in your report.
- Every search, loop and retry has an explicit bound.
- Your final reply is the report. Keep it under 3,000 characters.
- Use your own session's Co-Authored-By line. Do not push.
- npm in the sandbox: prefix with `npm_config_cache=$TMPDIR/npm-cache`. Use `rg`, not `grep`; `trash`, not `rm`.
- Do not start a browser or the dev server.
- Code style: no comments in code, self-explanatory names, no alias methods, no new dependencies. Zero lint or type warnings.

## Read first

- `docs/superpowers/specs/2026-12-06-daily-city-events-design.md`, sections "What the player sees" and "Client". Where this brief is more specific, the brief wins.
- `shared/src/cityEvents.ts` — the contract: `CityEvent`, `CityEventsResponse`, `applyCityEvents`, `isShutEvent`. Do not edit it.
- `shared/src/protocol.ts`: the public `hello` now requires `day`; `WelcomeMessage.day: string`; `PartyStateMessage.day: string | null`; `RoundStartMessage.day: string`. Already changed; the client does not compile until you use them.
- `client/src/app/api.ts:92` (`fetchCity`), `client/src/play/cityCache.ts`.
- `client/src/play/match.ts:160-175` (`MatchSetup`), `:285-470` (`start`), `:540-560` (welcome handling), `:640-720` (toasts), `:1280-1295` (hit words by prop kind).
- `client/src/main.ts:280-375` (how public play and party rounds build a `Match` and send `hello`).
- `client/src/game/partyFlow.ts:55-80`, `client/src/play/partySession.ts:120-180`, `client/src/play/partyRounds.ts`.
- `client/src/ui/minimap.ts` (whole file), `client/src/game/minimapRoute.ts`.
- `client/src/play/presentation.ts:75-175`, `client/src/ui/hud.ts:335-350` (`toast`).

## What to build

### 1. Fetch the day's events

In `client/src/app/api.ts`:

```ts
export function fetchCityEvents(city: CityId, day?: string): Promise<CityEventsResponse>;
```

`GET /api/cities/${city}/events`, plus `?day=${day}` when `day` is given. Use the same `request` helper as `fetchCity`. No caching.

### 2. Build the match from the day's city

- `MatchSetup` gains `day?: string`. Party rounds set it to the round's day. Public play leaves it undefined, meaning "the server's today".
- In `Match.start`, load the base city and the events together (add `fetchCityEvents(this.setup.city, this.setup.day)` to the existing `Promise.all`; a failure shows the same "Couldn't load the city" failure as today).
- The city used for everything after that point is `applyCityEvents(baseCity, response.events)`: collision, minimap, city view, navigation graph, drop-offs, `this.city`. The base city object in the cache is never mutated.
- Keep `response.events` and `response.day` on the match.
- The connector must receive the day so the public `hello` can send it: change the connect call so the `hello` sender gets `response.day`. In `client/src/main.ts` the public `hello` adds `day`. The party `hello` sends no day.
- When a welcome arrives whose `day` differs from the loaded day: `console.error` it and leave the match through the existing exit path (`callbacks.exit()`). Do not try to recover.

### 3. Parties

- The round's `day` from `roundStart` travels with `map` everywhere the client carries a round to mount (`partyFlow` mount effect, `partySession`, `partyRounds`, `main.ts:288-294`) and ends up in `MatchSetup.day`.
- If the client can mount a round from `partyState` without a `roundStart` (late join or resume), use `PartyStateMessage.day` there. Say in the report whether that path exists.

### 4. Minimap

`Minimap` receives the events (constructor argument after `city`). In the pre-rendered city layer (`paintCity`), after roads:

- Shut events: stroke `event.path` with width `event.roadWidth` in a red (`#e5484d`), then a short perpendicular bar at each end (`event.ends[i].width` long, 2 px) in the same colour.
- Roadworks: stroke `event.path` with width `event.roadWidth` in amber (`#f5a524`) with a dashed line (`setLineDash([3, 3])` in map pixels; reset the dash afterwards).

Use the same world-to-map transform the roads use. If the file already has colour constants, add these two beside them.

### 5. The "Today in …" line

New pure module `client/src/game/cityEventsLine.ts`:

```ts
export function cityEventsLine(place: string, events: readonly CityEvent[]): string | null;
```

Rules:

- No events: `null`.
- Labels: `protest` → `protest`, `collapse` → `road collapse`, `roadworks` → `roadworks`.
- An event with a street: `` `${label} on ${street}` ``. Without: the label alone.
- Order: shut events first (in list order), then roadworks (in list order).
- Remove exact duplicate phrases.
- At most 3 phrases; if more remain, append `` `and ${n} more` `` as a final item.
- Join with `, `. Result: `` `Today in ${place}: ${joined}` ``.

Examples (these are the test cases):

| events (kind, street)                                              | result                                                                          |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| none                                                               | `null`                                                                          |
| protest Wardour Street                                             | `Today in London: protest on Wardour Street`                                    |
| roadworks Strand; protest Wardour Street                           | `Today in London: protest on Wardour Street, roadworks on Strand`               |
| collapse (no street); roadworks (no street); roadworks (no street) | `Today in London: road collapse, roadworks`                                     |
| protest A; collapse B; roadworks C; roadworks D; roadworks E       | `Today in London: protest on A, road collapse on B, roadworks on C, and 2 more` |

Show the line once per match with `hud.toast`, when the first shift ceremony begins (the `"first"` ceremony in `client/src/play/presentation.ts`). `place` is the same place name the loading screen uses (`this.place` in the match). If party rounds never run that ceremony, show it when the welcome arrives instead; say in the report which hook each mode uses. Use the neutral/info tone already used for informational toasts; name the tone in the report.

### 6. New smashable kinds

`SmashableKind` gained `cone` and `barrier`. Fix whatever no longer type-checks inside your fence (for example the hit words near `match.ts:1290`: use `CONE!` and `BARRIER!` in the style of the existing words). Do not touch `client/src/render/**`: rendering the new kinds is another task.

## Edge cases

- The events fetch rejects or returns a non-OK status: same failure screen as a failed city load; no partial match.
- The match is disposed while loading: no connect, no leak (follow the existing `this.disposed` checks).
- A party round's day differs from "today" (round started before midnight): the fetch uses the round's day.
- Zero events: everything works as before, no toast, no minimap marks.

## Tests

- `cityEventsLine`: the table above, one test per row.
- Party flow: `roundStart` with a day mounts a round carrying that day (extend the existing `partyFlow`/`partySession` tests; update every fixture that the protocol change broke, do not delete tests).
- `fetchCityEvents`: URL with and without `day`, following how `api.ts` functions are tested today (if none are, skip and say so).
- If `Match.start` has tests, add: the day's city (with an event's blockade in `props`) reaches collision; a failed events fetch shows the failure. If it has none, skip and say so.

Do not test zod schemas, constants or canvas pixels.

After the tests pass, break each rule of `cityEventsLine` once (ordering, dedupe, the 3-phrase cap) and paste in the report which test went red.

## Fence

`client/src/**` except `client/src/render/**`. You may NOT edit `shared/**`, `server/**` or `client/src/render/**`. If something in `client/src/render/**` no longer type-checks because of the contract, stop and report it.

## Done check

```
timeout 600 npx tsc -p shared --noEmit
timeout 600 npx tsc -p client --noEmit
timeout 600 npx eslint client
timeout 600 npx prettier --check client/src
timeout 600 npx vitest run --project client
```

Fix until all pass, at most 3 attempts per failure. If a test fails that you did not touch, check whether it also fails on the base SHA before blaming your change; report it either way.

## Report

```
SHA: <full sha>
Scoped tests: <command> → <result>
Rule breaks: <rule → test that went red>
Hooks: where the toast fires (public / party); toast tone; whether a partyState-only mount path exists
Open questions: <none | list>
```
