# cl-bridges — straight, proper bridges

Read `docs/superpowers/ledger/briefs/cl-common.md` first. Task `bridges`, ports 3165/5265.

## Problem (user)

9. "Fix the bridges. They are hanging too low, look poor, bands don't work and they feel messy — a bridge is usually straight." The car also falls or dips on them.

## Known (lead)

- Mapgen: `tools/mapgen/convert.ts:117` `bridge: isYes(tags.bridge)`; `:352` carve skips bridges; `tools/mapgen/roads.ts` (merges OSM way splits, snaps loose ends; check what it does to bridge ways); `tools/mapgen/props.ts:151,266`; `tools/mapgen/validate.ts:93-94,123` (`underDeck`, `onDeck`).
- Physics: `shared/src/physics.ts:209-213` decks from bridge roads, `:582-648 buildDecks`, `:651-669 abutment` (16 m, highest terrain), `:694 deckSegments`, `:254-285 groundAt` uses a deck only if `height ≤ fromZ + DECK_STEP` (`:95`). No side walls. `terrainHeight` ignores decks.
- Client: `client/src/render/cityGeometry.ts:1205-1260 buildBridges` (deck ribbon, parapet railings, pillars every 36 m, abutment blocks); `client/src/render/cityView.ts:147,227-228`.
- Traffic uses `groundHeight` on bridge lanes (`server/src/game/traffic.ts:307`).
- London has Thames bridges (Westminster, Waterloo, Hungerford/Golden Jubilee, Lambeth, Blackfriars…). `docs/architecture/Terrain and Physics.md` describes decks.

## What to do

1. Investigate live first: drive (or place the cab) on 3+ Thames bridges in London and Westminster; chase-camera screenshots; list what is wrong (deck sagging/following the river, too low over the water, dips at joints, ramps that are too steep or bumpy, railings ("bands") broken/gaps/floating/z-fighting, pillars, split OSM ways not lining up, car falling through).
2. A bridge is one straight deck: per bridge (all OSM ways of one crossing joined), the deck runs as a straight line (or one gentle constant-curvature rise) between its two abutments at the street height of each bank, clearly above the water (realistic clearance, scaled to the game's vertical exaggeration), no sag to the water, no bumps at way joins. Ramps onto it from the street are smooth.
3. Physics follows the same deck: no falling through or dipping; side walls on the parapets so the cab can't drive off the side (unless the brief's art says otherwise — decide, state it). Traffic on the deck follows it.
4. Looks: continuous parapets/railings both sides with no gaps at joins, deck edge/fascia, piers down to the water at sensible spacing, abutments meeting the embankment cleanly. Low-poly art style of the game (see `docs/art/`).
5. Regenerate all four cities if mapgen changes. Keep road smoothness (`bumps.mjs`) and the validators green.

## Tests (behaviour)

Deck height along a bridge is linear/monotone-smooth between abutments (bounded second difference) and ≥ clearance over water; joined ways share one deck; groundAt on the deck never below it while crossing; parapet walls block a car driving sideways off. Break each rule once.

## Fence

`tools/mapgen/*` bridge code (convert.ts bridge parts, roads.ts bridge joins, validate.ts, props.ts bridge parts), `shared/src/physics.ts` (decks, abutments, groundAt deck use, bridge walls), `client/src/render/cityGeometry.ts` (`buildBridges` only), `client/src/render/cityView.ts` (bridge lines), `shared/data/*.json`, their tests, `docs/architecture/Terrain and Physics.md`, `docs/architecture/City Pipeline.md` (bridges), `docs/art/City and Landmarks.md` (bridges). Another worker (awnings) may touch `cityGeometry.ts shopAwnings` and building-wall physics; don't touch those.

Report per gm-common plus before/after chase-camera screenshots of 3 bridges and the deck-profile numbers (max dip, max grade on the deck) before/after.
