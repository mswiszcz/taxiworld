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

Arcade car physics in `shared/src/physics.ts`, run identically by the [[Server]] (authoritative, ~120 cars × 30 Hz) and by client prediction. Terrain data comes from the [[City Pipeline]]; the design intent is in [[IO Design v2#Terrain and stunts]].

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
  groundHeight(x, y, fromZ = Infinity): number
  groundAt(x, y, fromZ = Infinity, out?: Ground): Ground   // { height, gx, gy, onDeck }
  isInWater(x, y): boolean                                 // 2D: in a water area and not under a deck
  isSubmerged(x, y, z): boolean                            // in a water area and not on a deck at z
  breakProp(index): void
  restoreProp(index): void
  smashAt(x, y, radius, out: number[]): number[]
  isBlocked(x, y, radius): boolean
  resolveWalls(car, radius): boolean
}
createCarState(position: Vec2, heading = 0, world?: CollisionWorld): CarState  // z = groundHeight
stepCar(car, input, spec, world, dt): StepResult
```

`CarState` gained `airborne: boolean` and `airTime: number` (seconds of the current flight, 0 on the ground). `StepResult` is `{ hitWall, splashed, launched, landed, airTime, smashed }`:

| Field      | Meaning                                                                             |
| ---------- | ----------------------------------------------------------------------------------- |
| `launched` | Left the ground this tick by terrain or ramp (never by hop)                         |
| `landed`   | Touched down this tick (after a hop or a launch)                                    |
| `airTime`  | On the landing tick: seconds the flight lasted; otherwise 0                         |
| `smashed`  | Indices into `city.props` broken this tick (each reported once until `restoreProp`) |
| `splashed` | Grounded inside a water area and not on a bridge deck                               |

## Ground

`groundAt(x, y, fromZ)` returns the highest of:

1. **Terrain** — bilinear sample of the 8 m grid, with its gradient.
2. **Ramp** — inside a ramp footprint the terrain is raised by `(u + length/2) × height/length` (`u` along the ramp heading); the gradient gains `height/length` along the heading.
3. **Bridge deck** — within `width/2 + 1` m of a bridge segment, if the deck is at most `DECK_STEP` (1 m) above `fromZ`. Cars on the Victoria Embankment under Waterloo Bridge therefore stay on the road, and a car driving onto a deck from its abutment climbs onto it.

`groundHeight(x, y)` with the default `fromZ = Infinity` is the topmost surface — what spawning and rendering a deck want. `terrainHeight` ignores decks and ramps.

### Bridge decks

Connected bridge ways (shared end points) are chained. Each outer end gets an **abutment**: a level 16 m deck extension continuing the bridge direction, at the highest terrain along it. The deck interpolates linearly by arc length between its two abutment heights, so it is level across the river and never sags to water level even when OSM ends the bridge way at the river wall. Branching components (dual carriageways that rejoin) use the abutment heights at their outer ends and the mean of those for inner junction nodes.

## Stepping a car

```mermaid
stateDiagram-v2
  Grounded --> Airborne: hop (vz += 8)
  Grounded --> Airborne: ballistic path ends > 0.08 m above the ground (launched)
  Airborne --> Grounded: z ≤ ground (landed, airTime)
  Grounded --> Grounded: snap z to ground, vz = gradient · v
```

- **Slopes (grounded)**: `slope = gradient · forward`. The throttle cap is `maxSpeed × clamp(1 − 1.5 × slope, 0.5, 1.25)` — 10 % uphill tops out at 85 %, 10 % downhill at 115 % — and gravity adds `−22 × 0.7 × slope` m/s² along the car. Speed above the cap (downhill, dash) decays toward it at rate 1.2/s instead of being clipped, up to `1.25 × maxSpeed`.
- **Launch**: each grounded tick the car's ballistic position `z + vz·dt − ½g·dt²` is compared with the ground at its new position. More than `LAUNCH_GAP` (0.08 m) above → airborne with the slope-derived `vz` it had. Leaving the top edge of a ramp or a sharp crest at speed launches; crawling over the same crest, or the 8 m grid kinks of gentle London hills, does not.
- **Airborne**: ballistic (`GRAVITY` 22 m/s²), steering at 25 %, no throttle; lands when `z ≤ groundAt(x, y, z).height`.
- **Walls**: buildings block at every height (no rooftop driving). So do **blockades** (their `width × BLOCKADE_DEPTH` (1.2 m) rectangle, from `blockadeCorners`) and the **perimeter hoarding** polylines: cars bounce off them exactly like a building wall. `clampToBounds` remains the final safety net at the bounds (only reachable through the river gaps).
- **Smashables**: when the car is less than 1.5 m above the ground and within `radius + prop radius` (stall 1.6 m, bin 0.5 m, bollard 0.3 m), the prop breaks, its index is added to `brokenProps` and `smashed`, and the car keeps 85 % of its speed.
- **Ramps** are surfaces, not walls: hitting one from the side or the high end lifts the car onto it.
- **Splash**: `!airborne && isSubmerged(x, y, z)`, independent of each water body's level (St James's Park lake sits higher than the Thames).
- `resolveCarPair` ignores pairs more than 1.2 m apart in `z`.

> [!tip] Broken props are world state
> The server breaks props through `stepCar`, restores them after its respawn delay with `restoreProp(index)` and must broadcast both. The client mirrors with `breakProp` / `restoreProp`; prediction re-running inputs will not report a prop the world already marks broken.

## Performance

Spatial grids (32 m cells) index walls, decks, ramps and smashables; ground queries read one cell without allocating. London: world build ≈ 12 ms; 120 cars × 900 ticks ≈ 270 ms on a laptop (≈ 0.3 ms per server tick).

## Tests

`shared/src/physics.test.ts` (slopes, crests, ramps, decks, smashing) and `shared/src/terrain.test.ts` (codec, bilinear sampling, edge clamp).
