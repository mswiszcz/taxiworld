# Daily city events — design

Status: draft for approval · 2026-12-06

Related: [[Game Design Document]], [[Navigation]], [[City Pipeline]], [[Protocol]], [[Server]], [[Game Rules]]

## Intent

The original pitch promised an "ever changing city (constructions, activists blocking roads, natural disasters destroying roads, snow, protestors)". None of it was built. The city is identical on every visit.

This adds the missing part: **every day the server changes something in the city** — a riot shuts one street, roadworks clog another, a burst water main takes out a third. Everyone playing that day drives the same changed city. Tomorrow it is different.

Why daily: public play has no rounds, only staggered personal shifts in a shared world, so "every round" has no meaning there. A day is a unit every player shares. It also fits pillar 5 ("Know the real city"): a player learns today's city over a few shifts, and that knowledge expires tomorrow.

## Goals

- The city a player drives today differs from yesterday's in ways that change routes.
- Every player on a given day, in public play and in private parties, sees the same events.
- Fares stay fair: time limits, the GPS, bots and traffic all account for the day's events.
- No daily manual work. Events are picked automatically.

## Non-goals

- **Weather of any kind** (snow, rain, fog, grip changes, lighting changes). Rejected by the owner as too expensive. Not deferred — out.
- Events that start, end or move while a world is running.
- Hand-authored or scheduled events, an admin UI, live-ops tooling.
- Per-round event sets in parties.
- Events that reward or punish score directly (no "riot bonus").

## Anti-goals

- A player hits a closure the GPS did not warn about while a fare is ticking.
- A customer, drop-off, coin, parcel or spawn point ends up unreachable or inside a closed stretch.
- A fare's time limit ignores the detour a closure forces.
- Roads change under a player mid-shift.
- Events read as random clutter rather than as something happening in the city.

## What the player sees

Decided with the owner unless marked _(my call)_.

- Each day a handful of events sit on streets across the city. Two effects exist:
  - **Shut** — the street is closed across its full width. Nothing drives through.
  - **Clog** — the street is narrowed by smashable obstacles. A player can weave through or plough in and lose speed. Routes do not change.
- First-version event types:

| Event                                 | Effect | Looks like                                        |
| ------------------------------------- | ------ | ------------------------------------------------- |
| Roadworks                             | Clog   | One side coned off, smashable barriers, sign      |
| Protest / riot                        | Shut   | Barricade at each end, crowd standing between     |
| Collapsed road (burst main, sinkhole) | Shut   | Barriers at each end, broken road surface between |

- _(my call)_ Shut streets are marked on the minimap, and the GPS route avoids them from the first second of the shift.
- _(my call)_ At shift start one short line names the day's events, e.g. "Today in London: riot on Wardour Street, roadworks on the Strand". Street names come from the road data where present; an event on an unnamed road is described by type only.
- _(my call)_ Private parties use the same day's events as public play, for whichever map the round runs on.

## Approaches

**A. Today's city = base city + extra props, derived at load — chosen.** The server picks the day's events from the date and tells each client. Both sides run the same shared code, which adds the events to the city as props before graphs and collision are built. A shut street reuses the existing `blockade` prop; a clog reuses the existing smashable props. Routing, fare limits, bots and traffic read structures built with the events already in, so they need little or no change. Cost: events cannot change during a day, and blockades have only ever been used at the map edge.

**B. Roads that open and close while the world runs.** Allows moving riots and timed closures. Needs invalidation of every cache (routes, fare limits, drop-off points, traffic lanes) and live updates to clients. Much more failure surface for a behaviour nobody asked for.

**C. Pre-bake city variants in mapgen.** No runtime logic, but ~1 MB re-download per variant, N copies of each city in the repo, and the city repeats on a fixed cycle.

The owner picked A: it reuses how the game already closes roads, and a daily cadence is exactly what it supports.

## How it works

### The day

- A day is a UTC calendar date, the same boundary daily challenges use (`shared/src/challenges.ts:307`), so both roll over together.
- A world takes the day that is current when it is created and keeps it until it closes. Nobody's roads change mid-shift.
- _(my call)_ Public worlds only close when empty, so a busy world could outlive its day. The lobby therefore stops placing new players into worlds from an earlier day (a player who reloads after midnight joins the new day's world, not the older world with their parked cab). Old-day worlds drain and close.

### Picking events

A pure function in `shared/`: `(city data, day) → event list`. Same inputs always give the same list. It uses the existing seeded generator (`shared/src/random.ts`), seeded from the city id and the day.

Each event records its type, the road stretch it occupies, and enough placement data to derive its props.

Rules the picker must enforce — it rejects candidates until all hold:

- Closing a stretch must not split the road graph: every remaining spawn point, landmark drop-off and coin site stays reachable by road.
- _(my call)_ A shut stretch contains no junction. It runs between two neighbouring junctions, or along part of that span. Otherwise side streets keep the inside live and the crowd would stand on a working road.
- _(my call)_ A shut stretch is sealed. Each end is closed from building line to building line, so nobody squeezes past on the pavement. The picker measures the gap and skips stretches it cannot seal (plazas, parks, open frontage).
- No landmark drop-off lies inside or right next to a shut stretch.
- _(my call)_ Spawn points may lie inside a shut stretch. Spawn points are the customer stops, parcel spots and fare-time stops, and they are dense: only about 5–13 % of candidate streets have none nearby, so forbidding them would confine closures to a few minor streets. Instead the day's city drops the spawn points inside or right next to a shut stretch — no customers wait on a closed street that day. The picker caps how many stops one closure may remove.
- Never on a bridge, on a ramp, or within the keep-out distance of a perimeter blockade.
- Events keep a minimum distance from each other.
- Shut events go only on roads the routing graph uses (`BOT_ROAD_KINDS`); otherwise they change nothing.

Left to the builder: the number of events per city (starting point: about 8 in full London, 2–4 in a district, mixed roughly half shut, half clog), stretch lengths, minimum spacing, and whether to cap the worst-case detour.

### Turning events into the day's city

A second pure function in `shared/`: `(base city data, event list) → city data for the day`.

- A shut event adds two `blockade` props, one at each end of the stretch, wide enough to seal it wall to wall.
- A shut event removes the spawn points inside or right next to its stretch. Check what indexes spawn points (fare-time cache, customers, parcels) before removing; if anything is keyed by position in the list, mark them unused instead of shifting the list.
- A roadworks event adds smashable props along one side of the stretch.
- **New props are appended after the base props.** Broken-prop state is synced by prop index (`welcome.brokenProps`, `propRestored`), so base indices must not shift.
- The city JSON on disk and the `/cities/:id` response stay the base city. The day's city exists only in memory.

Everything downstream already reads props:

| Consumer         | Today                                                                     | With events                      |
| ---------------- | ------------------------------------------------------------------------- | -------------------------------- |
| Collision        | `blockade` → wall (`shared/src/physics.ts:875`)                           | unchanged                        |
| Routing graph    | edges dropped where collision blocks them (`shared/src/roadGraph.ts:104`) | unchanged                        |
| Fare time limits | from routing graph (`server/src/game/fareTime.ts`)                        | unchanged; detours priced in     |
| Bots             | `graph.route`                                                             | unchanged                        |
| Traffic lanes    | cut at blockades (`server/src/game/roadNetwork.ts:53`)                    | also cut at roadworks, see below |
| Drop-offs, coins | keep clear of blockades (`nearBlockade`)                                  | unchanged                        |

### Server

- `CityStore` caches one runtime per city (`server/src/cities/cityStore.ts`). It becomes one per city per day, built from the day's city. Runtimes for past days are dropped once no world uses them.
- A world is opened with its day; public and party worlds both.
- The join message carries the world's event list (new field on `WelcomeMessage`). The server stays the only source of the list; clients never pick events themselves.

### Client

- The client fetches the base city as now.
- Before it builds the city it fetches the day's event list over HTTP (`GET /api/cities/:id/events`), derives the day's city with the same shared function, and uses that for collision, the navigation graph, drop-off points and rendering.
- Shut events render with the existing closure kit (`client/src/render/closures.ts`: barriers, cones, "road closed" sign). Each event type adds its own dressing between the barriers.
- Minimap marks shut stretches. The shift-start line lists the day's events.

**Ordering constraint (checked in code):** the client builds `CollisionWorld` (`client/src/play/match.ts:325`) and `CityView` (`:356`) before it connects (`:446`). The welcome arrives later (`:543`) and can race the navigation graph build (`:454`). `CollisionWorld` has no public way to add walls or props after construction (`shared/src/physics.ts:803`, `:873`). So the builder must either give the client the event list before it builds the city, or rebuild collision and add an event layer on welcome. Either is acceptable; the requirement is that no player can drive, and no route is shown, before the day's events are in place.

### Checked against the code

1. **Blockades away from the map edge are safe.** Road geometry uses blockade positions only to skip the rounded dead-end cap on a minor road end within 12 m (`client/src/render/cityGeometry.ts:2401`). Nothing cuts or reshapes the surface, so event closures reuse `blockade`.
2. **Mapgen validation is not affected.** `validateCity` runs only from `tools/mapgen/index.ts:59`, and events are never written to city files.
3. **Traffic ignores smashables.** Its only collision is against walls while tumbling (`server/src/game/traffic.ts:289`), so cars would ghost through roadworks cones. _(my call)_ Traffic lanes are cut at a roadworks stretch through `RoadNetwork` (`server/src/game/roadNetwork.ts:167`); players and bots may still drive it.
4. **Bots have no rescue from a sealed stretch.** They route on the graph (`server/src/game/bots.ts:147`) and their only stuck handling is reversing (`bots.ts:232-235`). Removing spawn points from shut stretches is what keeps them out; nothing may spawn a car inside one.

## Art

New assets are needed for the stretch between the barriers; the barriers, cones and signs exist.

- Roadworks: reuse cones and barriers. A dug-up surface patch is optional.
- Protest: a standing crowd with placards. The crowd is client-only decoration behind the barricades — no collision, nobody can be run over. Reuse the existing pedestrian figures (`client/src/render/crowd.ts`, `walkers.ts`) where possible.
- Collapsed road: a broken-surface patch, optionally a water plume.

Dressing must fit the effects budget in [[Low-Poly Fidelity Plan]] (≤ 10 draw calls on phone for effects). Exact assets are the builder's call; the bar is that each event type is recognisable at driving speed.

## Testing

- Picker: same city and day give the same list; different days give different lists; every rule above holds across many days for every shipped city (property-style test over a date range).
- Derivation: base prop indices are unchanged; a shut stretch removes the route through it and a route around it exists.
- Server: a world keeps its day across midnight; the lobby does not place new players in an old-day world; fare limits for a route forced around a closure are longer than the base city's.
- Client: navigation avoids shut streets; a resumed session gets the same events.
- Dev: a way to run a world on a chosen day, so a specific day's city can be inspected and driven. Verify by driving, not only by stats.

## Docs to update

[[Game Design Document]] (new section on daily events; pillar 5 wording), [[Navigation]], [[Protocol]] (welcome field), [[Server]] (per-day runtimes, lobby rule), [[City Pipeline]] (base city vs day's city), [[Game Rules]].

## Left to the builder

- Counts, lengths, spacing and mix of events; whether to cap detours.
- Exact shape of the event record and the welcome field.
- Event list before city build versus rebuild on welcome, on the client.
- The cap on spawn points removed per closure.
- Dressing assets and the wording of the shift-start line.
