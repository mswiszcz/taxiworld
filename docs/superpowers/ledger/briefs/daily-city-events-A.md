# Brief A — event picker

## Workspace

- Worktree: `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/dce-picker`, branch `dce-picker`, base SHA given in the dispatch message.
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
- Code style: no comments in code, self-explanatory names, no alias methods, no new dependencies. Zero lint or type warnings.

## Read first

- `docs/superpowers/specs/2026-12-06-daily-city-events-design.md` (whole file; where this brief is more specific, the brief wins).
- `shared/src/cityEvents.ts` — the contract. Types, `applyCityEvents`, `trafficCuts`, `dayKey`, constants are final. You implement `pickCityEvents`.
- `shared/src/city.ts`, `shared/src/perimeter.ts`, `shared/src/roadGraph.ts`, `shared/src/dropoff.ts`, `shared/src/random.ts`.
- `shared/src/physics.ts`: `CollisionWorld` constructor (`:362`), `isBlocked` (`:515`), `isInWater`, `addProp` (`:873`), `SMASHABLE_RADIUS` (`:182`).
- `server/src/game/simulation.ts:116-133` — how a runtime builds `CollisionWorld`, `RoadGraph` and drop-offs from city data. The picker's output must work with exactly that.
- Style references: `shared/src/dropoff.ts`, `shared/src/coins.ts` and their tests.
- City data: `shared/data/london.json`, `london-soho.json`, `london-covent-garden.json`, `london-westminster.json`.

## What to build

`pickCityEvents(city: CityData, day: string): CityEvent[]` in `shared/src/cityEvents.ts`. Pure: no `Math.random`, no `Date`, no I/O. Same city and day always give a deeply equal list. Seed `mulberry32` (`shared/src/random.ts`) from a 32-bit hash of `` `${city.id}:${day}` ``.

Two effects:

- **Shut** (`protest`, `collapse`): the street is closed wall to wall at both ends of the stretch. `ends` are the two blockades; `applyCityEvents` appends them to `props`. `obstacles` is `[]`.
- **Clog** (`roadworks`): one half of the road is filled with smashable `cone` and `barrier` props (`obstacles`); the other half stays drivable. `ends` are the two cross-sections at the stretch ends with `width` equal to the road width; they are NOT added to props (the server uses them to keep AI traffic out).

### Event fields

- `kind`.
- `street`: `road.name ?? null`.
- `path`: the stretch centreline in order, at least 2 points: interpolated start, the road's own vertices inside the stretch, interpolated end.
- `roadWidth`: `road.width`.
- `ends[0]` sits at `path[0]`, `ends[1]` at the last path point. `heading` is the road direction at that point (radians, 0 = east, counter-clockwise). A blockade's span is perpendicular to its heading (`blockadeSpan` in `shared/src/perimeter.ts`).
- All coordinates rounded to 0.1 m, headings to 0.001 rad (the list is sent as JSON).

### Candidate stretches

- Roads of kind `major` or `minor` only, `bridge === false`.
- A stretch lies on one road and contains no junction. A junction is any point where another road's vertex or segment touches this road (roads are split at shared vertices in most data, but check mid-segment crossings too), and the road's own end points. Keep both stretch ends at least 10 m from the nearest junction along the road.
- Shut stretch length: 20 m to `SHUT_MAX_LENGTH` (28 m), measured along the path.
- Roadworks stretch length: 30 m to 70 m, and `road.width >= 7`.
- Every path point is inside the perimeter with a 30 m margin (`insidePerimeter(bounds, x, y, 30)`).
- At least 30 m from every existing `blockade` prop, 15 m from every `ramp` prop, 20 m from every vertex of a bridge road, and not in water.

### Shut: sealing

Build one `CollisionWorld` from the base city. At each end, from the centreline point, step outward perpendicular to the road on both sides in 0.5 m steps, starting at `roadWidth / 2`, until `isBlocked(x, y, 0.3)` is true. Give up at 14 m beyond the road edge; if either side finds no wall, the stretch is not a candidate. The end blockade is centred between the two hits and its `width` is the distance between them plus 1 m.

### Shut: what must stay reachable

- No landmark drop-off point (from `dropoffPoints` on the base city) within 20 m of the path.
- `applyCityEvents` removes spawn points within `SHUT_SPAWN_KEEPOUT` of the path. Reject a stretch that would remove more than 6 spawn points. Across all of a day's events at most 10 % of the city's spawn points may be removed.
- Build the day's city with `applyCityEvents`, then its `CollisionWorld` and `RoadGraph` exactly as `createCityRuntime` does, and check:
  - every remaining spawn point's `graph.snap(x, y).distance` is no more than 1 m worse than in the base graph;
  - every landmark that had a non-null drop-off in the base city still has one;
  - the detour is bounded: `graph.route` from a point 12 m before the stretch to a point 12 m after it (along the road, outside the blockades) exists and is at most 500 m long.
- A stretch that fails any check is dropped and another candidate tried.

### Roadworks: obstacles

- Pick the closed side (left or right of the path direction) with the seeded generator.
- `barrier` props along the centreline every 2.4 m, offset 0.4 m into the closed side, heading along the road.
- At each end, 4 `cone` props in a diagonal taper from the kerb line to the centreline, over the first and last 6 m.
- 2 `barrier` props placed across the closed half at one third and two thirds of the length, heading perpendicular to the road.
- Skip any obstacle whose position is blocked in the base `CollisionWorld` (`isBlocked(x, y, SMASHABLE_RADIUS[kind])`) or lies within 4 m of a spawn point. If fewer than 8 obstacles survive, the stretch is not a candidate.
- The open half must stay open: no obstacle centre on the open side of the centreline.

### How many, and spacing

- Target count: `Math.round(2 + areaKm2 * 1.65)` clamped to 2..10, where area comes from `city.bounds` (full London gives 8, a district 3).
- Shut count: `Math.ceil(target / 2)`; the rest are roadworks. Alternate `protest` and `collapse` so both appear whenever there are 2 or more shut events.
- Stretch midpoints at least 150 m apart.
- If the city cannot supply enough valid stretches, return fewer events. Never throw, never loop without a bound: cap candidate attempts per event at 40 and day-graph builds per call at `target + 4`.

### Cost

Measure `pickCityEvents` for London (`performance.now()` around one call, median of 5) and state it in the report. Target: at most 1,500 ms. Build the base `CollisionWorld`, base `RoadGraph` and base drop-offs once per call. If the target cannot be met, say why and what dominates; do not weaken rules to meet it.

## Tests — `shared/src/cityEvents.test.ts`

Use the four shipped cities read from `shared/data`. Check how other shared tests load city JSON and do the same. Keep the whole file under 60 s; choose the number of days to fit (at least 10 consecutive days for London, at least 20 for each district) and state the numbers.

For every city and day:

1. Determinism: two calls give deeply equal lists.
2. Every stretch rule above holds (kinds, lengths, junction margin, perimeter margin, keep-outs, spacing).
3. Sealing invariant, on the day's `CollisionWorld`: for each shut end, every point along its span from `-(width / 2 + 1.5)` to `+(width / 2 + 1.5)` in 0.5 m steps satisfies `isBlocked(x, y, 0.9)`.
4. The three reachability checks above, recomputed independently in the test.
5. Spawn caps (6 per event, 10 % per day).
6. Roadworks: at least 8 obstacles, none on the open half, none blocked in the base world.
7. `applyCityEvents` leaves base prop indices unchanged (`day.props.slice(0, base.props.length)` equals `base.props`).

Across days:

8. At least 80 % of consecutive day pairs differ in at least one stretch.
9. London gets at least 6 events with at least 3 shut on at least 90 % of sampled days; each district gets at least 2 events with at least 1 shut on at least 80 %. If the data cannot meet this, do NOT lower the assertion silently: report the real numbers and which rule rejects most candidates.

Also test `applyCityEvents` directly with a hand-built event: empty list returns the same object; shut ends appended after base props, then obstacles; roadworks ends not appended; spawn points near a shut path removed and near a roadworks path kept. And `trafficCuts`, `dayKey`.

Do not test zod schemas, constants or type shapes.

After the tests pass, break each rule once (sealing, junction margin, drop-off distance, spawn cap, determinism) and paste in the report which test went red.

## Pitfalls

- `RoadGraph` keeps only the largest connected component. A closure that splits the graph silently drops the smaller part; the snap-distance check is what catches it.
- A blockade wall is only 1.2 m deep. Stepping outward with a radius smaller than the step can miss thin walls; verify with the sealing invariant, not by assumption.
- Do not mutate the input city or its arrays.
- Iteration order must be stable: no reliance on `Set`/`Map` insertion order produced from unordered sources, no sorting with a comparator that returns 0 for distinct items (tie-break on index).

## Fence

`shared/src/cityEvents.ts` (only `pickCityEvents` and private helpers; keep every existing export and its behaviour) and `shared/src/cityEvents.test.ts`. Nothing else.

## Done check

```
timeout 600 npx tsc -p shared --noEmit
timeout 600 npx eslint shared/src/cityEvents.ts shared/src/cityEvents.test.ts
timeout 600 npx prettier --check shared/src/cityEvents.ts shared/src/cityEvents.test.ts
timeout 600 npx vitest run --project shared
```

Fix until all pass, at most 3 attempts per failure.

## Report

```
SHA: <full sha>
Scoped tests: <command> → <result>
Measured: pickCityEvents(london) median ms; days sampled per city; events per day (min/median/max per city, shut and roadworks)
Rule breaks: <rule → test that went red>
Open questions: <none | list>
```
