---
title: Environment art gap analysis (reference low-poly fidelity)
tags:
  - art
  - environment
  - production
date: 2026-12-05
status: proposed
author: environment lead
---

# Environment art gap analysis

Scope: buildings, façades, storefronts, street kit, props, vegetation, landmarks, water, skyline and block dressing. Baseline is `main` at `3d0ca11`. Evidence comes from the five reference frames, the NY and SF kit boards, the five supplied captures and five new dev-camera captures (scratch, not kept): `aerial` (Westminster to the Eye at h 90 m), `embank` (Victoria Embankment), `trafalgar` (h 6 m), `coventroofs` (Covent Garden at h 35 m) and `cornerphone` (`shot=corner&profile=phone`). This builds on [[Production Quality Backlog]] P0-10, P0-11, P0-12, P1-01..P1-08 and on the in-flight [[2026-12-05-mobile-london-facades]] plan, and does not repeat either. IDs below cite them.

## 1. Look analysis: what the references do

- **Shape language.** Buildings are stacks of chunky, bevelled boxes. Silhouette and colour blocks carry the detail; texture carries almost none. Each NY board building has:
  - a shop band with a deep fascia, a big sign and an awning;
  - 2 to 4 storeys of **extruded** window frames, sills and lintels (0.1 to 0.2 m proud);
  - string courses at the floor lines;
  - a heavy projecting cornice;
  - roof clutter: water tanks, AC boxes, access huts and chimneys.

  SF houses add bay windows and stoops, NY adds fire escapes, and corners are canted or turreted.

- **Density and scale.**
  - About 1,240 tris per building (3 slots, rooftop separate), about 620 per tree (1 slot) and 1,980 to 2,620 per vehicle.
  - Wide bevels catch a highlight on every horizontal edge. There is no micro-geometry.
  - Toy scale: "3F ≈ 8 m", so about 2.7 m per storey. Bays are about 2.5 to 3 m with 40 to 50 % glazing. Against these, the 4.2 m taxi, 4.5 m lamp and 5 m tree read large.
- **Colour and value.**
  - Walls are clean and saturated: brick red, cream, teal, SF pastels. Trim is near-white, and glass is deep blue with one streak.
  - **No grime, soot or drips.**
  - Asphalt is mid neutral grey (board neutrals `#5B6370` / `#A8B0C0`), clearly lighter than tyres. Pavements are light, and kerbs are a distinct band (red at SF stops).
  - Accents come from striped awnings, signs, pink and yellow trees, banners and hydrants.
- **Material response.** Matte and flat-shaded. Gloss is limited to glass and cars. Texture appears only at large scale: brick courses and paving joints.
- **Street kit.**
  - Thick double yellow, bold dashes, zebras at nearly every junction, and painted arrows and chevrons.
  - Manholes, drains and tactile pads.
  - Bollards, guard rails, signals at every junction, banner poles, hydrants, bins, cones and barriers.
  - SF adds slope modules (12° and 18°, a crest piece, R 12 m turns), tram rails and a pier kit.
- **Vegetation.** Large rounded faceted canopies with lit tops and dark undersides, overhanging the pavement. Green, pink and yellow variants. Hedges, flower planters, window boxes, ivy, and palms in SF.
- **Dressing and depth.** Café tables, carts, crowds and banners on every block. Layered frames: foreground leaves, a midground street, and a hazy skyline of a few distinct stylised towers. Saturated cyan water with sails, piers and ferries.

## 2. Current state

Exists. Mark any work here as tune, not build:

- **Massing.** Envelope, terraces on slopes, plinths and storey grid (`buildings/envelope.ts`, `storeys.ts`). Pitched, mansard and flat roofs, parapets, crowns and coping on every profile. Building checker invariants (`buildings/check.ts`).
- **Façades.** 10 baked kit rows with normal, AO and height maps and one-step parallax (`facadeAtlas.ts`). 4 m bay (`facadeAtlas.ts:93`), 3.5 m storey, 4.2 m shop band. **One window row per building** (`facades.ts` `kindStyle`).
- **Wall layers.** Material normal, mottle, weathering soot and drips on every profile (`facadeAtlas.ts:47-70`). Palettes `PASTELS`, `BRICKS`, `STUCCO`, `STONE` (`facades.ts:120-150`) already sit close to the board hues.
- **Storefronts.**
  - 36 ImageGen identities, 192 px per shop on desktop and phone and 128 px on low, unique per street side. Fascia mesh with 3 framing profiles.
  - Awnings `AWNING_KEEP` 0.48 (`decor/awnings.ts:18`).
  - **In flight** (`feat/mobile-london-facades`): recessed shop geometry with a near/far bake in 24 m detail cells; centre, side and double layouts; the Derby Gate corner return; the Phase 4 upper-rhythm pilot.
- **Roofs.**
  - Desktop-only plant and lift boxes, skylights, tone bands and green roofs (`decor/roofDetail.ts`).
  - Since plan 3.9 (reduced by user decision, 2026-12-06): chimneys on desktop and on phone (one stack in five), the dormer row on street-facing mansard slopes with eaves up to 35 m (desktop and phone). No flat-roof clutter and no pots: they are rarely in the chase camera's frame or too small to read, see [[City and Landmarks#Buildings]]. `louvres.ts`, `pots.ts` and `models/chimneyPot.ts` were removed; the `louvre` atlas row stays baked but unplaced.
- **Streets.**
  - Asphalt `#626366` / `#696A6D` / `#737477` (`cityGeometry.ts:178`) with the world-space ground pack.
  - Kerb 0.10 m rise, 0.03 m bevel, 0.45 m wide (`:111-113`).
  - Centre line 0.3 m, double yellow 2 × 0.18 m, 3/6 m dashes. Zebras at 42 % of true junctions on roads of 14 m or more (`streetMarkings.ts:31-47`).
  - Junction fillets and bridges with parapets.
- **Props and scatter.**
  - 12 atlas props, trees 176 to 192 tris, one 1024 ETC1S atlas about 30 % empty, 2 draw calls (`streetLife.ts`).
  - Trees only on 35 % of major and 20 % of minor roads (`scatter.ts:150-175`). Mix 62/14/24 round/pink/poplar (`:105`).
  - Smashables, closures and wall ads.
- **Landmarks, water and distance.**
  - 11 landmark GLBs, 36 to 3.7k tris. Parliament is a gothic restyle.
  - Animated water, boats, gulls, embankment wall, grass tufts.
  - Outskirts of 38 m blocks of 27 m slabs with 3.5 % towers (`skyline.ts:35-39`), haze, a horizon ring and a painted sky.

**Already matching:**

- the sky;
- the pastel and brick hue families (`current-drive-start` is the closest frame to the NY board);
- the faceted tree language;
- lamp, phone box, post box, stall and bus stop;
- pitched roofs with chimneys (`coventroofs`);
- bridge parapets;
- the main Elizabeth Tower silhouette.

## 3. Gap list

Impact is on matching the reference look (H/M/L). Effort: S < 1 day, M 2 to 4 days, L 1 to 2 weeks, XL > 2 weeks.

| ID     | Gap                                                                                                                                                                                                                                                                                                              | Evidence                                                                                            | Impact | Effort | Build/Tune              |
| ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | ------ | ------ | ----------------------- |
| ENV-01 | Walls are grimy: soot patches, drips and mottle desaturate clean pastels. The references have none.                                                                                                                                                                                                              | `current-corner` (yellow stucco), `trafalgar` left wall, `coventroofs` yellow block vs NY/SF boards | H      | S      | Tune                    |
| ENV-02 | Long identical façades: one style, window row and colour across a 60 to 120 m OSM footprint                                                                                                                                                                                                                      | `current-corner`, `trafalgar`, `aerial` (pink/blue block)                                           | H      | L      | Build (extends Phase 4) |
| ENV-03 | Upper floors have no geometric relief: no string courses or ledges per storey, and the cornice is the only projection. Relief comes from a parallax bake that fades by 70 m.                                                                                                                                     | `current-corner`, `current-drive-start` vs NY board                                                 | H      | M      | Built 2026-12-06 (3.1)  |
| ENV-04 | No bay windows, balconies or canted corners on upper floors                                                                                                                                                                                                                                                      | NY board 4th building, SF board houses vs all captures                                              | M      | L      | Partial (3.4)           |
| ENV-05 | Storefront art is noisy and high-frequency. 192 px ImageGen elevations with busy displays read as texture noise; the signs are small and low-contrast.                                                                                                                                                           | `current-pickup` (Parkside Grocer, blue shop), `current-drive-moving`                               | H      | M      | Build (art) + tune      |
| ENV-06 | Awnings are too rare and too muted. The references put a saturated striped awning on most shops.                                                                                                                                                                                                                 | `current-pickup`, `current-drive-start` vs NY board, `sf-dropoff`                                   | M      | S      | Tune                    |
| ENV-07 | Storey and bay scale is not toy-like: 3.5 m storey, 4.2 m ground band and 4 m bay with one window. The cab looks small against tall walls.                                                                                                                                                                       | `current-corner` vs NY scale strip (3F ≈ 8 m)                                                       | M      | M      | Tune (open question)    |
| ENV-08 | Roof clutter is sparse and desktop-only. No AC units, aerials, access huts or water tanks. Pots, dormers and louvres are built but unwired. **Reduced by user decision (plan 3.9, 2026-12-06):** dormers and phone chimneys only; flat-roof clutter and pots dropped after measuring what the chase camera sees. | `aerial`, `coventroofs` vs NY board "Top (Roof)"                                                    | M      | M      | Tune (wire) + build     |
| ENV-09 | Flat roofs are big grey slabs with tone bands: the dominant value in every aerial or jump view                                                                                                                                                                                                                   | `aerial`, `current-drive-moving`                                                                    | M      | S      | Tune                    |
| ENV-10 | Asphalt reads near-black/navy and crushes against tyres, against the mid-grey in the references                                                                                                                                                                                                                  | `current-drive-start`, `current-pickup`, `current-drive-moving`                                     | H      | S      | Tune (with lighting)    |
| ENV-11 | Markings are thin and sparse: thin double yellow, short dashes, zebras at 42 % of eligible junctions only, no arrows, chevrons or LOOK RIGHT text                                                                                                                                                                | `current-corner`, `current-traffic` vs NY road kit, `ny-downtown-rush`                              | M      | S–M    | Tune + build            |
| ENV-12 | Kerbs are low and faint: 0.10 m rise with a pale shade that blends into the pavement                                                                                                                                                                                                                             | `current-corner`, `current-pickup` vs `london-pickup`, `sf-dropoff`                                 | M      | S      | Tune                    |
| ENV-13 | No road furniture decals: manholes, gully drains, tactile pads, road studs                                                                                                                                                                                                                                       | all street captures vs NY road kit row                                                              | M      | M      | Build                   |
| ENV-14 | No traffic lights or signal poles, guard railings, street-name signs, banner poles or hydrants                                                                                                                                                                                                                   | all captures vs NY props row, SF signs row                                                          | H      | M      | Build                   |
| ENV-15 | Trees are smaller and sparser than in the references. Canopies about 3.5 m vs about 5 m, ≤ 200 tris vs ~620 on the board, and tree-lined streets are the exception.                                                                                                                                              | `current-corner` (no trees), `trafalgar`, `current-drive-start`                                     | H      | M      | Tune + build            |
| ENV-16 | Vegetation lacks variety: no autumn/yellow tree, no per-instance tint or scale, no hedges, bushes, window boxes, ivy or flower beds along streets                                                                                                                                                                | captures vs board "Vegetation" / "Foliage kit"                                                      | M      | M      | Build                   |
| ENV-17 | Pavements and plazas are empty: no café sets, A-boards, parasols or clustered dressing at entrances. Plazas read as bare stone.                                                                                                                                                                                  | `trafalgar`, `embank`, `current-corner` vs `ny-downtown-rush`, NY board hero                        | H      | M      | Build                   |
| ENV-18 | Thames edge has no railing or balustrade, no embankment lamps and no coping on the river wall. The far bank wall is a tall blank beige band.                                                                                                                                                                     | `embank`, `aerial`                                                                                  | M      | M      | Build                   |
| ENV-19 | Water reads teal-grey with no piers, sailboats or moored craft. The references use saturated cyan and white sails.                                                                                                                                                                                               | `embank`, `aerial` vs `sf-big-air`, SF pier kit                                                     | M      | M      | Tune + build            |
| ENV-20 | Skyline towers are noisy grey window grids. Outskirt blocks repeat identical 27 m slabs. The references use few distinct stylised towers with clear tops.                                                                                                                                                        | `embank` (left towers), `aerial` (far bank)                                                         | M      | M      | Tune                    |
| ENV-21 | Landmark detail is low: the Parliament restyle is a textured box with thin pinnacles, the Eye rim and spokes are too thin to read, and the Big Ben shaft is flat                                                                                                                                                 | `current-pickup`, `current-traffic`, `aerial` vs `london-pickup`                                    | H      | L      | Tune (P1-04)            |
| ENV-22 | Civic/office façades: a uniform arched window grid over huge frontages, plus speckle on curtain walls                                                                                                                                                                                                            | `trafalgar`, `aerial`                                                                               | M      | M      | Tune                    |
| ENV-23 | Corner treatment: corners are sharp box edges with nothing to mark them. The references use canted corners, a corner shop or a turret.                                                                                                                                                                           | `current-drive-moving`, `current-drive-start`                                                       | M      | M      | Open (3.4: not built)   |
| ENV-24 | Wall ads are dark low-contrast panels                                                                                                                                                                                                                                                                            | `current-corner` (blue poster by the lamp)                                                          | L      | S      | Tune                    |
| ENV-25 | Phone and low lose depth cues (no shadow map on low). Geometry relief (ENV-03) is the only cue that survives.                                                                                                                                                                                                    | `cornerphone`, [[Client]] quality table                                                             | M      | —      | Built 2026-12-06 (3.1)  |
| ENV-26 | SF/NY kits do not exist: painted ladies with bay windows and stoops, fire escapes, water towers, hill road modules, tram rails, pier kit, palms                                                                                                                                                                  | SF/NY boards                                                                                        | H (P2) | XL     | Build (P2-02/03)        |

## 4. Implementation tasks (ordered)

Order: cheap tunes that remove the "weathered realism" read come first. They cost nothing on phone and make every later capture honest. Then silhouette geometry, then kit content, then distance, then P2.

Rule for all tasks: building additions merge into the 256 m building chunks, and street props go into the existing two scatter `BatchedMesh`es. **No new draw call per kind.**

### T1 · Clean-palette look pass: ENV-01, 06, 09, 10, 12, 24 (S, tune)

- **Do:**
  - **Wall dirt** (`facadeAtlas.ts:47-70`):
    - `SOOT.darken` 0.55 → 0.2 and `WEATHERING.soot` 0.6 → 0.25;
    - `DRIPS.weight` 1.6 → 0.6 and `dry` 0.15 → 0.5;
    - `MOTTLE.strength` 0.35 → 0.2;
    - keep `wash` and the base grime.
  - **Awnings:** `AWNING_KEEP` 0.48 → 0.75 (`awnings.ts:18`), with white second stripes.
  - **Flat roofs:** `FLAT_ROOFS` / `WARM_FLAT_ROOFS` L +10 % and green roofs 0.22 → 0.35 (`facades.ts`).
  - **Asphalt:** lift `ROAD_COLORS` (`cityGeometry.ts:178`) and the asphalt contrast in `groundDetail.ts` until tyres separate in greyscale.
  - **Kerbs:** give `KERB_SHADE` a darker riser and a lighter top.
  - **Wall ads:** add a brightness floor.
- **Pipeline:** constants only.
- **Budget:** 0 tris, 0 textures, 0 calls.
- **Accept:**
  - `?shot=corner|pickup|traffic` on all 3 profiles shows no soot band on the yellow stucco at 15 to 40 m.
  - In greyscale, road, kerb, pavement and wall are four separable values.
  - At least 2 awnings are visible in the pickup frame.
- **Mobile:** same on every profile. Check low separately, because it has no grade pass.
- **Deps:** Lighting P0-02 for the asphalt and kerb values. Producer decision on dirt (Risk 1).

### T2 · Storey ledges and stepped cornices: ENV-03, 25 (M, build)

> Built 2026-12-06 as plan item 3.1, see [[City and Landmarks#Buildings]]. The budget below is the measured one. Ledges also run on short open jogs between street walls, never on party or cut walls.

- **Do:**
  - Add a new `ledge` piece kind:
    - a string course 0.12 m out and 0.18 m tall on every storey line of exposed street stretches;
    - a 0.2 m fascia shelf on the ground-band line, 0.36 m over shop sign boards so it clears them;
    - the flat 0.35 m cornice band becomes a 2-step bevelled profile.
  - Inputs are the `StoreyGrid` (`buildings/storeys.ts`) and the exposure `Stretch`es (`buildings/exposure.ts`), so ledges stop at neighbours.
  - Record ledges to the checker and extend I3/I4 to them.
- **Pipeline:** procedural TS, like `coping`.
- **Budget:** measured on London: ledges 223k tris on desktop (36k of them end caps), 128k on phone, 67k on low, and the two-step cornice 70k more than the flat band on every profile. About 26k line spans, not the 10k first estimated (60 to 90k tris). Merged, 0 calls.
- **Accept:**
  - The corner and drive-start framings show a shadow line at every floor on desktop.
  - Low (no shadow map) still shows the ledges by flat shading.
  - Checker counts stay at baseline.
- **Mobile:**
  - Phone: the ground shelf, every second storey line and the cornice.
  - Low: the shelf and the cornice.
- **Known limits:**
  - A wall counts as a frontage when its point 4 m out lies within 12 m of a road (`FRONTAGE_REACH`). The test is distance only: another footprint between the wall and the road does not stop it, so a back wall behind a low shed can get ledges.
- **Deps:** World engineering for the checker (P1-02). Share the piece with façades-plan Phase 4 cornice steps.

### T3 · Plot subdivision of long frontages: ENV-02, 22 (L, build; extends façades-plan Phase 4)

> [!note] Partly built 2026-12-06 (plan item 3.2)
> See [[City and Landmarks#Buildings]] (Plots). What shipped differs from the plan below: plots are planned per slice in `buildings/plots.ts` from the envelope and exposure, not by cutting the footprint in `splitTerrace`, so the storey grid, plinth and checker shapes stay per slice. Pilasters are 0.45 m wide and 0.15 m proud; over shop bays they start above the shop shelf, elsewhere at the facade start. The cornice step is 0, 0.6 or 1 m. Civic, office and glass stay unsplit (storey bands only). Cost: +53.7k desktop building triangles (+4.6 %), 0 calls. In London close-chase frames with at least 4 bays in view, frames with ≤ 5 identical bays 26.2 % → 63.3 % and frames with ≥ 3 colours 54.2 % → 76.6 % ([[Low-Poly Fidelity Plan]] 3.2).

- **Do:**
  - Split exposed street stretches over 24 m into virtual plots of 2 to 4 bays (8 to 16 m, hashed). Each plot rolls its own:
    - wall colour within the family;
    - window row;
    - cornice step (±1 attic band);
    - pitched roof break.
  - Every joint gets a full-height pilaster or quoin strip, 0.4 m wide and 0.1 m proud, from plinth to cornice. This meets Phase 4's rule that a material change needs "a full-height architectural joint".
  - Implement it in `buildings/envelope.ts` and `terrace.ts` `splitTerrace`: the same mechanism as slope steps, driven by length.
  - Keep the street-side shop identities.
  - Civic and office: no split. Vary the window row per storey band instead (piano nobile and attic) from existing atlas rows.
- **Budget:** under +5 % of building tris. 0 calls.
- **Accept:**
  - The ~110 m `current-corner` frontage shows at least 5 plots, with colour changes only at pilasters.
  - In `aerial`, no townhouse, brick or stucco frontage is over 30 m in one colour.
  - Checker I1/I2 stay at baseline.
- **Mobile:** identical on every profile (the envelope is profile-free).
- **Deps:** Façades-plan Phase 4 pilot accepted first, then reuse its rhythm rules. World engineering for the checker.

### T4 · Rooftop clutter and wiring the roof kit: ENV-08, 09 (M, tune + build)

- **Do:**
  - **Wire the built pieces** (the placement deferred by the restructure spec):
    - `roofKit/dormers.ts` on street-facing mansards;
    - `roofKit/louvres.ts` on plant boxes;
    - `roofKit/pots.ts` on chimneys.
  - **Build atlas props:** `ac_unit` ≤ 40, `roof_hut` ≤ 30, `aerial` ≤ 20, `vent_stack` ≤ 24, and later `water_tank` ≤ 120 for NY. Place them by the existing roof-furniture rules (`roofDetail.ts:20-48`) as scatter instances.
- **Pipeline:** `city_props.py` HIGH → `prop_atlas.py` LOW.
- **Budget:** about 25k tris on desktop. Atlas from the free 30 %.
- **Accept:**
  - At least 60 % of flat roofs over 300 m² carry clutter in `aerial` and `coventroofs`.
  - Pots pass checker I3.
- **Mobile:**
  - Phone: chimneys (about 12 tris each, currently desktop-only), pots and AC units within 120 m.
  - Low: dormers only (they are façade quads).
- **Deps:** Tech art for the atlas repack.
- **Outcome (plan 3.9, user decision 2026-12-06):** reduced to what the close-chase camera sees. Dormers on street-facing mansard slopes (slopes face the camera in 80.7 % of major-road frames, median 727 px) and chimneys on phone (one in five). AC units, huts, aerials, vents, louvres and pots were not built: flat roofs are hidden behind their parapets from the street, and skyline chimneys sit a median 140 m away, where a pot is about 3 px. Cost: London desktop +1k triangles, phone +14k, low 0.

### T5 · Upper-floor depth kit near the camera: ENV-04, 23 (L, build)

- **Do:**
  - **New roots** in `facade_kit.py`, each ≤ 150 tris:
    - `kit_bay_window` (canted, 0.6 m proud);
    - `kit_balcony`;
    - `kit_window_frame` (3D frame, sill and lintel, about 18 tris);
    - `kit_corner_cant` (45° chamfer for convex street corners).
  - **Placement:** one bay window per townhouse or stucco plot (T3) on storeys 1 to 2, and balconies on the stucco and civic piano nobile.
  - Drive them through the façades plan's Phase 2 detail cells (hysteresis 42/48 m desktop, 28/34 m phone, 14/20 m low).
  - Bake the bay window as an extra atlas row for the far state.
- **Budget:** ≤ 1,200 tris per cell, in the same single batch per cell as the storefront inserts.
- **Accept:**
  - The pickup framing shows at least 2 bay windows and 1 balcony with shadows on desktop and relief on low.
  - No visible pop in a 40 mph drive-by clip.
- **Mobile:**
  - Phone: bay windows only.
  - Low: bay windows within 20 m.
- **Deps:** Façades-plan Phase 2 merged. Tech art for the bake row. Performance for the P0-21 trace.
- **Outcome (plan 3.4, 2026-12-07):** reduced to what the close-chase camera sees, measured first from the 1,190 London major-road poses ([[City and Landmarks#Buildings]]). Near the car only the first and second floors are in frame (the third enters beyond about 40 m), and 65.7 % of frames see the upper floors mostly at a glancing angle, where depth reads as silhouette. Built as building-chunk quads, with no detail cells, LOD or baked far row (lead decision): canted bay windows (10 tris, 0.45 m proud, the I5 limit, not 0.6 m) over the first and second floor of townhouse, brick and stucco plots on walls fronting driven or pedestrian streets, one feature per plot, and stucco balconies (20 tris) on the first floor; both in the trim colour. Not built: 3D window frames (the atlas parallax already gives windows relief near the camera) and canted corners (ENV-23 stays open). Phone: bay windows. Low: none. The pickup acceptance (2 bay windows and 1 balcony) is not met: the pickup street, Canon Row, is a `service` road, so its walls take no pieces; the frame shows one bay window at its edge, on a wall that also fronts a minor or major road. Cost: London desktop +31k building triangles, phone +23k, low 0.

### T6 · Bold storefront signs and quiet displays: ENV-05 (M, art + tune)

- **Do:**
  - Re-brief [[London Storefront Artwork]] from "stylised game texture detail" to:
    - flat colour blocks, 3 to 4 values per shop;
    - 1 to 2 word names in heavy display lettering on a saturated fascia;
    - displays of 2 to 3 large merchandise silhouettes;
    - nothing smaller than 1/24 of the bay.
  - Split the signs into their own atlas: 36 × 256 × 64 px, one 1024² page, about 150 KB as KTX2. Keep the 192 px elevations for the far bake.
- **Pipeline:** ImageGen/Codex → manual cleanup → `tools/art/ktx2.sh`.
- **Accept:**
  - Every sign in the pickup frame is readable at 20 m.
  - No speckle in the windows during a slow dolly.
- **Mobile:** sign page at 512² on phone, 256² on low.
- **Deps:** Façades-plan Phase 3 slots locked first. UI art for the lettering. The art lead approves 3 samples before all 36.

### T7 · Street markings and decal kit: ENV-11, 13 (M, tune + build)

**Status: done in Phase 3 item 3.5.** ENV-11 is tuned (0.4 m centre, 0.25 m double yellow with a 0.3 m gap, 4.5 m dashes on a 9 m period, zebras on 80 % of crossings at 20 m spacing) and has arrows and LOOK RIGHT. ENV-13 has manholes, gullies and tactile pads from one 512² atlas in the markings mesh: 0 extra calls, about 9.5k decals (27k triangles), 10 KB texture. Open: road studs, chevrons, and box hatching on more than 8 London junctions. See the Markings and ground decals item in [[Client]].

- **Do:**
  - **Tune** (`streetMarkings.ts:31-47`):
    - `CENTRE_WIDTH` 0.3 → 0.4, `DOUBLE_WIDTH` 0.18 → 0.25, `DOUBLE_GAP` 0.22 → 0.3;
    - `DASH_LENGTH` 3 → 4.5 on a 9 m period on major roads;
    - `ZEBRA_CHANCE` 0.42 → 0.8, `ZEBRA_MIN_ROAD` 14 → 9, `ZEBRA_SPACING` 28 → 20.
  - **Build a ground decal atlas** (512², 8 × 8 cells) in the markings mesh:
    - lane arrows;
    - LOOK RIGHT text;
    - zebra zig-zags;
    - manholes every 30 to 60 m;
    - gullies at the kerb every 20 m;
    - tactile pads;
    - box-junction hatching.
- **Budget:** about 15k decals × 2 tris = 30k tris; +170 KB texture; 0 calls.
- **Accept:**
  - One junction frame shows a zebra, stop line, arrow, tactile pad and gully.
  - Lines read at 60 m in `current-traffic`.
- **Mobile:** all profiles (it is cheap).
- **Deps:** World engineering (`clipStripToOwnRoad`, junction patches). Navigation: arrows must not compete with the route ribbon.

### T8 · Junction and kerbside furniture: ENV-14 (M, build)

- **Do:**
  - **Atlas props:**
    - `traffic_light`, an original black/yellow pole, ≤ 180 tris;
    - `guard_rail` 2 m, ≤ 60;
    - `street_sign`, wall plate and pole versions, ≤ 24;
    - `banner_pole` ≤ 80;
    - `bike_rack` ≤ 60;
    - `hydrant` and `newspaper_box` later for NY/SF.
  - **Scatter rules:**
    - signals at true junctions (`isTrueCrossing`) on major roads, one per arm at the stop-line corner;
    - guard rails 6 to 10 m either side of zebras;
    - name plates on corner walls via the `buildings/wallAds.ts` mount logic.
- **Budget:**
  - About 2.5k instances, about 250k tris desktop at full radius.
  - The prop atlas likely grows to 2048 on desktop, 1024 on phone and 512 on low: about +400 KB download.
- **Accept:**
  - Every major junction on the corner route has signals.
  - A 30 s Whitehall drive shows at least 1 guard rail and 1 name plate.
- **Mobile:** scatter density 0.6 on phone and 0.35 on low, as now.
- **Deps:** Gameplay decides smashable, solid or visual (Risk 5). Physics `propHits.ts`.
- **Status (Phase 3.6):** ENV-14 done except wall-mounted name plates, hydrants and newspaper boxes. Smashable by decision D11. The atlas stays 1024 / 512 / 256 (about 3 % less texel density on existing props, no 2048 page). Plates are blank because no text path reaches the shared atlas. Placement and counts: [[Client#Street life LOD]].

### T9 · Vegetation upgrade: ENV-15, 16 (M, tune + build)

- **Do:**
  - **Rebuild the three tree LOWs** at 320 to 420 tris:
    - 4 to 6 lobes;
    - a two-tone bake (lit top, cool underside);
    - canopy 5 to 6 m, overhanging the pavement by 1 m.
  - **New props:** `tree_autumn`, `bush`, `hedge_2m`, `window_box` ≤ 30 (on ground-floor bays), and a flower variant of `planter`.
  - **Scatter** (`scatter.ts:150-175`):
    - `lined` 0.35 → 0.6 on major and 0.2 → 0.4 on minor;
    - `MID_ROW_TREE_LINED` 0.25 → 0.4;
    - per-instance scale 0.85 to 1.2 and hue ±6 % via `BatchedMesh.setColorAt`;
    - 10 % autumn on mixed streets.
  - **LOD:** a 90-tri crown beyond 80 m on desktop, 50 m on phone and 30 m on low, as a second geometry in the same `BatchedMesh` on the existing 8 m recheck.
- **Budget:** visible trees ≤ 450k tris on desktop and ≤ 150k on phone.
- **Accept:**
  - The corner shot gains street trees.
  - Trees visible from the traffic shot double.
  - The P0-21 trace rises by no more than 1 ms.
- **Mobile:** the LOD distances above, and scatter density per profile as now.
- **Deps:** Tech art for the LOD switch in `streetLife.ts`. Performance.
- **Status (Phase 3.7):** ENV-15 done. ENV-16 done except `window_box`, which was not placed: plan 3.4 measured it at about 2 px at the first floor's median distance, and the building material cannot use its prop-atlas cell. Its model and atlas cell are left for removal in the optimisation phase.

### T10 · Block dressing clusters: ENV-17 (M, build)

- **Do:**
  - **Props:** `cafe_set` ≤ 120, `parasol` ≤ 60, `a_board` ≤ 16, `crate_stack`, `barrel` and `flower_cart`.
  - **Clusters per shop trade** (café, deli, florist), placed at the assigned bay with at least 2 m of walking line kept clear.
  - **Plazas:** 2 clusters per 400 m².
  - **Embankment:** a lamp + bench rhythm every 12 m (no bin: bins are server smashables).
- **Budget:** about 1.5k instances, about 120k tris on desktop.
- **Accept:**
  - No bare paved area over 25 × 25 m in `trafalgar`.
  - At least half of the shops in the pickup frame have dressing.
- **Mobile:** scatter density per profile, as now.
- **Deps:** Façades-plan Phase 3 entrances. Level design and crowd work keep hail kerbs clear (P0-13/14).
- **Status (Phase 3.8):** ENV-17 mostly done. Six props, shop clusters by trade, plaza clusters and the embankment rhythm are in; see [[Client#Block dressing]]. Open: 39 % (not 50 %) of the shops in the pickup frame are dressed because their pavement is narrower than 2 m plus the cluster, and the `trafalgar` bare-area check has no city to run on. The atlas stays 1024.

### T11 · Waterfront kit and water tune: ENV-18, 19 (M, build + tune)

- **Do:**
  - **River wall:** a 1.1 m parapet with coping along the wall top, reusing the bridge-parapet path, plus a face coping band (`waterfrontGeometry.ts`).
  - **New props:**
    - `embankment_lamp`, original, ≤ 220 tris, every 18 m;
    - a modular `pier` (8 m deck + piles, ≤ 200) at 2 to 3 hashed sites;
    - `boat_sail` ≤ 150 for SF.
  - **Water:** move the colour toward the palette's `#3FA9F5` → `#1D7FD8` with a brighter crest.
- **Budget:** under 40k tris on desktop. Lamps follow scatter density on phone and low.
- **Accept:**
  - The far bank in `embank` shows a coped wall with lamps, and the near edge has a parapet.
  - Side by side with `sf-big-air`, the water reads blue, not teal.
- **Deps:** Physics: the parapet must agree with the shoreline collision in `CollisionWorld`. Lighting for the water response.

### T12 · Skyline readability: ENV-20 (M, tune)

- **Do:**
  - **Outskirt towers** (`skyline.ts:39`): a "far tower" row of 3 to 4 large bands with no windows, plus hashed crowns (setback, spire, cap).
  - **Outskirt blocks:** heights ±1 to 2 storeys and colours varied by family.
  - **Horizon ring:** add 2 to 3 original stylised towers on the bearing of the City cluster.
- **Budget:** 0 to +5k tris.
- **Accept:**
  - The left towers in `embank` read as clean shapes.
  - The far bank in `aerial` shows height variety.
- **Deps:** Lighting for the haze.

### T13 · Landmark specifics for P1-04: ENV-21 (L, tune; P1-04 owns it)

- **Do:**
  - **Elizabeth Tower:** a recessed panel grid on the shaft (≤ +1.5k tris), a chunkier belfry and a clock bezel.
  - **Parliament:** turrets every 30 to 40 m along the river front (`palace_pinnacle` ×3) and pinnacles twice as thick.
  - **Eye:** rim and spokes ×2 to ×2.5 thicker, plus a white hub.
- **Budget:** ≤ 15k tris each.
- **Accept:** the traffic and pickup shots read as `london-pickup` silhouettes.

### T14 · SF and NY kits: ENV-26 (XL, build; P2-02/03, after London P1)

- **SF:**
  - painted-lady module (bay, stoop and garage, about 1,240 tris, 3 slots) built from T5 pieces and new rows;
  - grade-aware kerbs and markings on the existing terrain;
  - cable-car rails as a markings layer;
  - the T11 pier kit;
  - palms.
- **NY:**
  - fire-escape kit (≤ 300 tris per 3 storeys, near band only, baked row far);
  - water towers (T4);
  - hydrants and the subway entrance;
  - brick and cast-iron façade rows.

## 5. Risks and open questions

1. **Direction conflict on dirt (ENV-01).** The wall-layers run added soot and drips at the user's request ([[Graphics Gap#Wall layers (2026-12-03)]]). The references and Art Direction pillar 2 ("detail via silhouette and colour blocks, not textures") want them gone. The producer needs to decide: "clean arcade" or "weathered London". I recommend clean, with a trace of base grime only.
2. **Toy scale (ENV-07).** Compressing the storey from 3.5 to about 3.0 m and narrowing the bay from 4 to 3 m would get closest to the boards. But `BAY_METRES` drives shop bays, the checker (I2), the bake tiles, storefront identity widths and the in-flight plan. Changing the bay is XL and collides with `feat/mobile-london-facades`. Lowering storey height only is M, but changes the camera-obstacle tops (`drawnTops`) and bridge undercrofts. Decision needed before T2/T3 so ledges land on the final grid.
3. **Triangle growth.** T2 + T4 + T7 + T8 + T9 + T10 add an estimated 0.6 to 0.9M desktop tris at full radius, on a frame that is already about 0.8M. Physical-phone frame time has never been measured (P0-21, and the façades plan has no device). Gate T8 to T10 on the P0-21 trace, and land LODs (the T9 tree LOD) before densities.
4. **Prop atlas capacity.** T4, T8, T9 and T10 add about 20 props. The 1024 atlas has about 30 % free. Decide between a 2048 page (desktop) and a second 1024 page. A second page means a second material, so +2 draw calls.
5. **Gameplay collision of new furniture.** Traffic lights, guard rails and café sets on pavements change kerb pickups, jump lines and crowd paths. Decide whether each is smashable, solid or visual only. Solid street furniture at junctions conflicts with arcade flow (Crazy Taxi lets you smash most things).
6. **Kerb height.** Raising `KERB_RISE` is visual only (it lives in `client/src/render/cityGeometry.ts:111`, not in `shared`). The physics ground at the kerb may then not match the drawn kerb (wheels sinking at stops). World engineering must confirm this.
7. **Storefront art re-generation.** Regenerating 36 identities restarts the review loop of the in-flight Phase 3 checklist. Sequence it after Phase 3 locks slots, or limit it to signs only.
8. **Overlap with in-flight work.** T3 and T5 must reuse the Phase 2 detail cells and Phase 4 rhythm rules, not fork them. I propose the façades plan owner reviews T2, T3 and T5 before work starts.
9. **Ownership.** T13 landmarks belong to P1-04. T11 water shading touches Lighting/tech art. T7 arrows touch navigation readability. Confirm owners.
