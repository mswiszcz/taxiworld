---
tags:
  - architecture
  - physics
  - terrain
  - shared
aliases:
  - Physics
  - Car physics
---

# Terrain and Physics

Arcade car physics in `shared/src/physics.ts`, run identically by the [[Server]] (authoritative, ~120 cars × 30 Hz) and by client prediction. Terrain data comes from the [[City Pipeline]]; the design intent is in [[Game Design Document]].

> [!info] Heights are absolute
> `CarState.z` is the absolute world height in metres (same datum as `terrain.heights`, `Building.base` and ramp surfaces). "On the ground" is `!car.airborne`, never `z === 0`.

## Shared API

```ts
// shared/src/terrain.ts
encodeHeights(metres: ArrayLike<number>): string        // base64 LE Int16 decimetres
decodeHeights(base64: string): Float32Array             // metres
class TerrainSampler {
  static fromCity(terrain: Terrain): TerrainSampler
  static flat(level = 0): TerrainSampler
  heightAt(x: number, y: number): number                // bilinear, clamped to the grid edge
  sample(x: number, y: number, out: SurfacePoint): SurfacePoint  // height + gradient (gx, gy)
}

// shared/src/physics.ts
type WorldSource = Pick<CityData, "bounds" | "buildings" | "areas" | "roads">
  & Partial<Pick<CityData, "terrain" | "props" | "perimeter">>  // no terrain → flat at 0
class CollisionWorld {
  readonly terrain: TerrainSampler
  readonly brokenProps: ReadonlySet<number>
  terrainHeight(x, y): number
  deckHeight(x, y, fromZ = Infinity): number             // surface height including bridge decks, excluding ramps
  groundHeight(x, y, fromZ = Infinity): number
  groundAt(x, y, fromZ = Infinity, out?: Ground): Ground   // { height, gx, gy, onDeck }
  isInWater(x, y): boolean                                 // 2D: in a water area and not under a deck
  isSubmerged(x, y, z): boolean                            // in deep water and not on a deck at z
  isWading(x, y, z): boolean                               // in shallow water and not on a deck at z
  breakProp(index): void
  restoreProp(index): void
  smashAt(x, y, lift, radius, out: number[]): number[]
  isBlocked(x, y, radius, z?): boolean
  insideBuilding(x, y): boolean                            // inside a building footprint (polygon test in the footprint grid)
  keepOutside(x, y, radius, out): boolean                  // moves a figure out of a footprint or to `radius` off a wall; false if untouched
  resolveWalls(car, radius): boolean
}
createCarState(position: Vec2, heading = 0, world?: CollisionWorld): CarState  // z = groundHeight
stepCar(car, input, spec, world, dt): StepResult
```

`CarState` gained `airborne: boolean` and `airTime: number` (seconds of the current flight, 0 on the ground). `StepResult` is `{ hitWall, splashed, launched, landed, airTime, smashed }`:

| Field      | Meaning                                                                             |
| ---------- | ----------------------------------------------------------------------------------- |
| `launched` | Left the ground this tick by terrain or ramp                                        |
| `landed`   | Touched down this tick (after a launch)                                             |
| `airTime`  | On the landing tick: seconds the flight lasted; otherwise 0                         |
| `smashed`  | Indices into `city.props` broken this tick (each reported once until `restoreProp`) |
| `splashed` | Grounded inside deep water and not on a bridge deck                                 |

## Ground

`groundAt(x, y, fromZ)` evaluates terrain/waterfront and bridge decks first (`deckHeight`), and then adds any ramp at `(x, y)` on top (`onDeck` is preserved, so a ramp mounted on a cantilevered bridge deck stays dry and launches cars cleanly over water):

1. **Terrain** — bilinear sample of the 8 m grid, with its gradient.
2. **Bridge deck** — on a bridge span or abutment (see [[#Bridge decks]]), if the deck is at least the terrain height and at most `DECK_STEP` (1 m) above `fromZ`. Where several deck segments cover the point, the one whose centreline is nearest wins, so a sloping deck reads as one smooth surface rather than the highest of overlapping pieces. Cars on the Victoria Embankment under Waterloo Bridge therefore stay on the road, and a car driving onto a deck from its abutment climbs onto it.
3. **Ramp** — inside a ramp footprint, one-way ramps (`style` undefined, `"park"`, or `"plaza"`) add `(u + length/2) × height/length` (`u` along the ramp heading) and `height/length` to the base gradient. Street speed bumps (`style: "bump"`) use the symmetric `bumpProfile` (`BUMP_SHOULDER_T = 0.25`, `BUMP_SHOULDER_H = 0.85`), peaking at `height` in the middle and ramping evenly down both approaches so cars launch in either direction.

`groundHeight(x, y)` with the default `fromZ = Infinity` is the topmost surface — what spawning and rendering a deck want. `terrainHeight` ignores decks and ramps.

### Bridge decks

`bridgeSpans(bridges, heightAt)` (exported, also used by the client renderer and the mapgen validator) turns bridge roads into **crossings**, one deck each. Each span also carries its source `roads`, its straight `pieces` and its `axis`, which the [[City Pipeline#Validation|validator]] uses to report bridges left without a deck and pieces off the axis. Every caller passes the physics terrain sampler (`TerrainSampler.heightAt`; on the client `CitySurface.terrainHeight`), so the drawn parapets are exactly the blocking rails. Constants live in `BRIDGE`.

- **Bends**: a bridge road is first split into straight pieces. A piece grows vertex by vertex until the spread of its points across the chord from its first point exceeds the road width; it then breaks at the previous vertex. Each piece is extended `width/2 + 1.5` m past every bend joint so the two decks overlap and cover the outside of the bend. A joint gets no abutment; its height is the road's two bank heights (highest terrain along a 16 m abutment from each end) interpolated by distance along the road, so both pieces meet at the same height. Rails of one piece are clipped where they run inside the other piece's deck, so the inside corner is railed and the way onto the next piece is open. London's unnamed service ramp (road 301 in `london`, road 33 in `london-westminster`: a 60 m run with a 20 m hook) becomes two spans instead of one skewed slab.
- **One crossing**: bridge ways that share an end point, or that run parallel (`|cos| ≥ 0.9`) within `(widthA + widthB)/2 + 6` m of each other, are one crossing. Waterloo Bridge's two one-way carriageways (5–11 m apart) share one deck with no gap between them.
- **Span**: the crossing's axis is the length-weighted direction of its segments. Every 4 m along the axis a **station** spans the outermost carriageway edges plus a 1.5 m footway each side. A way that ends before a station counts with the offset of its nearest end, so the deck keeps the full width of every carriageway to both ends even when OSM ends the ways a few metres apart. The span is the slab between consecutive stations.
- **Abutments**: each end of the span that has at least one outer end (a way end no other way of the crossing uses) gets **one** 16 m ramp along the axis, as wide as the end station and flaring 2.5 m wider each side at its tip, so diverging approach streets stay on it. It ramps straight from the span height at the end to the lowest terrain across its tip (sampled every 2 m), so the whole tip meets the street flush and the deck leaves no lip where the street falls away to one side (Waterloo Bridge north end, bug hunt 2026-12-08). Where the terrain under the ramp is higher, `groundAt` takes the terrain, as everywhere on a deck. An end with only bend joints gets no abutment; its end station is railed instead.
- **Profile**: the bank height of each side is the highest terrain along that side's abutments (sampled every 2 m). The deck runs linearly between the two bank heights plus one gentle crest, `rise × 4t(1 − t)` with `rise = min(3 m, length / 80)`: Westminster Bridge rises 3 m over 248 m. It never sags toward the water, even when OSM ends the way at the river wall.
- **Open decks** (`Road.parapets: false`, set on London's Blue Bridge and cantilevered jump bridges by the [[City Pipeline#Overlay|overlay]]): a span whose roads are all open gets no rails (`rails: []`), so a car that leaves the deck is not stopped. It falls to the ground below. Grounded in deep water it splashes, because a car on a deck is never counted as in water (`isSubmerged`). `validateCity` rejects a span that mixes open and railed roads.
- **Cantilevered half-bridges** (`Road.cantilever: "start" | "end"`, optional `cantileverHeight`): anchor only their non-cantilever bank, rise linearly to `cantileverHeight` (or `anchored + min(2, length × 0.04)`) at the open launch end with `rise = 0`, omit the far abutment and end rail, and never merge with any other bridge or get demoted by `demoteFlatBridges`.
- **Parapets**: both span edges, both abutment edges and the end station of an end without an abutment are **rails**, so rails run only along the outer edges of a crossing and never between or across its carriageways, kept only where the deck stands more than 2 m above the terrain (and one point either side). A rail blocks a car like a wall, but only while the car is between 1 m below and 2.5 m above the deck there, so cabs on the embankment underneath drive through its line. Driving off the side of a high deck is impossible.

Deck profile, tip to tip along each bridge way at 2 m steps (car following the deck; dip = deepest point below the lower of the highest points before and after it; London maps, 2026-12-01, merged abutments):

| Bridge (map)                               | Max grade | Max 2nd difference | Max dip |
| ------------------------------------------ | --------- | ------------------ | ------- |
| Westminster (london)                       | 8.4 %     | 0.17 m             | 0.06 m  |
| Westminster (london-westminster)           | 7.0 %     | 0.24 m             | 0.14 m  |
| Waterloo, both ways (london)               | 5.1 %     | 0.12 m             | 0.10 m  |
| Waterloo, both ways (london-covent-garden) | 4.2 %     | 0.10 m             | 0.08 m  |

The steepest grade is the crest and the abutment ramps, around the 8 % of an ordinary London street at the 90th percentile.

## Thames shore

`Waterfront` (`shared/src/waterfront.ts`) is built from the through-river polygon. It holds three things the server and client both use.

- **Shore edges**: each river edge, with its normal pointing to land. Edges within 0.3 m of the map bounds are dropped. `CollisionWorld` adds every edge as a zero-width shore wall (`shoreWalls` in `shared/src/physics.ts`), so the cab stops at the edge. Physics does not use `openShore`: the collider stays closed at bridge mouths. The parapet gap is drawn only on the client ([[City and Landmarks#Thames embankments and park grass]]).
- **Apron tiles**: a 2 m grid out to 14 m from the edge. `groundAt` reads these tiles before the terrain (`physics.ts`), so the ground at the river follows the apron. Each shore end rises to its probe height, 9 m and 13 m out on land, and the rise fades to zero at a road's edge over 3 m. The probe rule is in [[City and Landmarks#Thames embankments and park grass]].
- **Shared decks**: `decksOf` in `shared/src/bridgeDecks.ts` turns a bridge span into straight deck segments with heights and half-widths. `physics.ts` uses it for the bridge deck, and `openShore` uses it to find where the parapet is open.

## Stepping a car

```mermaid
stateDiagram-v2
  Grounded --> Airborne: ballistic path ends > 0.08 m above the ground (launched)
  Airborne --> Grounded: z ≤ ground (landed, airTime)
  Grounded --> Grounded: snap z to ground, vz = gradient · v
```

- **Slopes (grounded)**: `slope = gradient · forward`. The throttle cap is `maxSpeed × clamp(1 − 1.5 × slope, 0.5, 1.25)` — 10 % uphill tops out at 85 %, 10 % downhill at 115 % — and gravity adds `−22 × 0.7 × slope` m/s² along the car. Speed above the cap (downhill) decays toward it at rate 1.2/s instead of being clipped, up to `max(cap, maxSpeed) × 1.25`. During a nitro burn the decay target is `maxSpeed × 1.25` instead of the cap ([[Game Rules#Nitro]]).
- **Auto-hold**: a grounded cab with no drive input (`throttle = 0`, not boosting, spinning, hovering or pinballing) coasts smoothly to a full stop and holds on any grade. Downhill-accelerating slope gravity is suppressed while coasting (uphill-opposing gravity still helps slow the cab without reversing it across zero), a constant `COAST_DECEL` (**2.5 m/s²**) decelerates forward/lateral roll alongside drag, and once both forward and lateral speeds drop below 0.5 m/s they snap to zero. Any throttle — forward or reverse — releases the hold in the same tick. The rule is a pure function of the tick's input and speed, so server simulation and client prediction agree without extra state.
- **Braking**: brake deceleration scales with speed up to a cap — `spec.braking × min(1.6, 1 + |forward| ÷ (150/3.6))` in `applyThrottle` (`shared/src/physics.ts`) — so it is `1.0×` at rest, `1.5×` at 75 km/h, and capped at `1.6×` from 90 km/h upward, where a cab still settles to a stop instead of crawling asymptotically. This preserves high-speed stopping bite without turning tap-braking into a brick wall or flattening cab weight differences; the same scaled rate brakes a backward roll under forward throttle. The acceleration floor still caps how far past zero one tick can carry the cab into reverse. Bots still plan stops at `BOT_BRAKING` **18 m/s²**, below every cab's stat, so their approach speeds stay conservative.
- **Launch**: each grounded tick the car's ballistic position `z + vz·dt − ½g·dt²` is compared with the ground at its new position. More than `LAUNCH_GAP` (0.08 m) above → airborne with the slope-derived `vz` it had. Leaving the top edge of a ramp or a sharp crest at speed launches; crawling over the same crest, or the 8 m grid kinks of gentle London hills, does not.
- **Airborne**: ballistic (`AIR_GRAVITY` 32 m/s², heavier than grounded slope `GRAVITY` 22 m/s² so faster cabs feel weighty in jumps), steering at 25 %, no throttle; lands when `z ≤ groundAt(x, y, z).height`.
- **NFS Drift Mode** (`NFS_DRIFT` in `shared/src/physics.ts`): tapping `handbrake` with steering (`|steer| ≥ 0.15`) at speed (`forward ≥ 8 m/s`, `throttle ≥ 0`, outside stop zones) kicks the tail out into an active drift direction (`CarState.driftDir` = `±1`) that continues after `handbrake` is released. Steering _into_ the drift tightens the corner; neutral steering holds a wide arc; counter-steering widens/straightens the trajectory without spinning into walls. Holding `handbrake` + opposite steer transitions directly into an S-curve drift. Drift mode exits cleanly (firing any charged Drift Mini-Turbo when `throttle ≥ 0` and `!handbrake`) on sustained counter-steer (`0.35 s`), sustained neutral steer (`0.65 s`), fresh nitro ignition, throttle lift (`throttle === 0 && !handbrake`), braking, going airborne, or wall/water/spin contact.
- **Drift Mini-Turbo** (`DRIFT_BOOST` in `shared/src/physics.ts`): while grounded and drifting with forward speed ≥ `DRIFT_MIN_SPEED` (8 m/s), `CarState.driftCharge` accumulates in seconds (scaled in NFS drift mode by `chargeRateIn` `1.0×` when carving in, `0.25×` at neutral, and `0.45×` when counter-steering to prevent straight-line snaking). Wall contact, splashing, going airborne, or a `spin` effect resets `driftCharge` to 0. Exiting the drift cleanly with `handbrake: false`, `!inStopZone`, and `throttle ≥ 0` triggers a 2-tier mini-turbo (`StepResult.driftBoost`):
  - **Tier 1** (`0.8 s ≤ driftCharge < 1.6 s`): cyan rear-wheel sparks; `+4 m/s` forward surge capped at `maxSpeed × 1.15` (never slows faster cars) and `+0.10` nitro.
  - **Tier 2** (`driftCharge ≥ 1.6 s`): gold/orange rear-wheel sparks; `+7 m/s` forward surge capped at `maxSpeed × 1.25` and `+0.20` nitro, plus a camera kick on the client.
- **Walls**: normal buildings block at every height (no rooftop driving when `!groundAt(...).onDeck`). Buildings whose footprint overlaps a drivable bridge deck (`bridgeClearance(...) !== undefined`) are omitted cleanly in both physics (`CollisionWorld`) and rendering (`classifyBridgeBuildings`) so bridge decks, approaches, and piers stay unobstructed. Bridge parapet rails block only near deck height ([[#Bridge decks]]). So do **blockades** (their `width × BLOCKADE_DEPTH` (1.2 m) rectangle, from `blockadeCorners`), **`closureRibbons`** (open-flank boundary sealing polylines), and the **perimeter hoarding** polylines: cars bounce off them exactlyy like a building wall. `clampToBounds` remains the final safety net at the bounds (only reachable through the river gaps).
- **People** (`keepOutside`): a pedestrian or customer (0.40 m, `PERSON_WALL_RADIUS`) or dog (0.4 m) is the last thing moved before drawing. Inside a footprint it leaves by the nearest edge that does not touch another footprint, trying up to 8 edges. It takes the first exit that is open (outside every building and at least the radius from every other building's edge), otherwise the first exit outside every building, otherwise the first exit tried, even if that lands inside a neighbouring building. Outside any building, within the radius of a wall edge (building edges, blockades, perimeter hoarding), it tries up to 8 nearest wall edges the same way, taking the first open exit, otherwise the first exit outside every building, even if that exit still touches a wall. Outside a building it stays put only when every exit lands inside a building, so a figure in a gap too narrow to clear moves to the first exit outside every building. It runs once per figure per frame, after the car push.
- **Wall contact** (`resolveWalls`): the car circle is pushed out of the wall, the speed into the wall bounces back at 30 % (`WALL_RESTITUTION`), and the speed along the wall drops by 20 % of the speed into it (`WALL_FRICTION`, Coulomb-style). A head-on hit stops the car; a car scraping along a facade at a shallow angle keeps almost all of its speed. Before 2026-12-01 every contact cost 15 % of the whole speed, so a cab rubbing a stepped shopfront terrace (facades that sit up to 1 m inside the carriageway, see [[City Pipeline]]) re-hit it every tick and crawled at ~3 m/s.
- **Smashables**: when the car is less than the smashable's clearance above the ground and within `radius + prop radius`, the prop breaks, its key is added to `brokenProps` and `smashed`, and the car keeps 85 % of its speed. Street props (stall 1.6 m, bin 0.5 m, bollard 0.3 m) have a 1.5 m clearance. Ad slots are smashables too, keyed `adSlotProp(slot.id)`: billboard legs (0.25 m radius) and post poles (0.08 m), plus the panel as a 0.4 m deep segment across its full width. A smashable with a floor only breaks while the car's lift is at or above it, and below its clearance. Billboard legs break from the ground to 8 m, the panel from 3.5 m (5 m elevation minus the 1.5 m cab) to 8 m, and a post from the ground to 2.4 m. Any part breaks the whole slot.
- **Ramps**: street speed bumps (`style: "bump"`) are drivable surfaces from both directions without wall edges. One-way ramps (`"park"`, `"plaza"`, or untyped) are open at the low front toe (`< 0.25 m` rise) and along the riding surface, while their back and side retaining walls (`resolveRampWall` in `resolveWalls`) block low-altitude approaches from behind or the side identically to a building wall (`hitWall: true`, `WALL_RESTITUTION` / `WALL_FRICTION`).
- **Deep and shallow water**: each water area's polygon area is computed once when the `CollisionWorld` is built. At least `DEEP_WATER_M2` (**2000 m²**) is deep, anything smaller is shallow. Where a deep and a shallow area overlap, deep wins.
- **Splash**: `!airborne && isSubmerged(x, y, z)` (deep water only), independent of each water body's level (in `london` the Thames is at 16.7 m and St James's Park lake at 12.9 m). The riverbed is the water surface: water nodes are flattened to the level ([[City Pipeline#Terrain grid]]), so a cab that falls in lands on the surface and splashes there.
- **Thames embankment**: the server and client sample the same triangular paving surface at the Thames banks ([[#Thames shore]]). A swept shoreline contact stops or deflects cabs approaching the retaining wall, including while airborne. Shoreline checks also cover displacement from walls, map bounds, cab collisions and traffic contacts. A bridge deck at the cab's elevation takes precedence at crossings. Closed water bodies keep their existing water behavior.
- **School channel**: the Driving School channel is 504 m², so it is shallow water (`DEEP_WATER_M2`). See [[City Pipeline#Driving School level]].
- **Wading**: grounded in shallow water (fountains, ornamental pools) the car keeps driving, its horizontal speed decays by `exp(−0.8·dt)` per tick. Full throttle still crosses a fountain; no splash, no event.

> [!note] Why 2000 m²
> Measured on the four London files (2026-11-30): every fountain and pool is 3–686 m² (Trafalgar Square fountains ~490 m², Victoria Memorial pools ~460 m²). The Thames is 176 000–467 000 m², St James's Park lake 53 000 m² (5 989 m² where `london-westminster` clips it). 2000 m² sits between the two groups with margin on both sides.

- `resolveCarPair` ignores pairs more than 1.2 m apart in `z`.
- Knocked traffic cars (see [[Server#Knocks]]) use the same `resolveWalls` (radius 2.2 m) and follow `groundHeight(x, y, z + DECK_STEP)`, so they stay on a bridge deck they were on and never sink into terrain. Their vertical offset is a separate `lift` above that ground, not `z`, so the 1.2 m pair check keeps using ground height.

> [!tip] Broken props are world state
> The server breaks props through `stepCar`, restores them after its respawn delay with `restoreProp(index)` and must broadcast both. The client mirrors with `breakProp` / `restoreProp`; prediction re-running inputs will not report a prop the world already marks broken.

### Car pairs

`carContact` (`shared/src/physics.ts`) decides whether two cars touch. A car body is a capsule on its heading axis:

- Half length is the body's `radius` (the cabbie is 2.2 m). Half width is the body's `halfWidth` when it has one, else `CAR_WIDTH_SHARE` (0.46) × `radius`, so the cabbie is 1.01 m half width, about 2.0 m across. The client draws the cab with a 4.4 m × 2.1 m footprint (`CAB_FOOTPRINT`, `render/worldView.ts`), close to that width. Only the traffic bus has a `halfWidth` ([[Server#Traffic]]). The body types are `BodyShape` (`radius`, optional `halfWidth`) and `ContactBody` (a shape with a `mass`).
- The axis runs from `radius − half width` behind the centre to the same distance ahead.
- `carContact`, `firstCarContact` and `resolveCarPair` take the two bodies, not two radii. `sweptCarContact` and `resolveSweptCarPair` extend this to continuous 3D swept capsule-vs-capsule collision detection (`SweptCarPose`) across linear position, height (`zClearance`, defaulting to `VERTICAL_CLEARANCE` = 2.0 m), and heading interpolation, returning earliest time-of-impact `u ∈ [0, 1]` and poses at impact so high-speed or multi-substep server cab-vs-cab collisions never tunnel.
- Two cars touch when the distance between their closest axis points is under the sum of the two half widths plus `slack`. The contact normal runs from one closest point to the other.
- Where the axes cross, the contact uses the circle rule instead: normal from centre to centre, overlap = sum of the radii − centre distance.
- The `z` check of `resolveCarPair` (1.2 m) is unchanged for traffic and client prediction; server cab-vs-cab collision uses `resolveSweptCarPair` with `VERTICAL_CLEARANCE` (2.0 m). Walls (`resolveWalls`), the shore (`resolveShore`) and the wall and water test of a moving car (`isBlocked`) still take the circle `radius`.

## Performance

Spatial grids (32 m cells) index walls, decks, ramps and smashables; ground queries read one cell without allocating. Building footprints get their own grid on the first `insideBuilding` or `keepOutside` call, so a server world that never calls them skips it; the client builds it behind the loading screen (`Match.start`). London: world build ≈ 10 ms, footprint grid ≈ 85 ms once per world; 120 cars × 900 ticks ≈ 270 ms on a laptop (≈ 0.3 ms per server tick).

## Tests

`shared/src/physics.test.ts` (slopes, crests, ramps, decks and their profile, dual carriageways, parapets, smashing) and `shared/src/terrain.test.ts` (codec, bilinear sampling, edge clamp).
