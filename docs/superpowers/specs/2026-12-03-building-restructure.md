# Building generator restructure: spec (read at `40144cb`; the roads pass `aa0155a` landed after)

Your diagnosis holds. The code answers "which stretch of this wall is visible, from what height?" in six places, each with its own tolerances. I also found three things you didn't list:

- **Profiles change neighbours too.** The flags change a building's own envelope, and that changes the crest its neighbours probe against. So a neighbour's blank lines and gable copings also differ between profiles.
- **Two more places re-derive the top.** `landmarkView.ts:101` places pinnacles at `base + height + PARAPET_RISE` whatever the profile. `cameraObstacles.buildingWalls` uses `drawnTops`, and `drawnTops` moves with the attic, so camera collision differs between profiles.
- **Roads pass.** The user's roads, terrain and bridges pass landed as `aa0155a` after this spec was read. Line numbers in `cityGeometry.ts` are from `40144cb`; rebase onto `aa0155a` or later.

Abbreviations: `cG` = `client/src/render/cityGeometry.ts`, `sky` = `skyline.ts`, `cV` = `cityView.ts`.

## 1. Stages and data types

### 1.1 Envelope

The envelope is the building's shape as plain data, built once per city, with no profile input.

**Inputs:**

- buildings, roads, surface
- `hidden` and `restyled` from `planLandmarks`
- landmark model solids
- outskirt blocks

**What it absorbs from today's code:**

- `buildingParts` (`cG:437-491`): rings, party remap, street test, slicing, starts, body
- `terraceSlices` and `clipSlice` (`cG:1087-1194`)
- `facadeStart` (`cG:1074`) and `bodyHeight` (`cG:597`)
- `roofOutline` and `surfaceUnder` (`cG:1345`, `cG:1554`), which become the roof shape and its `heightAt`
- per-edge `wallGround` (`cG:1065`)

```ts
type SliceId = number; // dense index into CityEnvelope.slices
type EdgeKind = "open" | "party" | "cut";
interface Edge {
  kind: EdgeKind;
  source: number /* footprint edge, -1 if cut */;
  street: boolean;
  low: number;
  high: number;
}
interface StoreyGrid {
  origin: number;
  ground: 0 | 4.2;
  storey: number;
  rows: number;
} // lines at origin+ground+k·storey
interface RoofEnvelope {
  shape: RoofShape;
  eaves: number;
  rise: number;
  inner?: Vec2[];
  crest: number;
  heightAt(x: number, y: number): number | undefined;
}
interface SliceEnvelope {
  id: SliceId;
  building: number;
  owner: "city" | "outskirt" | "landmark";
  ring: Vec2[];
  edges: Edge[];
  foot: number;
  start: number;
  grid: StoreyGrid;
  basement?: StoreyGrid[] /* per edge */;
  attic: number;
  wallTop: number;
  crownTop: number;
  roof: RoofEnvelope;
}
interface Solid {
  slice?: SliceId;
  ring: Vec2[];
  heightAt(x: number, y: number): number | undefined;
} // slices, outskirts, GLB landmark models
interface CityEnvelope {
  slices: SliceEnvelope[];
  styles: FacadeStyle[];
  tops: Map<number, number>;
  solids: SpatialGrid<Solid>;
}
```

How each kind of input fits in:

- **Party edges:** mapgen's flag (`footprints.ts:287`, 0.1 m inset, 0.3 m probe) remains topology only. It decides gables (where `roofOutline` doesn't inset) and the absence of a street front. It never decides visibility.
- **Cut edges:** `kind: "cut"`. The sibling slice is an ordinary `Solid`.
- **Terrace slices:** one `SliceEnvelope` each, all with the same body height (as now).
- **Restyled landmarks:** `owner: "landmark"`, rounded down with `floor` (`cG:464-466`).
- **Hidden landmark footprints (GLB models):** become a `Solid` with no slice. Today they are absent from the footprint grid (`cG:2173`), so neighbours crown against an empty plot.
- **Mapgen shared solids (`LANDMARK_SOLIDS`):** these are already ordinary buildings in the JSON (`convert.ts:535-548`). Nothing special is needed.
- **Outskirts:** `outskirtBlocks` produces `SliceEnvelope`s with `owner: "outskirt"` (see 1.4).

### 1.2 Exposure

A single function, `exposeCity(env): CityExposure`, with one set of tolerances defined in `exposure.ts`:

| Constant      | Value                      | Why                      |
| ------------- | -------------------------- | ------------------------ |
| `PROBE_OUT`   | 0.3 m                      | mapgen gap 0.2 m + 0.1 m |
| `STEP`        | 1 m                        |                          |
| `EXPOSED`     | 0.05 m                     |                          |
| `CONTACT_MIN` | min(1 m, 25 % of the wall) |                          |
| `FLUSH`       | 0.08 m                     |                          |

```ts
type Contact =
  { kind: "street" } | { kind: "nothing" } | { kind: "solid"; slice?: SliceId; sibling: boolean };
interface Stretch {
  from: number;
  to: number;
  contact: Contact;
  hiddenTo: number /* max solid height 0.3 m out; -Infinity if open */;
  clearance: number; /* plan gap to that solid's wall */
}
interface EdgeExposure {
  length: number;
  stretches: Stretch[];
} // partition [0,1], sorted
type CityExposure = ReadonlyMap<SliceId, EdgeExposure[]>;
```

What it replaces:

- `slabSpans`/`openSpans`/`insideStretches` (`cG:493-573`, which ignore height)
- the probe loop in `crownExposedWalls` (`cG:731-791`)
- the gable probe (`cG:2220-2231`, `GABLE_PROBE`/`GABLE_EXPOSURE`)
- `ABUT_PROBES` and `ABUT_MIN_SPAN`
- the neighbour half of `nearOutlines`

Every consumer compares `hiddenTo` against the height it cares about (wall top, rake, band low). None of them probes on its own.

### 1.3 Decorations

```ts
interface Decoration {
  kind: PieceKind;
  required: boolean;
  build(
    slice: SliceEnvelope,
    edges: EdgeExposure[],
    style: FacadeStyle,
    ctx: DecorContext,
  ): Piece[];
}
type Piece =
  | { kind: PieceKind; slice: SliceId; quads: Quad[] }
  | { kind: PieceKind; slice: SliceId; instances: Instance[] };
```

E = envelope, X = exposure, S = style. "Req" means the piece is drawn on every profile.

| Piece                          | Reads                                                                                                                | Req                                                   | Replaces                                                                                                                                                                                                            |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Body walls + facade rows       | E ring, start, wallTop, grid; X stretches (blank line = `grid.lineAbove(hiddenTo)`)                                  | ✓                                                     | `extrude`+`setWallFacades`+`setWallStretches`+`clipRange`+`nearestWall`+`blankBelow` (`cG:651-659, 860-985`). Walls are emitted as quads per stretch, so there is no clipping. The top cap is dropped under a roof. |
| Ground/shop rows               | E edge.street, edge.low, start; S shops                                                                              | ✓                                                     | `shopfront` (`cG:650`)                                                                                                                                                                                              |
| Plinth + basement rows         | E foot, start, edge.high, basement grid                                                                              | ✓                                                     | `plinth` (`cG:1255`)                                                                                                                                                                                                |
| Plinth coping (lip)            | E street edges, start; X clearance ≥ overhang                                                                        |                                                       | `coping` (`cG:1310`)                                                                                                                                                                                                |
| Crown (band or edge face)      | E wallTop, crownTop, attic; X stretches with `hiddenTo < wallTop−EXPOSED`, clearance (sets overhang 0.35 / 0.06 / 0) | ✓ (face); the band's overhang and soffit are optional | `parapet`, `roofEdge`, the crown half of `crownExposedWalls`, the `crowned` bookkeeping (`cG:702-706`), `unfolded`                                                                                                  |
| Roof surface                   | E roof                                                                                                               | ✓                                                     | `roofGeometry` slopes and cap (`cG:1459-1552`)                                                                                                                                                                      |
| Gable faces + fill             | E roof, edges party/cut                                                                                              | ✓                                                     | `roofGeometry:1487-1518`                                                                                                                                                                                            |
| Gable coping                   | E roof rake; X `hiddenTo` vs rake                                                                                    |                                                       | the `gableCoping` pass (`cG:2220-2291`)                                                                                                                                                                             |
| Chimneys                       | E roof.heightAt, ring; S roofDetail                                                                                  |                                                       | `roofDetail`/`chimney` (`cG:1819-1851, 2137`). Placements are data.                                                                                                                                                 |
| Roof boxes, patches, furniture | E flat deck (ring or `roof.inner`), crest                                                                            |                                                       | `roofPatches`, `roofFurniture`, `roofBox`                                                                                                                                                                           |
| Awnings                        | E start, street edges, shopfront; S; road index                                                                      |                                                       | `shopAwnings` (`cG:1752`)                                                                                                                                                                                           |

Where future pieces plug in:

- **Chimney pots:** an `instances` piece built from the chimney placements.
- **Dormers:** a decoration that reads `roof.shape === "mansard"`, `roof.inner`, the bays and the street stretches.
- **Louvres:** read the box placements.
- **Soot under cornices:** reads whether a stretch is crowned and needs `wallTop` in the shader (see 1.5).
- **The 159 one-bay strips:** a policy inside the body-walls decoration only. Each stretch snaps its own bays, so a partly covered bay narrows instead of blanking. That needs the principle in 5.2.

### 1.4 Quality flags only drop decorations

A profile becomes `ReadonlySet<PieceKind>` (optional pieces only), replacing `CityDetail`'s four booleans. Decisions that move the envelope today:

1. **Attic.** `attic = detail.cornices && style.cornice` (`cG:459`, `sky:192`). This changes `wallTop`, and can change the storey count through `snap((span−ground−attic)/storey)` (`cG:605`). **Fix:** take it from `style.cornice` only.
2. **Roof existence.** `roofShapes` gates whether a roof exists (`cG:1015`), so `crest`/`heightAt` (`cG:686-692`) change for neighbours' blank lines (`cG:786`) and gable copings (`cG:2228`). **Fix:** the roof shape is part of the envelope and is drawn on every profile.
3. **Eaves.** `eaves = top + PARAPET_RISE` only when the cornice is drawn (`cG:1014`), and so is the fill quad (`cG:1509`). **Fix:** take it from `style.cornice`.
4. **Facade row count.** `corniced` in `blankBelow` (`cG:983`) and in `crowned` (`cG:704`). **Fix:** follows from item 1.
5. **Roof edge.** `roofEdge` is gated on `roofDetail` (`cG:1052-1053`), so who owns the crown changes per profile. **Fix:** a single crown decoration.
6. **Outskirts.** Per-block detail depends on distance (`sky:161`). Low's outskirts are corniced while low's city isn't (`cV:166-178`). **Fix:** the same envelope everywhere; `reach` only selects decorations.
7. **Pinnacles and camera tops.** `landmarkView.ts:101` and `drawnTops` (`cG:467`). **Fix:** both read `env.tops` and `crownTop`.

**Triangle budget.** Low gains pitched and mansard roofs: about 2 triangles per eave edge plus gable quads, offset by dropping the hidden body cap (n−2 triangles per roofed slice). The attic costs nothing. Phone and desktop are unchanged apart from a few crowns moving. Today's figures are desktop 466 k, phone 328 k and low 188 k triangles, and the phone–low gap is 140 k. Task T2 measures the low increase before it merges.

### 1.5 Shader contract

- **One storey table.** `facades.ts` owns `ROW_STOREY: Record<row, metres>` and `GROUND_FLOOR_METRES`. `StoreyGrid` reads that table, replacing `storeyHeight` (`cG:589`, `cityCheck.ts:215`). The shader gets the same table as a uniform array, like `sillOfRow`, instead of the `abs(row−gothic)` branch (`facadeAtlas.ts:381`).
- **One UV rule.** A facade piece has `v = h − grid.origin` (today this is ad hoc: `wallUv` lift, the plinth `storeys·storey − start` trick at `cG:1295`, and `band.start`). One `gridUv(grid, h)` helper writes it.
- **One encoding.** Exposure turns `hiddenTo` into a grid line with `grid.lineAbove`, and `encodeBlankLine` is the only encoder. `readGroundBand`/`blankLineGlsl` stay. `wallTop` is not sent to the shader until soot-under-cornice lands (no speculative third channel).

## 2. Module split (`client/src/render/buildings/`)

| Module                | Holds                                                                                |
| --------------------- | ------------------------------------------------------------------------------------ |
| `envelope.ts`         | `buildEnvelope(input): CityEnvelope`                                                 |
| `terrace.ts`          | `terraceSlices`, `clipSlice`                                                         |
| `roofShape.ts`        | `roofOutline`, `insetRing`, `sameShape`, `surfaceUnder`                              |
| `storeys.ts`          | `StoreyGrid`, `bodyHeight`, `lineAbove`, `gridUv`                                    |
| `solids.ts`           | `Solid` grid, `insideStretches`                                                      |
| `exposure.ts`         | `exposeCity(env): CityExposure`                                                      |
| `quads.ts`            | `Quad`, `quadGeometry`, `faceUv`, `overhangRing`/`slabRing`/`slabPieces`, `boxQuads` |
| `decor/walls.ts`      | body, ground band, plinth                                                            |
| `decor/crowns.ts`     | crown, coping                                                                        |
| `decor/roofs.ts`      | roof, gables, gable coping                                                           |
| `decor/roofDetail.ts` | chimneys, boxes, patches, furniture                                                  |
| `decor/awnings.ts`    | awnings                                                                              |
| `decor/index.ts`      | `DECORATIONS`, `PROFILE_PIECES`                                                      |
| `outskirts.ts`        | `outskirtBlocks` → envelopes                                                         |
| `build.ts`            | `buildBuildings(env, exp, pieces, record?): { chunks, tops }`                        |
| `check.ts`            | `checkCity(env, recorded): Record<Invariant, Defect[]>`                              |

What stays put:

- **`cityGeometry.ts`:** `buildCityGeometry` (calls `buildEnvelope`, `exposeCity` and `buildBuildings`), roads, kerbs, markings, bridges, water, ramps, `drapeLine`, `cleanRing`, `CHUNK_SIZE`, `mergeAndDispose`.
- **`skyline.ts`:** haze, silhouettes, `exitRects`, `rectsGeometry`.

## 3. Checker invariants (`check.ts`)

The checker is an independent oracle. It reads the triangles recorded per building and kind (every piece gets recorded) and the envelope. It never reads exposure: it re-derives visibility from the drawn top surfaces of other buildings (as `heightOn` does now), with a looser tolerance (0.1 m) than exposure uses (0.05 m).

- **I1 Closed top.** Every 0.5 m along every upright wall's top edge, where the drawn neighbour 0.3 m out is below top−0.1, there is a same-building crown face within 0.45 m spanning [top−0.1, top+0.3]. Generalises `crown.missing`.
- **I2 Whole rows.** On a facade face, the visible window range (ground, neighbour, top or crown) starts and ends on its grid's lines (±0.1 m). Stretch ends fall on bay edges or wall ends. Generalises `facade.cutTop`/`cutByNeighbour` and the basement rule.
- **I3 Supported.** Every connected component's lowest vertices sit ≤ 0.1 m above a surface of the same building or the terrain, and never > 0.1 m below it. Generalises floating/buried chimneys, boxes, gables and bands (buildings-2).
- **I4 No penetration.** No vertex lies inside another solid's ring (inset 0.02 m) and below its `heightAt` − 0.02. Generalises `slab.overNeighbourRoof` and intersections.
- **I5 No overhang.** No vertex lies outside its own ring by more than √2·0.35 + 0.02 m. Generalises `slab.overshoot` and `outsideFootprint`.
- **I6 Gables close.** Every roof boundary edge is matched within 0.02 m by a wall, gable or crown edge.
- **I7 Attributed.** Every triangle has finite `uv`/`color`/`facade`/`wallSurface`/`pavement`. A textured or facade face has non-degenerate UV, and a facade face's bottom `v` equals `h − grid.origin`.
- **I8 Profile-invariant.** `tops` are equal across profiles, and the required pieces are present on every profile.

**Runtime budget.** Today `cityCheck.test.ts` covers one 512×512 London window, with 20 s timeouts, and London builds take 1.1–2 s.

- The envelope and exposure are built once per city in `beforeAll`, shared by all three profiles.
- Each test file holds one city, so vitest runs the four in parallel. The district files total about 0.8× London's 24 k edges.
- Target: ≤ 1 s check per London profile, ≤ 10 s wall time per file, ≤ 35 s CPU total.
- How cost stays down: fixed metre sampling with spatial grids, never per-triangle pair loops.
- Tests assert zero defects. `npm run citycheck -- <city> <profile>` prints full counts and locations for debugging.

## 4. Migration (each task ≤ 300 lines, tests green, replaced code deleted)

| Task | Work                                                                                                                                                                                                                                          | Depends on                                    |
| ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| T0   | `check.ts` I3–I5 + recorder for all pieces, from current code. Ratchet test: defect counts per city×profile may only fall.                                                                                                                    | —                                             |
| T0b  | I1, I2, I6, I7. Delete `cityCheck.ts`/`.test.ts`; `pieceDefects` users (`skyline.test`) move to it.                                                                                                                                           | T0                                            |
| T1a  | Move `quads.ts`                                                                                                                                                                                                                               | —                                             |
| T1b  | Move `terrace.ts`                                                                                                                                                                                                                             | —                                             |
| T1c  | Move `roofShape.ts`                                                                                                                                                                                                                           | —                                             |
| T1d  | Move `decor/roofDetail.ts`                                                                                                                                                                                                                    | —                                             |
| T1e  | Move `decor/awnings.ts`                                                                                                                                                                                                                       | —                                             |
| T2   | `envelope.ts` + `storeys.ts`. `buildingParts` reads them. Attic, eaves and roof become profile-independent (the low visual change), with a triangle measurement. Envelope tests take over `cityGeometry.test.ts:194-440, 524-544, 1050-1083`. | T1b, T1c                                      |
| T3   | `solids.ts` + `exposure.ts` with unit tests (fixtures from `cityGeometry.test.ts:1349-1530`, `cornice beside an unmarked neighbour`)                                                                                                          | T2                                            |
| T4   | Body walls as quads per stretch. Delete `setWallStretches`, `clipRange`, `bayStretches`, `blankBelow`, `nearestWall`, `setWallFacades`.                                                                                                       | T3                                            |
| T5   | Crown decoration. Delete `slabSpans`, `openSpans`, `unfolded`, `crownExposedWalls`, `roofEdge`, `Exposure`, `RoofLine`.                                                                                                                       | T3                                            |
| T6   | Gables + gable coping from exposure. Delete the probe pass.                                                                                                                                                                                   | T3                                            |
| T7   | Chimneys/boxes from the roof envelope                                                                                                                                                                                                         | T2, T1d                                       |
| T8   | Plinth, coping, awnings as decorations                                                                                                                                                                                                        | T4                                            |
| T9   | Profiles become piece sets. Delete `CityDetail` booleans and `RooflineDetail`; change `cV:137-180`. Tests `without roof detail stays flat` and `with roof shapes only` die and become I8.                                                     | T4–T8                                         |
| T10  | Outskirts as envelopes. Delete the `roofline` export and `blockPieces`. `skyline.test` "low: no roof shapes" and "beyond reach: bare deck" are rewritten.                                                                                     | T9                                            |
| T11  | Storey table shared with the shader                                                                                                                                                                                                           | T2                                            |
| T12  | Pinnacles and camera read `env`                                                                                                                                                                                                               | T2                                            |
| T13  | Docs (City and Landmarks, Graphics Gap)                                                                                                                                                                                                       | each task updates its own section; T13 sweeps |

Can run in parallel:

- T0/T0b alongside T1a–T1e
- T4, T5 and T6 alongside each other
- T7 alongside T8
- T11 and T12 alongside anything after T2

The T1 moves touch disjoint ranges of one file, so they rebase serially.

## 5. Questions for the user (as principles)

1. **The same building on every device.** A cheaper profile shows fewer pieces, never a different shape. This gives low pitched and mansard roofs and the attic, and changes camera tops on low. Accept the triangle increase T2 measures?
2. **A window may be narrowed, never cut or blanked for a partial cover.** Per-stretch bay snapping fixes the 159 strips. What is the narrowest window you would accept: 60 % of a bay?
3. **Mapgen's party flag decides roof topology, exposure decides visibility.** A party edge with nothing beside it gets a crown, not a missing gable.
4. **A landmark model is a neighbour.** Walls beside a GLB model stop crowning and blanking against an empty plot.
5. **The checker is never fed by the code it checks.** If checker and exposure disagree, the checker wins and the tolerance gap stays explicit.
6. **Risk: a long migration on a busy file.** T0 and T1 must land first and fast, or the moves will conflict with other sessions' work in `cityGeometry.ts`.

Everything was read from `40144cb`, and no repo files were written. I didn't run the generator, so the triangle and timing figures come from the ledgers and docs, not new measurements.
