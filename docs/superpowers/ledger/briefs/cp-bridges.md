# cp-bridges: dual-carriageway bridges and superstructure

Read `cp-common.md` first. Base SHA: see dispatch message. Ports: server 3152, client 5252. Mapgen allowed.

Read: `shared/src/physics.ts` (`BridgeSpan` :78, `BRIDGE` :87, `bridgeSpans` :613, rails), `client/src/render/cityGeometry.ts` `buildBridges` (:1207, called :200), `tools/mapgen/validate.ts` `bridgeErrors`, tests `shared/src/physics.test.ts` (:475 "with a bridge over a river", :621 "with a bent bridge"), `client/src/render/cityGeometry.test.ts` (:338-475 bridge tests), docs `docs/art/City and Landmarks.md:78`, `docs/architecture/Terrain and Physics.md:76-83`, `Client.md:132`, `City Pipeline.md:246`, and the previous rounds' briefs `docs/superpowers/ledger/briefs/cl-bridges.md`, `cl-fix-bridges.md` with the user's earlier complaint ("hanging too low, look poor, bands don't work, messy — a bridge is usually straight").

## Problem (user screenshot, default London city, a Thames bridge with two parallel one-way carriageways)

- A parapet wall runs straight across a carriageway where the ramp starts (rail of one carriageway's span crossing the other).
- Long pale kerb wedges rise out of the road between the carriageways (inner parapets/deck edges of the two separate decks, at ramp heights that differ).
- A dark sunken band where the street meets the ramp foot.
  Cause: each road gets its own deck span with both side rails; parallel carriageways are not merged.

## Required result

1. Carriageways that cross together (parallel within a few metres, overlapping along the axis) form one deck: one level profile, one deck surface covering both carriageways and the gap between them, parapets only along the outer edges, none across or between lanes. Rails never cross a drivable road surface. Ramps meet the street flush (no step, no dark band, no z-fighting).
2. Superstructure above the deck on long spans (river crossings): a believable bridge structure — e.g. steel through-truss or arches with hangers — chosen per bridge (vary by span length or seed), merged into few draw calls, visual only (no physics), leaving ≥ 5.5 m clear above the road and not blocking the chase camera badly. Short overpasses stay plain.
3. Physics and rendering agree (deck height the car drives on = deck drawn). Validation (`bridgeErrors`) flags rails crossing a carriageway.

## Process

Design the merge in `bridgeSpans`, regenerate all four cities, then judge from the chase camera on the screenshot bridge (find it in london; it's a Thames crossing with two one-way carriageways and traffic) and at least one other bridge per city. Before/after screenshots, both the ramp start and mid-span. Look at them yourself; iterate until they look like a real bridge.

## Tests

Behaviour: parallel carriageways share one deck; no rail crosses a road; superstructure clears the road by ≥ 5.5 m; existing bridge tests stay green or are updated with a reason. ≤ 40-char names, contexts start with when/with/without. Break each new rule once and report which test went red.

## Fence

`shared/src/physics.ts` (`bridgeSpans` and bridge types/constants only; another worker may touch collision helpers), `client/src/render/cityGeometry.ts` (`buildBridges` and bridge helpers only; another worker edits building functions in the same file), `tools/mapgen/validate.ts`, `shared/data/*.json`, their tests, the bridge docs above.
