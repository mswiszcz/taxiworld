# Shortcuts feasibility recon (London)

Worktree `feat/shortcuts` at 55e10e1. **Main has moved on to 7376529 "Add daily city events"**. That commit touches `shared/src/physics.ts`, `shared/src/city.ts` (adds the `cone` and `barrier` smashables), `client/src/ui/minimap.ts` and `server/src/game/simulation.ts`. Rebase before starting any work.

How I got the numbers:

- I queried `shared/data/london.json` with Python helpers in this scratchpad: `city.py`, `river.py`, `osm.py`, `plot.py`. The PNG maps are here as well: `hungerford.png`, `somerset.png`, `stjames.png`, `horseguards.png`, `chinatown.png`, `villiers.png`, `covent.png`.
- I read the raw OSM cache at `/Users/mswiszcz/Labs/Taxiworld/tools/mapgen/.cache/efe15c8328a4a729.json`.
- I ran the shared physics through Node (`deck.mts`) and regenerated the map offline (`regen.mts`).
- I edited no repo files.

Distances are metres. Heights are absolute world z, with the Thames at 0.

---

## A. Primitives: what the data can express today

### Bridge roads (`Road.bridge: true`)

- **Physics is the same for every road kind.** `bridgeSpans` builds decks for pedestrian bridges too (`shared/src/physics.ts:386-396`). A pedestrian span only skips the "drivable deck" building trim (`physics.ts:390-404`).
- **Deck width.** The half-width is `road.width/2 + BRIDGE.footway (1.5)` (`physics.ts:118-131`, `physics.ts:1171`, `physics.ts:1238`).
  - Golden Jubilee in OSM is tagged `width=2.5`, so its deck would be 5.5 m.
  - The cab radius is 1.9–2.2 m (`shared/src/roster.ts:35,51,67`).
- **Deck height.** The deck runs linearly between the two bank heights, plus a crest of `min(3, L/80)` (Terrain and Physics.md:84).
  - Measured: Jubilee mid-deck is 24.4 m (the banks are 21.4–21.7 m).
  - Measured: the Blue Bridge deck is 18.1 m (lake at 12.5 m, banks at 15.6–15.9 m).
- **Abutments.** Each end gets one 16 m ramp down to the terrain (`physics.ts:1259-1292`).
- **Parapets.** Every span gets rails wherever the deck stands more than 2 m above the terrain (`guarded`, `physics.ts:1372`).
  - The rails block like a wall while the car is between 1 m below and 2.5 m above the deck (`physics.ts:782-787`).
  - **Today you cannot fall off any deck over water.** I checked this in simulation (`deck.mts`): a cab steering off mid-Jubilee with rails hits a wall at tick 17.
- **Without rails the fall already works.** With the rails grid emptied:
  - the cab falls 24 m and `splashed` fires at tick 70;
  - on the Blue Bridge, `splashed` fires at tick 43.
  - `resolveShore` returns early when the previous position is already inside the river polygon (`physics.ts:711`), so the shore wall does not interfere.
  - Driving the whole Jubilee deck end to end works (about 9.5 s).
- **Validator.** Every deck station over water must be at least 12 m above `terrain.waterLevel`, which is the Thames at 0 (`tools/mapgen/validate.ts:348-370`).
  - Jubilee (24 m) and the Blue Bridge (18 m, measured against the Thames level, not the lake) both pass.
- **Water under decks.** `isInWater` and `isSubmerged` both return false under a deck (`physics.ts:486-500`).
- **Mapgen drops footways.** `classifyRoad` has no `footway` kind and returns null for tunnels (`tools/mapgen/convert.ts:115-126`; City Pipeline.md:124). Golden Jubilee and the Blue Bridge are therefore missing today, even though they are in the Overpass cache (the query is `way["highway"]`, `tools/mapgen/overpass.ts:13`).
- **Existing bridges in london.json:** 5 bridge roads (3 major, 1 service, 1 pedestrian of 15 m at (36.5, 10.1)).

### Ramps (`RampProp`)

- **Shape.** A ramp has `position, heading, length, width, height`. The surface is added on top of the _terrain sample_, and decks then override it when they are higher (`physics.ts:454-482`).
  - **A ramp cannot sit on a deck.** Over water the floor is terrain plus the ramp, so the higher deck wins and the ramp is ignored.
- **Validator.** It rejects any ramp whose footprint overlaps a building, water or a bridge deck (`validate.ts:462-463`).
- **Generated sizes.** Area ramps are 8–12 m long, 6–8 m wide, with slope 0.20–0.28. Kickers are 6 m long, at most 4 m wide, 1.2–1.6 m high (City Pipeline.md:237-238).
- **The Thames retaining wall blocks launches over the river.** `resolveShore` (`physics.ts:709-773`) stops or deflects any cab crossing a shoreline edge from land, **including airborne cabs**, unless the cab is on a deck at the contact point (Terrain and Physics.md:117).
  - So a ramp on the bank cannot launch a cab into or over the river.
  - Lakes and ponds have no shore walls.

### Props

| Kind                                                         | Fields              | Behaviour                                                                                                                                                                                                                                                                                            |
| ------------------------------------------------------------ | ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `stall` / `bin` / `bollard` (and `cone` / `barrier` on main) | `position, heading` | Smashable, **not solid**: radii 1.6 / 0.5 / 0.3 (`physics.ts:178-182`). Breaking one keeps 85 % of speed and pays a Smash tip (`server/src/game/simulation.ts:762-769`). Ignored inside drivable junction keepouts (`physics.ts:897-899`; pedestrian-only junctions get none, `physics.ts:287,304`). |
| `blockade`                                                   | `width`             | Solid 1.2 m deep wall (`physics.ts:873-875`). Every system treats it as a **perimeter barrier**: coin `nearBlockade` (`shared/src/coins.ts:85`), the 15 m spawn and drop-off keepout, road-mesh stops (`client/src/render/cityGeometry.ts:346`), `validate.ts:116`. **Do not reuse it for pillars.** |

- **No solid "pillar" exists.**
- **The smashable cap is full.** London has 206 bins + 160 bollards + 34 stalls = 400 = `MAX_SMASHABLES` (`tools/mapgen/props.ts:53,305-306`). Hand-placed shortcut props must be appended outside the cap.
- **Keepouts.** Every prop must keep `10 m + reach` from landmarks and `2.5 m + reach` from spawn points. The validator enforces this (`props.ts:93-97`, `validate.ts:466-473`).

### Areas

- Kinds are `plaza`, `park` and `water` (`shared/src/city.ts:4,22`). They have no names.
- Water deeper than 2000 m² is "deep" and splashes; smaller water is waded through (`physics.ts:408-418`).
  - The Thames (area 328) is 466 899 m².
  - St James's lake (area 329) is 53 064 m², so it splashes.
- Plazas and parks are just drivable terrain.

### Buildings

- A building is `height, base, footprint, party?`. Every wall blocks at every height (`physics.ts:397-404`).
- The only exception is a building under a _drivable_ (non-pedestrian) deck: its walls are capped below the deck, or the building is removed.
- **There is no passage or arch primitive.**
  - Mapgen skips `tunnel=building_passage` roads (`convert.ts:117`).
  - It cuts service roads at walls (`cutAtFootprints`) and drops the resulting stubs (City Pipeline.md:130-131).
  - Archways only exist where OSM leaves a real gap.
- **Mapgen already has the cutting tool.** `polygon-clipping` `difference` (carveRoads, clearSolids, clearWater, `convert.ts:544-558`) is the right place to cut passages. Holes are split by `resolveFootprints`.
- **Under bridges:** buildings are trimmed only under drivable decks (`physics.ts:398-401`).

### Terrain

- **Grid:** 8 m cells (278 × 210), masked blur σ = 32 m, slope limit 0.11, decimetre Int16 (City Pipeline.md:73-85).
- **No sudden drop or stairs can exist in the terrain.**
  - Villiers Street falls 35.8 → 22.5 m over 220 m.
  - The York Water Gate sits at 24.3 m and the Embankment at 21.9 m.
- **The Thames is a 21 m pit** (banks at 21–22 m, water at 0). This is real ~7 m relief exaggerated ×3.

### Perimeter

- The perimeter is inset 5 m. Hoarding and blockades are walls.
- None of the eight set pieces touches it. The nearest is Burlington, 77 m from the west edge.

### New primitives each set piece needs

| Set piece         | Existing primitives                    | Unavoidable new primitive                                                                                                                                                                                                                                                                       |
| ----------------- | -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Jubilee Dash      | Pedestrian bridge road (decks, splash) | (1) Mapgen admits a named OSM footway bridge as a `pedestrian` road. (2) `Road.parapets: false` honoured in `bridgeSpans`. Rails are then gone for both physics and rendering, because the client draws `span.rails` (`cityGeometry.ts:295,2995`).                                              |
| Barge Hop         | none usable                            | (1) Platform deck (polygon + height, no abutments). (2) Ramp that sits on the deck or ground under it. (3) Shore-wall exemption, or a pier deck overhanging the shore. (4) A fiction for the height: barges at water level are 21 m below the bank, so you can never drive back up. **Cut it.** |
| Market Run        | Stalls and bollards (smashable)        | A passage cut through the market hall. There is no OSM passage, so it has to be a hand-drawn polyline. Solid pillars need a new solid prop kind (defer).                                                                                                                                        |
| Embankment Steps  | Kicker ramp as the "steps"             | None                                                                                                                                                                                                                                                                                            |
| Birdcage Cut      | Pedestrian bridge (Blue Bridge)        | Footway admission + `parapets: false` (same as Jubilee)                                                                                                                                                                                                                                         |
| Horse Guards Arch | —                                      | Passage cut (OSM way 195406730)                                                                                                                                                                                                                                                                 |
| Chinatown Gate    | Bollards (smashable)                   | None. Gerrard Street is already a drivable pedestrian street.                                                                                                                                                                                                                                   |
| Somerset Court    | Courtyard is already open              | Two passage cuts (OSM 372845797, 372846668)                                                                                                                                                                                                                                                     |

---

## B. Places

The road-graph route is the shortest path on major/minor/service roads, using the largest connected component, as `RoadGraph` does (`shared/src/roadGraph.ts:3,96`, without the wall probe).

All entries and exits are on roads.

| #   | Entry → exit (world xy)                                                                                                                                                                                                                                                                   | Line length                                        | Graph route                                        | Saving | What blocks the line today                                                                                                                              |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- | -------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Jubilee: (547.9, −26.8) by Royal Festival Hall → (285.9, 103.5) Victoria Embankment, along OSM way 4254120 (downstream bridge, layer 2)                                                                                                                                                   | 292 m deck (318 m to the north tip (262.7, 114.5)) | 1699 m                                             | ×5.8   | Thames, 263.5 m of water along the deck. No buildings on the line.                                                                                      |
| 2   | Barge Hop at Cleopatra's Needle (392.9, 283.1)                                                                                                                                                                                                                                            | river 286–297 m                                    | —                                                  | —      | 21 m retaining walls, shore wall, no deck to land on. **Hopeless.**                                                                                     |
| 3   | Market: (181.3, 633.4) west piazza on pedestrian road 230 → central avenue (192, 641) → (259, 689) → (268, 695.5) Russell St                                                                                                                                                              | 107 m                                              | 427 m (driving the pedestrian ring is about 130 m) | small  | Market hall building 2693 (OSM 633369346, 5061 m², 9.6 m tall) for 75 m of the line                                                                     |
| 4   | Steps: Strand / Buckingham St top (146.7, 298.3) → down Buckingham St (minor road 373) → York Water Gate (node (214.2, 236.3); it is building 480, 44 m²) → kicker at about (222, 246), heading −0.39 rad → Victoria Embankment Gardens (park area 2) → (310, 190) on Victoria Embankment | 201 m                                              | 966 m                                              | ×4.8   | Nothing. The gardens are open; avoid building 596, a 6 × 52 m bar at x 297–329.                                                                         |
| 5   | Birdcage: The Mall (−650, −225) at Marlborough Gate → Blue Bridge (OSM 23713786: (−644.6, −388.3) → (−630, −431.5), 46 m) → Birdcage Walk (−612, −578)                                                                                                                                    | 357 m                                              | 1362 m                                             | ×3.8   | St James's lake (43 m of water). No buildings.                                                                                                          |
| 6   | Horse Guards: Whitehall (−28, −129) → between the sentry boxes (buildings 2925/2926, gap y −134..−124) → front court → arch along OSM 195406730 (−73.3, −133.6) → (−96.3, −138.2) → Horse Guards Parade (open ground, no area) → Horse Guards Road (−227.7, −145.5)                       | 201 m                                              | 798 m                                              | ×4.0   | Building 730 (OSM 133153176, 19.7 m) for 23 m. The arch must be ≥ 6 m wide. The inner court wall spans y −140..−128 at x −73, so it fits.               |
| 7   | Chinatown: Gerrard St west end (−423.5, 601.1) at Wardour St → east end (−281.5, 684.5) at Gerrard / Newport Place                                                                                                                                                                        | 165 m                                              | 270 m                                              | ×1.6   | Nothing; it is a pedestrian street. Existing bins 187 and 204, and bollard rows 205/207 at the east end.                                                |
| 8   | Somerset: Strand (575.4, 649) → north gate (576.1, 637.9) → (583.6, 619.6) → court along service road 445 (595, 605.1) → (537.5, 578.2) → west gate (534.7, 577.1) → (499, 559.9) → Lancaster Place (493, 557)                                                                            | 162 m path, 124 m line                             | 205 m                                              | ×1.3   | Building 1284 (16.4 m) for 20 m at the north gate. Building 2865 (6.4 m, 8834 m²) for 40 m at the west gate. Both are real OSM `building_passage` ways. |

### Notes per set piece

- **1 Jubilee Dash.**
  - Thames width perpendicular to the banks: 262–280 m at x 250–330.
  - The upstream bridge (OSM 4254123, (237.1, 72.6) → (525.6, −71.3), 322 m, 268 m over water) is the alternative.
  - **The north abutment overlaps Victoria Embankment's carriageway.** The strip between the road centreline and the shore is 20 m, and the abutment is 16 m. The deck at the bank is about 0.5 m above the road, so Embankment cabs get a small hump there and traffic (terrain-z lanes) clips by about 0.5 m.
  - Fix: trim the north end to about (298, 97) so the abutment tip lands near (284, 104).
- **2 Barge Hop.** The `riverBank.test.ts:16` dry point (377, 270) is right at the Needle; any pier there would also fight that test.
  - Real moored vessels in OSM: Tattershall Castle (238, −169) with floating gangways 221294689/690, Bar & Co (766, 484) and HMS Wellington (952, 512). All of them sit at the bank, not mid-river.
  - **Substitute: "Beadle Run", Burlington Arcade.** Piccadilly (−935.8, 259.6) → Burlington Gardens (−1029.9, 408.8), along OSM corridor 652441797 through building 1611 (OSM 183994026, 15.5 m).
    - 176 m against a 296 m graph route.
    - It climbs 63.5 → 72.6 m (5 %).
    - It needs only the passage cut. The real arcade is about 4.5 m wide; cut ≥ 6 m.
    - It sits 42.5 m from the `burlington-arcade` landmark.
- **3 Market Run.**
  - The real piazza has no plaza area in the data. It is just the pedestrian roads 230 and 430 ringing the hall, so no stalls are generated there.
  - The `covent-garden-market` landmark is 13.9 m from the path, so props must keep 10 m + reach.
  - It saves little time, because the pedestrian ring is already drivable.
- **4 Embankment Steps.**
  - The terrain has no stair drop. The "steps" have to be a kicker, which is an existing primitive. It gives an Air Time tip too.
  - Alternative: Villiers Street (pedestrian) plus Watergate Walk steps (OSM 4254119 at (187, 206)). The graph route from the Villiers top is 781 m.
- **5 Birdcage Cut.**
  - The Blue Bridge has no width tag, so it defaults to 6 m (a 9 m deck); author 3 m for a 6 m deck.
  - Without `parapets: false` it gets 5 rail pieces (deck 4–5 m above the lake).
- **6 Horse Guards Arch.**
  - The `horse-guards` landmark is 0.5 m from the entry and `horse-guards-parade` is 17.5 m from the path.
  - 3 spawn points lie within 10 m of the entry, on Whitehall.
- **7 Chinatown Gate.**
  - The real Chinatown Gate node is at (−402.6, 555.2), at the Wardour / Lisle St junction. Lisle St (pedestrian road 23) through that gate is an alternative line.
  - The `chinatown` landmark is 29.7 m off the Gerrard line.
- **8 Somerset Court.**
  - The `somerset-house` landmark sits _on_ the courtyard road 445 (0 m), so shortcut props in the court must keep 10 m.
  - Cutting the gates makes the court reachable by cab. Drop-offs are unchanged because they snap to the graph (`shared/src/dropoff.ts:44`).

All eight places are inside the map. Only Barge Hop is geometrically hopeless.

---

## C. Authoring pipeline

- **Network and cache.**
  - `index.ts` caches Overpass responses keyed by query hash and Terrarium tiles in `tools/mapgen/.cache` or `$MAPGEN_CACHE_DIR` (`tools/mapgen/index.ts:17-29`, `overpass.ts`, `elevation.ts`).
  - **The cache exists only in the main checkout** (`/Users/mswiszcz/Labs/Taxiworld/tools/mapgen/.cache`, gitignored): London is `efe15c8328a4a729.json` (10 834 elements, including footways, steps and building passages), advertising is `e601532cd5edc9c4.json`, plus the terrarium tiles.
  - Worktrees must set `MAPGEN_CACHE_DIR` to that path. Without it they need `overpass-api.de` and `s3.amazonaws.com`.
- **The only hand-authored per-city inputs:**
  - `cities.ts`: bbox, `expectWater`, `verticalScale`, `featuredLandmarks`;
  - `LANDMARK_SOLIDS` (`shared/src/landmarkSolids.ts`);
  - the previous file's ad-slot history.
- **`nextAdSlotId`** is not hand-edited. `index.ts:20-36` reads the existing `london.json` as `previous`, and `assignSlotIds` keeps old ids within 2 m and allocates new ids from `nextAdSlotId` (City Pipeline.md:268). Nothing else is carried over.
- **Offline regeneration works but is not byte-identical.** I ran `convertCity` from the cache (≈ 3 s, no network).
  - Identical: id, origin, bounds, areas, landmarks, terrain, adSlots, nextAdSlotId.
  - Drifted, mostly at the north edge: roads 1273 → 1272 (6 changed), buildings 2931 → 2930 (8 changed), spawnPoints 1330 → 1332, 38 bins/bollards reshuffled, 2 hoarding lines.
  - So the checked-in file is not exactly what today's code produces (City Pipeline.md:137 says earlier changes were applied to existing data).
  - **Recommendation:** first land a pure "regenerate london from cache" commit, so the shortcut diff is isolated. Then merge the overlay inside `convertCity`; do not patch the JSON with a script. That keeps "cities are data" reproducible.
- **Where the overlay would merge** (new file, for example `tools/mapgen/overlays/london.ts`, loaded by `index.ts` per city id and passed to `convertCity`):
  1. **Footway bridges.** Add them to `roadWays` before `sharedNodes` (`convert.ts:480-492`), as `pedestrian`, `bridge: true`, `parapets: false`, with a width override and an optional trim.
  2. **Passage cuts.** Buffer the polyline and subtract it from the footprints with `clearSolids` / `clearWater`, before `resolveFootprints` (`convert.ts:549-558`). The output is still plain buildings, so no new runtime type is needed.
  3. **Shortcut props.** Append them after `generateProps` (`convert.ts:590-593`), outside `MAX_SMASHABLES`, before the blockades.
  4. **`city.shortcuts`.** Copy it through and generate the gates from the path ends.
  5. **`validateCity`.** Add one rule: every shortcut path is clear for a 2.2 m cab (`isBlocked` sampled along it, deck present over water), gates are inside the perimeter, and props keep their keepouts.
- **Guard and shape tests that read london.json:**
  - `client/src/render/buildings/check.london.{desktop,phone,low,profiles}.test.ts`, via `ratchet.ts`. These use `toEqual` against `checkBaseline.json`. **Any building cut changes the counts, so the baseline has to be regenerated.** `feat/bld-t6` and `squash/t6` also edit that baseline.
  - `client/src/render/riverBank.test.ts:16`: London dry point (377, 270) and road point (164.1, −561.8).
  - `shared/src/cityEvents.test.ts` (main): property checks on London over 5 days.
  - `server/src/cities/dropoffs.test.ts` and `districts.test.ts`.
  - `client/src/render/scatter.test.ts`, `kerbside.test.ts` and `junctionPatches.test.ts` load the data.
  - No test pins counts such as "375 sites". Docs pin them: Game Rules.md:371 (375 sites: 39 ramp, 9 bridge, 130 major, 197 minor) and City Pipeline.md:133, 227, 361 (roads, blockades, ramps 40, smashables 400, 1.04 MB). Update the docs, not tests.
- **Districts** (`london-covent-garden`, `-westminster`, `-soho`) are separate files built from their own downloads; parties use them. A London-only overlay means no shortcuts in parties. Fine for v1.

---

## D. Tips

### Adding a `shortcut` tip kind end to end

1. **`shared/src/constants.ts:62-68`.** Add a `TIPS` entry, for example `shortcut: { label: "Shortcut", amount: 5 }`. `TipKind = keyof typeof TIPS`, so the kind flows everywhere. The server→client `tip` event has no zod schema (`shared/src/protocol.ts:524`).
2. **Server.** Do the same as Smash: call `cab.tips.pay("shortcut", this.now)` and then `payFareTip`, guarded by `cab.fare && tipFactor(cab.fare) > 0` (`server/src/game/simulation.ts:762-769`, `:917-922`).
   - Combo and the Nervous / Thrill-Seeker factors come for free (Game Rules.md:113-117, 332-357).
   - Optionally map it to a stat in `TIP_STATS` (`simulation.ts:104-109`) for challenges.
3. **Client, mostly automatic.**
   - `tipPanel` uses `TIPS[tip].label` (`client/src/game/format.ts:33-37`).
   - `match.ts:609-615` handles the celebrate, cheer, blip and buzz.
   - How to Play lists every non-poach tip label (`client/src/ui/howToPlay.ts:42-45`).
   - To show the shortcut's name (for example "JUBILEE DASH"), add an optional `shortcut?: string` to the tip event.
4. **Docs.** Game Rules.md tips table (§Tips, lines 332-357), Protocol.md:164 (tip list) and GDD.md:139-140.

### Detection

- **There is no zone or checkpoint system on the server.** Driving School lessons run on the client only (`client/src/play/lessonSession.ts`).
- **The school gate is reusable.** `LessonGate { left, right }` (`shared/src/school.ts:28-31`) and the swept test `crossesGate(previous, car, gate)` (`school.ts:130-133`, using `segmentsIntersect`) are a ready gate primitive.
  - `advanceSlalom` (`school.ts:157-178`) is exactly "cross gates in order".
  - Today `crossesGate` is module-private; export it.
- **Proposed server design:** a pure `ShortcutTracker` per cab (new file `server/src/game/shortcuts.ts`, or shared). Call it from `stepCab` with the position before and after `stepCar` (`simulation.ts:752-759`), so bunched inputs (`mergeSteps`) cannot skip a gate.
  - **State:** `{ id, direction, nextGate, startedAt, car: CarState ref, smashed }`.
  - **Start:** crossing an entry gate in the right direction (orientation sign, or both ways if `twoWay`).
  - **Award:** crossing the gates in order, with the exit gate reached within `maxSeconds`.
  - **Abort** on timeout, on any `splashed` step, or when `cab.car` is a different object. Every respawn, bench or shift start replaces `cab.car` through `createCarState` (`simulation.ts:589, 635, 640, 783`), so an identity check covers resets.
  - **Optional `noSmash`:** if `result.smashed` is non-empty during the run, the Shortcut tip is void. The Smash tip still pays, so smashing the Chinatown bollards is a trade-off.
  - Add a per-shortcut cooldown, for example once per fare, against farming.
- Bots and traffic never use shortcuts, because pedestrian roads are excluded from the graph. That is fine.

---

## E. Marking

### In-world markers today

- **Lesson gates** (`client/src/render/lessonMarkers.ts`): `Cones` posts, a ground stripe texture, and a canvas-texture `Sprite` sign 3.2 m up (`lessonMarkers.ts:188-196`, `signTexture` at :72).
- **Drop-off label:** `arcadeLabel(text)`, a module-private canvas sprite with "DROP-OFF" over the name, in Lilita One (`client/src/render/markers.ts:72-99`). It also has `DestinationBeacon`, `PickupRing` and `GuideArrow`.
- **Landmarks** are models and restyles (`landmarkView.ts`, `landmarks.ts`), not text.
- **Ad billboards** are panel meshes on legs (`adView.ts`, `AD_FRAMES` in `shared/src/ads.ts:24-26`).

### Cheapest consistent entrance sign

- Generalise `arcadeLabel` to take a kicker and a title, for example "SHORTCUT" above "Jubilee Dash". Mount it as a world sprite with depthTest on, plus two `Cones` at each gate's `left`/`right`.
- This reuses the school gate vocabulary and needs no new art.
- Put it in a new file (`client/src/render/shortcutMarkers.ts`) wired into the world view. On main, `worldView.ts` and `cityView.ts` were just reworked by daily events.

### Minimap

- `Minimap.paintCity` paints a static road canvas once (`client/src/ui/minimap.ts:104-135`). The per-frame route is drawn by `route()` (:166-180).
- **The dashed polyline per shortcut goes at the end of `paintCity`:** `context.setLineDash([..])` over `shortcut.path`, in a distinct colour. It costs nothing per frame.
- Main's daily-events commit changed `minimap.ts` (event markers), and three in-flight branches touch it too.

### City data on the client

- **The client gets the same JSON as the server.** `GET /api/cities/:id` sends the file bytes from `CityStore.read` (`server/src/cities/cityStore.ts:47-61`, `server/src/http/public.ts:46-54`).
- On main, both sides apply that day's events in memory (City Pipeline "Daily events").
- So `city.shortcuts` reaches the client automatically.

---

## F. Interactions and risks

- **Coin sites.** The list is built ramps first, then non-pedestrian bridges, then major/minor trails (`shared/src/coins.ts:61-75`).
  - A new kicker shifts every index. Pedestrian bridges get no ring.
  - Indices are not persisted: they are rebuilt from the same JSON on both sides (`server/src/game/simulation.ts:142`, `client/src/play/match.ts:312`; Protocol.md:109). So nothing depends on them beyond the docs count.
- **Prop indices.** They are exchanged for broken and restored props. Both sides read the same JSON, so appending is safe.
  - Daily events append their props after the base props (City Pipeline "Daily events"). Shortcut props must therefore be base data, which they are.
- **Spawn points, customers, drop-offs.**
  - Spawns are sampled on major/minor roads only, at least 1 m from decks and outside buildings.
  - Customers use `spawnPoints` (`server/src/game/customers.ts:158`).
  - Drop-offs use `BOT_ROAD_KINDS` (`shared/src/dropoff.ts:44`).
  - A pedestrian bridge adds none of these. A few spawns near the Jubilee north abutment could drop out, if the deck there rises more than 1 m above the terrain (City Pipeline.md:215).
- **Bots, traffic, route guidance.**
  - `RoadGraph` keeps only major/minor/service roads (`roadGraph.ts:3,96`). `RoadNetwork` traffic skips pedestrian roads (`server/src/game/roadNetwork.ts:83`).
  - Fare time limits use graph routes (`server/src/game/fareTime.ts:14-27`), so shortcuts give a genuine time win.
  - Navigation never suggests them. That is by design; say so in Navigation.md.
  - Scatter and kerbside decor skip bridges (`client/src/render/scatter.ts:272,346,401`).
- **Building check and river bank tests.**
  - Passage cuts change the ratchet counts (exact `toEqual`), so `checkBaseline.json` needs regenerating. The `feat/bld-t6` / `squash/t6` branches also edit it, so expect a conflict.
  - The `riverBank.test.ts` London dry point (377, 270) is only at risk from Barge Hop.
- **Ad slots near the paths:** billboard 5 (Birdcage entry on The Mall), post 86 (Horse Guards entry) and wall 418 (Steps). Regeneration keeps their ids if they still pass.
- **Landmark keepouts.** `horse-guards` (0.5 m), `somerset-house` (0 m), `covent-garden-market` (13.9 m) and `chinatown` (29.7 m) all constrain hand-placed props: 10 m + reach (`validate.ts:30,466-470`).
- **Daily city events (main).**
  - `pickCityEvents` shuts 20–28 m stretches of major/minor roads and adds roadworks.
  - Whitehall, Lancaster Place, Buckingham St, Horse Guards Road, The Mall, Birdcage Walk, Piccadilly and Burlington Gardens are all candidates, so a gate could end up behind a closure.
  - Add a keepout around shortcut gates to `shared/src/cityEvents.ts` (main), with a test.
- **In-flight branches** (from `git worktree list`, with diffs against main on the relevant files):
  - `client/src/ui/minimap.ts`: ga-docs, ga-visual, feat/gameplay-adjustments.
  - `server/src/game/simulation.ts`: feat/persona, ga-docs, ga-visual, feat/gameplay-adjustments, feat/parties, ps-visual2.
  - `shared/src/protocol.ts`: feat/persona, feat/parties, ps-visual2.
  - `shared/src/constants.ts`, `tools/mapgen/cities.ts`, `client/src/render/markers.ts`: feat/parties.
  - `client/src/render/markers.ts`: school-polish.
  - `checkBaseline.json`: feat/bld-t6, squash/t6.
  - None touch `london.json`, `physics.ts` or mapgen convert/props/validate.
  - Other worktrees: bld-t4, bld-t5, facade-kit, facade-kit-art, prop-atlas, p3-_, tripo-_, visual, mobile-london-facades, int/bld-6, school-polish, parties.

---

## G. Recommendation

### Smallest set of new primitives

1. **`Road.parapets?: false`** (data flag), honoured by `bridgeSpans` (no rails). Physics, render and validator follow, because they all call `bridgeSpans`.
2. **Mapgen admits overlay-listed OSM footway bridges** as `pedestrian` bridge roads (`osmWay`, width override, optional trim).
3. **Mapgen-only passage cut:** a buffered polyline, from an OSM way id or hand points, subtracted from footprints. No runtime type.
4. **`CityData.shortcuts`:** gates, path and timing. Read by the server tracker, the minimap and the signs.

Not needed for v1: platform decks, ramps on decks, a shore-wall exemption, a solid pillar prop.

### Data shape sketch

```ts
// shared/src/city.ts
export interface Road {
  /* … */ parapets?: false;
} // open-edged deck (no rails)

export interface ShortcutGate {
  left: Vec2;
  right: Vec2;
} // same shape as LessonGate
export interface Shortcut {
  id: string; // "jubilee-dash"
  name: string; // "Jubilee Dash"
  path: Vec2[]; // centreline, entry → exit; minimap dash, sign facing
  gates: ShortcutGate[]; // [entry, …checkpoints, exit]; crossed in order (left→right = forward)
  maxSeconds: number; // e.g. ceil(pathLength / 15)
  twoWay?: true;
  noSmash?: true; // smashing a prop voids the tip (Chinatown, Market)
}
export interface CityData {
  /* … */ shortcuts?: Shortcut[];
} // absent in districts / school

// tools/mapgen/overlays/london.ts (authored, mapgen-only)
interface ShortcutOverlay extends Omit<Shortcut, "gates"> {
  gateWidth: number;
  checkpoints?: number[]; // path vertex indices
  bridges?: { osmWay: number; width?: number; trim?: [Vec2, Vec2] }[]; // → pedestrian, bridge, parapets:false
  passages?: { osmWay?: number; line?: Vec2[]; width: number }[]; // cut from footprints
  props?: (RampProp | SmashableProp)[]; // appended outside MAX_SMASHABLES
}
```

### Task split (parallel-safe, disjoint files)

- **T0, lead, before the others:**
  - Rebase onto main 7376529.
  - Add the types above to `shared/src/city.ts`.
  - Export `crossesGate` from `shared/src/school.ts`.
  - Land the "regenerate london from cache, no changes" commit, with the baseline refresh, so later diffs are clean.
- **T1 Physics** (`shared/src/physics.ts`, `physics.test.ts`, docs "Terrain and Physics"): `bridgeSpans` returns no rails for `parapets: false` spans. Tests: an open deck splashes; a railed deck still blocks.
- **T2 Mapgen and data** (`tools/mapgen/overlays/london.ts` new, `convert.ts`, `validate.ts`, tests, `shared/data/london.json`, `checkBaseline.json`, docs "City Pipeline"):
  - Overlay merge and validator rule.
  - Regenerate with `MAPGEN_CACHE_DIR=/Users/mswiszcz/Labs/Taxiworld/tools/mapgen/.cache`.
  - Ideally runs after T1 merges, so the validator and simulation see open decks.
- **T3 Server tip** (`shared/src/constants.ts` TIPS, `server/src/game/shortcuts.ts` new and test, a minimal hook in `server/src/game/simulation.ts`, docs "Game Rules" and "Protocol"):
  - Tracker tested on a synthetic city.
  - Keep the `simulation.ts` diff to one call and a reset, because 6 branches touch that file.
- **T4 Client marking** (`client/src/ui/minimap.ts` and test, `client/src/render/shortcutMarkers.ts` new, one wiring line in the world view, export or generalise `arcadeLabel` in `markers.ts`, docs "Client"):
  - Minimap dashes plus entrance signs and gate cones.
- **T5 Daily events** (`shared/src/cityEvents.ts` and test on main): keep shut and roadworks events at least 30 m from shortcut gates and paths.

T1, T3, T4 and T5 only need the T0 types. T2 needs T0 and should merge after T1.

### Which to cut or swap for the first release

**Cut Barge Hop.**

- The banks stand 21 m above the water, and the shore wall blocks airborne launches.
- It needs a platform primitive, ramp-on-deck support, a shore exemption, and invented barges standing at bank height.
- Swap in **Beadle Run (Burlington Arcade)**: one passage cut, 176 m against 296 m by road, and a real narrow covered arcade.

**Ship in v1:**

1. Jubilee Dash (headline: ×5.8 saving, 24 m splash);
2. Birdcage Cut (Blue Bridge, splash into the lake);
3. Horse Guards Arch;
4. Somerset Court;
5. Beadle Run;
6. Embankment Steps (kicker only);
7. Chinatown Gate (bollards only, `noSmash`; cheap but low saving).

**Defer Market Run to v1.1.**

- It needs a hand-drawn cut through the market hall (no OSM passage).
- Its time saving over the drivable pedestrian ring is small.
- Its "solid pillars" need a new solid prop kind.
- If it stays, ship stalls only with `noSmash`.
